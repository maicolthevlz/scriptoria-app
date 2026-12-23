/* ═══════════════════════════════════════════════════════════════════
   RESILIENCIA DE DATOS — timeouts, reintentos y medición

   Auditoría de conexiones: Angular NO abre conexiones a PostgreSQL. Habla
   HTTP con PostgREST, que mantiene su propio pool. Cien usuarios concurrentes
   son cien peticiones HTTP contra un pool compartido y pequeño, no cien
   conexiones.

   La consecuencia práctica: el peligro no es abrir conexiones, es RETENERLAS.
   Una consulta lenta ocupa una ranura del pool y las demás esperan. Por eso
   este fichero prefiere abandonar pronto a esperar indefinidamente: un
   cliente que cancela libera la ranura antes.

   El corte duro vive en el servidor (`statement_timeout` por rol). Esto es la
   mitad del cliente: cancelar, reintentar solo lo seguro y dejar medida.
   ═══════════════════════════════════════════════════════════════════ */

/** Por debajo del `statement_timeout` de 8 s: el cliente cede primero. */
import { isDocumentVersionConflict } from './document-version-conflict';

export const DEFAULT_QUERY_TIMEOUT_MS = 10_000;

export const DEFAULT_MAX_ATTEMPTS = 3;

/**
 * Códigos de PostgREST/PostgreSQL que NO deben reintentarse jamás.
 *
 * Reintentar una violación de unicidad no la arregla: la fila ya existe. Y
 * reintentar un fallo de autorización solo multiplica el rechazo. Un reintento
 * ciego sobre estos casos convierte un error en una tormenta.
 */
const FATAL_CODES: ReadonlySet<string> = new Set([
  '23505', // unique_violation
  '23503', // foreign_key_violation
  '23502', // not_null_violation
  '23514', // check_violation
  '22P02', // invalid_text_representation
  '42501', // insufficient_privilege
  '42703', // undefined_column
  'PGRST116', // no rows / single() sin resultado
  'PGRST202', // función inexistente
  'PGRST301', // JWT inválido
]);

/** Estados HTTP que sí merecen otro intento: el servidor pide esperar. */
const RETRYABLE_STATUS: ReadonlySet<number> = new Set([408, 429, 500, 502, 503, 504]);

export interface QueryFailure {
  readonly code?: string;
  readonly status?: number;
  readonly message?: string;
  readonly name?: string;
}

/**
 * Si merece la pena reintentar.
 *
 * El sesgo es conservador: ante un error irreconocible NO se reintenta. Un
 * reintento de más sobre una operación no idempotente puede duplicar un
 * efecto; un reintento de menos solo muestra un error que el usuario puede
 * resolver pulsando otra vez.
 */
export function isRetryable(error: unknown): boolean {
  if (!error) return false;
  if (isDocumentVersionConflict(error)) return false;

  const failure = error as QueryFailure;

  if (failure.code && FATAL_CODES.has(failure.code)) return false;
  if (typeof failure.status === 'number') return RETRYABLE_STATUS.has(failure.status);

  // Fallo de red: `fetch` rechaza con TypeError sin estado ni código.
  if (failure.name === 'TypeError') return true;
  if (failure.name === 'AbortError') return false;

  const message = (failure.message ?? '').toLowerCase();
  return /network|fetch failed|timeout|temporarily|connection/u.test(message);
}

/**
 * Espera antes del siguiente intento: exponencial con jitter.
 *
 * El jitter no es un adorno. Sin él, cien clientes que fallan por la misma
 * saturación reintentan todos en el mismo milisegundo y la reproducen. Con él,
 * la carga se reparte y el servidor tiene ocasión de recuperarse.
 */
export function backoffDelay(attempt: number, baseMs = 250, random: () => number = Math.random): number {
  const safeAttempt = Math.max(1, Math.floor(attempt));
  const exponential = Math.min(4_000, baseMs * 2 ** (safeAttempt - 1));
  // Jitter completo: entre el 50 % y el 100 % del retardo calculado.
  return Math.round(exponential * (0.5 + random() * 0.5));
}

export class QueryTimeoutError extends Error {
  override readonly name = 'QueryTimeoutError';
  constructor(readonly flow: string, readonly timeoutMs: number) {
    super(`La operación «${flow}» superó ${timeoutMs} ms.`);
  }
}

/** Abandona pasado el plazo en lugar de esperar a que el servidor conteste. */
export async function withTimeout<T>(
  flow: string,
  task: (signal: AbortSignal) => Promise<T>,
  timeoutMs = DEFAULT_QUERY_TIMEOUT_MS,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await Promise.race([
      task(controller.signal),
      new Promise<never>((_, reject) => {
        controller.signal.addEventListener(
          'abort',
          () => reject(new QueryTimeoutError(flow, timeoutMs)),
          { once: true },
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export interface RunQueryOptions {
  readonly timeoutMs?: number;
  readonly maxAttempts?: number;
  /**
   * Solo se reintenta lo idempotente. Las lecturas lo son; una escritura hay
   * que declararla explícitamente, y por defecto se asume que NO lo es.
   */
  readonly idempotent?: boolean;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly random?: () => number;
}

export interface QueryOutcome<T> {
  readonly value: T;
  readonly attempts: number;
  readonly durationMs: number;
}

/**
 * Ejecuta una operación de datos con plazo, reintento y medición.
 *
 * Devuelve también cuántos intentos y cuánto tardó, para poder alimentar las
 * métricas sin envolver cada llamada dos veces.
 */
export async function runQuery<T>(
  flow: string,
  task: (signal: AbortSignal) => Promise<T>,
  options: RunQueryOptions = {},
): Promise<QueryOutcome<T>> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_QUERY_TIMEOUT_MS;
  const maxAttempts = options.idempotent === false ? 1 : Math.max(1, options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS);
  const sleep = options.sleep ?? (ms => new Promise<void>(resolve => setTimeout(resolve, ms)));
  const started = Date.now();

  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const value = await withTimeout(flow, task, timeoutMs);
      return { value, attempts: attempt, durationMs: Date.now() - started };
    } catch (error) {
      lastError = error;

      // Agotar el plazo no se reintenta: si la consulta tardó demasiado, es
      // muy probable que vuelva a tardar, y repetirla añade carga justo donde
      // ya hay saturación.
      if (error instanceof QueryTimeoutError) break;
      if (attempt >= maxAttempts || !isRetryable(error)) break;

      await sleep(backoffDelay(attempt, 250, options.random));
    }
  }

  throw lastError;
}
