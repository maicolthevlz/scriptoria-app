/**
 * El vocabulario de la observabilidad de Scriptoria.
 *
 * Todo lo que viaja a nuestros servidores está descrito aquí, y está descrito
 * como **enumeración cerrada**. Es la decisión de privacidad más importante de
 * esta capa: un evento no tiene campo de texto libre donde quepa una frase de
 * una novela. Si quien instrumenta quiere contar algo nuevo, añade un código a
 * este catálogo —visible en revisión de código— en lugar de concatenar una
 * cadena que nadie volverá a leer hasta que aparezca en una base de datos.
 *
 * El resto del sistema se apoya en esa garantía: el sanitizador, el esquema de
 * la tabla y los `check` de Postgres repiten las mismas listas. Tres capas que
 * dicen lo mismo, porque la que falle no debe ser la última.
 */

/** Gravedad técnica del registro. Decide el ruido, no la urgencia. */
export type ObservabilityLevel = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR' | 'FATAL';

/**
 * Urgencia operativa. Decide quién se despierta.
 *
 * Deliberadamente separada del nivel: un `WARN` repetido mil veces en la cola
 * de sincronización es CRÍTICO —alguien está perdiendo trabajo— y un `ERROR`
 * de carga de un anuncio es BAJO. Confundir ambas cosas es cómo un equipo
 * acaba silenciando las alertas.
 */
export type ObservabilitySeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

/** Subsistema al que pertenece el evento. */
export type ObservabilityDomain =
  | 'APP'
  | 'NAVIGATION'
  | 'PLUGIN'
  | 'PERSISTENCE'
  | 'SYNC'
  | 'BACKEND'
  | 'AUTH'
  | 'STORAGE'
  | 'AI'
  | 'BILLING'
  | 'ADS'
  | 'MESSAGING';

/**
 * Zona de la aplicación donde ocurrió.
 *
 * Reutiliza las mismas regiones que `PerformanceMetricContext` para que una
 * latencia y un error del mismo sitio se puedan cruzar, y añade las que la
 * telemetría de rendimiento no necesitaba nombrar.
 */
export type ObservabilityModule =
  | 'HOME'
  | 'LIBRARY'
  | 'EDITOR'
  | 'MEDIA'
  | 'SETTINGS'
  | 'CONTINUITY'
  | 'OFFLINE'
  | 'ONBOARDING'
  | 'MONETIZATION'
  | 'ASSISTANT'
  | 'EXPORT'
  | 'OTHER';

export type ObservabilityPlatform = 'WEB' | 'ANDROID' | 'IOS';
export type ObservabilityChannel = 'DEV' | 'STAGING' | 'PRODUCTION';

/**
 * El catálogo de eventos.
 *
 * Agrupado por dominio y estable: estos códigos acaban en consultas, en
 * alertas y en documentación. Renombrar uno rompe el histórico, así que se
 * añaden códigos nuevos y los viejos se marcan obsoletos en el catálogo
 * documental antes de retirarlos.
 */
export type ObservabilityEventCode =
  // APP — arranque y errores no capturados del frontend.
  | 'APP_BOOTSTRAP_FAILED'
  | 'APP_UNHANDLED_EXCEPTION'
  | 'APP_UNHANDLED_REJECTION'
  | 'APP_ANGULAR_ERROR'
  | 'APP_CHUNK_LOAD_FAILED'
  | 'APP_RESOURCE_LOAD_FAILED'
  | 'APP_MEMORY_PRESSURE'
  | 'APP_NATIVE_CRASH_DETECTED'
  | 'APP_SESSION_STARTED'
  // NAVIGATION
  | 'NAVIGATION_FAILED'
  | 'NAVIGATION_GUARD_REJECTED'
  // PLUGIN — Capacitor y puentes nativos.
  | 'PLUGIN_CALL_FAILED'
  | 'PLUGIN_UNAVAILABLE'
  // PERSISTENCE — escritura local. La prioridad máxima del producto.
  | 'LOCAL_WRITE_FAILED'
  | 'LOCAL_READ_FAILED'
  | 'LOCAL_STORAGE_UNAVAILABLE'
  | 'LOCAL_QUOTA_EXCEEDED'
  | 'SQLITE_FAILURE'
  | 'LOCAL_DATA_CORRUPTION'
  | 'DATA_LOSS_RISK'
  // SYNC — cola, reintentos y conflictos.
  | 'SYNC_CYCLE_COMPLETED'
  | 'SYNC_CYCLE_FAILED'
  | 'SYNC_QUEUE_DEPTH'
  | 'SYNC_QUEUE_STALLED'
  | 'SYNC_RETRY'
  | 'SYNC_RETRY_EXHAUSTED'
  | 'SYNC_CONFLICT_DETECTED'
  | 'SYNC_OPERATION_TIMEOUT'
  | 'SYNC_SLOW'
  // BACKEND — Supabase: RPC, Edge Functions y base de datos.
  | 'RPC_FAILED'
  | 'EDGE_FUNCTION_FAILED'
  | 'DATABASE_ERROR'
  | 'PERMISSION_DENIED'
  | 'BACKEND_LATENCY_HIGH'
  | 'BACKEND_CONTRACT_MISMATCH'
  | 'BACKEND_UNAVAILABLE'
  // AUTH
  | 'AUTH_FAILED'
  | 'AUTH_SESSION_EXPIRED'
  | 'AUTH_REAUTH_REQUIRED'
  // STORAGE — Cloudflare R2 a través de las funciones de servidor.
  | 'MEDIA_UPLOAD_FAILED'
  | 'MEDIA_DOWNLOAD_FAILED'
  | 'MEDIA_TIMEOUT'
  | 'MEDIA_RETRY'
  | 'MEDIA_TRANSFER_INTERRUPTED'
  | 'MEDIA_PERMISSION_DENIED'
  | 'MEDIA_SIGNED_URL_FAILED'
  // AI — La Musa y el Story Compiler.
  | 'AI_REQUEST_COMPLETED'
  | 'AI_PROVIDER_FAILED'
  | 'AI_TIMEOUT'
  | 'AI_RETRY'
  | 'AI_INVALID_RESPONSE'
  | 'AI_CANCELLED'
  | 'AI_QUOTA_EXCEEDED'
  | 'AI_CONTEXT_BUILD_FAILED'
  | 'COMPILER_FAILED'
  // BILLING — Adapty y Google Play Billing.
  | 'PURCHASE_FAILED'
  | 'PURCHASE_RESTORE_FAILED'
  | 'PURCHASE_VERIFICATION_FAILED'
  | 'ENTITLEMENT_MISMATCH'
  | 'BILLING_UNAVAILABLE'
  // ADS — AdMob.
  | 'AD_LOAD_FAILED'
  | 'AD_NOT_AVAILABLE'
  | 'AD_SHOW_FAILED'
  | 'AD_REWARD_REJECTED'
  | 'AD_REWARD_DUPLICATED'
  | 'AD_SSV_FAILED'
  // MESSAGING — Resend y OneSignal.
  | 'EMAIL_SEND_FAILED'
  | 'PUSH_SEND_FAILED'
  | 'PUSH_REGISTRATION_FAILED'
  | 'PUSH_PERMISSION_DENIED'
  | 'MESSAGING_WEBHOOK_FAILED'
  | 'MESSAGING_CONFIG_INVALID'
  | 'MESSAGING_TIMEOUT'
  | 'MESSAGING_RETRY'
  // Transversal — una medición con nombre acotado.
  | 'PERFORMANCE_SPAN';

/**
 * Migas de pan: los últimos pasos antes del fallo.
 *
 * Solo códigos y módulos, nunca lo que el escritor tecleó. Una miga dice
 * «guardó un capítulo», jamás qué capítulo ni qué decía.
 */
export interface ObservabilityBreadcrumb {
  readonly code: ObservabilityEventCode | 'UI_ACTION' | 'ROUTE_CHANGE' | 'NETWORK_CHANGE';
  readonly module: ObservabilityModule;
  readonly at: string;
  /** Token acotado y sin espacios: `save`, `online`, `/editor`. */
  readonly detail: string | null;
}

/**
 * El evento tal y como viaja por la red.
 *
 * Sin `message`, sin `payload`, sin `extra`. Lo cualitativo son enumeraciones;
 * lo cuantitativo son números; lo único con forma de texto —`errorSignature`—
 * pasa por el redactor y tiene prohibido existir en el dominio `AI`.
 */
export interface ObservabilityEvent {
  readonly eventId: string;
  readonly code: ObservabilityEventCode;
  readonly level: ObservabilityLevel;
  readonly severity: ObservabilitySeverity;
  readonly domain: ObservabilityDomain;
  readonly module: ObservabilityModule;
  /** Agrupa el frontend con su ejecución en el backend. */
  readonly traceId: string;
  /** Identificador propagado por el proveedor o la función de servidor. */
  readonly correlationId: string | null;
  /** Aleatorio por ejecución de la app. **No** es el id de cuenta ni de sesión de auth. */
  readonly runId: string;
  readonly occurredAt: string;
  readonly platform: ObservabilityPlatform;
  readonly appVersion: string;
  readonly channel: ObservabilityChannel;
  readonly osVersion: string | null;
  /** Clave de agrupación: eventos con el mismo fingerprint son el mismo incidente. */
  readonly fingerprint: string;
  readonly durationMs: number | null;
  readonly attempt: number | null;
  readonly httpStatus: number | null;
  /** Nombre de la clase de error (`TypeError`, `QuotaExceededError`). */
  readonly errorName: string | null;
  /** Código del proveedor, normalizado (`PGRST301`, `23505`, `ERR_NETWORK`). */
  readonly errorCode: string | null;
  /** Resto del mensaje, redactado, recortado y nunca presente en `AI`. */
  readonly errorSignature: string | null;
  /** Solo números, con claves de `MEASURE_KEYS`. */
  readonly measures: Readonly<Record<string, number>>;
  /** Tokens acotados de `FLAG_TOKENS`. */
  readonly flags: readonly string[];
  readonly breadcrumbs: readonly ObservabilityBreadcrumb[];
}

/** Lo que pide quien instrumenta. El servicio completa el resto. */
export interface ObservabilityEventInput {
  readonly code: ObservabilityEventCode;
  readonly module?: ObservabilityModule;
  readonly level?: ObservabilityLevel;
  readonly severity?: ObservabilitySeverity;
  readonly traceId?: string;
  readonly correlationId?: string | null;
  readonly durationMs?: number;
  readonly attempt?: number;
  readonly httpStatus?: number;
  readonly error?: unknown;
  readonly measures?: Readonly<Record<string, number>>;
  readonly flags?: readonly string[];
  /** Añade estabilidad al agrupado cuando el código solo no distingue incidentes. */
  readonly fingerprintHint?: string;
}

/** Dominio de cada código. Fuente única: el servicio no deja elegirlo. */
export const EVENT_DOMAIN: Readonly<Record<ObservabilityEventCode, ObservabilityDomain>> = {
  APP_BOOTSTRAP_FAILED: 'APP',
  APP_UNHANDLED_EXCEPTION: 'APP',
  APP_UNHANDLED_REJECTION: 'APP',
  APP_ANGULAR_ERROR: 'APP',
  APP_CHUNK_LOAD_FAILED: 'APP',
  APP_RESOURCE_LOAD_FAILED: 'APP',
  APP_MEMORY_PRESSURE: 'APP',
  APP_NATIVE_CRASH_DETECTED: 'APP',
  APP_SESSION_STARTED: 'APP',
  NAVIGATION_FAILED: 'NAVIGATION',
  NAVIGATION_GUARD_REJECTED: 'NAVIGATION',
  PLUGIN_CALL_FAILED: 'PLUGIN',
  PLUGIN_UNAVAILABLE: 'PLUGIN',
  LOCAL_WRITE_FAILED: 'PERSISTENCE',
  LOCAL_READ_FAILED: 'PERSISTENCE',
  LOCAL_STORAGE_UNAVAILABLE: 'PERSISTENCE',
  LOCAL_QUOTA_EXCEEDED: 'PERSISTENCE',
  SQLITE_FAILURE: 'PERSISTENCE',
  LOCAL_DATA_CORRUPTION: 'PERSISTENCE',
  DATA_LOSS_RISK: 'PERSISTENCE',
  SYNC_CYCLE_COMPLETED: 'SYNC',
  SYNC_CYCLE_FAILED: 'SYNC',
  SYNC_QUEUE_DEPTH: 'SYNC',
  SYNC_QUEUE_STALLED: 'SYNC',
  SYNC_RETRY: 'SYNC',
  SYNC_RETRY_EXHAUSTED: 'SYNC',
  SYNC_CONFLICT_DETECTED: 'SYNC',
  SYNC_OPERATION_TIMEOUT: 'SYNC',
  SYNC_SLOW: 'SYNC',
  RPC_FAILED: 'BACKEND',
  EDGE_FUNCTION_FAILED: 'BACKEND',
  DATABASE_ERROR: 'BACKEND',
  PERMISSION_DENIED: 'BACKEND',
  BACKEND_LATENCY_HIGH: 'BACKEND',
  BACKEND_CONTRACT_MISMATCH: 'BACKEND',
  BACKEND_UNAVAILABLE: 'BACKEND',
  AUTH_FAILED: 'AUTH',
  AUTH_SESSION_EXPIRED: 'AUTH',
  AUTH_REAUTH_REQUIRED: 'AUTH',
  MEDIA_UPLOAD_FAILED: 'STORAGE',
  MEDIA_DOWNLOAD_FAILED: 'STORAGE',
  MEDIA_TIMEOUT: 'STORAGE',
  MEDIA_RETRY: 'STORAGE',
  MEDIA_TRANSFER_INTERRUPTED: 'STORAGE',
  MEDIA_PERMISSION_DENIED: 'STORAGE',
  MEDIA_SIGNED_URL_FAILED: 'STORAGE',
  AI_REQUEST_COMPLETED: 'AI',
  AI_PROVIDER_FAILED: 'AI',
  AI_TIMEOUT: 'AI',
  AI_RETRY: 'AI',
  AI_INVALID_RESPONSE: 'AI',
  AI_CANCELLED: 'AI',
  AI_QUOTA_EXCEEDED: 'AI',
  AI_CONTEXT_BUILD_FAILED: 'AI',
  COMPILER_FAILED: 'AI',
  PURCHASE_FAILED: 'BILLING',
  PURCHASE_RESTORE_FAILED: 'BILLING',
  PURCHASE_VERIFICATION_FAILED: 'BILLING',
  ENTITLEMENT_MISMATCH: 'BILLING',
  BILLING_UNAVAILABLE: 'BILLING',
  AD_LOAD_FAILED: 'ADS',
  AD_NOT_AVAILABLE: 'ADS',
  AD_SHOW_FAILED: 'ADS',
  AD_REWARD_REJECTED: 'ADS',
  AD_REWARD_DUPLICATED: 'ADS',
  AD_SSV_FAILED: 'ADS',
  EMAIL_SEND_FAILED: 'MESSAGING',
  PUSH_SEND_FAILED: 'MESSAGING',
  PUSH_REGISTRATION_FAILED: 'MESSAGING',
  PUSH_PERMISSION_DENIED: 'MESSAGING',
  MESSAGING_WEBHOOK_FAILED: 'MESSAGING',
  MESSAGING_CONFIG_INVALID: 'MESSAGING',
  MESSAGING_TIMEOUT: 'MESSAGING',
  MESSAGING_RETRY: 'MESSAGING',
  PERFORMANCE_SPAN: 'APP',
};

/**
 * Severidad por defecto de cada código.
 *
 * Es el mapa que decide a quién se avisa, y está escrito con un sesgo
 * explícito: **todo lo que pueda significar que un escritor pierda páginas es
 * CRÍTICO**, aunque ocurra una sola vez. Un anuncio que no carga es BAJO
 * aunque ocurra diez mil veces. Quien instrumenta puede subir la severidad de
 * un caso concreto; bajarla se hace aquí, a la vista de todos.
 */
export const EVENT_SEVERITY: Readonly<Record<ObservabilityEventCode, ObservabilitySeverity>> = {
  // Pérdida de datos y corrupción: el techo de la escala, sin excepciones.
  LOCAL_WRITE_FAILED: 'CRITICAL',
  LOCAL_DATA_CORRUPTION: 'CRITICAL',
  LOCAL_QUOTA_EXCEEDED: 'CRITICAL',
  SQLITE_FAILURE: 'CRITICAL',
  DATA_LOSS_RISK: 'CRITICAL',
  SYNC_QUEUE_STALLED: 'CRITICAL',
  SYNC_RETRY_EXHAUSTED: 'CRITICAL',
  // Un cobro sin beneficio activado es una pérdida de confianza inmediata.
  ENTITLEMENT_MISMATCH: 'CRITICAL',
  AD_REWARD_DUPLICATED: 'CRITICAL',

  APP_BOOTSTRAP_FAILED: 'HIGH',
  APP_NATIVE_CRASH_DETECTED: 'HIGH',
  APP_UNHANDLED_EXCEPTION: 'HIGH',
  APP_ANGULAR_ERROR: 'HIGH',
  APP_CHUNK_LOAD_FAILED: 'HIGH',
  LOCAL_STORAGE_UNAVAILABLE: 'HIGH',
  LOCAL_READ_FAILED: 'HIGH',
  SYNC_CYCLE_FAILED: 'HIGH',
  SYNC_OPERATION_TIMEOUT: 'HIGH',
  BACKEND_CONTRACT_MISMATCH: 'HIGH',
  BACKEND_UNAVAILABLE: 'HIGH',
  PURCHASE_VERIFICATION_FAILED: 'HIGH',
  PURCHASE_FAILED: 'HIGH',
  AUTH_FAILED: 'HIGH',

  APP_UNHANDLED_REJECTION: 'MEDIUM',
  APP_MEMORY_PRESSURE: 'MEDIUM',
  NAVIGATION_FAILED: 'MEDIUM',
  PLUGIN_CALL_FAILED: 'MEDIUM',
  PLUGIN_UNAVAILABLE: 'MEDIUM',
  SYNC_CONFLICT_DETECTED: 'MEDIUM',
  SYNC_SLOW: 'MEDIUM',
  RPC_FAILED: 'MEDIUM',
  EDGE_FUNCTION_FAILED: 'MEDIUM',
  DATABASE_ERROR: 'MEDIUM',
  PERMISSION_DENIED: 'MEDIUM',
  BACKEND_LATENCY_HIGH: 'MEDIUM',
  MEDIA_UPLOAD_FAILED: 'MEDIUM',
  MEDIA_DOWNLOAD_FAILED: 'MEDIUM',
  MEDIA_SIGNED_URL_FAILED: 'MEDIUM',
  MEDIA_PERMISSION_DENIED: 'MEDIUM',
  MEDIA_TRANSFER_INTERRUPTED: 'MEDIUM',
  AI_PROVIDER_FAILED: 'MEDIUM',
  AI_TIMEOUT: 'MEDIUM',
  AI_INVALID_RESPONSE: 'MEDIUM',
  AI_CONTEXT_BUILD_FAILED: 'MEDIUM',
  COMPILER_FAILED: 'MEDIUM',
  PURCHASE_RESTORE_FAILED: 'MEDIUM',
  BILLING_UNAVAILABLE: 'MEDIUM',
  AD_SSV_FAILED: 'MEDIUM',
  EMAIL_SEND_FAILED: 'MEDIUM',
  PUSH_SEND_FAILED: 'MEDIUM',
  MESSAGING_WEBHOOK_FAILED: 'MEDIUM',
  MESSAGING_CONFIG_INVALID: 'MEDIUM',

  APP_SESSION_STARTED: 'LOW',
  APP_RESOURCE_LOAD_FAILED: 'LOW',
  NAVIGATION_GUARD_REJECTED: 'LOW',
  SYNC_CYCLE_COMPLETED: 'LOW',
  SYNC_QUEUE_DEPTH: 'LOW',
  SYNC_RETRY: 'LOW',
  MEDIA_TIMEOUT: 'LOW',
  MEDIA_RETRY: 'LOW',
  AI_REQUEST_COMPLETED: 'LOW',
  AI_RETRY: 'LOW',
  AI_CANCELLED: 'LOW',
  AI_QUOTA_EXCEEDED: 'LOW',
  AD_LOAD_FAILED: 'LOW',
  AD_NOT_AVAILABLE: 'LOW',
  AD_SHOW_FAILED: 'LOW',
  AD_REWARD_REJECTED: 'LOW',
  AUTH_SESSION_EXPIRED: 'LOW',
  AUTH_REAUTH_REQUIRED: 'LOW',
  PUSH_REGISTRATION_FAILED: 'LOW',
  PUSH_PERMISSION_DENIED: 'LOW',
  MESSAGING_TIMEOUT: 'LOW',
  MESSAGING_RETRY: 'LOW',
  PERFORMANCE_SPAN: 'LOW',
};

/** Nivel por defecto. Se puede subir por evento, nunca bajar en silencio. */
export const EVENT_LEVEL: Readonly<Partial<Record<ObservabilityEventCode, ObservabilityLevel>>> = {
  APP_SESSION_STARTED: 'INFO',
  SYNC_CYCLE_COMPLETED: 'INFO',
  SYNC_QUEUE_DEPTH: 'INFO',
  SYNC_RETRY: 'INFO',
  AI_REQUEST_COMPLETED: 'INFO',
  AI_RETRY: 'INFO',
  AI_CANCELLED: 'INFO',
  MEDIA_RETRY: 'INFO',
  MESSAGING_RETRY: 'INFO',
  PERFORMANCE_SPAN: 'INFO',
  SYNC_SLOW: 'WARN',
  BACKEND_LATENCY_HIGH: 'WARN',
  AD_NOT_AVAILABLE: 'WARN',
  AD_LOAD_FAILED: 'WARN',
  AUTH_SESSION_EXPIRED: 'WARN',
  AUTH_REAUTH_REQUIRED: 'WARN',
  PUSH_PERMISSION_DENIED: 'WARN',
  MEDIA_TIMEOUT: 'WARN',
  APP_RESOURCE_LOAD_FAILED: 'WARN',
  NAVIGATION_GUARD_REJECTED: 'WARN',
  AI_QUOTA_EXCEEDED: 'WARN',
  LOCAL_WRITE_FAILED: 'FATAL',
  LOCAL_DATA_CORRUPTION: 'FATAL',
  DATA_LOSS_RISK: 'FATAL',
  SQLITE_FAILURE: 'FATAL',
  APP_BOOTSTRAP_FAILED: 'FATAL',
  APP_NATIVE_CRASH_DETECTED: 'FATAL',
};

/**
 * Eventos que nunca se descartan.
 *
 * El muestreo, el límite de volumen y la falta de consentimiento para
 * telemetría no esencial se aplican a todo **menos** a esta lista. Un fallo de
 * escritura local que se pierde por una tirada de dados es exactamente el
 * incidente que esta capa existe para no perder.
 */
export const ESSENTIAL_EVENTS: ReadonlySet<ObservabilityEventCode> = new Set<ObservabilityEventCode>([
  'APP_BOOTSTRAP_FAILED',
  'APP_NATIVE_CRASH_DETECTED',
  'LOCAL_WRITE_FAILED',
  'LOCAL_READ_FAILED',
  'LOCAL_STORAGE_UNAVAILABLE',
  'LOCAL_QUOTA_EXCEEDED',
  'LOCAL_DATA_CORRUPTION',
  'SQLITE_FAILURE',
  'DATA_LOSS_RISK',
  'SYNC_QUEUE_STALLED',
  'SYNC_RETRY_EXHAUSTED',
  'ENTITLEMENT_MISMATCH',
  'AD_REWARD_DUPLICATED',
  'PURCHASE_VERIFICATION_FAILED',
]);

/**
 * Claves numéricas admitidas en `measures`.
 *
 * Cerrada por el mismo motivo que los códigos: un mapa de números con claves
 * libres es una puerta abierta a `{"capitulo_3": 1}`.
 */
export const MEASURE_KEYS: ReadonlySet<string> = new Set([
  'queueDepth',
  'conflictCount',
  'pendingCount',
  'retryCount',
  'recordCount',
  'bytes',
  'sizeBytes',
  'wordCount',
  'promptTokens',
  'completionTokens',
  'totalTokens',
  'costMicros',
  'latencyMs',
  'waitMs',
  'ageMs',
  'contextChars',
  'statusCode',
  'rewardAmount',
  'heapUsedMb',
  'heapLimitMb',
  'stalledMinutes',
  'unsyncedMinutes',
  'occurrences',
]);

/** Tokens admitidos en `flags`. Describen circunstancia, no contenido. */
export const FLAG_TOKENS: ReadonlySet<string> = new Set([
  'offline',
  'online',
  'native',
  'web',
  'background',
  'foreground',
  'retryable',
  'fatal',
  'cancelled',
  'timeout',
  'quota',
  'degraded',
  'cold-start',
  'first-run',
  'premium',
  'free',
  'consent-limited',
  'sampled-out',
  'replayed',
  'low-memory',
  'manual-test',
]);

/** Dominios donde `errorSignature` tiene prohibido viajar. */
export const SIGNATURE_FORBIDDEN_DOMAINS: ReadonlySet<ObservabilityDomain> = new Set<ObservabilityDomain>(['AI']);

export const OBSERVABILITY_LIMITS = {
  /** Migas que acompañan a un evento. Más allá de esto no aportan diagnóstico. */
  breadcrumbsPerEvent: 12,
  /** Migas vivas en memoria. */
  breadcrumbBuffer: 40,
  /** Eventos en memoria esperando envío. */
  queueCapacity: 120,
  /** Eventos por lote. El `check` de Postgres repite este número. */
  batchSize: 20,
  /** Techo de eventos aceptados por minuto, antes de agrupar y contar. */
  eventsPerMinute: 60,
  /** Longitud máxima de `errorSignature` tras redactar. */
  signatureChars: 180,
  /** Entradas en el depósito persistente de eventos esenciales. */
  persistedEvents: 60,
  /** Ventana de deduplicación: dentro de ella, un fingerprint repetido suma. */
  dedupeWindowMs: 60_000,
  /** Umbral por defecto para considerar lenta una operación de sincronización. */
  slowSyncMs: 15_000,
  /** Umbral por defecto de latencia alta de backend. */
  highLatencyMs: 4_000,
  /** Minutos con cola sin avanzar que convierten un retraso en incidente crítico. */
  stalledQueueMinutes: 30,
} as const;

export function severityOf(code: ObservabilityEventCode): ObservabilitySeverity {
  return EVENT_SEVERITY[code] ?? 'MEDIUM';
}

export function levelOf(code: ObservabilityEventCode): ObservabilityLevel {
  return EVENT_LEVEL[code] ?? 'ERROR';
}

export function domainOf(code: ObservabilityEventCode): ObservabilityDomain {
  return EVENT_DOMAIN[code] ?? 'APP';
}

export function isEssential(code: ObservabilityEventCode): boolean {
  return ESSENTIAL_EVENTS.has(code);
}

/** Orden para comparar y para decidir si una alerta escala. */
export const SEVERITY_RANK: Readonly<Record<ObservabilitySeverity, number>> = {
  LOW: 1,
  MEDIUM: 2,
  HIGH: 3,
  CRITICAL: 4,
};
