
import {
  Configuration,
  BrowserCacheLocation,
  LogLevel
} from '@azure/msal-browser';

// ==========================================
// ORIGEN ACTUAL DEL FRONTEND
// ==========================================

const currentOrigin = window.location.origin;

// ==========================================
// ENTORNO LOCAL Y AWS
// ==========================================

// Detectar cuando trabajamos en localhost.
const IS_LOCAL =
  window.location.hostname === 'localhost' ||
  window.location.hostname === '127.0.0.1';

// API local a traves del proxy de Angular.
const LOCAL_API_URL = '/api/';

// API Gateway de AWS.
// Mantener para el despliegue final.
// Reemplazar si AWS entrega una nueva URL.
const PRODUCTION_API_URL =
  'https://ok83lxm1s3.execute-api.us-east-1.amazonaws.com/api/';

// Seleccionar automaticamente el entorno.
const API_URL = IS_LOCAL
  ? LOCAL_API_URL
  : PRODUCTION_API_URL;

// ==========================================
// MICROSOFT ENTRA ID / MSAL
// ==========================================

export const msalConfig: Configuration = {
  auth: {
    clientId: '8902fa8d-4f71-4cd9-9a43-ddd5486e7327',

    authority:
      'https://login.microsoftonline.com/902cf874-0ee4-4917-b9cb-6b55af9993be',

    redirectUri: currentOrigin,

    postLogoutRedirectUri: currentOrigin
  },

  cache: {
    cacheLocation: BrowserCacheLocation.LocalStorage
  },

  system: {
    loggerOptions: {
      loggerCallback: (
        level,
        message,
        containsPii
      ) => {
        if (!containsPii) {
          console.log(message);
        }
      },

      logLevel: LogLevel.Info
    }
  }
};

// ==========================================
// RECURSOS PROTEGIDOS
// ==========================================

export const protectedResources = {
  api: {
    endpoint: API_URL,

    scopes: [
      'api://36ccc99d-6294-4333-a064-d62fa6237c7c/access_as_user'
    ]
  }
};

// ==========================================
// SOLICITUD DE LOGIN
// ==========================================

export const loginRequest = {
  scopes: protectedResources.api.scopes
};
