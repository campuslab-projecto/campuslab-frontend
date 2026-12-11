
import { Routes } from '@angular/router';
import { MsalGuard } from '@azure/msal-angular';

import { adminGuard } from './guards/admin.guard';
import { auditGuard } from './guards/audit.guard';

export const routes: Routes = [

  // LOGIN
  {
    path: 'login',
    loadComponent: () =>
      import('./pages/login/login')
        .then(m => m.Login)
  },

  // DASHBOARD
  {
    path: 'dashboard',
    loadComponent: () =>
      import('./pages/dashboard/dashboard')
        .then(m => m.Dashboard),
    canActivate: [MsalGuard]
  },

  // RESERVAS
  {
    path: 'bookings',
    loadComponent: () =>
      import('./pages/bookings/bookings')
        .then(m => m.Bookings),
    canActivate: [MsalGuard]
  },

  // CATALOGO DE RECURSOS
// CATALOGO DE RECURSOS

  // CATALOGO DE RECURSOS
  {
    path: 'catalog',
    loadComponent: () =>
      import('./pages/catalog/catalog')
        .then(m => m.Catalog),
    canActivate: [MsalGuard]
  },

  // RABBITMQ ADMIN - SOLO ADMINISTRADOR
  {
    path: 'rabbit-admin',
    loadComponent: () =>
      import('./pages/rabbit-admin/rabbit-admin')
        .then(m => m.RabbitAdmin),
    canActivate: [MsalGuard, adminGuard]
  },

  // KAFKA ADMIN - SOLO ADMINISTRADOR
  {
    path: 'kafka-admin',
    loadComponent: () =>
      import('./pages/kafka-admin/kafka-admin')
        .then(m => m.KafkaAdmin),
    canActivate: [MsalGuard, adminGuard]
  },

  // REPORTERIA KAFKA - SOLO ADMINISTRADOR
  {
    path: 'reports',
    loadComponent: () =>
      import('./pages/reports/reports')
        .then(m => m.Reports),
    canActivate: [MsalGuard, adminGuard]
  },

  // AUDITORIA - AUDITOR Y ADMIN
  {
    path: 'audit',
    loadComponent: () =>
      import('./pages/audit/audit')
        .then(m => m.Audit),
    canActivate: [MsalGuard, auditGuard]
  },

  // MONITOR DE NOTIFICACIONES - SOLO ADMINISTRADOR
  {
    path: 'notifications',
    loadComponent: () =>
      import('./pages/notifications/notifications')
        .then(m => m.Notifications),
    canActivate: [MsalGuard, adminGuard]
  },
  // REDIRECCION INICIAL
  {
    path: '',
    redirectTo: 'dashboard',
    pathMatch: 'full'
  },

  // RUTA DESCONOCIDA
  {
    path: '**',
    redirectTo: 'dashboard'
  }

];
