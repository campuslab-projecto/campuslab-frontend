
import {
  Component,
  OnInit,
  ChangeDetectorRef
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';

import {
  forkJoin,
  finalize
} from 'rxjs';

import {
  ReportService,
  ReportKpis,
  TopResource
} from '../../services/report.service';

@Component({
  selector: 'app-reports',
  standalone: true,
  imports: [
    CommonModule
  ],
  templateUrl: './reports.html',
  styleUrls: ['./reports.css']
})
export class Reports implements OnInit {

  // ==========================================
  // ESTADO DE REPORTERIA
  // ==========================================

  loading = false;
  loaded = false;

  error = '';

  kpis: ReportKpis | null = null;

  topResources: TopResource[] = [];

  lastUpdated: Date | null = null;

  constructor(
    private reportService: ReportService,
    private cdr: ChangeDetectorRef
  ) {}

  // ==========================================
  // CARGA INICIAL
  // ==========================================

  ngOnInit(): void {
    this.loadReports();
  }

  // ==========================================
  // CONSULTAR DATOS REALES
  // ==========================================

  loadReports(): void {

    if (this.loading) {
      return;
    }

    this.loading = true;
    this.loaded = false;
    this.error = '';

    this.cdr.markForCheck();

    // Se consultan los mismos dos endpoints
    // existentes de ReportService.
    //
    // No se generan métricas ficticias.

    forkJoin({
      kpis: this.reportService.getKpis(),
      resources: this.reportService.getTopResources()
    })
    .pipe(

      finalize(() => {
        this.loading = false;
        this.cdr.markForCheck();
      })

    )
    .subscribe({

      next: result => {

        this.kpis = result.kpis;

        this.topResources =
          Array.isArray(result.resources)
            ? result.resources
            : [];

        this.loaded = true;

        this.lastUpdated = new Date();

        this.cdr.markForCheck();
      },

      error: err => {

        console.error(
          'Error consultando Reportería:',
          err
        );

        this.kpis = null;
        this.topResources = [];

        this.loaded = false;

        this.error = this.getRequestError(err);

        this.cdr.markForCheck();
      }
    });
  }

  // ==========================================
  // IDENTIFICADOR DE RECURSOS
  // ==========================================

  trackResource(
    _index: number,
    resource: TopResource
  ): string {

    return resource.resourceId;
  }

  // ==========================================
  // MANEJO DE ERRORES
  // ==========================================

  private getRequestError(error: unknown): string {

    if (error instanceof HttpErrorResponse) {

      if (error.status === 401) {
        return 'La sesión no fue autorizada. Inicia sesión nuevamente.';
      }

      if (error.status === 403) {
        return 'No tienes permisos para consultar Reportería.';
      }

      if (error.status === 404) {
        return 'No se encontró el endpoint de Reportería en el BFF.';
      }

      if (error.status === 0) {
        return 'No fue posible conectar con el servicio de Reportería.';
      }

      if (
        error.status === 502 ||
        error.status === 503 ||
        error.status === 504
      ) {
        return 'El servicio de Reportería no está disponible actualmente.';
      }

      return `No se pudieron cargar los indicadores (HTTP ${error.status}).`;
    }

    return 'No se pudieron cargar los indicadores de Reportería.';
  }
}
