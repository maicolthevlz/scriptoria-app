import { Injectable, inject } from '@angular/core';

import { configurationError, supabase } from '../services';
import { ObservabilityConfigService } from './observability.config';
import { EventQueue, toWireEvent, type IncidentGroup } from './observability.buffer';
import {
  OBSERVABILITY_LIMITS,
  isEssential,
  type ObservabilityEvent,
} from './observability.models';

/** Procedimiento de ingesta. El contrato está en la migración que lo crea. */
export const INGEST_RPC = 'record_client_observability_events';

const STORE_KEY = 'scriptoria.observability.pending.v1';

export interface FlushOutcome {
  readonly sent: number;
  readonly failed: number;
  readonly skipped: boolean;
}

/**
 * El camino de salida de los eventos.
 *
 * Tres reglas, y las tres existen porque la alternativa ya ha arruinado
 * aplicaciones ajenas:
 *
 *   1. **Nunca lanza.** Cada método está envuelto. Una capa de observabilidad
 *      que propaga su propio fallo convierte un problema de diagnóstico en una
 *      pérdida de datos, que es literalmente lo contrario de su trabajo.
 *
 *   2. **Nunca bloquea.** No se espera el `flush` en ningún camino de usuario.
 *      El guardado de un capítulo no depende de que un `insert` de telemetría
 *      responda.
 *
 *   3. **Lo esencial sobrevive al proceso.** Los eventos de pérdida de datos se
 *      escriben en `localStorage` antes de intentar enviarse. Si la aplicación
 *      muere —y si se ha registrado un fallo de escritura local, morir es una
 *      posibilidad real— el aviso se envía en el siguiente arranque.
 */
@Injectable({ providedIn: 'root' })
export class ObservabilityTransport {
  private readonly config = inject(ObservabilityConfigService);

  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private inFlight: Promise<FlushOutcome> | null = null;
  private consecutiveFailures = 0;
  private nextAttemptAt = 0;

  readonly queue = new EventQueue();

  /**
   * Encola y programa el envío.
   *
   * Lo esencial se envía en cuanto se puede; el resto espera a juntar lote o a
   * que pasen cinco segundos, igual que hace la telemetría de rendimiento que
   * ya existía. Agrupar ahorra invocaciones, y la cuota gratuita de Supabase es
   * un recurso finito que esta capa no debe consumir sola.
   */
  enqueue(event: ObservabilityEvent): void {
    try {
      if (isEssential(event.code)) this.persist(event);
      const admission = this.queue.admit(event);
      if (!admission.admitted) return;
      if (isEssential(event.code) || this.queue.size >= OBSERVABILITY_LIMITS.batchSize) {
        void this.flush();
        return;
      }
      this.flushTimer ??= setTimeout(() => void this.flush(), 5_000);
    } catch {
      // Ni la cola ni el almacenamiento pueden tumbar a quien nos llamó.
    }
  }

  /**
   * Envía un lote. Seguro de llamar en cualquier momento y en paralelo.
   *
   * Si ya hay un envío en vuelo devuelve el mismo, en lugar de abrir un segundo
   * y duplicar filas.
   */
  flush(): Promise<FlushOutcome> {
    if (this.inFlight) return this.inFlight;
    this.inFlight = this.runFlush().finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }

  /**
   * Reenvía lo que quedó guardado de una ejecución anterior.
   *
   * Se llama una vez al arrancar. Los eventos recuperados se marcan con el
   * token `replayed` para que nadie confunda la hora de llegada con la hora
   * del incidente al leer el panel.
   */
  replayPersisted(): void {
    try {
      const stored = this.readStore();
      if (!stored.length) return;
      this.writeStore([]);
      for (const event of stored) {
        this.queue.admit({
          ...event,
          flags: event.flags.includes('replayed') ? event.flags : [...event.flags, 'replayed'].sort(),
        });
      }
      void this.flush();
    } catch {
      // Un depósito ilegible se descarta: se pierde el histórico de una
      // ejecución, no la siguiente.
      this.clearStore();
    }
  }

  private async runFlush(): Promise<FlushOutcome> {
    if (this.flushTimer !== null) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    // Sin Supabase configurado no hay destino. Se conserva la cola: una build
    // local mal configurada no debe tirar los eventos de una sesión de QA.
    if (!this.config.enabled || configurationError) return { sent: 0, failed: 0, skipped: true };
    if (Date.now() < this.nextAttemptAt) return { sent: 0, failed: 0, skipped: true };

    const batch = this.queue.take();
    if (!batch.length) return { sent: 0, failed: 0, skipped: false };

    const payload = batch.map(toWireEvent);
    try {
      const { error } = await supabase.rpc(INGEST_RPC, { events: payload });
      if (error) return this.handleFailure(batch, error);
      this.consecutiveFailures = 0;
      this.nextAttemptAt = 0;
      this.forgetPersisted(payload);
      if (this.queue.size > 0) this.flushTimer ??= setTimeout(() => void this.flush(), 1_000);
      return { sent: payload.length, failed: 0, skipped: false };
    } catch (error) {
      return this.handleFailure(batch, error);
    }
  }

  /**
   * Un lote que no salió.
   *
   * Se devuelve a la cola y se aplica una espera creciente. El tope de cinco
   * minutos es deliberado: con el backend caído, insistir cada segundo desde
   * miles de dispositivos es una denegación de servicio escrita por nosotros
   * mismos. Los eventos esenciales ya están en disco, así que esperar no los
   * pierde.
   */
  private handleFailure(batch: readonly IncidentGroup[], _error: unknown): FlushOutcome {
    this.consecutiveFailures += 1;
    const backoff = Math.min(300_000, 2_000 * 2 ** (this.consecutiveFailures - 1));
    this.nextAttemptAt = Date.now() + backoff;
    this.queue.restore(batch);
    if (this.config.debugConsole) {
      console.warn('[observability] lote no enviado; reintento en', backoff, 'ms');
    }
    this.flushTimer ??= setTimeout(() => void this.flush(), backoff);
    return { sent: 0, failed: batch.length, skipped: false };
  }

  // --- Depósito persistente -------------------------------------------------

  private persist(event: ObservabilityEvent): void {
    try {
      const stored = this.readStore().filter(item => item.eventId !== event.eventId);
      stored.push(event);
      // Se conservan los más recientes: en una cascada de fallos de escritura,
      // los últimos describen mejor el estado en que quedó el dispositivo.
      this.writeStore(stored.slice(-OBSERVABILITY_LIMITS.persistedEvents));
    } catch {
      // Cuota agotada o modo privado. El evento sigue en la cola en memoria.
    }
  }

  private forgetPersisted(sent: readonly ObservabilityEvent[]): void {
    try {
      const delivered = new Set(sent.map(event => event.eventId));
      const stored = this.readStore();
      if (!stored.length) return;
      const remaining = stored.filter(event => !delivered.has(event.eventId));
      if (remaining.length !== stored.length) this.writeStore(remaining);
    } catch {
      // Un depósito que no se puede limpiar provoca un reenvío duplicado en el
      // siguiente arranque. La ingesta es idempotente por `eventId`, así que el
      // peor caso es una fila que el servidor ignora.
    }
  }

  private readStore(): ObservabilityEvent[] {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isWireEvent);
  }

  private writeStore(events: readonly ObservabilityEvent[]): void {
    if (typeof localStorage === 'undefined') return;
    if (!events.length) {
      localStorage.removeItem(STORE_KEY);
      return;
    }
    localStorage.setItem(STORE_KEY, JSON.stringify(events));
  }

  private clearStore(): void {
    try {
      if (typeof localStorage !== 'undefined') localStorage.removeItem(STORE_KEY);
    } catch {
      // Nada más que hacer.
    }
  }
}

/**
 * Valida lo que sale del depósito.
 *
 * `localStorage` es escribible por cualquier script de la página, así que lo
 * leído se trata como entrada hostil: si no tiene la forma de un evento, no se
 * reenvía. Sin esto, un depósito manipulado podría inyectar filas con
 * contenido arbitrario en nuestra base de datos usando el token del usuario.
 */
function isWireEvent(value: unknown): value is ObservabilityEvent {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return typeof row['eventId'] === 'string'
    && typeof row['code'] === 'string'
    && typeof row['fingerprint'] === 'string'
    && typeof row['occurredAt'] === 'string'
    && typeof row['runId'] === 'string'
    && typeof row['traceId'] === 'string'
    && typeof row['appVersion'] === 'string'
    && Array.isArray(row['flags'])
    && Array.isArray(row['breadcrumbs'])
    && !!row['measures'] && typeof row['measures'] === 'object' && !Array.isArray(row['measures']);
}
