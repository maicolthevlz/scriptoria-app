import { Injectable, inject } from '@angular/core';

import { ObservabilityService } from './observability.service';
import { OBSERVABILITY_LIMITS, type ObservabilityModule } from './observability.models';
import { readCorrelationId } from './observability.correlation';

/**
 * Los atajos por dominio.
 *
 * `ObservabilityService` es genérico a propósito: sabe de eventos, no de
 * sincronización ni de anuncios. Esta clase es la capa de arriba, y existe
 * para que instrumentar un reintento de subida a R2 sea una línea en lugar de
 * seis, y para que las seis líneas sean **iguales en todas partes**.
 *
 * Es la clase que se le entrega a Codex. Añadir un dominio aquí no obliga a
 * tocar el núcleo, que es la condición que pedía el contrato de integración:
 * instrumentación nueva sin modificar la capa central.
 */
@Injectable({ providedIn: 'root' })
export class ObservabilityDomains {
  private readonly core = inject(ObservabilityService);

  // --- Persistencia local ---------------------------------------------------

  /**
   * Una escritura local que no se pudo completar.
   *
   * El evento de mayor prioridad del producto. `recordCount` es cuántos
   * registros quedaron sin guardar, y es el número que decide si esto es un
   * incidente o una emergencia.
   */
  localWriteFailed(error: unknown, options: { readonly kind?: string; readonly recordCount?: number; readonly module?: ObservabilityModule } = {}): string {
    return this.core.event({
      code: 'LOCAL_WRITE_FAILED',
      module: options.module ?? 'OFFLINE',
      error,
      fingerprintHint: options.kind,
      measures: options.recordCount === undefined ? undefined : { recordCount: options.recordCount },
    });
  }

  localReadFailed(error: unknown, kind?: string): string {
    return this.core.event({ code: 'LOCAL_READ_FAILED', module: 'OFFLINE', error, fingerprintHint: kind });
  }

  sqliteFailure(error: unknown, operation?: string): string {
    return this.core.event({ code: 'SQLITE_FAILURE', module: 'OFFLINE', error, fingerprintHint: operation, flags: ['native'] });
  }

  storageUnavailable(error: unknown): string {
    return this.core.event({ code: 'LOCAL_STORAGE_UNAVAILABLE', module: 'OFFLINE', error });
  }

  dataCorruption(error: unknown, kind?: string): string {
    return this.core.event({ code: 'LOCAL_DATA_CORRUPTION', module: 'OFFLINE', error, fingerprintHint: kind });
  }

  /**
   * Riesgo de pérdida de obra.
   *
   * No es un error del sistema: es un **estado** del dispositivo que, si se
   * prolonga, acaba en una obra perdida. Se emite cuando hay trabajo local sin
   * sincronizar y algo impide sincronizarlo. `unsyncedMinutes` es la antigüedad
   * del cambio más viejo que todavía no ha salido del dispositivo.
   */
  dataLossRisk(reason: string, measures: { readonly recordCount: number; readonly unsyncedMinutes?: number; readonly queueDepth?: number }): string {
    return this.core.event({
      code: 'DATA_LOSS_RISK',
      module: 'OFFLINE',
      fingerprintHint: reason,
      measures,
    });
  }

  // --- Sincronización -------------------------------------------------------

  syncCycleCompleted(measures: { readonly recordCount?: number; readonly queueDepth?: number; readonly conflictCount?: number; readonly latencyMs?: number }): string {
    return this.core.event({ code: 'SYNC_CYCLE_COMPLETED', module: 'OFFLINE', measures });
  }

  syncCycleFailed(error: unknown, measures: { readonly queueDepth?: number; readonly retryCount?: number } = {}): string {
    return this.core.event({ code: 'SYNC_CYCLE_FAILED', module: 'OFFLINE', error, measures });
  }

  /** La cola no avanza. Crítico a partir del umbral de minutos. */
  syncStalled(measures: { readonly queueDepth: number; readonly stalledMinutes: number }): string {
    return this.core.event({ code: 'SYNC_QUEUE_STALLED', module: 'OFFLINE', measures });
  }

  syncRetry(attempt: number, error: unknown, kind?: string): string {
    return this.core.event({
      code: attempt >= 5 ? 'SYNC_RETRY_EXHAUSTED' : 'SYNC_RETRY',
      module: 'OFFLINE',
      attempt,
      error,
      fingerprintHint: kind,
      flags: attempt >= 5 ? undefined : ['retryable'],
      measures: { retryCount: attempt },
    });
  }

  syncConflict(kind: string, conflictCount = 1): string {
    return this.core.event({ code: 'SYNC_CONFLICT_DETECTED', module: 'OFFLINE', fingerprintHint: kind, measures: { conflictCount } });
  }

  /** Una operación que tardó más del máximo configurable. */
  syncSlow(durationMs: number, kind?: string, threshold = OBSERVABILITY_LIMITS.slowSyncMs): string | null {
    if (durationMs < threshold) return null;
    return this.core.event({
      code: durationMs >= threshold * 4 ? 'SYNC_OPERATION_TIMEOUT' : 'SYNC_SLOW',
      module: 'OFFLINE',
      durationMs,
      fingerprintHint: kind,
      flags: durationMs >= threshold * 4 ? ['timeout'] : undefined,
    });
  }

  // --- Supabase y backend ---------------------------------------------------

  /**
   * Una RPC que falló.
   *
   * Separa el permiso denegado del resto porque son incidentes distintos: un
   * `42501` es casi siempre una política RLS mal desplegada —un error nuestro
   * que afecta a todo el mundo— y un error de red es ruido.
   */
  rpcFailed(name: string, error: unknown, durationMs?: number): string {
    return this.core.event({
      code: isPermissionError(error) ? 'PERMISSION_DENIED' : 'RPC_FAILED',
      module: this.core.module,
      error,
      durationMs,
      fingerprintHint: name,
    });
  }

  edgeFunctionFailed(name: string, error: unknown, options: { readonly durationMs?: number; readonly response?: Response | null } = {}): string {
    return this.core.event({
      code: 'EDGE_FUNCTION_FAILED',
      module: this.core.module,
      error,
      durationMs: options.durationMs,
      httpStatus: options.response?.status,
      correlationId: readCorrelationId(options.response?.headers),
      fingerprintHint: name,
    });
  }

  /** Latencia alta de una operación de backend. Solo por encima del umbral. */
  backendLatency(operation: string, durationMs: number, threshold = OBSERVABILITY_LIMITS.highLatencyMs): string | null {
    if (durationMs < threshold) return null;
    return this.core.event({ code: 'BACKEND_LATENCY_HIGH', error: undefined, durationMs, fingerprintHint: operation });
  }

  /**
   * El cliente y el servidor no hablan el mismo idioma.
   *
   * Es el evento que detecta un despliegue a medias: una función que ya espera
   * un campo que la app instalada no envía, o una RPC que cambió de firma. Sin
   * esto, se manifiesta como una lluvia de errores genéricos sin causa común.
   */
  contractMismatch(operation: string, error: unknown): string {
    return this.core.event({ code: 'BACKEND_CONTRACT_MISMATCH', error, fingerprintHint: operation });
  }

  authFailed(error: unknown, stage?: string): string {
    return this.core.event({ code: 'AUTH_FAILED', module: 'ONBOARDING', error, fingerprintHint: stage });
  }

  // --- Cloudflare R2 --------------------------------------------------------

  /**
   * Un fallo de transferencia de medios.
   *
   * Nunca recibe la URL firmada. El parámetro es la **fase** —`request`,
   * `put`, `complete`— porque es lo que localiza el problema: un fallo en
   * `put` es de Cloudflare o de la red del usuario, y uno en `complete` es
   * nuestro.
   */
  mediaFailed(
    direction: 'UPLOAD' | 'DOWNLOAD',
    phase: string,
    error: unknown,
    options: { readonly bytes?: number; readonly attempt?: number; readonly durationMs?: number } = {},
  ): string {
    return this.core.event({
      code: mediaCode(direction, error),
      module: 'MEDIA',
      error,
      attempt: options.attempt,
      durationMs: options.durationMs,
      fingerprintHint: phase,
      measures: options.bytes === undefined ? undefined : { bytes: options.bytes },
      flags: isTimeout(error) ? ['timeout'] : undefined,
    });
  }

  mediaRetry(phase: string, attempt: number): string {
    return this.core.event({ code: 'MEDIA_RETRY', module: 'MEDIA', attempt, fingerprintHint: phase, measures: { retryCount: attempt }, flags: ['retryable'] });
  }

  /** Falló la firma de la URL, no la transferencia. No registra la URL. */
  mediaSignedUrlFailed(operation: string, error: unknown): string {
    return this.core.event({ code: 'MEDIA_SIGNED_URL_FAILED', module: 'MEDIA', error, fingerprintHint: operation });
  }

  // --- La Musa y Story Compiler --------------------------------------------

  /**
   * Una solicitud de IA que terminó bien.
   *
   * Los tokens y el coste estimado llegan solo si el proveedor los reporta;
   * `costMicros` es en millonésimas de la moneda para que quepa en un entero y
   * no haya que confiar en un decimal al sumar un millón de filas.
   *
   * Lo que **no** viaja: ni el prompt, ni la respuesta, ni el contexto. El
   * dominio `AI` tiene prohibido por el sanitizador incluso la firma del
   * mensaje de error, porque el mensaje de un proveedor de IA suele contener un
   * eco del prompt que lo provocó.
   */
  aiCompleted(provider: string, measures: {
    readonly latencyMs?: number;
    readonly promptTokens?: number;
    readonly completionTokens?: number;
    readonly totalTokens?: number;
    readonly costMicros?: number;
    readonly contextChars?: number;
  }): string {
    return this.core.event({ code: 'AI_REQUEST_COMPLETED', module: 'ASSISTANT', fingerprintHint: provider, measures, durationMs: measures.latencyMs });
  }

  aiFailed(provider: string, error: unknown, options: { readonly durationMs?: number; readonly attempt?: number } = {}): string {
    return this.core.event({
      code: aiCode(error),
      module: 'ASSISTANT',
      error,
      durationMs: options.durationMs,
      attempt: options.attempt,
      fingerprintHint: provider,
      flags: isTimeout(error) ? ['timeout'] : undefined,
    });
  }

  aiCancelled(provider: string, durationMs?: number): string {
    return this.core.event({ code: 'AI_CANCELLED', module: 'ASSISTANT', durationMs, fingerprintHint: provider, flags: ['cancelled'] });
  }

  aiContextFailed(error: unknown, stage?: string): string {
    return this.core.event({ code: 'AI_CONTEXT_BUILD_FAILED', module: 'ASSISTANT', error, fingerprintHint: stage });
  }

  compilerFailed(error: unknown, stage?: string): string {
    return this.core.event({ code: 'COMPILER_FAILED', module: 'CONTINUITY', error, fingerprintHint: stage });
  }

  // --- Monetización ---------------------------------------------------------

  adFailed(format: string, phase: 'LOAD' | 'SHOW' | 'AVAILABILITY', error: unknown): string {
    return this.core.event({
      code: phase === 'LOAD' ? 'AD_LOAD_FAILED' : phase === 'SHOW' ? 'AD_SHOW_FAILED' : 'AD_NOT_AVAILABLE',
      module: 'MONETIZATION',
      error,
      fingerprintHint: format,
    });
  }

  adRewardRejected(format: string, reason: string): string {
    return this.core.event({ code: 'AD_REWARD_REJECTED', module: 'MONETIZATION', fingerprintHint: `${format}:${reason}` });
  }

  /** Verificación servidor-servidor de una recompensa que no cuadró. */
  adVerificationFailed(error: unknown, stage?: string): string {
    return this.core.event({ code: 'AD_SSV_FAILED', module: 'MONETIZATION', error, fingerprintHint: stage });
  }

  /**
   * La misma recompensa, dos veces.
   *
   * Crítico. Una recompensa duplicada es economía regalada, y en el otro
   * sentido —la misma compra contada dos veces— es una queja de facturación.
   */
  adRewardDuplicated(format: string, rewardAmount?: number): string {
    return this.core.event({ code: 'AD_REWARD_DUPLICATED', module: 'MONETIZATION', fingerprintHint: format, measures: rewardAmount === undefined ? undefined : { rewardAmount } });
  }

  purchaseFailed(stage: 'PURCHASE' | 'RESTORE' | 'VERIFY', error: unknown, productHint?: string): string {
    return this.core.event({
      code: stage === 'RESTORE' ? 'PURCHASE_RESTORE_FAILED' : stage === 'VERIFY' ? 'PURCHASE_VERIFICATION_FAILED' : 'PURCHASE_FAILED',
      module: 'MONETIZATION',
      error,
      fingerprintHint: productHint,
    });
  }

  billingUnavailable(error: unknown): string {
    return this.core.event({ code: 'BILLING_UNAVAILABLE', module: 'MONETIZATION', error });
  }

  /**
   * El estado local y el del backend no coinciden.
   *
   * Es el evento que detecta el peor caso de la monetización: alguien pagó y la
   * aplicación no se lo reconoce. Crítico por definición, sin umbral y sin
   * necesidad de que se repita.
   */
  entitlementMismatch(entitlement: string, detail: 'LOCAL_ONLY' | 'REMOTE_ONLY' | 'EXPIRED_MISMATCH'): string {
    return this.core.event({ code: 'ENTITLEMENT_MISMATCH', module: 'MONETIZATION', fingerprintHint: `${entitlement}:${detail}` });
  }

  // --- Resend y OneSignal ---------------------------------------------------

  /** Un fallo de envío. Jamás recibe la dirección ni el cuerpo del mensaje. */
  messagingFailed(
    channel: 'EMAIL' | 'PUSH',
    error: unknown,
    options: { readonly attempt?: number; readonly template?: string } = {},
  ): string {
    return this.core.event({
      code: isTimeout(error)
        ? 'MESSAGING_TIMEOUT'
        : channel === 'EMAIL' ? 'EMAIL_SEND_FAILED' : 'PUSH_SEND_FAILED',
      module: 'SETTINGS',
      error,
      attempt: options.attempt,
      fingerprintHint: options.template,
    });
  }

  pushRegistrationFailed(error: unknown): string {
    return this.core.event({ code: 'PUSH_REGISTRATION_FAILED', module: 'SETTINGS', error });
  }

  pushPermissionDenied(): string {
    return this.core.event({ code: 'PUSH_PERMISSION_DENIED', module: 'SETTINGS' });
  }

  messagingWebhookFailed(provider: string, error: unknown): string {
    return this.core.event({ code: 'MESSAGING_WEBHOOK_FAILED', module: 'SETTINGS', error, fingerprintHint: provider });
  }

  messagingConfigInvalid(provider: string): string {
    return this.core.event({ code: 'MESSAGING_CONFIG_INVALID', module: 'SETTINGS', fingerprintHint: provider });
  }

  // --- Plugins Capacitor ----------------------------------------------------

  /**
   * Un puente nativo que falló.
   *
   * Distingue «no está implementado» —la app corre en web, o el plugin no se
   * sincronizó al APK— de «falló al ejecutarse», que es un problema del
   * dispositivo. Confundirlos hace perder tardes enteras.
   */
  pluginFailed(plugin: string, method: string, error: unknown): string {
    const unavailable = /not implemented|unimplemented|UNIMPLEMENTED|not available/iu.test(
      error instanceof Error ? error.message : String(error ?? ''),
    );
    return this.core.event({
      code: unavailable ? 'PLUGIN_UNAVAILABLE' : 'PLUGIN_CALL_FAILED',
      error,
      fingerprintHint: `${plugin}.${method}`,
      flags: ['native'],
    });
  }

  /**
   * Envuelve una llamada a un plugin.
   *
   * Reemite el error: el código que llamaba sigue decidiendo qué hacer con un
   * plugin que falla. Instrumentar no cambia el flujo.
   */
  async plugin<T>(plugin: string, method: string, action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (error) {
      this.pluginFailed(plugin, method, error);
      throw error;
    }
  }
}

function isPermissionError(error: unknown): boolean {
  const row = error as { code?: unknown; status?: unknown; message?: unknown } | null;
  const code = typeof row?.code === 'string' ? row.code : '';
  const status = typeof row?.status === 'number' ? row.status : 0;
  const message = typeof row?.message === 'string' ? row.message : '';
  return code === '42501' || code === 'PGRST301' || status === 401 || status === 403
    || /row-level security|permission denied|not authorized/iu.test(message);
}

function isTimeout(error: unknown): boolean {
  const text = error instanceof Error ? `${error.name}: ${error.message}` : String(error ?? '');
  return /timeout|timed out|AbortError|ETIMEDOUT|deadline/iu.test(text);
}

function mediaCode(direction: 'UPLOAD' | 'DOWNLOAD', error: unknown): 'MEDIA_UPLOAD_FAILED' | 'MEDIA_DOWNLOAD_FAILED' | 'MEDIA_TIMEOUT' | 'MEDIA_PERMISSION_DENIED' | 'MEDIA_TRANSFER_INTERRUPTED' {
  if (isTimeout(error)) return 'MEDIA_TIMEOUT';
  if (isPermissionError(error)) return 'MEDIA_PERMISSION_DENIED';
  const text = error instanceof Error ? error.message : String(error ?? '');
  if (/network|aborted|interrupted|connection (?:reset|closed)|Failed to fetch/iu.test(text)) {
    return 'MEDIA_TRANSFER_INTERRUPTED';
  }
  return direction === 'UPLOAD' ? 'MEDIA_UPLOAD_FAILED' : 'MEDIA_DOWNLOAD_FAILED';
}

function aiCode(error: unknown): 'AI_TIMEOUT' | 'AI_QUOTA_EXCEEDED' | 'AI_INVALID_RESPONSE' | 'AI_PROVIDER_FAILED' {
  if (isTimeout(error)) return 'AI_TIMEOUT';
  const row = error as { status?: unknown; code?: unknown; message?: unknown } | null;
  const status = typeof row?.status === 'number' ? row.status : 0;
  const text = typeof row?.message === 'string' ? row.message : String(error ?? '');
  if (status === 429 || /quota|rate limit|too many requests/iu.test(text)) return 'AI_QUOTA_EXCEEDED';
  if (/\b(?:parse|invalid json|unexpected token|schema|malformed)\b/iu.test(text)) return 'AI_INVALID_RESPONSE';
  return 'AI_PROVIDER_FAILED';
}
