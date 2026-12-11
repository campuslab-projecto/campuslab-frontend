
import {
  Component,
  OnInit,
  OnDestroy,
  ChangeDetectorRef,
  NgZone
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import {
  Subscription,
  finalize
} from 'rxjs';

import {
  AuditService,
  AuditEvent
} from '../../services/audit.service';

@Component({
  selector: 'app-audit',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './audit.html',
  styleUrl: './audit.css'
})
export class Audit implements OnInit, OnDestroy {

  // ==========================================
  // 1. DATOS DE AUDITORIA
  // ==========================================

  events: AuditEvent[] = [];

  loading = false;
  eventsLoaded = false;
  errorMessage = '';

  lastUpdated: Date | null = null;

  // ==========================================
  // 2. ACTUALIZACION AUTOMATICA SSE
  // ==========================================

  autoRefreshEnabled = true;

  // Se conserva esta propiedad por
  // compatibilidad con el HTML existente.
  // Ya NO representa consultas cada 2 segundos.
  readonly refreshIntervalMs = 60000;

  // Estado de la conexion.
  sseConnected = false;

  // Suscripcion al stream SSE.
  private streamSubscription: Subscription | null = null;

  // Suscripcion a la consulta de eventos.
  private eventsSubscription: Subscription | null = null;

  // Temporizador de reconexion SSE.
  private reconnectTimer:
    ReturnType<typeof setTimeout> | null = null;

  // Sincronizacion periodica de respaldo.
  private refreshTimer:
    ReturnType<typeof setInterval> | null = null;

  // Consulta de respaldo mientras SSE
  // se encuentra desconectado.
  private fallbackTimer:
    ReturnType<typeof setInterval> | null = null;

  private readonly fallbackIntervalMs = 10000;

  private readonly reconnectBaseMs = 2000;

  private readonly reconnectMaxMs = 30000;

  private reconnectAttempts = 0;

  private destroyed = false;

  private requestInProgress = false;

  // ==========================================
  // 3. BUSQUEDA Y FILTROS
  // ==========================================

  searchTerm = '';

  selectedEventType = 'TODOS';

  selectedStatus = 'TODOS';

  // ==========================================
  // 4. DETALLE DEL EVENTO
  // ==========================================

  selectedEvent: AuditEvent | null = null;

  constructor(
    private auditService: AuditService,
    private cdr: ChangeDetectorRef,
    private ngZone: NgZone
  ) {}

  // ==========================================
  // 5. INICIALIZAR COMPONENTE
  // ==========================================

  ngOnInit(): void {

    this.destroyed = false;

    // Abrir el stream primero para reducir
    // la posibilidad de perder notificaciones.
    this.startAutoRefresh();

    // Cargar el historial inicial.
    this.loadEvents();
  }

  // ==========================================
  // 6. LIMPIAR RECURSOS AL SALIR
  // ==========================================

  ngOnDestroy(): void {

    this.destroyed = true;

    this.stopAutoRefresh();

    this.eventsSubscription?.unsubscribe();

    this.eventsSubscription = null;
  }

  // ==========================================
  // 7. INICIAR ACTUALIZACION AUTOMATICA
  // ==========================================

  private startAutoRefresh(): void {

    if (
      this.destroyed ||
      !this.autoRefreshEnabled
    ) {
      return;
    }

    this.connectSse();

    this.startPeriodicSync();
  }

  // ==========================================
  // 8. CONECTAR AL STREAM SSE
  // ==========================================

  private connectSse(): void {

    if (
      this.destroyed ||
      !this.autoRefreshEnabled ||
      this.streamSubscription
    ) {
      return;
    }

    this.clearReconnectTimer();

    this.streamSubscription =
      this.auditService.connectToStream().subscribe({

        next: notification => {

          this.ngZone.run(() => {

            if (
              this.destroyed ||
              !this.autoRefreshEnabled
            ) {
              return;
            }

            this.sseConnected = true;

            this.reconnectAttempts = 0;

            this.stopFallbackPolling();

            console.log(
              'Auditoria SSE: nuevo evento',
              notification.eventId
            );

            // La notificacion solo avisa
            // que existen datos nuevos.
            // El historial se consulta
            // mediante el endpoint habitual.
            this.loadEvents(true);

            this.cdr.markForCheck();
          });
        },

        error: error => {

          this.ngZone.run(() => {

            if (
              this.destroyed ||
              !this.autoRefreshEnabled
            ) {
              return;
            }

            console.warn(
              'Se interrumpio SSE de Auditoria:',
              error
            );

            this.handleSseDisconnection();
          });
        },

        complete: () => {

          this.ngZone.run(() => {

            if (
              this.destroyed ||
              !this.autoRefreshEnabled
            ) {
              return;
            }

            this.handleSseDisconnection();
          });
        }
      });
  }

  // ==========================================
  // 9. MANEJAR DESCONEXION SSE
  // ==========================================

  private handleSseDisconnection(): void {

    this.sseConnected = false;

    this.streamSubscription?.unsubscribe();

    this.streamSubscription = null;

    // Mientras reconectamos, mantenemos
    // el historial sincronizado.
    this.startFallbackPolling();

    this.scheduleReconnect();

    this.cdr.markForCheck();
  }

  // ==========================================
  // 10. RECONEXION AUTOMATICA
  // ==========================================

  private scheduleReconnect(): void {

    if (
      this.destroyed ||
      !this.autoRefreshEnabled ||
      this.reconnectTimer !== null
    ) {
      return;
    }

    const delay = Math.min(
      this.reconnectBaseMs *
        Math.pow(2, this.reconnectAttempts),
      this.reconnectMaxMs
    );

    this.reconnectAttempts++;

    console.log(
      `Auditoria SSE: reconexion en ${delay} ms`
    );

    this.reconnectTimer = setTimeout(() => {

      this.reconnectTimer = null;

      if (
        this.destroyed ||
        !this.autoRefreshEnabled
      ) {
        return;
      }

      this.connectSse();

    }, delay);
  }

  // ==========================================
  // 11. SINCRONIZACION DE RESPALDO
  // ==========================================

  private startPeriodicSync(): void {

    this.stopPeriodicSync();

    // Una sincronizacion cada 60 segundos
    // incluso si SSE sigue conectado.
    // Permite recuperar una notificacion
    // perdida o una conexion interrumpida
    // sin cierre detectable.
    this.refreshTimer = setInterval(() => {

      if (
        this.autoRefreshEnabled &&
        !this.destroyed
      ) {
        this.loadEvents(true);
      }

    }, this.refreshIntervalMs);
  }

  private stopPeriodicSync(): void {

    if (this.refreshTimer !== null) {

      clearInterval(this.refreshTimer);

      this.refreshTimer = null;
    }
  }

  // ==========================================
  // 12. RESPALDO DURANTE DESCONEXION
  // ==========================================

  private startFallbackPolling(): void {

    if (
      this.fallbackTimer !== null ||
      this.destroyed ||
      !this.autoRefreshEnabled
    ) {
      return;
    }

    // Recuperar cambios pendientes.
    this.loadEvents(true);

    // Mientras SSE este desconectado,
    // consultar cada 10 segundos.
    this.fallbackTimer = setInterval(() => {

      if (
        this.autoRefreshEnabled &&
        !this.destroyed &&
        !this.sseConnected
      ) {
        this.loadEvents(true);
      }

    }, this.fallbackIntervalMs);
  }

  private stopFallbackPolling(): void {

    if (this.fallbackTimer !== null) {

      clearInterval(this.fallbackTimer);

      this.fallbackTimer = null;
    }
  }

  // ==========================================
  // 13. LIMPIAR TEMPORIZADOR RECONEXION
  // ==========================================

  private clearReconnectTimer(): void {

    if (this.reconnectTimer !== null) {

      clearTimeout(this.reconnectTimer);

      this.reconnectTimer = null;
    }
  }

  // ==========================================
  // 14. DETENER ACTUALIZACION AUTOMATICA
  // ==========================================

  private stopAutoRefresh(): void {

    this.clearReconnectTimer();

    this.stopPeriodicSync();

    this.stopFallbackPolling();

    this.streamSubscription?.unsubscribe();

    this.streamSubscription = null;

    this.sseConnected = false;

    this.reconnectAttempts = 0;
  }

  // ==========================================
  // 15. BOTON DE ACTUALIZACION AUTOMATICA
  // ==========================================

  toggleAutoRefresh(): void {

    this.autoRefreshEnabled =
      !this.autoRefreshEnabled;

    if (this.autoRefreshEnabled) {

      this.startAutoRefresh();

      this.loadEvents(true);

    } else {

      this.stopAutoRefresh();
    }

    this.cdr.markForCheck();
  }

  // ==========================================
  // 16. CONSULTAR EVENTOS DEL BACKEND
  // ==========================================

  loadEvents(silent = false): void {

    if (
      this.requestInProgress ||
      this.destroyed
    ) {
      return;
    }

    this.requestInProgress = true;

    // Nunca ocultar la tabla durante
    // las actualizaciones automaticas.
    if (!silent) {

      this.loading = true;

      this.errorMessage = '';

      this.cdr.markForCheck();
    }

    this.eventsSubscription =
      this.auditService.getEvents()
        .pipe(
          finalize(() => {

            this.requestInProgress = false;

            if (!this.destroyed) {

              this.loading = false;

              this.cdr.markForCheck();
            }
          })
        )
        .subscribe({

          next: (data: AuditEvent[]) => {

            if (this.destroyed) {
              return;
            }

            const updatedEvents =
              Array.isArray(data)
                ? data
                : [];

            const eventsChanged =
              JSON.stringify(this.events) !==
              JSON.stringify(updatedEvents);

            this.eventsLoaded = true;

            this.errorMessage = '';

            // No recrear la tabla cuando
            // los eventos son identicos.
            if (!eventsChanged) {

              if (this.lastUpdated === null) {
                this.lastUpdated = new Date();
              }

              this.cdr.markForCheck();

              return;
            }

            const selectedId =
              this.selectedEvent?.eventId;

            const selectedDatabaseId =
              this.selectedEvent?.id;

            this.events = [...updatedEvents];

            this.lastUpdated = new Date();

            // Mantener detalle abierto cuando
            // el evento aun existe.
            if (this.selectedEvent) {

              this.selectedEvent =
                updatedEvents.find(event => {

                  if (
                    selectedId !== null &&
                    selectedId !== undefined &&
                    selectedId !== ''
                  ) {

                    return event.eventId === selectedId;
                  }

                  return event.id === selectedDatabaseId;

                }) ?? null;
            }

            this.cdr.markForCheck();
          },

          error: error => {

            if (this.destroyed) {
              return;
            }

            console.error(
              'Error al consultar Auditoria:',
              error
            );

            // Conservar los eventos previos.
            if (!silent) {

              this.errorMessage =
                'No fue posible cargar los eventos de auditoria. Comprueba la conexion.';

              this.cdr.markForCheck();
            }
          }
        });
  }

  // ==========================================
  // 17. CONTADORES
  // ==========================================

  get totalEvents(): number {

    return this.events.length;
  }

  get createdEvents(): number {

    return this.events.filter(
      event =>
        this.normalizeText(event.eventType) ===
        'BOOKING_CREATED'
    ).length;
  }

  get statusChangedEvents(): number {

    return this.events.filter(
      event =>
        this.normalizeText(event.eventType) ===
        'BOOKING_STATUS_CHANGED'
    ).length;
  }

  get otherEvents(): number {

    return this.totalEvents -
      this.createdEvents -
      this.statusChangedEvents;
  }

  // ==========================================
  // 18. OPCIONES DE FILTROS
  // ==========================================

  get eventTypes(): string[] {

    return [
      ...new Set(
        this.events
          .map(
            event => String(event.eventType ?? '')
          )
          .filter(
            type => type.length > 0
          )
      )
    ].sort();
  }

  get eventStatuses(): string[] {

    return [
      ...new Set(
        this.events
          .map(
            event => String(event.status ?? '')
          )
          .filter(
            status => status.length > 0
          )
      )
    ].sort();
  }

  // ==========================================
  // 19. FILTRAR EVENTOS
  // ==========================================

  get filteredEvents(): AuditEvent[] {

    const search = this.searchTerm
      .trim()
      .toLowerCase();

    return this.events.filter(event => {

      const searchableValues = [
        event.eventId,
        event.eventType,
        event.bookingId,
        event.status,
        event.timestamp,
        event.receivedAt
      ];

      const matchesSearch =
        !search ||
        searchableValues.some(value =>
          String(value ?? '')
            .toLowerCase()
            .includes(search)
        );

      const matchesEventType =
        this.selectedEventType === 'TODOS' ||
        event.eventType ===
          this.selectedEventType;

      const matchesStatus =
        this.selectedStatus === 'TODOS' ||
        event.status ===
          this.selectedStatus;

      return (
        matchesSearch &&
        matchesEventType &&
        matchesStatus
      );
    });
  }

  get hasActiveFilters(): boolean {

    return (
      this.searchTerm.trim().length > 0 ||
      this.selectedEventType !== 'TODOS' ||
      this.selectedStatus !== 'TODOS'
    );
  }

  clearFilters(): void {

    this.searchTerm = '';

    this.selectedEventType = 'TODOS';

    this.selectedStatus = 'TODOS';

    this.cdr.markForCheck();
  }

  // ==========================================
  // 20. SELECCION DE EVENTO
  // ==========================================

  selectEvent(event: AuditEvent): void {

    if (
      this.selectedEvent?.eventId ===
        event.eventId &&
      this.selectedEvent === event
    ) {

      this.selectedEvent = null;

    } else {

      this.selectedEvent = event;
    }

    this.cdr.markForCheck();
  }

  closeEventDetails(): void {

    this.selectedEvent = null;

    this.cdr.markForCheck();
  }

  // ==========================================
  // 21. PRESENTACION
  // ==========================================

  formatEventType(type: string): string {

    switch (this.normalizeText(type)) {

      case 'BOOKING_CREATED':
        return 'Reserva creada';

      case 'BOOKING_STATUS_CHANGED':
        return 'Cambio de estado';

      default:
        return String(type || 'No disponible')
          .replace(/_/g, ' ');
    }
  }

  formatStatus(status: string): string {

    return String(status || 'Sin estado')
      .replace(/_/g, ' ');
  }

  getEventTypeClass(type: string): string {

    switch (this.normalizeText(type)) {

      case 'BOOKING_CREATED':
        return 'event-created';

      case 'BOOKING_STATUS_CHANGED':
        return 'event-changed';

      default:
        return 'event-other';
    }
  }

  getStatusClass(status: string): string {

    switch (this.normalizeText(status)) {

      case 'SOLICITADA':
        return 'status-requested';

      case 'APROBADA':
        return 'status-approved';

      case 'EN_PREPARACION':
        return 'status-preparing';

      case 'EN_USO':
        return 'status-in-use';

      case 'DEVUELTA':
        return 'status-returned';

      case 'CANCELADA':
        return 'status-cancelled';

      default:
        return 'status-default';
    }
  }

  private normalizeText(value: unknown): string {

    return String(value ?? '')
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/[\s-]+/g, '_');
  }

  // ==========================================
  // 22. OPTIMIZACION DE TABLA
  // ==========================================

  trackEvent(
    index: number,
    event: AuditEvent
  ): string {

    return event.eventId
      ? String(event.eventId)
      : String(event.id ?? index);
  }
}
