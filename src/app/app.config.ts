import {
  ApplicationConfig,
  importProvidersFrom,
  inject,
  provideAppInitializer
} from '@angular/core';

import { provideRouter } from '@angular/router';

import {
  provideHttpClient,
  withInterceptorsFromDi,
  HTTP_INTERCEPTORS
} from '@angular/common/http';

import {
  IPublicClientApplication,
  PublicClientApplication,
  InteractionType
} from '@azure/msal-browser';

import {
  MsalGuard,
  MsalInterceptor,
  MsalBroadcastService,
  MsalInterceptorConfiguration,
  MsalModule,
  MsalService,
  MSAL_GUARD_CONFIG,
  MSAL_INSTANCE,
  MSAL_INTERCEPTOR_CONFIG,
  MsalGuardConfiguration
} from '@azure/msal-angular';

import { routes } from './app.routes';

import {
  msalConfig,
  protectedResources,
  loginRequest
} from './auth-config';

// ==========================================
// 1. CREAR INSTANCIA MICROSOFT MSAL
// ==========================================

export function MSALInstanceFactory():
  IPublicClientApplication {

  return new PublicClientApplication(msalConfig);
}

// ==========================================
// 2. INICIALIZAR MSAL ANTES DE USARLO
// ==========================================

export function initializeMsal():
  Promise<void> {

  const msalInstance =
    inject<IPublicClientApplication>(MSAL_INSTANCE);

  return msalInstance.initialize();
}

// ==========================================
// 3. PROTEGER LAS RUTAS DE ANGULAR
// ==========================================

export function MSALGuardConfigFactory():
  MsalGuardConfiguration {

  return {
    interactionType: InteractionType.Redirect,
    authRequest: loginRequest,
    loginFailedRoute: '/login'
  };
}

// ==========================================
// 4. CONFIGURAR INTERCEPTOR JWT
// ==========================================

export function MSALInterceptorConfigFactory():
  MsalInterceptorConfiguration {

  const protectedResourceMap =
    new Map<string, Array<string>>();

  // ==========================================
  // API PRINCIPAL (endpoint de auth-config)
  // ==========================================

  protectedResourceMap.set(
    `${protectedResources.api.endpoint}*`,
    protectedResources.api.scopes
  );

  // ==========================================
  // BFF CATALOGO EN EC2 (SSLIP.IO)
  // ==========================================

  protectedResourceMap.set(
    'https://34-204-207-57.sslip.io/api/*',
    protectedResources.api.scopes
  );

  // ==========================================
  // API DEL ORIGEN ACTUAL (LOCAL, EC2, ETC.)
  // Cubre las rutas relativas como
  // /api/catalog/resources sin depender de la IP.
  // ==========================================

  protectedResourceMap.set(
    `${window.location.origin}/api/*`,
    protectedResources.api.scopes
  );

  return {
    interactionType: InteractionType.Redirect,
    protectedResourceMap
  };
}

// ==========================================
// 5. CONFIGURACION PRINCIPAL DE ANGULAR
// ==========================================

export const appConfig: ApplicationConfig = {

  providers: [

    // Rutas de Angular.
    provideRouter(routes),

    // Cliente HTTP con interceptores.
    provideHttpClient(
      withInterceptorsFromDi()
    ),

    // Modulo de Microsoft MSAL.
    importProvidersFrom(MsalModule),

    // Instancia compartida de MSAL.
    {
      provide: MSAL_INSTANCE,
      useFactory: MSALInstanceFactory
    },

    // Inicializar MSAL antes de completar
    // el arranque de la aplicacion.
    provideAppInitializer(initializeMsal),

    // Configuracion de rutas protegidas.
    {
      provide: MSAL_GUARD_CONFIG,
      useFactory: MSALGuardConfigFactory
    },

    // Configuracion del interceptor JWT.
    {
      provide: MSAL_INTERCEPTOR_CONFIG,
      useFactory: MSALInterceptorConfigFactory
    },

    // Registrar interceptor MSAL.
    {
      provide: HTTP_INTERCEPTORS,
      useClass: MsalInterceptor,
      multi: true
    },

    // Servicios MSAL.
    MsalService,
    MsalGuard,
    MsalBroadcastService

  ]

};