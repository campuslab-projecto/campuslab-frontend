import {
  Component,
  ChangeDetectorRef,
  OnInit
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';

import {
  NotificationService,
  NotificationRecord
} from '../../services/notification.service';

@Component({
  selector: 'app-notifications',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './notifications.html',
  styleUrl: './notifications.css'
})
export class Notifications implements OnInit {

  loading = false;
  loaded = false;
  error = '';

  history: NotificationRecord[] = [];

  selectedConsumer = 'ALL';
  selectedResult = 'ALL';

  lastUpdated: Date | null = null;

  constructor(
    private notificationService: NotificationService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadHistory();
  }

  loadHistory(): void {
    if (this.loading) {
      return;
    }

    this.loading = true;
    this.error = '';

    this.cdr.markForCheck();

    this.notificationService.getHistory()
      .pipe(
        finalize(() => {
          this.loading = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (records) => {
          this.history = Array.isArray(records) ? records : [];
          this.loaded = true;
          this.lastUpdated = new Date();
          this.cdr.markForCheck();
        },
        error: (err) => {
          this.error = err?.status === 403
            ? 'No tienes permisos para consultar el historial.'
            : 'No se pudo cargar el historial de notificaciones.';

          this.cdr.markForCheck();
        }
      });
  }

  get filteredHistory(): NotificationRecord[] {
    return this.history.filter(record => {
      const consumerMatches =
        this.selectedConsumer === 'ALL' ||
        record.consumer === this.selectedConsumer;

      const resultMatches =
        this.selectedResult === 'ALL' ||
        record.result === this.selectedResult;

      return consumerMatches && resultMatches;
    });
  }

  get totalEvents(): number {
    return this.history.length;
  }

  get totalAck(): number {
    return this.history.filter(record => record.result === 'ACK').length;
  }

  get totalNack(): number {
    return this.history.filter(record => record.result === 'NACK').length;
  }

  get totalConsumers(): number {
    return new Set(this.history.map(record => record.consumer)).size;
  }

  trackByEvent(index: number, record: NotificationRecord): string {
    return `${record.consumer}-${record.eventId}-${record.processedAt}-${index}`;
  }
}