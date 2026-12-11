
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

const CATALOG_URL = '/api/catalog/resources';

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

@Injectable({
  providedIn: 'root'
})
export class CatalogService {

  private readonly http = inject(HttpClient);

  // ==========================================
  // 1. LISTAR RECURSOS ACTIVOS
  // GET /api/catalog/resources
  // ==========================================

  getResources(): Observable<CatalogResource[]> {

    return this.http.get<CatalogResource[]>(
      CATALOG_URL
    );
  }

  // ==========================================
  // 2. BUSCAR RECURSO POR ID
  // GET /api/catalog/resources/{id}
  // ==========================================

  getResource(
    id: number
  ): Observable<CatalogResource> {

    return this.http.get<CatalogResource>(
      `${CATALOG_URL}/${id}`
    );
  }

  // ==========================================
  // 3. CREAR RECURSO
  // POST /api/catalog/resources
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
  // PUT /api/catalog/resources/{id}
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
  // DELETE /api/catalog/resources/{id}
  // ==========================================

  deleteResource(
    id: number
  ): Observable<void> {

    return this.http.delete<void>(
      `${CATALOG_URL}/${id}`
    );
  }
}
