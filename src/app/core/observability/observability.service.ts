import { Injectable, inject, signal } from '@angular/core';

import { ObservabilityConfigService, randomId } from './observability.config';
import { BreadcrumbTrail, breadcrumb } from './observability.buffer';
import { ObservabilityTransport } from './observability.transport';
import { currentTraceId, beginTrace, endTrace, newTraceId } from './observability.correlation';
import {
  OBSERVABILITY_LIMITS,
  domainOf,
  isEssential,
  levelOf,
  severityOf,
  type ObservabilityBreadcrumb,
  type ObservabilityEvent,
  type ObservabilityEventCode,
  type ObservabilityEventInput,
  type ObservabilityLevel,
  type ObservabilityModule,
} from './observability.models';
import {
  describeError,
  fingerprint,
  sanitizeBreadcrumbs,
  sanitizeCorrelationId,
  sanitizeDuration,
  sanitizeFlags,
  sanitizeHttpStatus,
  sanitizeMeasures,
} from './observability.sanitizer';

/** Lo que devuelve `measure`, para que quien mide no tenga que recordar nada. */
export interface MeasuredSpan {
  readonly traceId: string;
  /** Cierra el tramo. Si se le pasa un error, además lo registra. */
  end(outcome?: { readonly error?: unknown; readonly flags?: readonly string[] }): number;
}

/**
 * La puerta de entrada a la observabilidad de Scriptoria.
 *
 * Una sola dependencia que inyectar y seis métodos. La forma del evento, la
 * severidad, el muestreo, la sanitización, el agrupado y el envío son asunto
 * de esta capa; quien instrumenta solo dice **qué pasó**.
 *
 * Contrato que esta clase cumple sin excepciones, porque es lo que permite
 * llamarla desde el camino de guardado de una obra:
 *
 *   · Ningún método lanza. Ninguno. El cuerpo entero va dentro de un `try`.
 *   · Ningún método devuelve una promesa que haya que esperar.
 *   · Ningún método recibe texto libre que pueda acabar en la base de datos.
 *
 * El último punto es el que da forma a la API: no existe `log(mensaje)`. Se
 * registra un **código** del catálogo, y si hace falta uno nuevo se añade a
 * `observability.models.ts` donde la revisión de código lo ve.
 */
@Injectable({ providedIn: 'root' })
export class ObservabilityService {
  private readonly config = inject(ObservabilityConfigService);
  private readonly transport = inject(ObservabilityTransport);
  private readonly trail = new BreadcrumbTrail();

  /** Módulo activo. Lo fija el shell al navegar; el resto lo hereda. */
  private activeModule: ObservabilityModule = 'OTHER';

  /** Contadores locales, para el panel de diagnóstico y para las pruebas. */
  readonly stats = signal({ recorded: 0, suppressed: 0, dropped: 0 });

  private started = false;

  /**
   * Arranca la capa.
   *
   * Idempotente y síncrono. Lo único que hace es reenviar lo que quedó de la
   * ejecución anterior y dejar constancia de que hubo un arranque, que es la
   * línea base para calcular sesiones sin fallos.
   */
  start(): void {
    if (this.started) return;
    this.started = true;
    try {
      this.transport.replayPersisted();
      this.event({
        code: 'APP_SESSION_STARTED',
        module: 'OTHER',
        flags: [this.config.platform === 'WEB' ? 'web' : 'native', 'cold-start'],
      });
    } catch {
      // Un arranque de la observabilidad que falla no es un arranque de la app
      // que falla.
    }
  }

  /** Fija el módulo que se atribuirá a los eventos sin módulo explícito. */
  setModule(module: ObservabilityModule): void {
    this.activeModule = module;
    this.trail.add(breadcrumb('ROUTE_CHANGE', module, module.toLowerCase()));
  }

  get module(): ObservabilityModule {
    return this.activeModule;
  }

  /** Deja una miga de pan. No envía nada: acompaña al próximo evento. */
  breadcrumb(
    code: ObservabilityBreadcrumb['code'],
    detail?: string | null,
    module: ObservabilityModule = this.activeModule,
  ): void {
    try {
      this.trail.add(breadcrumb(code, module, detail ?? null));
    } catch {
      // Ignorado a propósito.
    }
  }

  /**
   * Registra un evento del catálogo.
   *
   * Es el método que usan todos los demás. Devuelve el `traceId` con el que
   * quedó registrado, por si quien llama quiere enseñárselo al usuario en un
   * mensaje de soporte.
   */
  event(input: ObservabilityEventInput): string {
    const traceId = input.traceId ?? currentTraceId() ?? newTraceId();
    try {
      const event = this.build(input, traceId);
      if (!event) return traceId;
      this.transport.enqueue(event);
      this.stats.update(current => ({
        ...current,
        recorded: current.recorded + 1,
        dropped: this.transport.queue.dropped,
      }));
      if (this.config.debugConsole) {
        console.debug('[observability]', event.code, event.severity, event.fingerprint, event.measures);
      }
      return traceId;
    } catch {
      return traceId;
    }
  }

  /**
   * Registra un error ya capturado.
   *
   * Pensado para el `catch`: pasa el error tal cual —`unknown`, un string, un
   * `PostgrestError`— y la capa extrae lo publicable.
   */
  error(code: ObservabilityEventCode, error: unknown, input: Omit<ObservabilityEventInput, 'code' | 'error'> = {}): string {
    return this.event({ ...input, code, error });
  }

  /** Igual que `error`, pero fuerza el nivel para un caso excepcional. */
  at(level: ObservabilityLevel, code: ObservabilityEventCode, input: Omit<ObservabilityEventInput, 'code' | 'level'> = {}): string {
    return this.event({ ...input, code, level });
  }

  /**
   * Abre un tramo medido y una traza.
   *
   * Uso previsto:
   *
   * ```ts
   * const span = observability.measure('document-save', 'EDITOR');
   * try { await save(); span.end(); }
   * catch (error) { span.end({ error }); throw error; }
   * ```
   *
   * `end` no vuelve a lanzar y es seguro llamarlo dos veces.
   */
  measure(operation: string, module: ObservabilityModule = this.activeModule): MeasuredSpan {
    const context = beginTrace(operation);
    let closed = false;
    return {
      traceId: context.traceId,
      end: (outcome = {}) => {
        if (closed) return 0;
        closed = true;
        const durationMs = endTrace(context);
        try {
          if (outcome.error !== undefined) {
            this.event({
              code: 'PERFORMANCE_SPAN',
              module,
              level: 'ERROR',
              traceId: context.traceId,
              durationMs,
              error: outcome.error,
              flags: outcome.flags,
              fingerprintHint: context.operation,
            });
          } else {
            this.event({
              code: 'PERFORMANCE_SPAN',
              module,
              traceId: context.traceId,
              durationMs,
              flags: outcome.flags,
              fingerprintHint: context.operation,
              measures: { latencyMs: durationMs },
            });
          }
        } catch {
          // El tramo ya está cerrado; su registro es lo único que se pierde.
        }
        return durationMs;
      },
    };
  }

  /**
   * Envuelve una promesa y registra su resultado.
   *
   * **Reemite el error original** tras registrarlo. Instrumentar no cambia el
   * comportamiento del código instrumentado: si la operación falla, quien la
   * llamó recibe exactamente el mismo error que habría recibido sin esta capa.
   */
  async track<T>(
    operation: string,
    action: (traceId: string) => Promise<T>,
    options: { readonly module?: ObservabilityModule; readonly failureCode?: ObservabilityEventCode } = {},
  ): Promise<T> {
    const span = this.measure(operation, options.module);
    try {
      const result = await action(span.traceId);
      span.end();
      return result;
    } catch (error) {
      const durationMs = span.end({ error: options.failureCode ? undefined : error });
      if (options.failureCode) {
        this.event({
          code: options.failureCode,
          module: options.module,
          traceId: span.traceId,
          durationMs,
          error,
          fingerprintHint: operation,
        });
      }
      throw error;
    }
  }

  /** Fuerza el envío. Para el cierre de la app y para las pruebas. */
  flush(): Promise<unknown> {
    try {
      return this.transport.flush();
    } catch {
      return Promise.resolve();
    }
  }

  /** Lo pendiente de enviar. Alimenta la pantalla de diagnóstico local. */
  pending(): readonly ObservabilityEvent[] {
    try {
      return this.transport.queue.snapshot().map(group => group.event);
    } catch {
      return [];
    }
  }

  /**
   * Construye el evento completo, o devuelve `null` si no debe enviarse.
   *
   * Aquí viven las tres decisiones de volumen —consentimiento, muestreo y cupo
   * por minuto— y todas comparten la misma excepción: los eventos esenciales no
   * las atraviesan, las ignoran. Un fallo de escritura local no se descarta
   * nunca, por ningún motivo.
   */
  private build(input: ObservabilityEventInput, traceId: string): ObservabilityEvent | null {
    const code = input.code;
    const domain = domainOf(code);
    const module = input.module ?? this.activeModule;
    const level = input.level ?? levelOf(code);
    const severity = input.severity ?? severityOf(code);
    const essential = isEssential(code);

    const described = describeError(input.error, domain);
    const appVersion = this.config.appVersion();
    const print = fingerprint({
      code,
      module,
      errorName: described.errorName,
      errorCode: described.errorCode,
      httpStatus: sanitizeHttpStatus(input.httpStatus) ?? described.httpStatus,
      hint: input.fingerprintHint ?? null,
      appVersion,
    });

    if (!essential && !this.admit(level, print)) {
      this.stats.update(current => ({ ...current, suppressed: current.suppressed + 1 }));
      return null;
    }

    const flags = sanitizeFlags([
      ...(input.flags ?? []),
      ...(this.config.optionalTelemetryAllowed ? [] : ['consent-limited']),
    ]);

    return {
      eventId: randomId(),
      code,
      level,
      severity,
      domain,
      module,
      traceId,
      correlationId: sanitizeCorrelationId(input.correlationId),
      runId: this.config.runId,
      occurredAt: new Date().toISOString(),
      platform: this.config.platform,
      appVersion,
      channel: this.config.channel,
      osVersion: this.config.osVersion,
      fingerprint: print,
      durationMs: sanitizeDuration(input.durationMs),
      attempt: sanitizeDuration(input.attempt, 1_000),
      httpStatus: sanitizeHttpStatus(input.httpStatus) ?? described.httpStatus,
      errorName: described.errorName,
      errorCode: described.errorCode,
      errorSignature: described.errorSignature,
      measures: sanitizeMeasures({
        ...input.measures,
        ...(input.durationMs !== undefined && input.measures?.['latencyMs'] === undefined
          ? { latencyMs: input.durationMs }
          : {}),
      }),
      flags,
      breadcrumbs: sanitizeBreadcrumbs(
        this.trail.recent(OBSERVABILITY_LIMITS.breadcrumbsPerEvent),
      ),
    };
  }

  /** Las tres puertas que atraviesa un evento no esencial. */
  private admit(level: ObservabilityLevel, print: string): boolean {
    if (!this.config.enabled) return false;
    // Lo informativo y lo de depuración es diagnóstico opcional por
    // definición: describe cómo va de rápido, no que algo se haya roto.
    if ((level === 'INFO' || level === 'DEBUG') && !this.config.optionalTelemetryAllowed) return false;
    const rate = level === 'INFO' || level === 'DEBUG'
      ? this.config.performanceSampleRate
      : this.config.sampleRate;
    if (!this.config.sampled(print, rate)) return false;
    return this.config.withinRateLimit();
  }
}
