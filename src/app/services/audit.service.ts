
import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';

import {
  Observable,
  map,
  firstValueFrom
} from 'rxjs';

import { MsalService } from '@azure/msal-angular';

import { protectedResources } from '../auth-config';

// ==========================================
// MODELO DE EVENTO DE AUDITORIA
// ==========================================

export interface AuditEvent {
  id: number;
  eventId: string;
  eventType: string;
  bookingId: number;
  status: string;
  timestamp: string;
  receivedAt: string;
}

// ==========================================
// MODELO DE NOTIFICACION SSE
// ==========================================

export interface AuditSseNotification {
  type: string;
  eventId: string;
}

// ==========================================
// SERVICIO DE AUDITORIA
// ==========================================

@Injectable({
  providedIn: 'root'
})
export class AuditService {

  private readonly apiUrl =
    `${protectedResources.api.endpoint}audit`;

  // ==========================================
  // URL SSE LOCAL Y PRODUCCION
  // ==========================================

  // Todas las conexiones pasan por Nginx
  // y desde alli se derivan al BFF.

  private readonly streamUrl =
    `${this.apiUrl}/stream`;

  constructor(
    private http: HttpClient,
    private msalService: MsalService
  ) {}

  // ==========================================
  // CONSULTAR TODOS LOS EVENTOS
  // ==========================================

  getEvents(): Observable<AuditEvent[]> {

    return this.http.get<AuditEvent[]>(
      this.apiUrl
    );
  }

  // ==========================================
  // CONSULTAR EVENTOS DE UNA RESERVA
  // ==========================================

  getEventsByBookingId(
    bookingId: number
  ): Observable<AuditEvent[]> {

    return this.getEvents().pipe(
      map(events =>
        events.filter(
          event => event.bookingId === bookingId
        )
      )
    );
  }

  // ==========================================
  // CONECTAR AL STREAM SSE
  // ==========================================

  connectToStream(): Observable<AuditSseNotification> {

    return new Observable<AuditSseNotification>(
      subscriber => {

        const controller = new AbortController();

        const startStreaming = async (): Promise<void> => {

          try {

            // Obtener la cuenta autenticada.
            const account =
              this.msalService.instance.getActiveAccount() ??
              this.msalService.instance.getAllAccounts()[0];

            if (!account) {

              throw new Error(
                'No existe una sesión Microsoft activa.'
              );
            }

            // Obtener token mediante MSAL.
            const tokenResult = await firstValueFrom(
              this.msalService.acquireTokenSilent({
                scopes: protectedResources.api.scopes,
                account
              })
            );

            if (controller.signal.aborted) {
              return;
            }

            // Abrir conexión SSE autenticada.
            const response = await fetch(
              this.streamUrl,
              {
                method: 'GET',

                headers: {
                  Accept: 'text/event-stream',
                  Authorization:
                    `Bearer ${tokenResult.accessToken}`
                },

                cache: 'no-store',

                signal: controller.signal
              }
            );

            if (!response.ok) {

              throw new Error(
                `Error SSE HTTP ${response.status}`
              );
            }

            if (!response.body) {

              throw new Error(
                'El servidor no entregó un stream SSE.'
              );
            }

            const reader = response.body.getReader();

            const decoder = new TextDecoder();

            let buffer = '';

            // ==================================
            // LEER MENSAJES DEL STREAM
            // ==================================

            while (!controller.signal.aborted) {

              const { done, value } =
                await reader.read();

              if (done) {
                break;
              }

              buffer += decoder.decode(
                value,
                { stream: true }
              );

              // Normalizar finales de línea.
              buffer = buffer.replace(/\r\n/g, '\n');

              // Procesar eventos completos.
              let separatorIndex: number;

              while (
                (separatorIndex = buffer.indexOf('\n\n')) !== -1
              ) {

                const rawEvent =
                  buffer.slice(0, separatorIndex);

                buffer =
                  buffer.slice(separatorIndex + 2);

                this.processSseEvent(
                  rawEvent,
                  subscriber
                );
              }
            }

            if (!controller.signal.aborted) {

              subscriber.error(
                new Error('La conexión SSE finalizó.')
              );
            }

          } catch (error) {

            if (!controller.signal.aborted) {

              console.error(
                'Error en streaming SSE de Auditoría:',
                error
              );

              subscriber.error(error);
            }
          }
        };

        void startStreaming();

        // Cerrar la conexión cuando Angular
        // cancele la suscripción.
        return () => {

          controller.abort();
        };
      }
    );
  }

  // ==========================================
  // PROCESAR MENSAJE SSE
  // ==========================================

  private processSseEvent(
    rawEvent: string,
    subscriber: {
      next: (value: AuditSseNotification) => void
    }
  ): void {

    const lines = rawEvent.split('\n');

    let eventName = '';

    const dataLines: string[] = [];

    for (const line of lines) {

      if (line.startsWith('event:')) {

        eventName = line
          .slice(6)
          .trim();

      } else if (line.startsWith('data:')) {

        dataLines.push(
          line.slice(5).trimStart()
        );
      }
    }

    // El servidor manda un evento "connected"
    // al establecer la conexión.
    // Solo procesamos notificaciones reales.
    if (eventName !== 'audit-updated') {
      return;
    }

    const rawData = dataLines.join('\n');

    if (!rawData) {
      return;
    }

    try {

      const notification =
        JSON.parse(rawData) as AuditSseNotification;

      if (notification.type === 'AUDIT_UPDATED') {

        subscriber.next(notification);
      }

    } catch (error) {

      console.warn(
        'Se recibió un evento SSE no válido:',
        error
      );
    }
  }
}
