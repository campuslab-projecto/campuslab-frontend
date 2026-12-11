
import { Injectable } from '@angular/core';
import { protectedResources } from '../auth-config';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { Booking } from '../models/booking';

@Injectable({
  providedIn: 'root'
})
export class BookingService {

  private readonly apiUrl =
    `${protectedResources.api.endpoint}bookings`;

  constructor(private http: HttpClient) {}

  // ==========================================
  // 1. OBTENER TODAS LAS RESERVAS
  // ==========================================

  getBookings(): Observable<Booking[]> {
    return this.http.get<Booking[]>(this.apiUrl);
  }

  // ==========================================
  // 2. PRUEBA TEMPORAL DEL BFF
  // ==========================================
  // Consulta las reservas a traves del BFF.
  // No crea, modifica ni elimina reservas.

  getBookingsFromBff(): Observable<Booking[]> {
    return this.http.get<Booking[]>(
      '/bff-test/api/bookings'
    );
  }

  // ==========================================
  // 3. CREAR UNA NUEVA RESERVA
  // ==========================================

  createBooking(booking: Booking): Observable<Booking> {
    return this.http.post<Booking>(this.apiUrl, booking);
  }

  // ==========================================
  // 4. CAMBIAR EL ESTADO DE UNA RESERVA
  // ==========================================

  updateStatus(
    id: number,
    status: Booking['status']
  ): Observable<Booking> {

    return this.http.put<Booking>(
      `${this.apiUrl}/${id}/status`,
      { status }
    );
  }
}
