
import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  OnDestroy,
  OnInit,
  inject
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';

import { MsalService } from '@azure/msal-angular';
import { protectedResources } from '../../auth-config';

import {
  Subject,
  catchError,
  finalize,
  of,
  switchMap,
  takeUntil,
  timer
} from 'rxjs';

import {
  CatalogResource,
  CatalogResourceType,
  CatalogService,
  CreateCatalogResource
} from '../../services/catalog.service';

@Component({
  selector: 'app-catalog',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule
  ],
  templateUrl: './catalog.html',
  styleUrls: ['./catalog.css']
})
export class Catalog implements OnInit, OnDestroy {

  // ==========================================
  // DEPENDENCIAS
  // ==========================================

  private readonly catalogService =
    inject(CatalogService);

  private readonly msal =
    inject(MsalService);

  private readonly cdr =
    inject(ChangeDetectorRef);

  private readonly destroyRef =
    inject(DestroyRef);

  private readonly destroy$ =
    new Subject<void>();

  // ==========================================
  // ESTADO DEL CATALOGO
  // ==========================================

  resources: CatalogResource[] = [];

  loading = true;
  refreshing = false;
  saving = false;

  deletingId: number | null = null;

  error = '';
  successMessage = '';

  lastUpdated: Date | null = null;

  isAdmin = false;

  form: CreateCatalogResource = {
    name: '',
    type: 'LABORATORIO',
    stock: 1
  };

  readonly resourceTypes: CatalogResourceType[] = [
    'LABORATORIO',
    'EQUIPO',
    'INSUMO'
  ];

  // ==========================================
  // CICLO DE VIDA
  // ==========================================

  ngOnInit(): void {
    this.checkAdminRole();
    this.startAutoRefresh();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  private updateView(): void {
    if (!this.destroyRef.destroyed) {
      this.cdr.detectChanges();
    }
  }

  // ==========================================
  // VALIDAR ROL ADMINISTRADOR
  // ==========================================

  private checkAdminRole(): void {

    const account =
      this.msal.instance.getActiveAccount() ??
      this.msal.instance.getAllAccounts()[0];

    if (!account) {
      this.isAdmin = false;
      this.updateView();
      return;
    }

    this.msal.acquireTokenSilent({
      account,
      scopes: protectedResources.api.scopes
    })
    .pipe(
      takeUntil(this.destroy$)
    )
    .subscribe({

      next: result => {

        const claims =
          this.decodeJwtPayload(result.accessToken);

        const rolesClaim = claims['roles'];

        const tokenRoles: string[] =
          Array.isArray(rolesClaim)
            ? rolesClaim.map(
                (role: unknown) => String(role)
              )
            : rolesClaim
              ? [String(rolesClaim)]
              : [];

        this.isAdmin = tokenRoles.some(
          role =>
            this.normalizeRole(role) === 'ADMIN'
        );

        this.updateView();
      },

      error: error => {

        console.error(
          'Error verificando rol ADMIN:',
          error
        );

        this.isAdmin = false;
        this.updateView();
      }
    });
  }

  // ==========================================
  // NORMALIZAR ROLES
  // ==========================================

  private normalizeRole(role: string): string {

    const normalized = role
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase();

    if (
      normalized === 'ADMIN' ||
      normalized === 'ADMINISTRADOR'
    ) {
      return 'ADMIN';
    }

    if (
      normalized === 'TECNICO' ||
      normalized === 'OPERADOR'
    ) {
      return 'TECNICO';
    }

    return normalized;
  }

  // ==========================================
  // DECODIFICAR ACCESS TOKEN
  // ==========================================

  private decodeJwtPayload(
    token: string
  ): Record<string, unknown> {

    try {

      const parts = token.split('.');

      if (parts.length !== 3) {
        return {};
      }

      const payload = parts[1]
        .replace(/-/g, '+')
        .replace(/_/g, '/');

      const paddedPayload =
        payload + '='.repeat(
          (4 - payload.length % 4) % 4
        );

      const binary = atob(paddedPayload);

      const bytes = Uint8Array.from(
        binary,
        character => character.charCodeAt(0)
      );

      const json =
        new TextDecoder().decode(bytes);

      const parsed: unknown = JSON.parse(json);

      if (
        typeof parsed === 'object' &&
        parsed !== null &&
        !Array.isArray(parsed)
      ) {
        return parsed as Record<string, unknown>;
      }

      return {};

    } catch (error) {

      console.error(
        'Error leyendo roles del token:',
        error
      );

      return {};
    }
  }

  // ==========================================
  // ACTUALIZACION AUTOMATICA CADA 5 SEGUNDOS
  // ==========================================

  private startAutoRefresh(): void {

    timer(0, 5000)
      .pipe(

        takeUntil(this.destroy$),

        switchMap(() =>
          this.catalogService.getResources().pipe(

            catchError(error => {

              this.error =
                this.getErrorMessage(error);

              this.loading = false;
              this.refreshing = false;

              this.updateView();

              return of(null);
            })
          )
        )
      )
      .subscribe(resources => {

        if (resources === null) {
          return;
        }

        this.resources =
          Array.isArray(resources)
            ? resources
            : [];

        this.loading = false;
        this.refreshing = false;
        this.error = '';

        this.lastUpdated = new Date();

        this.updateView();
      });
  }

  // ==========================================
  // ACTUALIZAR MANUALMENTE
  // ==========================================

  refresh(): void {

    if (this.refreshing) {
      return;
    }

    this.refreshing = true;
    this.updateView();

    this.catalogService.getResources()
      .pipe(

        takeUntil(this.destroy$),

        finalize(() => {

          this.refreshing = false;
          this.updateView();
        })
      )
      .subscribe({

        next: resources => {

          this.resources =
            Array.isArray(resources)
              ? resources
              : [];

          this.loading = false;
          this.error = '';

          this.lastUpdated = new Date();

          this.updateView();
        },

        error: error => {

          this.loading = false;

          this.error =
            this.getErrorMessage(error);

          this.updateView();
        }
      });
  }

  // ==========================================
  // REGISTRAR RECURSO
  // ==========================================

  createResource(): void {

    if (!this.isAdmin || this.saving) {
      return;
    }

    this.error = '';
    this.successMessage = '';

    const name = this.form.name.trim();
    const stock = Number(this.form.stock);

    if (!name) {

      this.error =
        'Debes ingresar un nombre.';

      this.updateView();
      return;
    }

    if (
      !Number.isInteger(stock) ||
      stock < 0
    ) {

      this.error =
        'El stock debe ser un entero mayor o igual a cero.';

      this.updateView();
      return;
    }

    if (!this.resourceTypes.includes(this.form.type)) {

      this.error =
        'Selecciona un tipo de recurso válido.';

      this.updateView();
      return;
    }

    this.saving = true;
    this.updateView();

    this.catalogService.createResource({
      name,
      type: this.form.type,
      stock
    })
    .pipe(

      takeUntil(this.destroy$),

      finalize(() => {
        this.saving = false;
        this.updateView();
      })
    )
    .subscribe({

      next: created => {

        this.successMessage =
          `Recurso "${created.name}" registrado correctamente.`;

        this.form = {
          name: '',
          type: 'LABORATORIO',
          stock: 1
        };

        this.updateView();

        this.refresh();
      },

      error: error => {

        this.error =
          this.getErrorMessage(error);

        this.updateView();
      }
    });
  }

  // ==========================================
  // DESACTIVAR RECURSO
  // ==========================================

  deleteResource(resource: CatalogResource): void {

    if (
      !this.isAdmin ||
      this.deletingId !== null ||
      this.saving
    ) {
      return;
    }

    const confirmed = window.confirm(
      `¿Deseas desactivar "${resource.name}"?\n\n` +
      'Dejará de aparecer en el catálogo activo.\n\n' +
      'Verifica antes si tiene reservas asociadas.'
    );

    if (!confirmed) {
      return;
    }

    this.deletingId = resource.id;
    this.error = '';
    this.successMessage = '';

    this.updateView();

    this.catalogService.deleteResource(resource.id)
      .pipe(

        takeUntil(this.destroy$),

        finalize(() => {

          this.deletingId = null;
          this.updateView();
        })
      )
      .subscribe({

        next: () => {

          this.resources = this.resources.filter(
            item => item.id !== resource.id
          );

          this.successMessage =
            `Recurso "${resource.name}" desactivado correctamente.`;

          this.lastUpdated = new Date();

          this.updateView();

          // Confirmamos la información con el backend.
          this.refresh();
        },

        error: error => {

          this.error =
            this.getErrorMessage(error);

          this.updateView();
        }
      });
  }

  // ==========================================
  // INDICADORES REALES
  // ==========================================

  get totalResources(): number {
    return this.resources.length;
  }

  get availableResources(): number {

    return this.resources.filter(
      resource => resource.stock > 0
    ).length;
  }

  get unavailableResources(): number {

    return this.resources.filter(
      resource => resource.stock === 0
    ).length;
  }

  get totalAvailableStock(): number {

    return this.resources.reduce(
      (total, resource) => total + resource.stock,
      0
    );
  }

  // ==========================================
  // OPTIMIZACION DEL LISTADO
  // ==========================================

  trackResource(
    _index: number,
    resource: CatalogResource
  ): number {
    return resource.id;
  }

  // ==========================================
  // MANEJO DE ERRORES
  // ==========================================

  private getErrorMessage(error: unknown): string {

    if (error instanceof HttpErrorResponse) {

      if (
        error.status === 0 ||
        error.status === 502 ||
        error.status === 504
      ) {
        return 'No fue posible conectar con el servicio de Catálogo.';
      }

      if (error.status === 401) {
        return 'Debes iniciar sesión nuevamente.';
      }

      if (error.status === 403) {
        return 'No tienes permisos para realizar esta operación.';
      }

      if (error.status === 404) {
        return 'No se encontró el endpoint de Catálogo.';
      }

      const backendError =
        typeof error.error === 'string'
          ? error.error
          : error.error?.message;

      if (backendError) {
        return String(backendError);
      }

      return `Error HTTP ${error.status} al consultar Catálogo.`;
    }

    if (error instanceof Error) {
      return error.message;
    }

    return 'Ocurrió un error inesperado en Catálogo.';
  }
}
