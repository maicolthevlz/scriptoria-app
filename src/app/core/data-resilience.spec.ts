/**
 * Lo que más se prueba aquí es cuándo NO reintentar.
 *
 * Un reintento de más sobre una operación no idempotente duplica un efecto y
 * añade carga justo donde ya hay saturación. Uno de menos solo enseña un error
 * que el usuario resuelve pulsando otra vez. La asimetría es deliberada.
 */

import { describe, expect, it } from 'vitest';

import {
  QueryTimeoutError,
  backoffDelay,
  isRetryable,
  runQuery,
  withTimeout,
} from './data-resilience';

const noSleep = () => Promise.resolve();

describe('qué se reintenta', () => {
  it('never retries a business conflict even with a misleading timeout or 503', async () => {
    const conflict = { code: 'PT409', message: 'timeout while resolving conflict', status: 503 };
    expect(isRetryable(conflict)).toBe(false);
    let calls = 0;
    await expect(runQuery('save', async () => { calls++; throw conflict; }, { sleep: noSleep }))
      .rejects.toBe(conflict);
    expect(calls).toBe(1);
  });
  it('un fallo de red, que es el caso transitorio típico', () => {
    expect(isRetryable({ name: 'TypeError', message: 'Failed to fetch' })).toBe(true);
  });

  it('un 503 o un 429: el servidor está pidiendo que esperemos', () => {
    expect(isRetryable({ status: 503 })).toBe(true);
    expect(isRetryable({ status: 429 })).toBe(true);
    expect(isRetryable({ status: 504 })).toBe(true);
  });

  it('NUNCA una violación de unicidad: la fila ya existe', () => {
    expect(isRetryable({ code: '23505' })).toBe(false);
  });

  it('NUNCA una clave ajena o un check: repetirlo no lo arregla', () => {
    expect(isRetryable({ code: '23503' })).toBe(false);
    expect(isRetryable({ code: '23514' })).toBe(false);
  });

  it('NUNCA un fallo de permisos: solo multiplicaría el rechazo', () => {
    expect(isRetryable({ code: '42501' })).toBe(false);
    expect(isRetryable({ code: 'PGRST301' })).toBe(false);
  });

  it('NUNCA un 4xx de validación', () => {
    expect(isRetryable({ status: 400 })).toBe(false);
    expect(isRetryable({ status: 404 })).toBe(false);
  });

  it('el código manda sobre el estado HTTP', () => {
    // PostgREST devuelve 500 con código de constraint. Reintentarlo sería
    // fiarse del envoltorio en vez del motivo real.
    expect(isRetryable({ status: 500, code: '23505' })).toBe(false);
  });

  it('ante un error irreconocible, no se reintenta', () => {
    expect(isRetryable({ message: 'algo raro' })).toBe(false);
    expect(isRetryable(null)).toBe(false);
  });
});

describe('el backoff', () => {
  it('crece exponencialmente', () => {
    const fixed = () => 1;
    expect(backoffDelay(1, 250, fixed)).toBe(250);
    expect(backoffDelay(2, 250, fixed)).toBe(500);
    expect(backoffDelay(3, 250, fixed)).toBe(1000);
  });

  it('tiene techo, para no dejar al usuario esperando', () => {
    expect(backoffDelay(20, 250, () => 1)).toBeLessThanOrEqual(4000);
  });

  it('aplica jitter, que es lo que evita la estampida', () => {
    // Sin jitter, cien clientes que fallan a la vez reintentan en el mismo
    // milisegundo y reproducen la saturación que los tumbó.
    expect(backoffDelay(3, 250, () => 0)).toBe(500);
    expect(backoffDelay(3, 250, () => 1)).toBe(1000);
  });
});

describe('el plazo', () => {
  it('abandona si la tarea no termina', async () => {
    await expect(
      withTimeout('prueba', () => new Promise(() => undefined), 20),
    ).rejects.toBeInstanceOf(QueryTimeoutError);
  });

  it('deja pasar lo que termina a tiempo', async () => {
    expect(await withTimeout('prueba', async () => 'ok', 500)).toBe('ok');
  });

  it('entrega una señal de cancelación a la tarea', async () => {
    let seen: AbortSignal | null = null;
    await withTimeout('prueba', async signal => { seen = signal; return 1; }, 500);
    expect(seen).toBeInstanceOf(AbortSignal);
  });
});

describe('la ejecución completa', () => {
  it('devuelve a la primera cuando todo va bien', async () => {
    const result = await runQuery('prueba', async () => 42, { sleep: noSleep });
    expect(result.value).toBe(42);
    expect(result.attempts).toBe(1);
  });

  it('reintenta un fallo transitorio y acaba bien', async () => {
    let calls = 0;
    const result = await runQuery('prueba', async () => {
      calls += 1;
      if (calls < 3) throw { status: 503 };
      return 'listo';
    }, { sleep: noSleep, random: () => 0.5 });

    expect(result.value).toBe('listo');
    expect(result.attempts).toBe(3);
  });

  it('se rinde enseguida ante un error fatal', async () => {
    let calls = 0;
    await expect(runQuery('prueba', async () => {
      calls += 1;
      throw { code: '23505' };
    }, { sleep: noSleep })).rejects.toBeDefined();

    expect(calls).toBe(1);
  });

  it('no reintenta una operación no idempotente', async () => {
    let calls = 0;
    await expect(runQuery('escritura', async () => {
      calls += 1;
      throw { status: 503 };
    }, { idempotent: false, sleep: noSleep })).rejects.toBeDefined();

    // Un 503 puede significar que la escritura SÍ llegó y se perdió la
    // respuesta. Repetirla duplicaría el efecto.
    expect(calls).toBe(1);
  });

  it('no reintenta tras agotar el plazo', async () => {
    let calls = 0;
    await expect(runQuery('lenta', () => {
      calls += 1;
      return new Promise(() => undefined);
    }, { timeoutMs: 20, sleep: noSleep })).rejects.toBeInstanceOf(QueryTimeoutError);

    // Si tardó demasiado, volverá a tardar: repetirla añade carga donde ya
    // hay saturación.
    expect(calls).toBe(1);
  });

  it('respeta el número máximo de intentos', async () => {
    let calls = 0;
    await expect(runQuery('prueba', async () => {
      calls += 1;
      throw { status: 500 };
    }, { maxAttempts: 2, sleep: noSleep })).rejects.toBeDefined();

    expect(calls).toBe(2);
  });

  it('mide cuánto ha costado', async () => {
    const result = await runQuery('prueba', async () => 1, { sleep: noSleep });
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });
});
