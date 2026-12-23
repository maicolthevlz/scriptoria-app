/**
 * La superficie pública de la observabilidad.
 *
 * Importa de aquí, no de los ficheros internos. Lo que esté exportado en este
 * barril es contrato: no se renombra ni se cambia de firma sin acordarlo en
 * `docs/ai/CLAUDE_OBSERVABILITY_HANDOFF.md`. Lo que no está aquí es interno y
 * puede cambiar sin avisar.
 *
 * Para instrumentar un módulo, casi siempre basta con:
 *
 * ```ts
 * import { ObservabilityDomains } from '../../core/observability';
 *
 * private readonly observability = inject(ObservabilityDomains);
 * ```
 */
export { ObservabilityService, type MeasuredSpan } from './observability.service';
export { ObservabilityDomains } from './observability.domains';
export { ObservabilityConfigService, type DiagnosticsConsent, type ObservabilityEnvironmentConfig } from './observability.config';
export { provideObservability, provideObservabilityWithoutErrorHandler } from './observability.providers';
export { ObservabilityErrorHandler, installGlobalCaptures, classify } from './observability-error-handler';
export { SyncHealthObserver } from './sync-health.observer';
export {
  TRACE_HEADER,
  CORRELATION_HEADER,
  beginTrace,
  endTrace,
  currentTrace,
  currentTraceId,
  newTraceId,
  resetTrace,
  traceHeaders,
  readCorrelationId,
  type TraceContext,
} from './observability.correlation';
export {
  EVENT_DOMAIN,
  EVENT_LEVEL,
  EVENT_SEVERITY,
  ESSENTIAL_EVENTS,
  FLAG_TOKENS,
  MEASURE_KEYS,
  OBSERVABILITY_LIMITS,
  SEVERITY_RANK,
  domainOf,
  isEssential,
  levelOf,
  severityOf,
  type ObservabilityBreadcrumb,
  type ObservabilityChannel,
  type ObservabilityDomain,
  type ObservabilityEvent,
  type ObservabilityEventCode,
  type ObservabilityEventInput,
  type ObservabilityLevel,
  type ObservabilityModule,
  type ObservabilityPlatform,
  type ObservabilitySeverity,
} from './observability.models';
export { INGEST_RPC, ObservabilityTransport, type FlushOutcome } from './observability.transport';
