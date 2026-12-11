
import {
  Component,
  OnInit,
  ChangeDetectorRef
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';

import { MsalService } from '@azure/msal-angular';

import { BookingService } from '../../services/booking.service';

import {
  CatalogService,
  CatalogResource
} from '../../services/catalog.service';

import { Booking } from '../../models/booking';
import { protectedResources } from '../../auth-config';

type CampusRole =
  | 'ESTUDIANTE'
  | 'TECNICO'
  | 'ADMIN'
  | 'AUDITOR';

@Component({
  selector: 'app-bookings',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule
  ],
  templateUrl: './bookings.html',
  styleUrl: './bookings.css'
})
export class Bookings implements OnInit {

  // ==========================================
  // 1. DATOS DE RESERVAS Y CATALOGO
  // ==========================================

  bookings: Booking[] = [];

  catalogResources: CatalogResource[] = [];

  catalogLoading = false;
  catalogError = '';

  loading = false;
  saving = false;
  rolesLoaded = false;

  updatingId: number | null = null;

  error = '';
  success = '';
  roleError = '';

  userEmail = '';
  userRoles: CampusRole[] = [];

  // ==========================================
  // 2. BUSQUEDA Y FILTROS
  // ==========================================

  searchTerm = '';
  selectedStatus = 'TODOS';

  readonly statusOptions = [
    {
      value: 'TODOS',
      label: 'Todos los estados'
    },
    {
      value: 'SOLICITADA',
      label: 'Solicitadas'
    },
    {
      value: 'APROBADA',
      label: 'Aprobadas'
    },
    {
      value: 'EN_PREPARACION',
      label: 'En preparaciÃ³n'
    },
    {
      value: 'EN_USO',
      label: 'En uso'
    },
    {
      value: 'DEVUELTA',
      label: 'Devueltas'
    },
    {
      value: 'CANCELADA',
      label: 'Canceladas'
    }
  ];

  // ==========================================
  // 3. FORMULARIO
  // ==========================================

  newBooking: Booking = {
    userEmail: '',
    resourceId: '',
    status: 'SOLICITADA'
  };

  constructor(
    private bookingService: BookingService,
    private catalogService: CatalogService,
    private msalService: MsalService,
    private cdr: ChangeDetectorRef
  ) {}

  // ==========================================
  // 4. INICIALIZAR
  // ==========================================

  ngOnInit(): void {

    this.loadUserRoles();
    this.loadCatalogResources();

  }

  // ==========================================

  // ==========================================
  // PRUEBA TEMPORAL: ANGULAR -> BFF -> RESERVAS
  // ==========================================

  testBffBookings(): void {

    console.log('[BFF TEST] Iniciando consulta autenticada...');

    this.bookingService.getBookingsFromBff()
      .subscribe({

        next: data => {
          console.log('[BFF TEST] EXITO - HTTP 200');
          console.log('[BFF TEST] Cantidad de reservas:', data.length);
        },

        error: err => {
          console.log('[BFF TEST] Codigo HTTP:', err.status);
          console.log(
            '[BFF TEST] Resultado:',
            err.status === 401
              ? 'No autenticado o token rechazado'
              : err.status === 403
                ? 'Acceso denegado; revisar roles'
                : 'Revisar respuesta del servidor'
          );
        }

      });

  }
  // 5. CARGAR RECURSOS DEL CATALOGO
  // ==========================================

  loadCatalogResources(): void {

    if (this.catalogLoading) {
      return;
    }

    this.catalogLoading = true;
    this.catalogError = '';

    this.cdr.markForCheck();

    this.catalogService.getResources()
      .pipe(
        finalize(() => {

          this.catalogLoading = false;
          this.cdr.markForCheck();

        })
      )
      .subscribe({

        next: resources => {

          this.catalogResources = resources
            .filter(resource => resource.active)
            .sort((a, b) =>
              a.name.localeCompare(b.name)
            );

          const current =
            this.newBooking.resourceId?.trim() ?? '';

          const selected =
            this.catalogResources.find(
              resource =>
                String(resource.id) === current
            );

          if (!selected || selected.stock < 1) {

            const firstAvailable =
              this.catalogResources.find(
                resource => resource.stock > 0
              );

            this.newBooking.resourceId =
              firstAvailable
                ? String(firstAvailable.id)
                : '';
          }

          this.cdr.markForCheck();

        },

        error: error => {

          console.error(
            'Error consultando CatÃ¡logo:',
            error
          );

          this.catalogError =
            'No fue posible cargar los recursos del CatÃ¡logo.';

          this.catalogResources = [];
          this.newBooking.resourceId = '';

          this.cdr.markForCheck();

        }
      });
  }

  // ==========================================
  // 6. MOSTRAR NOMBRE DEL RECURSO
  // ==========================================

  getResourceName(resourceId: string): string {

    const resource =
      this.catalogResources.find(
        item =>
          String(item.id) ===
          String(resourceId ?? '')
      );

    return resource?.name ??
      String(resourceId ?? '');
  }

  // ==========================================
  // 7. ROLES MICROSOFT
  // ==========================================

  loadUserRoles(): void {

    this.rolesLoaded = false;
    this.roleError = '';

    const account =
      this.msalService.instance.getActiveAccount() ??
      this.msalService.instance.getAllAccounts()[0];

    if (!account) {

      this.roleError =
        'No hay una sesiÃ³n activa.';

      this.rolesLoaded = true;

      this.cdr.markForCheck();
      return;
    }

    this.userEmail =
      account.username || '';

    this.newBooking.userEmail =
      this.userEmail;

    this.msalService.acquireTokenSilent({

      account,
      scopes: protectedResources.api.scopes

    }).subscribe({

      next: result => {

        const claims =
          this.decodeJwt(result.accessToken);

        const rolesClaim =
          claims['roles'];

        const roles: string[] =
          Array.isArray(rolesClaim)
            ? rolesClaim.map(
                (role: unknown) => String(role)
              )
            : rolesClaim
              ? [String(rolesClaim)]
              : [];

        this.userRoles = [
          ...new Set(
            roles
              .map(role =>
                this.normalizeRole(role)
              )
              .filter(
                (role): role is CampusRole =>
                  role !== null
              )
          )
        ];

        this.rolesLoaded = true;

        if (this.userRoles.length === 0) {

          this.roleError =
            'Tu cuenta no tiene un rol reconocido para CampusLab.';

        } else if (
          this.canManageBookings ||
          this.isStudentOnly
        ) {

          this.loadBookings();

        }

        this.cdr.markForCheck();

      },

      error: err => {

        console.error(
          'Error verificando roles de reservas:',
          err
        );

        this.userRoles = [];
        this.rolesLoaded = true;

        this.roleError =
          'No fue posible verificar los permisos del usuario.';

        this.cdr.markForCheck();

      }
    });
  }

  // ==========================================
  // 8. NORMALIZAR ROLES
  // ==========================================

  private normalizeRole(
    role: string
  ): CampusRole | null {

    const normalized = role
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase();

    switch (normalized) {

      case 'ESTUDIANTE':
        return 'ESTUDIANTE';

      case 'TECNICO':
      case 'OPERADOR':
        return 'TECNICO';

      case 'ADMIN':
      case 'ADMINISTRADOR':
        return 'ADMIN';

      case 'AUDITOR':
        return 'AUDITOR';

      default:
        return null;

    }
  }

  // ==========================================
  // 9. LEER CLAIMS DEL TOKEN
  // ==========================================

  private decodeJwt(
    token: string
  ): Record<string, unknown> {

    try {

      const parts =
        token.split('.');

      if (parts.length !== 3) {
        return {};
      }

      const payload = parts[1]
        .replace(/-/g, '+')
        .replace(/_/g, '/');

      const padded =
        payload +
        '='.repeat(
          (4 - payload.length % 4) % 4
        );

      const bytes = Uint8Array.from(
        atob(padded),
        char => char.charCodeAt(0)
      );

      return JSON.parse(
        new TextDecoder().decode(bytes)
      ) as Record<string, unknown>;

    } catch (err) {

      console.error(
        'Error leyendo claims:',
        err
      );

      return {};

    }
  }

  // ==========================================
  // 10. PERMISOS
  // ==========================================

  hasRole(role: CampusRole): boolean {

    return this.userRoles.includes(role);

  }

  get canManageBookings(): boolean {

    return this.rolesLoaded &&
      (
        this.hasRole('TECNICO') ||
        this.hasRole('ADMIN')
      );
  }

  get canCreateBooking(): boolean {

    return this.rolesLoaded &&
      (
        this.hasRole('ESTUDIANTE') ||
        this.hasRole('TECNICO')
      );
  }

  get isStudentOnly(): boolean {

    return this.hasRole('ESTUDIANTE') &&
      !this.hasRole('TECNICO') &&
      !this.hasRole('ADMIN');
  }

  get primaryRole(): string {

    if (this.hasRole('ADMIN')) {
      return 'Administrador';
    }

    if (this.hasRole('TECNICO')) {
      return 'TÃ©cnico de laboratorio';
    }

    if (this.hasRole('ESTUDIANTE')) {
      return 'Estudiante';
    }

    if (this.hasRole('AUDITOR')) {
      return 'Auditor';
    }

    return 'Sin rol asignado';
  }

  // ==========================================
  // 11. RESERVAS SEGUN EL ROL
  // ==========================================

  get visibleBookings(): Booking[] {

    if (
      !this.rolesLoaded ||
      this.userRoles.length === 0
    ) {
      return [];
    }

    if (this.isStudentOnly) {

      return this.bookings.filter(
        booking =>
          booking.userEmail
            ?.trim()
            .toLowerCase() ===
          this.userEmail
            .trim()
            .toLowerCase()
      );
    }

    if (this.canManageBookings) {

      return this.bookings;

    }

    return [];
  }

  // ==========================================
  // 12. BUSCAR, FILTRAR Y ORDENAR
  // NUEVO: RESERVAS MAS RECIENTES PRIMERO
  // ==========================================

  get filteredBookings(): Booking[] {

    const term = this.searchTerm
      .trim()
      .toLowerCase();

    return this.visibleBookings

      .filter(booking => {

        const matchesSearch =
          !term ||

          String(booking.id ?? '')
            .toLowerCase()
            .includes(term) ||

          String(booking.userEmail ?? '')
            .toLowerCase()
            .includes(term) ||

          String(booking.resourceId ?? '')
            .toLowerCase()
            .includes(term) ||

          this.getResourceName(booking.resourceId)
            .toLowerCase()
            .includes(term);

        const matchesStatus =
          this.selectedStatus === 'TODOS' ||
          booking.status === this.selectedStatus;

        return matchesSearch && matchesStatus;

      })

      // Orden descendente por ID:
      // #12, #11, #10, #9, ... #1
      .sort((a, b) =>
        Number(b.id ?? 0) -
        Number(a.id ?? 0)
      );
  }

  clearFilters(): void {

    this.searchTerm = '';
    this.selectedStatus = 'TODOS';

  }

  get hasActiveFilters(): boolean {

    return (
      this.searchTerm.trim().length > 0 ||
      this.selectedStatus !== 'TODOS'
    );
  }

  // ==========================================
  // 13. INDICADORES
  // ==========================================

  get totalBookings(): number {

    return this.visibleBookings.length;

  }

  get requestedBookings(): number {

    return this.countStatus('SOLICITADA');

  }

  get approvedBookings(): number {

    return this.countStatus('APROBADA');

  }

  get preparingBookings(): number {

    return this.countStatus('EN_PREPARACION');

  }

  get inUseBookings(): number {

    return this.countStatus('EN_USO');

  }

  private countStatus(status: string): number {

    return this.visibleBookings.filter(
      booking =>
        booking.status === status
    ).length;
  }

  // ==========================================
  // 14. CONSULTAR RESERVAS
  // ==========================================

  loadBookings(): void {

    if (
      this.loading ||
      !this.rolesLoaded ||
      (
        !this.canManageBookings &&
        !this.isStudentOnly
      )
    ) {
      return;
    }

    this.loading = true;
    this.error = '';

    this.cdr.markForCheck();

    this.bookingService.getBookings()
      .pipe(
        finalize(() => {

          this.loading = false;
          this.cdr.markForCheck();

        })
      )
      .subscribe({

        next: data => {

          this.bookings = [...data];

          // Ordenar tambien el arreglo principal.
          this.bookings.sort((a, b) =>
            Number(b.id ?? 0) -
            Number(a.id ?? 0)
          );

          this.cdr.markForCheck();

        },

        error: err => {

          console.error(
            'Error listando reservas:',
            err
          );

          this.error =
            'No fue posible cargar las reservas.';

          this.cdr.markForCheck();

        }
      });
  }

  // ==========================================
  // 15. CREAR RESERVA
  // ==========================================

  createBooking(): void {

    if (
      !this.canCreateBooking ||
      this.saving ||
      this.catalogLoading
    ) {
      return;
    }

    const email = this.isStudentOnly
      ? this.userEmail
      : this.newBooking.userEmail.trim();

    const resourceId =
      this.newBooking.resourceId?.trim() ?? '';

    const selectedResource =
      this.catalogResources.find(
        resource =>
          String(resource.id) === resourceId
      );

    if (
      !email ||
      !resourceId ||
      !selectedResource
    ) {

      this.error =
        'Selecciona un recurso vÃ¡lido y completa el correo.';

      this.cdr.markForCheck();
      return;
    }

    if (
      !selectedResource.active ||
      selectedResource.stock < 1
    ) {

      this.error =
        'El recurso seleccionado no tiene stock disponible.';

      this.cdr.markForCheck();
      return;
    }

    this.saving = true;
    this.error = '';
    this.success = '';

    // El backend recibira quantity = 1.
    // El stock se descontara al aprobar.

    const bookingToCreate: Booking & {
      quantity: number
    } = {

      userEmail: email,
      resourceId: String(selectedResource.id),
      quantity: 1,
      status: 'SOLICITADA'

    };

    this.cdr.markForCheck();

    this.bookingService
      .createBooking(bookingToCreate)
      .pipe(
        finalize(() => {

          this.saving = false;
          this.cdr.markForCheck();

        })
      )
      .subscribe({

        next: createdBooking => {

          this.success =
            `Reserva creada correctamente para ${selectedResource.name}.`;

          if (createdBooking?.id != null) {

            this.bookings = [
              ...this.bookings.filter(
                item =>
                  item.id !== createdBooking.id
              ),
              createdBooking
            ];

            // La nueva reserva aparece arriba.
            this.bookings.sort((a, b) =>
              Number(b.id ?? 0) -
              Number(a.id ?? 0)
            );

          } else {

            this.loadBookings();

          }

          this.newBooking = {
            userEmail: this.userEmail,
            resourceId: String(selectedResource.id),
            status: 'SOLICITADA'
          };

          this.loadCatalogResources();

          this.cdr.markForCheck();

        },

        error: err => {

          console.error(
            'Error creando reserva:',
            err
          );

          this.error =
            'No fue posible crear la reserva.';

          this.cdr.markForCheck();

        }
      });
  }

  // ==========================================
  // 16. CAMBIAR ESTADO DE RESERVA
  // ==========================================

  changeStatus(
    booking: Booking,
    newStatus: string
  ): void {

    if (
      !this.canManageBookings ||
      booking.id == null ||
      this.updatingId !== null ||
      !this.getAvailableStatuses(
        booking.status
      ).includes(newStatus)
    ) {
      return;
    }

    const bookingId =
      booking.id;

    // Las reservas antiguas pueden utilizar
    // codigos como LAB-REDES-01.
    // Catalogo requiere IDs numericos.

    if (
      newStatus === 'APROBADA' &&
      !/^[1-9]\d*$/.test(
        String(booking.resourceId ?? '')
      )
    ) {

      this.error =
        'Esta reserva utiliza un cÃ³digo antiguo. ' +
        'Para descontar stock debes crear una ' +
        'nueva reserva con un recurso del CatÃ¡logo.';

      this.cdr.markForCheck();
      return;
    }

    this.updatingId = bookingId;

    this.error = '';
    this.success = '';

    this.cdr.markForCheck();

    this.bookingService
      .updateStatus(bookingId, newStatus)
      .pipe(
        finalize(() => {

          this.updatingId = null;
          this.cdr.markForCheck();

        })
      )
      .subscribe({

        next: updatedBooking => {

          this.bookings = this.bookings.map(
            item =>
              item.id === bookingId
                ? {
                    ...item,
                    ...updatedBooking,
                    status:
                      updatedBooking?.status ??
                      newStatus
                  }
                : item
          );

          this.success =
            `Reserva #${bookingId} actualizada a ` +
            this.formatStatus(newStatus) + '.';

          if (
            [
              'APROBADA',
              'CANCELADA',
              'DEVUELTA'
            ].includes(newStatus)
          ) {

            // Consultar el stock actualizado
            // directamente desde Catalogo.
            this.loadCatalogResources();

          }

          this.cdr.markForCheck();

        },

        error: err => {

          console.error(
            'Error cambiando estado:',
            err
          );

          this.error =
            'No fue posible actualizar la reserva.';

          this.cdr.markForCheck();

        }
      });
  }

  // ==========================================
  // 17. TRANSICIONES PERMITIDAS
  // ==========================================

  getAvailableStatuses(
    status: string
  ): string[] {

    if (!this.canManageBookings) {
      return [];
    }

    switch (status) {

      case 'SOLICITADA':
        return [
          'APROBADA',
          'CANCELADA'
        ];

      case 'APROBADA':
        return [
          'EN_PREPARACION',
          'CANCELADA'
        ];

      case 'EN_PREPARACION':
        return [
          'EN_USO',
          'CANCELADA'
        ];

      case 'EN_USO':
        return [
          'DEVUELTA'
        ];

      default:
        return [];
    }
  }

  // ==========================================
  // 18. FORMATO DE ESTADOS
  // ==========================================

  formatStatus(status: string): string {

    return String(status || '')
      .replace(/_/g, ' ');
  }

  getStatusClass(status: string): string {

    switch (status) {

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

  getActionLabel(status: string): string {

    switch (status) {

      case 'APROBADA':
        return 'Aprobar';

      case 'EN_PREPARACION':
        return 'Preparar';

      case 'EN_USO':
        return 'Iniciar uso';

      case 'DEVUELTA':
        return 'Devolver';

      case 'CANCELADA':
        return 'Cancelar';

      default:
        return this.formatStatus(status);
    }
  }

  // ==========================================
  // 19. IDENTIFICAR FILAS DE LA TABLA
  // ==========================================

  trackBooking(
    index: number,
    booking: Booking
  ): number | string {

    return booking.id ??
      `row-${index}`;
  }
}

