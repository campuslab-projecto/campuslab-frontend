
import { CommonModule } from '@angular/common';

import {
  ChangeDetectorRef,
  Component,
  OnDestroy,
  inject
} from '@angular/core';

import { MsalService } from '@azure/msal-angular';

import { firstValueFrom } from 'rxjs';

import { protectedResources } from '../../auth-config';

// ==========================================
// ENDPOINT SSE DEL BACKEND
// ==========================================

// Todas las conexiones pasan por Nginx
// y desde alli se derivan al BFF.

const STREAM_URL =
  `${protectedResources.api.endpoint}kafka/stream`;

// ==========================================
// MODELO DE EVENTO KAFKA
// ==========================================

interface KafkaLiveEvent {
  id: number;
  topic: string;
  partition: number;
  offset: number;
  key: string | null;
  receivedAt: string;
  eventType: string;
  bookingId: string;
  resourceId: string;
  bookingStatus: string;
  payload: string;
}

// ==========================================
// COMPONENTE
// ==========================================

@Component({
  selector: 'app-kafka-live-stream',
  standalone: true,
  imports: [CommonModule],
  template: `

    <section class="stream-panel">

      <!-- ENCABEZADO -->

      <div class="stream-header">

        <div>

          <span class="stream-eyebrow">
            CLOUD NATIVE / REAL-TIME EVENTS
          </span>

          <h3>Eventos Kafka en vivo</h3>

          <p>
            Monitor de eventos reales de reservas
            y ocupación mediante Server-Sent Events.
          </p>

        </div>

        <div
          class="stream-status"
          [class.online]="connected"
          [class.connecting]="connecting">

          <span class="status-dot"></span>

          {{
            connected
              ? 'CONECTADO'
              : connecting
                ? 'CONECTANDO'
                : 'DESCONECTADO'
          }}

        </div>

      </div>

      <!-- CONTROLES -->

      <div class="stream-actions">

        <button
          type="button"
          class="stream-button primary"
          [disabled]="connecting || connected"
          (click)="connect()">

          {{
            connecting
              ? 'Conectando...'
              : '▶ Conectar Streaming'
          }}

        </button>

        <button
          type="button"
          class="stream-button secondary"
          [disabled]="!connected && !connecting"
          (click)="disconnect()">

          ■ Desconectar

        </button>

        <button
          type="button"
          class="stream-button secondary"
          [disabled]="events.length === 0"
          (click)="clearEvents()">

          Limpiar pantalla

        </button>

      </div>

      <!-- RESUMEN -->

      <div class="stream-stats">

        <div class="stream-stat">

          <span>Eventos recibidos</span>

          <strong>
            {{ totalReceived | number }}
          </strong>

        </div>

        <div class="stream-stat">

          <span>Eventos en pantalla</span>

          <strong>
            {{ events.length }}
          </strong>

        </div>

        <div class="stream-stat">

          <span>Último evento</span>

          <strong class="last-event">

            {{
              lastEventAt
                ? (lastEventAt | date:'HH:mm:ss')
                : '—'
            }}

          </strong>

        </div>

      </div>

      <!-- INFORMACION -->

      <p class="stream-note">

        Los eventos se reciben desde el microservicio
        Kafka Admin mediante una conexión SSE autenticada.

        Se muestran los últimos 100 eventos recibidos
        durante esta sesión.

      </p>

      <!-- ERROR -->

      <div
        class="stream-error"
        *ngIf="error"
        role="alert">

        {{ error }}

      </div>

      <!-- ESTADO VACIO -->

      <div
        class="stream-empty"
        *ngIf="events.length === 0">

        <strong>
          Todavía no hay eventos en pantalla
        </strong>

        <p *ngIf="!connected">

          Presiona Conectar Streaming para iniciar
          la recepción de eventos Kafka.

        </p>

        <p *ngIf="connected">

          El monitor está conectado.

          Crea o actualiza una reserva en CampusLab
          para generar un evento real.

        </p>

      </div>

      <!-- EVENTOS -->

      <div
        class="stream-list"
        *ngIf="events.length > 0">

        <article
          class="stream-event"
          *ngFor="let event of events; trackBy: trackEvent">

          <div class="event-heading">

            <div>

              <strong class="event-type">

                {{ event.eventType }}

              </strong>

              <div class="event-topic">

                {{ event.topic }}

              </div>

            </div>

            <span class="event-time">

              {{
                event.receivedAt
                  | date:'dd/MM/yyyy HH:mm:ss'
              }}

            </span>

          </div>

          <div class="event-details">

            <span>
              <b>Partición:</b>
              {{ event.partition }}
            </span>

            <span>
              <b>Offset:</b>
              {{ event.offset }}
            </span>

            <span *ngIf="event.bookingId">
              <b>Reserva:</b>
              {{ event.bookingId }}
            </span>

            <span *ngIf="event.resourceId">
              <b>Recurso:</b>
              {{ event.resourceId }}
            </span>

            <span *ngIf="event.bookingStatus">
              <b>Estado:</b>
              {{ event.bookingStatus }}
            </span>

          </div>

          <details class="event-payload">

            <summary>
              Ver contenido JSON
            </summary>

            <pre>{{ event.payload }}</pre>

          </details>

        </article>

      </div>

    </section>

  `,
  styles: [`

    :host {
      display: block;
      width: 100%;
      min-width: 0;
    }

    .stream-panel {
      padding: 24px;
      border: 1px solid #dbeafe;
      border-radius: 19px;
      background: white;
      color: #173154;
      box-sizing: border-box;
    }

    .stream-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      flex-wrap: wrap;
      gap: 16px;
      margin-bottom: 22px;
    }

    .stream-eyebrow {
      display: block;
      margin-bottom: 8px;
      color: #2563eb;
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 1px;
    }

    .stream-header h3 {
      margin: 0;
      color: #102e55;
      font-size: 20px;
    }

    .stream-header p {
      margin: 9px 0 0;
      color: #64748b;
      font-size: 12px;
      line-height: 1.6;
    }

    .stream-status {
      display: flex;
      align-items: center;
      gap: 7px;
      padding: 9px 12px;
      border-radius: 20px;
      background: #f1f5f9;
      color: #64748b;
      font-size: 11px;
      font-weight: 800;
    }

    .stream-status.online {
      background: #dcfce7;
      color: #166534;
    }

    .stream-status.connecting {
      background: #dbeafe;
      color: #1d4ed8;
    }

    .status-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: currentColor;
    }

    .stream-actions {
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
      margin-bottom: 20px;
    }

    .stream-button {
      padding: 11px 15px;
      border-radius: 10px;
      font-size: 12px;
      font-weight: 800;
      cursor: pointer;
    }

    .stream-button.primary {
      border: 1px solid #2563eb;
      background: #2563eb;
      color: white;
    }

    .stream-button.secondary {
      border: 1px solid #dbeafe;
      background: #eff6ff;
      color: #1d4ed8;
    }

    .stream-button:disabled {
      opacity: .5;
      cursor: not-allowed;
    }

    .stream-stats {
      display: grid;
      grid-template-columns:
        repeat(3, minmax(0, 1fr));
      gap: 12px;
      margin-bottom: 16px;
    }

    .stream-stat {
      display: flex;
      flex-direction: column;
      gap: 9px;
      padding: 16px;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      background: #f8fafc;
    }

    .stream-stat span {
      font-size: 11px;
      color: #64748b;
    }

    .stream-stat strong {
      font-size: 25px;
      color: #173a68;
    }

    .stream-stat strong.last-event {
      font-size: 18px;
    }

    .stream-note {
      font-size: 11px;
      line-height: 1.6;
      color: #64748b;
      margin-bottom: 16px;
    }

    .stream-error {
      padding: 13px 15px;
      margin-bottom: 16px;
      border: 1px solid #fecaca;
      border-radius: 10px;
      background: #fef2f2;
      color: #b91c1c;
      font-size: 12px;
    }

    .stream-empty {
      padding: 30px 15px;
      text-align: center;
      border: 1px dashed #cbd5e1;
      border-radius: 12px;
      color: #64748b;
    }

    .stream-empty strong {
      color: #173154;
      font-size: 14px;
    }

    .stream-empty p {
      font-size: 12px;
      line-height: 1.6;
    }

    .stream-list {
      display: flex;
      flex-direction: column;
      gap: 12px;
      max-height: 600px;
      overflow-y: auto;
    }

    .stream-event {
      padding: 17px;
      border: 1px solid #e2e8f0;
      border-left: 4px solid #2563eb;
      border-radius: 12px;
      background: #fbfdff;
    }

    .event-heading {
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 12px;
      margin-bottom: 12px;
    }

    .event-type {
      color: #1d4ed8;
      font-size: 13px;
      overflow-wrap: anywhere;
    }

    .event-topic {
      margin-top: 5px;
      font-size: 11px;
      color: #64748b;
      overflow-wrap: anywhere;
    }

    .event-time {
      font-size: 11px;
      color: #64748b;
    }

    .event-details {
      display: flex;
      flex-wrap: wrap;
      gap: 10px 17px;
      color: #475569;
      font-size: 11px;
    }

    .event-payload {
      margin-top: 15px;
    }

    .event-payload summary {
      cursor: pointer;
      font-size: 12px;
      font-weight: 700;
      color: #2563eb;
    }

    .event-payload pre {
      padding: 14px;
      background: #13243e;
      color: #bfdbfe;
      border-radius: 9px;
      font-size: 11px;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      overflow-x: auto;
    }

    @media (max-width: 700px) {

      .stream-panel {
        padding: 17px;
      }

      .stream-stats {
        grid-template-columns: 1fr;
      }

      .stream-button {
        width: 100%;
      }

    }

  `]
})
export class KafkaLiveStreamComponent implements OnDestroy {

  private readonly msal = inject(MsalService);
  private readonly cdr = inject(ChangeDetectorRef);

  private abortController: AbortController | null = null;

  private destroyed = false;

  private connectionId = 0;
  private nextEventId = 0;

  connected = false;
  connecting = false;

  error = '';

  events: KafkaLiveEvent[] = [];

  totalReceived = 0;

  lastEventAt: Date | null = null;

  // ==========================================
  // ACTUALIZAR INTERFAZ
  // ==========================================

  private updateView(): void {

    if (!this.destroyed) {
      this.cdr.detectChanges();
    }
  }

  // ==========================================
  // CONECTAR SSE AUTENTICADO
  // ==========================================

  async connect(): Promise<void> {

    if (this.connected || this.connecting) {
      return;
    }

    const currentConnection = ++this.connectionId;

    const controller = new AbortController();

    this.abortController = controller;

    this.connecting = true;
    this.connected = false;
    this.error = '';

    this.updateView();

    try {

      // Obtener la cuenta Microsoft activa.
      const account =
        this.msal.instance.getActiveAccount() ??
        this.msal.instance.getAllAccounts()[0];

      if (!account) {
        throw new Error(
          'No existe una sesión Microsoft activa.'
        );
      }

      // Obtener un access token de CampusLab API.
      const tokenResult = await firstValueFrom(
        this.msal.acquireTokenSilent({
          account,
          scopes: protectedResources.api.scopes
        })
      );

      if (
        controller.signal.aborted ||
        this.destroyed ||
        currentConnection !== this.connectionId
      ) {
        return;
      }

      // Abrir conexión SSE enviando Authorization.
      // No se coloca el token en la URL.
      const response = await fetch(STREAM_URL, {

        method: 'GET',

        headers: {
          Authorization:
            `Bearer ${tokenResult.accessToken}`,

          Accept: 'text/event-stream'
        },

        cache: 'no-store',

        signal: controller.signal
      });

      if (!response.ok) {

        throw new Error(
          `No se pudo conectar al Streaming. HTTP ${response.status}`
        );
      }

      if (!response.body) {

        throw new Error(
          'El servidor no entregó un flujo SSE.'
        );
      }

      const contentType =
        response.headers.get('content-type') ?? '';

      if (!contentType.includes('text/event-stream')) {

        throw new Error(
          'La respuesta del servidor no es un flujo SSE.'
        );
      }

      // Leer los mensajes que va enviando Spring.
      await this.readStream(
        response.body,
        currentConnection,
        controller.signal
      );

      if (
        !controller.signal.aborted &&
        currentConnection === this.connectionId
      ) {

        this.error =
          'La conexión SSE terminó. Puedes volver a conectarte.';
      }

    } catch (error: unknown) {

      if (
        !controller.signal.aborted &&
        !this.destroyed &&
        currentConnection === this.connectionId
      ) {

        this.error =
          error instanceof Error
            ? error.message
            : 'Error inesperado en el Streaming.';

      }

    } finally {

      if (currentConnection === this.connectionId) {

        this.connected = false;
        this.connecting = false;

        if (this.abortController === controller) {
          this.abortController = null;
        }

        this.updateView();
      }
    }
  }

  // ==========================================
  // LEER FLUJO SSE
  // ==========================================

  private async readStream(
    stream: ReadableStream<Uint8Array>,
    connection: number,
    signal: AbortSignal
  ): Promise<void> {

    const reader = stream.getReader();

    const decoder = new TextDecoder();

    let buffer = '';

    let eventName = 'message';
    let dataLines: string[] = [];

    const processLine = (line: string): void => {

      // Línea vacía = fin de un evento SSE.
      if (line === '') {

        if (dataLines.length > 0) {

          this.handleSseEvent(
            eventName,
            dataLines.join('\n'),
            connection
          );
        }

        eventName = 'message';
        dataLines = [];

        return;
      }

      // Comentarios SSE.
      if (line.startsWith(':')) {
        return;
      }

      const separator = line.indexOf(':');

      const field =
        separator >= 0
          ? line.slice(0, separator)
          : line;

      let value =
        separator >= 0
          ? line.slice(separator + 1)
          : '';

      if (value.startsWith(' ')) {
        value = value.slice(1);
      }

      if (field === 'event') {
        eventName = value;
      }

      if (field === 'data') {
        dataLines.push(value);
      }
    };

    try {

      while (!signal.aborted) {

        const result = await reader.read();

        if (result.done) {
          break;
        }

        if (connection !== this.connectionId) {
          break;
        }

        buffer += decoder.decode(
          result.value,
          { stream: true }
        );

        // Procesar líneas completas.
        let newlineIndex = buffer.indexOf('\n');

        while (newlineIndex !== -1) {

          let line = buffer.slice(0, newlineIndex);

          buffer = buffer.slice(newlineIndex + 1);

          if (line.endsWith('\r')) {
            line = line.slice(0, -1);
          }

          processLine(line);

          newlineIndex = buffer.indexOf('\n');
        }

        // Evitar crecimiento ilimitado ante datos
        // malformados sin saltos de línea.
        if (buffer.length > 1024 * 1024) {

          throw new Error(
            'El servidor envió un evento demasiado grande.'
          );
        }
      }

    } finally {

      reader.releaseLock();
    }
  }

  // ==========================================
  // INTERPRETAR EVENTO SSE
  // ==========================================

  private handleSseEvent(
    eventName: string,
    data: string,
    connection: number
  ): void {

    if (
      this.destroyed ||
      connection !== this.connectionId
    ) {
      return;
    }

    if (eventName === 'connected') {

      this.connected = true;
      this.connecting = false;

      this.error = '';

      this.updateView();

      return;
    }

    if (eventName === 'heartbeat') {

      // Señal de mantenimiento.
      // No se agrega al historial.
      return;
    }

    if (eventName !== 'kafka-event') {
      return;
    }

    try {

      const message = JSON.parse(data);

      if (
        typeof message !== 'object' ||
        message === null ||
        Array.isArray(message)
      ) {
        return;
      }

      // El backend entrega payload como cadena JSON.
      const payloadText =
        typeof message.payload === 'string'
          ? message.payload
          : JSON.stringify(message.payload ?? null);

      let payload: Record<string, unknown> = {};

      try {

        const parsed: unknown = JSON.parse(payloadText);

        if (
          typeof parsed === 'object' &&
          parsed !== null &&
          !Array.isArray(parsed)
        ) {
          payload = parsed as Record<string, unknown>;
        }

      } catch {

        // El payload podría no ser JSON.
        // Conservamos su contenido original.
      }

      const event: KafkaLiveEvent = {

        id: ++this.nextEventId,

        topic: String(message.topic ?? ''),

        partition: Number(message.partition ?? 0),

        offset: Number(message.offset ?? 0),

        key: message.key === null ||
          message.key === undefined
            ? null
            : String(message.key),

        receivedAt: String(
          message.receivedAt ??
          new Date().toISOString()
        ),

        eventType: String(
          payload['eventType'] ?? 'EVENTO_KAFKA'
        ),

        bookingId:
          payload['bookingId'] === null ||
          payload['bookingId'] === undefined
            ? ''
            : String(payload['bookingId']),

        resourceId:
          payload['resourceId'] === null ||
          payload['resourceId'] === undefined
            ? ''
            : String(payload['resourceId']),

        bookingStatus: String(
          payload['status'] ?? ''
        ),

        payload: payloadText
      };

      // Evento más reciente primero.
      this.events = [
        event,
        ...this.events
      ].slice(0, 100);

      this.totalReceived++;

      this.lastEventAt =
        new Date(event.receivedAt);

      this.updateView();

    } catch (error) {

      console.warn(
        'No fue posible interpretar el evento Kafka:',
        error
      );
    }
  }

  // ==========================================
  // DESCONECTAR
  // ==========================================

  disconnect(): void {

    this.connectionId++;

    this.abortController?.abort();

    this.abortController = null;

    this.connected = false;
    this.connecting = false;

    this.updateView();
  }

  // ==========================================
  // LIMPIAR EVENTOS VISIBLES
  // ==========================================

  clearEvents(): void {

    this.events = [];

    this.updateView();
  }

  // ==========================================
  // TRACK BY
  // ==========================================

  trackEvent(
    _index: number,
    event: KafkaLiveEvent
  ): number {

    return event.id;
  }

  // ==========================================
  // LIBERAR RECURSOS
  // ==========================================

  ngOnDestroy(): void {

    this.destroyed = true;

    this.connectionId++;

    this.abortController?.abort();

    this.abortController = null;
  }
}
