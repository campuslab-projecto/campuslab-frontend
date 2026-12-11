import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

import { protectedResources } from '../auth-config';

export interface NotificationRecord {
  consumer: string;
  result: string;
  bookingId: number | null;
  status: string | null;
  type: string | null;
  message: string | null;
  eventId: string | null;
  traceId: string | null;
  correlationId: string | null;
  eventTimestamp: string | null;
  processedAt: string | null;
  detail: string | null;
}

@Injectable({
  providedIn: 'root'
})
export class NotificationService {

  private readonly apiUrl =
    `${protectedResources.api.endpoint}notify`;

  constructor(private http: HttpClient) {}

  getHistory(): Observable<NotificationRecord[]> {
    return this.http.get<NotificationRecord[]>(
      `${this.apiUrl}/history`
    );
  }
}