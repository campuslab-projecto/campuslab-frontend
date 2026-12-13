
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { protectedResources } from '../auth-config';

// ==========================================
// URL CENTRALIZADA DEL CATALOGO
// ==========================================

const CATALOG_URL =
  `${protectedResources.api.endpoint}catalog/resources`;

// ==========================================
// MODELO REAL DE CATALOGO
// ==========================================

export interface CatalogResource {
  id: number;
  name: string;
  type: string;
  stock: number;
  active: boolean;
}

// ==========================================
// TIPOS DE RECURSOS
// ==========================================

export type CatalogResourceType =
  | 'LABORATORIO'
  | 'EQUIPO'
  | 'INSUMO';

// ==========================================
// DATOS PARA CREAR RECURSOS
// ==========================================

export interface CreateCatalogResource {
  name: string;
  type: CatalogResourceType;
  stock: number;
}

// ==========================================
// DATOS PARA ACTUALIZAR RECURSOS
// ==========================================

export interface UpdateCatalogResource {
  name: string;
  type: CatalogResourceType;
  stock: number;
}

// ==========================================
// SERVICIO DE CATALOGO
// ==========================================

@Injectable({
  providedIn: 'root'
})
export class CatalogService {

  private readonly http = inject(HttpClient);

  // ==========================================
  // 1. LISTAR RECURSOS
  // ==========================================

  getResources(): Observable<CatalogResource[]> {
    return this.http.get<CatalogResource[]>(
      CATALOG_URL
    );
  }

  // ==========================================
  // 2. BUSCAR RECURSO POR ID
  // ==========================================

  getResource(id: number): Observable<CatalogResource> {
    return this.http.get<CatalogResource>(
      `${CATALOG_URL}/${id}`
    );
  }

  // ==========================================
  // 3. CREAR RECURSO
  // ==========================================

  createResource(
    data: CreateCatalogResource
  ): Observable<CatalogResource> {

    return this.http.post<CatalogResource>(
      CATALOG_URL,
      {
        name: data.name.trim(),
        type: data.type,
        stock: data.stock
      }
    );
  }

  // ==========================================
  // 4. ACTUALIZAR RECURSO
  // ==========================================

  updateResource(
    id: number,
    data: UpdateCatalogResource
  ): Observable<CatalogResource> {

    return this.http.put<CatalogResource>(
      `${CATALOG_URL}/${id}`,
      {
        name: data.name.trim(),
        type: data.type,
        stock: data.stock
      }
    );
  }

  // ==========================================
  // 5. DESACTIVAR RECURSO
  // ==========================================

  deleteResource(id: number): Observable<void> {
    return this.http.delete<void>(
      `${CATALOG_URL}/${id}`
    );
  }
}
