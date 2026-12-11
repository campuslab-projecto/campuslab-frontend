
import { CommonModule } from '@angular/common';

import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  OnDestroy,
  OnInit,
  inject
} from '@angular/core';

import {
  HttpClient,
  HttpErrorResponse
} from '@angular/common/http';

import { MsalService } from '@azure/msal-angular';

import {
  Observable,
  Subject,
  finalize,
  takeUntil,
  timer
} from 'rxjs';

import { protectedResources } from '../../auth-config';

import {
  KafkaLiveStreamComponent
} from './kafka-live-stream.component';

// ==========================================
// CONFIGURACION API
// ==========================================

const API_URL =
  `${protectedResources.api.endpoint}kafka`;

// ==========================================
// TIPOS
// ==========================================

type TopicFilter = 'all' | 'normal' | 'dlt';

type ManagementMode =
  | 'create'
  | 'config'
  | 'partitions'
  | 'delete';

type ManagementOperation = ManagementMode;

type KafkaEventType =
  | 'BOOKING_CREATED'
  | 'BOOKING_STATUS_CHANGED'
  | 'OCCUPANCY_STARTED'
  | 'OCCUPANCY_ENDED';

// ==========================================
// MODELOS KAFKA
// ==========================================

interface KafkaPartition {
  partition: number;
  leader: number;
  replicas: number[];
  isr: number[];
}

interface KafkaTopicDetails {
  name: string;
  partitionCount: number;
  partitions: KafkaPartition[];
}

interface KafkaDltPartition {
  partition: number;
  beginningOffset: number;
  endOffset: number;
  estimatedRecords: number;
}

interface KafkaDltTopic {
  name: string;
  partitionCount: number;
  estimatedRecords: number;
  partitions: KafkaDltPartition[];
}

interface KafkaDltOffsets {
  topicCount: number;
  metric: string;
  totalEstimatedRecords: number;
  topics: KafkaDltTopic[];
}

interface KafkaLagPartition {
  topic: string;
  partition: number;
  committedOffset: number | null;
  endOffset: number;
  lag: number | null;
  status: 'AL_DIA' | 'CON_RETRASO' | 'SIN_COMMIT';
}

interface KafkaLagResponse {
  groupId: string;
  groupState: string;
  memberCount: number;
  totalLag: number | null;
  knownLag: number;
  partitionCount: number;
  partitionsWithoutCommit: number;
  complete: boolean;
  partitions: KafkaLagPartition[];
  note: string;
}

interface TopicConfigResponse {
  topic: string;
  config: Record<string, string>;
}

interface ManagementResult {
  title: string;
  topic: string;
  details: string[];
  verified: boolean;
}

interface ManagementExpected {
  partitions?: number;
  replication?: number;
  retentionMs?: number;
  cleanupPolicy?: string;
}

// ==========================================
// COMPONENTE PRINCIPAL
// ==========================================

@Component({
  selector: 'app-kafka-admin',
  standalone: true,

  imports: [
    CommonModule,
    KafkaLiveStreamComponent
  ],

  templateUrl: './kafka-admin.html',
  styleUrl: './kafka-admin.css'
})
export class KafkaAdmin implements OnInit, OnDestroy {

  // ==========================================
  // DEPENDENCIAS
  // ==========================================

  private readonly http = inject(HttpClient);

  private readonly msal = inject(MsalService);

  private readonly cdr = inject(ChangeDetectorRef);

  private readonly destroyRef = inject(DestroyRef);

  private readonly destroy$ = new Subject<void>();

  // ==========================================
  // SEGURIDAD
  // ==========================================

  checkingRole = true;
  isAdmin = false;

  // ==========================================
  // TOPICOS
  // ==========================================

  loading = false;
  topicsLoaded = false;
  error = '';

  topics: string[] = [];

  searchTerm = '';
  activeFilter: TopicFilter = 'all';

  selectedTopic = '';

  topicDetails: KafkaTopicDetails | null = null;

  loadingDetails = false;
  detailsError = '';

  // ==========================================
  // GRUPOS CONSUMIDORES
  // ==========================================

  consumerGroups: string[] = [];

  groupsLoaded = false;
  loadingGroups = false;
  groupsError = '';

  // ==========================================
  // CONSUMER LAG
  // ==========================================

  selectedLagGroup = '';

  consumerLag: KafkaLagResponse | null = null;

  loadingLag = false;
  lagError = '';

  lagAutoRefresh = false;

  lagLastUpdated: Date | null = null;

  // ==========================================
  // DLT
  // ==========================================

  dltOffsets: KafkaDltOffsets | null = null;

  dltLoaded = false;
  loadingDlt = false;
  dltError = '';

  // ==========================================
  // GESTION DE TOPICOS
  // ==========================================

  managementMode: ManagementMode = 'create';

  managementTopicName =
    'campuslab.demo.ep5.admin-test';

  managementPartitions = 3;

  managementReplicationFactor = 1;

  managementRetentionDays = 7;

  managementCleanupPolicy:
    'delete' | 'compact' = 'delete';

  managementConfirmation = '';

  managementBusy = false;
  managementConfigLoading = false;

  managementCurrentConfig:
    Record<string, string> | null = null;

  managementCurrentPartitions: number | null = null;

  managementError = '';
  managementSuccess = '';

  managementResult: ManagementResult | null = null;

  // ==========================================
  // VISTA PREVIA DE EVENTOS
  // ==========================================

  eventType: KafkaEventType = 'BOOKING_CREATED';

  eventBookingId = '';
  eventResourceId = '';

  showEventPreview = false;

  // ==========================================
  // CICLO DE VIDA
  // ==========================================

  ngOnInit(): void {
    this.checkAdminRole();
    this.startLagMonitor();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  // ==========================================
  // ACTUALIZAR INTERFAZ
  // ==========================================

  private refreshView(): void {

    if (!this.destroyRef.destroyed) {
      this.cdr.detectChanges();
    }
  }

  // ==========================================
  // VERIFICAR ROL ADMIN
  // ==========================================

  private checkAdminRole(): void {

    const account =
      this.msal.instance.getActiveAccount() ??
      this.msal.instance.getAllAccounts()[0];

    if (!account) {

      this.error = 'No hay una sesión activa.';
      this.checkingRole = false;

      this.refreshView();
      return;
    }

    this.msal.acquireTokenSilent({
      account,
      scopes: protectedResources.api.scopes
    })
    .pipe(takeUntil(this.destroy$))
    .subscribe({

      next: result => {

        try {

          const parts = result.accessToken.split('.');

          if (parts.length !== 3) {
            throw new Error('Token inválido');
          }

          const normalized = parts[1]
            .replace(/-/g, '+')
            .replace(/_/g, '/');

          const padded = normalized.padEnd(
            Math.ceil(normalized.length / 4) * 4,
            '='
          );

          const bytes = Uint8Array.from(
            atob(padded),
            char => char.charCodeAt(0)
          );

          const claims = JSON.parse(
            new TextDecoder().decode(bytes)
          ) as Record<string, unknown>;

          const claim = claims['roles'];

          const roles: string[] =
            Array.isArray(claim)
              ? claim.map(String)
              : claim
                ? [String(claim)]
                : [];

          this.isAdmin = roles.some(role => {

            const clean = role
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '')
              .trim()
              .toUpperCase();

            return (
              clean === 'ADMIN' ||
              clean === 'ADMINISTRADOR'
            );
          });

          this.error = this.isAdmin
            ? ''
            : 'Se requiere el rol ADMIN.';

        } catch (error) {

          console.error(error);

          this.isAdmin = false;

          this.error =
            'No se pudieron verificar los roles.';
        }

        this.checkingRole = false;
        this.refreshView();
      },

      error: error => {

        console.error(error);

        this.isAdmin = false;
        this.checkingRole = false;

        this.error =
          'No fue posible verificar el rol ADMIN.';

        this.refreshView();
      }
    });
  }

  // ==========================================
  // IDENTIFICAR TOPICOS DLT
  // ==========================================

  isDlt(topic: string): boolean {

    return topic.toUpperCase().endsWith('.DLT');
  }

  get normalTopicsCount(): number {

    return this.topics.filter(
      topic => !this.isDlt(topic)
    ).length;
  }

  get dltTopicsCount(): number {

    return this.topics.filter(
      topic => this.isDlt(topic)
    ).length;
  }

  get filteredTopics(): string[] {

    const search = this.searchTerm
      .trim()
      .toLowerCase();

    return this.topics.filter(topic => {

      const matchesSearch =
        topic.toLowerCase().includes(search);

      const matchesFilter =
        this.activeFilter === 'all' ||
        (
          this.activeFilter === 'normal' &&
          !this.isDlt(topic)
        ) ||
        (
          this.activeFilter === 'dlt' &&
          this.isDlt(topic)
        );

      return matchesSearch && matchesFilter;
    });
  }

  setFilter(filter: TopicFilter): void {

    this.activeFilter = filter;
    this.refreshView();
  }

  updateSearch(value: string): void {

    this.searchTerm = value;
    this.refreshView();
  }

  trackTopic(
    _index: number,
    topic: string
  ): string {

    return topic;
  }

  // ==========================================
  // LISTAR TOPICOS
  // ==========================================

  loadTopics(): void {

    if (!this.isAdmin || this.loading) {
      return;
    }

    this.loading = true;
    this.error = '';

    this.refreshView();

    this.http.get<string[]>(
      `${API_URL}/topics`
    )
    .pipe(
      takeUntil(this.destroy$),

      finalize(() => {
        this.loading = false;
        this.refreshView();
      })
    )
    .subscribe({

      next: topics => {

        this.topics = Array.isArray(topics)
          ? [...topics]
          : [];

        this.topicsLoaded = true;

        if (
          this.selectedTopic &&
          !this.topics.includes(this.selectedTopic)
        ) {
          this.closeTopicDetails();
        }

        this.refreshView();
      },

      error: (error: HttpErrorResponse) => {

        this.error = this.getErrorMessage(error);
        this.refreshView();
      }
    });
  }

  // ==========================================
  // CONSULTAR DETALLE DE TOPICO
  // ==========================================

  loadTopicDetails(name: string): void {

    if (!this.isAdmin || this.loadingDetails) {
      return;
    }

    this.selectedTopic = name;

    this.topicDetails = null;
    this.detailsError = '';

    this.loadingDetails = true;
    this.refreshView();

    this.http.get<KafkaTopicDetails>(
      `${API_URL}/topics/${encodeURIComponent(name)}`
    )
    .pipe(
      takeUntil(this.destroy$),

      finalize(() => {
        this.loadingDetails = false;
        this.refreshView();
      })
    )
    .subscribe({

      next: details => {

        if (this.selectedTopic === name) {
          this.topicDetails = details;
        }

        this.refreshView();
      },

      error: (error: HttpErrorResponse) => {

        if (this.selectedTopic === name) {
          this.detailsError =
            this.getErrorMessage(error);
        }

        this.refreshView();
      }
    });
  }

  closeTopicDetails(): void {

    this.selectedTopic = '';
    this.topicDetails = null;
    this.detailsError = '';

    this.refreshView();
  }

  // ==========================================
  // LISTAR GRUPOS CONSUMIDORES
  // ==========================================

  loadConsumerGroups(): void {

    if (!this.isAdmin || this.loadingGroups) {
      return;
    }

    this.loadingGroups = true;
    this.groupsError = '';

    this.refreshView();

    this.http.get<string[]>(
      `${API_URL}/groups`
    )
    .pipe(
      takeUntil(this.destroy$),

      finalize(() => {
        this.loadingGroups = false;
        this.refreshView();
      })
    )
    .subscribe({

      next: groups => {

        this.consumerGroups = Array.isArray(groups)
          ? [...groups]
          : [];

        this.groupsLoaded = true;
        this.refreshView();
      },

      error: (error: HttpErrorResponse) => {

        this.groupsError =
          this.getErrorMessage(error);

        this.refreshView();
      }
    });
  }

  getConsumerGroupDescription(group: string): string {

    const normalized = group.toLowerCase();

    if (normalized.includes('audit')) {
      return 'Grupo asociado al microservicio de Auditoría.';
    }

    if (normalized.includes('report')) {
      return 'Grupo asociado al microservicio de Reportes.';
    }

    return 'Grupo registrado en Apache Kafka.';
  }

  trackGroup(
    _index: number,
    group: string
  ): string {

    return group;
  }

  // ==========================================
  // MONITOREO AUTOMATICO DE LAG
  // ==========================================

  private startLagMonitor(): void {

    timer(10000, 10000)
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {

        if (
          this.isAdmin &&
          this.lagAutoRefresh &&
          this.selectedLagGroup &&
          !this.loadingLag
        ) {

          this.loadConsumerLag(
            this.selectedLagGroup
          );
        }
      });
  }

  toggleLagAutoRefresh(): void {

    if (!this.isAdmin || !this.selectedLagGroup) {
      return;
    }

    this.lagAutoRefresh =
      !this.lagAutoRefresh;

    this.refreshView();
  }

  // ==========================================
  // CONSULTAR CONSUMER LAG REAL
  // ==========================================

  loadConsumerLag(groupId: string): void {

    if (
      !this.isAdmin ||
      this.loadingLag ||
      !groupId
    ) {
      return;
    }

    const groupChanged =
      this.selectedLagGroup !== groupId;

    this.selectedLagGroup = groupId;

    if (groupChanged) {

      this.consumerLag = null;
      this.lagLastUpdated = null;

      this.lagAutoRefresh = true;
    }

    this.loadingLag = true;
    this.lagError = '';

    this.refreshView();

    this.http.get<KafkaLagResponse>(
      `${API_URL}/groups/${encodeURIComponent(groupId)}/lag`
    )
    .pipe(
      takeUntil(this.destroy$),

      finalize(() => {

        this.loadingLag = false;
        this.refreshView();
      })
    )
    .subscribe({

      next: response => {

        if (this.selectedLagGroup === groupId) {

          this.consumerLag = response;
          this.lagLastUpdated = new Date();
        }

        this.refreshView();
      },

      error: (error: HttpErrorResponse) => {

        if (this.selectedLagGroup === groupId) {

          this.lagError =
            this.getErrorMessage(error);
        }

        this.refreshView();
      }
    });
  }

  closeConsumerLag(): void {

    this.selectedLagGroup = '';

    this.consumerLag = null;
    this.loadingLag = false;

    this.lagError = '';
    this.lagAutoRefresh = false;

    this.lagLastUpdated = null;

    this.refreshView();
  }

  // ==========================================
  // MONITOREO DLT
  // ==========================================

  loadDltOffsets(): void {

    if (!this.isAdmin || this.loadingDlt) {
      return;
    }

    this.loadingDlt = true;
    this.dltError = '';

    this.refreshView();

    this.http.get<KafkaDltOffsets>(
      `${API_URL}/dlt/offsets`
    )
    .pipe(
      takeUntil(this.destroy$),

      finalize(() => {
        this.loadingDlt = false;
        this.refreshView();
      })
    )
    .subscribe({

      next: result => {

        this.dltOffsets = result;
        this.dltLoaded = true;

        this.refreshView();
      },

      error: (error: HttpErrorResponse) => {

        this.dltError =
          this.getErrorMessage(error);

        this.refreshView();
      }
    });
  }

  trackDltTopic(
    _index: number,
    topic: KafkaDltTopic
  ): string {

    return topic.name;
  }

  trackDltPartition(
    _index: number,
    partition: KafkaDltPartition
  ): number {

    return partition.partition;
  }

  // ==========================================
  // VALIDAR TOPICOS DE DEMOSTRACION
  // ==========================================

  isDemoTopic(name: string): boolean {

    return /^campuslab\.demo\.[a-z0-9._-]{3,100}$/
      .test(name);
  }

  get validDemoTopic(): boolean {

    return this.isDemoTopic(
      this.managementTopicName.trim()
    );
  }

  get canManageTopic(): boolean {

    return (
      this.isAdmin &&
      this.validDemoTopic &&
      !this.managementBusy &&
      !this.managementConfigLoading
    );
  }

  get canCreateTopic(): boolean {

    return (
      this.canManageTopic &&
      Number.isInteger(this.managementPartitions) &&
      this.managementPartitions >= 1 &&
      this.managementPartitions <= 6 &&
      this.managementReplicationFactor === 1
    );
  }

  get canUpdateConfig(): boolean {

    return (
      this.canManageTopic &&
      Number.isInteger(this.managementRetentionDays) &&
      this.managementRetentionDays >= 1 &&
      this.managementRetentionDays <= 30
    );
  }

  get canIncreasePartitions(): boolean {

    return (
      this.canManageTopic &&
      this.managementCurrentPartitions !== null &&
      Number.isInteger(this.managementPartitions) &&
      this.managementPartitions >
        this.managementCurrentPartitions &&
      this.managementPartitions <= 6
    );
  }

  get canDeleteTopic(): boolean {

    return (
      this.canManageTopic &&
      this.managementConfirmation ===
        this.managementTopicName.trim()
    );
  }

  // ==========================================
  // CAMBIAR MODO DE ADMINISTRACION
  // ==========================================

  changeManagementMode(value: ManagementMode): void {

    if (this.managementBusy) {
      return;
    }

    this.managementMode = value;
    this.managementConfirmation = '';

    this.clearManagementMessages();
    this.refreshView();
  }

  changeManagementName(value: string): void {

    if (this.managementBusy) {
      return;
    }

    this.managementTopicName = value;

    this.managementCurrentConfig = null;
    this.managementCurrentPartitions = null;

    this.managementConfirmation = '';

    this.clearManagementMessages();
    this.refreshView();
  }

  changeManagementPartitions(value: string): void {

    if (this.managementBusy) {
      return;
    }

    this.managementPartitions =
      value.trim() === ''
        ? NaN
        : Number(value);

    this.refreshView();
  }

  changeManagementRetention(value: string): void {

    if (this.managementBusy) {
      return;
    }

    this.managementRetentionDays =
      value.trim() === ''
        ? NaN
        : Number(value);

    this.refreshView();
  }

  changeManagementCleanup(value: string): void {

    if (this.managementBusy) {
      return;
    }

    if (
      value === 'delete' ||
      value === 'compact'
    ) {
      this.managementCleanupPolicy = value;
    }

    this.refreshView();
  }

  changeManagementConfirmation(value: string): void {

    this.managementConfirmation = value;
    this.refreshView();
  }

  private clearManagementMessages(): void {

    this.managementError = '';
    this.managementSuccess = '';
    this.managementResult = null;
  }

  // ==========================================
  // SELECCIONAR TOPICO PARA ADMINISTRAR
  // ==========================================

  selectManagedTopic(topic: string): void {

    if (
      !this.isDemoTopic(topic) ||
      this.managementBusy
    ) {
      return;
    }

    this.changeManagementName(topic);
    this.changeManagementMode('config');

    this.loadManagementConfig();
    this.loadManagementPartitionCount();
  }

  // ==========================================
  // CONSULTAR CONFIGURACION DEL TOPICO
  // ==========================================

  loadManagementConfig(): void {

    if (!this.canManageTopic) {
      return;
    }

    const name = this.managementTopicName.trim();

    this.managementConfigLoading = true;
    this.managementCurrentConfig = null;
    this.managementError = '';

    this.refreshView();

    this.http.get<TopicConfigResponse>(
      `${API_URL}/topics/${encodeURIComponent(name)}/config`
    )
    .pipe(
      takeUntil(this.destroy$),

      finalize(() => {

        this.managementConfigLoading = false;
        this.refreshView();
      })
    )
    .subscribe({

      next: response => {

        if (name !== this.managementTopicName.trim()) {
          return;
        }

        this.managementCurrentConfig =
          response.config ?? {};

        const retention =
          this.managementCurrentConfig['retention.ms'];

        const milliseconds = Number(retention);

        if (
          retention !== undefined &&
          Number.isInteger(milliseconds) &&
          milliseconds >= 86400000 &&
          milliseconds <= 2592000000 &&
          milliseconds % 86400000 === 0
        ) {

          this.managementRetentionDays =
            milliseconds / 86400000;
        }

        const policy =
          this.managementCurrentConfig['cleanup.policy'];

        if (
          policy === 'delete' ||
          policy === 'compact'
        ) {
          this.managementCleanupPolicy = policy;
        }

        this.refreshView();
      },

      error: (error: HttpErrorResponse) => {

        if (name === this.managementTopicName.trim()) {

          this.managementError =
            this.getErrorMessage(error);
        }

        this.refreshView();
      }
    });
  }

  // ==========================================
  // CONSULTAR CANTIDAD DE PARTICIONES
  // ==========================================

  loadManagementPartitionCount(): void {

    if (!this.isAdmin || !this.validDemoTopic) {
      return;
    }

    const name = this.managementTopicName.trim();

    this.managementCurrentPartitions = null;

    this.refreshView();

    this.http.get<KafkaTopicDetails>(
      `${API_URL}/topics/${encodeURIComponent(name)}`
    )
    .pipe(takeUntil(this.destroy$))
    .subscribe({

      next: details => {

        if (name === this.managementTopicName.trim()) {

          this.managementCurrentPartitions =
            details.partitionCount;
        }

        this.refreshView();
      },

      error: (error: HttpErrorResponse) => {

        if (name === this.managementTopicName.trim()) {

          this.managementError =
            this.getErrorMessage(error);
        }

        this.refreshView();
      }
    });
  }

  // ==========================================
  // CREAR TOPICO DE DEMOSTRACION
  // ==========================================

  createManagedTopic(): void {

    if (!this.canCreateTopic) {
      return;
    }

    const name = this.managementTopicName.trim();

    const partitions = this.managementPartitions;

    const replication =
      this.managementReplicationFactor;

    this.runManagementRequest(

      this.http.post(
        `${API_URL}/topics`,
        {
          name,
          partitions,
          replicationFactor: replication
        }
      ),

      {
        title: 'Tópico creado correctamente',
        topic: name,
        details: [
          `Particiones: ${partitions}`,
          `Factor de replicación: ${replication}`
        ],
        verified: false
      },

      'create',

      {
        partitions,
        replication
      }
    );
  }

  // ==========================================
  // ACTUALIZAR CONFIGURACION
  // ==========================================

  updateManagedConfig(): void {

    if (!this.canUpdateConfig) {
      return;
    }

    const name = this.managementTopicName.trim();

    const oldRetention =
      this.managementCurrentConfig?.['retention.ms'];

    const oldPolicy =
      this.managementCurrentConfig?.['cleanup.policy'];

    const newDays = this.managementRetentionDays;

    const newPolicy = this.managementCleanupPolicy;

    const oldDaysText =
      oldRetention !== undefined &&
      Number.isFinite(Number(oldRetention))
        ? `${Number(oldRetention) / 86400000} días`
        : 'No consultado';

    this.runManagementRequest(

      this.http.put(
        `${API_URL}/topics/${encodeURIComponent(name)}/config`,
        {
          retentionMs: newDays * 86400000,
          cleanupPolicy: newPolicy
        }
      ),

      {
        title: 'Configuración actualizada correctamente',
        topic: name,
        details: [
          `Retención anterior: ${oldDaysText}`,
          `Nueva retención: ${newDays} días`,
          `Política anterior: ${oldPolicy ?? 'No consultada'}`,
          `Nueva política: ${newPolicy}`
        ],
        verified: false
      },

      'config',

      {
        retentionMs: newDays * 86400000,
        cleanupPolicy: newPolicy
      }
    );
  }

  // ==========================================
  // AUMENTAR PARTICIONES
  // ==========================================

  increaseManagedPartitions(): void {

    if (!this.canIncreasePartitions) {
      return;
    }

    const name = this.managementTopicName.trim();

    const previous =
      this.managementCurrentPartitions;

    const next = this.managementPartitions;

    this.runManagementRequest(

      this.http.patch(
        `${API_URL}/topics/${encodeURIComponent(name)}/partitions`,
        {
          partitions: next
        }
      ),

      {
        title: 'Particiones actualizadas correctamente',
        topic: name,
        details: [
          `Particiones anteriores: ${previous}`,
          `Particiones nuevas: ${next}`
        ],
        verified: false
      },

      'partitions',

      {
        partitions: next
      }
    );
  }

  // ==========================================
  // ELIMINAR TOPICO DE PRUEBA
  // ==========================================

  deleteManagedTopic(): void {

    if (!this.canDeleteTopic) {
      return;
    }

    const name = this.managementTopicName.trim();

    this.runManagementRequest(

      this.http.delete(
        `${API_URL}/topics/${encodeURIComponent(name)}` +
        `?confirm=${encodeURIComponent(name)}`
      ),

      {
        title: 'Eliminación aceptada por Kafka Admin',
        topic: name,
        details: [
          'Solicitud de eliminación procesada.'
        ],
        verified: false
      },

      'delete',

      {}
    );
  }

  // ==========================================
  // EJECUTAR OPERACIONES ADMINISTRATIVAS
  // ==========================================

  private runManagementRequest(
    request: Observable<unknown>,
    result: ManagementResult,
    operation: ManagementOperation,
    expected: ManagementExpected
  ): void {

    this.managementBusy = true;

    this.clearManagementMessages();
    this.refreshView();

    request
      .pipe(takeUntil(this.destroy$))
      .subscribe({

        next: () => {

          this.managementBusy = false;

          this.managementResult = {
            ...result,
            verified: false,
            details: [
              ...result.details,
              'Solicitud aceptada por Kafka Admin.',
              'Verificando el estado final...'
            ]
          };

          this.managementSuccess = result.title;
          this.managementConfirmation = '';

          this.refreshView();

          this.verifyManagementResult(
            result,
            operation,
            expected
          );
        },

        error: (error: HttpErrorResponse) => {

          this.managementBusy = false;
          this.managementResult = null;

          this.managementSuccess = '';

          this.managementError =
            this.getErrorMessage(error);

          this.refreshView();
        }
      });
  }

  // ==========================================
  // VERIFICAR OPERACION ADMINISTRATIVA
  // ==========================================

  private verifyManagementResult(
    result: ManagementResult,
    operation: ManagementOperation,
    expected: ManagementExpected
  ): void {

    const name = result.topic;

    let verification: Observable<unknown>;

    if (operation === 'config') {

      verification = this.http.get<TopicConfigResponse>(
        `${API_URL}/topics/${encodeURIComponent(name)}/config`
      );

    } else if (operation === 'delete') {

      verification = this.http.get<string[]>(
        `${API_URL}/topics`
      );

    } else {

      verification = this.http.get<KafkaTopicDetails>(
        `${API_URL}/topics/${encodeURIComponent(name)}`
      );
    }

    verification
      .pipe(takeUntil(this.destroy$))
      .subscribe({

        next: response => {

          let verified = false;

          if (operation === 'config') {

            const data = response as TopicConfigResponse;

            const config = data.config ?? {};

            verified =
              config['retention.ms'] ===
                String(expected.retentionMs) &&
              config['cleanup.policy'] ===
                expected.cleanupPolicy;

            if (
              name === this.managementTopicName.trim()
            ) {
              this.managementCurrentConfig = config;
            }

          } else if (operation === 'delete') {

            const topics = response as string[];

            verified =
              Array.isArray(topics) &&
              !topics.includes(name);

            if (verified) {

              this.managementCurrentConfig = null;
              this.managementCurrentPartitions = null;

              if (this.selectedTopic === name) {
                this.closeTopicDetails();
              }
            }

          } else {

            const details = response as KafkaTopicDetails;

            verified =
              details.name === name &&
              details.partitionCount ===
                expected.partitions;

            if (operation === 'create') {

              const replication =
                details.partitions[0]?.replicas.length;

              verified =
                verified &&
                replication === expected.replication;
            }

            if (
              name === this.managementTopicName.trim()
            ) {
              this.managementCurrentPartitions =
                details.partitionCount;
            }

            if (this.selectedTopic === name) {
              this.topicDetails = details;
            }
          }

          if (verified) {

            this.managementResult = {
              ...result,
              verified: true,
              title:
                operation === 'delete'
                  ? 'Tópico eliminado correctamente'
                  : result.title,
              details: [
                ...result.details,
                'Resultado confirmado mediante una nueva consulta.'
              ]
            };

          } else {

            this.managementResult = {
              ...result,
              verified: false,
              title:
                'Operación aceptada; verificación pendiente',
              details: [
                ...result.details,
                'La consulta posterior todavía no confirmó todos los valores.',
                'Comprueba el tópico antes de repetir la operación.'
              ]
            };
          }

          this.managementSuccess =
            this.managementResult.title;

          this.managementBusy = false;

          this.refreshView();
          this.loadTopics();
        },

        error: (error: HttpErrorResponse) => {

          console.warn(
            'Error verificando operación Kafka:',
            error
          );

          this.managementBusy = false;

          this.managementResult = {
            ...result,
            verified: false,
            title:
              'Operación aceptada; verificación pendiente',
            details: [
              ...result.details,
              'Kafka Admin aceptó la operación.',
              'No fue posible comprobar el estado final.',
              'Revisa Kafka antes de repetirla.'
            ]
          };

          this.managementSuccess =
            this.managementResult.title;

          this.refreshView();
        }
      });
  }

  // ==========================================
  // VISTA PREVIA DE EVENTOS KAFKA
  // ==========================================

  get eventTopic(): string {

    return this.eventType.startsWith('BOOKING')
      ? 'campuslab.booking.events'
      : 'campuslab.occupancy.events';
  }

  get eventPreviewJson(): string {

    return JSON.stringify(
      {
        eventType: this.eventType,
        bookingId: this.eventBookingId.trim(),
        resourceId: this.eventResourceId.trim()
      },
      null,
      2
    );
  }

  get canPreviewEvent(): boolean {

    return (
      this.isAdmin &&
      this.eventBookingId.trim().length > 0 &&
      this.eventResourceId.trim().length > 0
    );
  }

  changeEventType(value: string): void {

    if (
      value === 'BOOKING_CREATED' ||
      value === 'BOOKING_STATUS_CHANGED' ||
      value === 'OCCUPANCY_STARTED' ||
      value === 'OCCUPANCY_ENDED'
    ) {

      this.eventType = value as KafkaEventType;

      this.showEventPreview = false;
      this.refreshView();
    }
  }

  changeEventBookingId(value: string): void {

    this.eventBookingId = value;

    this.showEventPreview = false;
    this.refreshView();
  }

  changeEventResourceId(value: string): void {

    this.eventResourceId = value;

    this.showEventPreview = false;
    this.refreshView();
  }

  previewKafkaEvent(): void {

    if (!this.canPreviewEvent) {
      return;
    }

    this.showEventPreview = true;
    this.refreshView();
  }

  // ==========================================
  // MANEJO DE ERRORES HTTP
  // ==========================================

  private getErrorMessage(
    error: HttpErrorResponse
  ): string {

    if (error.status === 401) {

      return 'Sesión no autorizada. Inicia sesión nuevamente.';
    }

    if (error.status === 403) {

      return 'Acceso denegado. Revisa el rol ADMIN.';
    }

    if (error.status === 400) {

      return 'Datos inválidos. Revisa los valores ingresados.';
    }

    if (error.status === 404) {

      return 'No se encontró el recurso solicitado.';
    }

    if (error.status === 409) {

      return 'Conflicto: el tópico ya existe o el cambio no está permitido.';
    }

    if (
      error.status === 502 ||
      error.status === 503 ||
      error.status === 504
    ) {

      return 'El servicio Kafka Admin no está disponible.';
    }

    if (error.status === 0) {

      return 'No fue posible conectar con el servidor.';
    }

    return `Error HTTP ${error.status}: ${error.message}`;
  }
}
