import { randomId } from './observability.config';
import { sanitizeCorrelationId } from './observability.sanitizer';

/**
 * Trazas: el hilo que une lo que pasó en el móvil con lo que pasó en el
 * servidor.
 *
 * Sin esto, diagnosticar «el guardado falló» significa buscar a ciegas en los
 * registros de una Edge Function el momento aproximado en que alguien, en
 * algún sitio, tuvo un problema. Con esto, el evento del cliente y la línea
 * del servidor comparten un identificador y la búsqueda es exacta.
 *
 * La cabecera elegida es `x-scriptoria-trace-id`. Supabase deja pasar
 * cabeceras arbitrarias a las Edge Functions, pero **no** a PostgREST, así que
 * para las RPC la traza viaja como argumento cuando el procedimiento lo acepta
 * y, si no, se queda en el cliente: el evento sigue siendo útil, solo pierde
 * el salto al servidor. Prometer correlación universal donde el protocolo no
 * la permite sería mentir en la documentación.
 */
export const TRACE_HEADER = 'x-scriptoria-trace-id';

/** Cabecera por la que un servidor devuelve su propio identificador. */
export const CORRELATION_HEADER = 'x-scriptoria-correlation-id';

export interface TraceContext {
  readonly traceId: string;
  /** Operación que abrió la traza, en minúsculas y con guiones. */
  readonly operation: string;
  readonly startedAt: number;
}

/**
 * La traza activa.
 *
 * Una variable de módulo y no un `AsyncLocalStorage`: el navegador no tiene
 * contexto asíncrono, y las alternativas —`zone.js` o pasar la traza por cada
 * firma— cuestan más de lo que resuelven. El alcance real es «la operación que
 * el usuario acaba de iniciar», que en una aplicación de un solo hilo y con
 * una sola interacción a la vez es suficiente. Las operaciones concurrentes
 * que necesiten certeza llevan su traza explícita en el evento.
 */
let active: TraceContext | null = null;

export function newTraceId(): string {
  return randomId();
}

/** Abre una traza y la deja activa. Devuelve cómo cerrarla. */
export function beginTrace(operation: string, traceId = newTraceId()): TraceContext {
  const previous = active;
  const context: TraceContext = {
    traceId,
    operation: normalizeOperation(operation),
    startedAt: Date.now(),
  };
  active = context;
  // Restaurar la anterior en lugar de poner `null` permite anidar sin que una
  // operación interna deje a la externa sin traza al terminar.
  restoreQueue.set(context, previous);
  return context;
}

const restoreQueue = new WeakMap<TraceContext, TraceContext | null>();

export function endTrace(context: TraceContext): number {
  if (active === context) active = restoreQueue.get(context) ?? null;
  restoreQueue.delete(context);
  return Math.max(0, Date.now() - context.startedAt);
}

export function currentTrace(): TraceContext | null {
  return active;
}

export function currentTraceId(): string | null {
  return active?.traceId ?? null;
}

/** Para pruebas y para el arranque: deja el contexto limpio. */
export function resetTrace(): void {
  active = null;
}

/**
 * Cabeceras que llevan la traza al servidor.
 *
 * Se pasan a `supabase.functions.invoke(..., { headers })` y a cualquier
 * `fetch` propio. No incluyen autorización: de eso se encarga el cliente de
 * Supabase.
 */
export function traceHeaders(traceId: string | null = currentTraceId()): Record<string, string> {
  return traceId ? { [TRACE_HEADER]: traceId } : {};
}

/** Lee el identificador que devolvió el servidor, si lo devolvió. */
export function readCorrelationId(headers: Headers | null | undefined): string | null {
  if (!headers || typeof headers.get !== 'function') return null;
  return sanitizeCorrelationId(headers.get(CORRELATION_HEADER) ?? headers.get(TRACE_HEADER));
}

function normalizeOperation(operation: string): string {
  return operation
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '')
    .slice(0, 48) || 'operation';
}
