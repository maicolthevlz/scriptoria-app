import { Injector, signal } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * El transporte, probado contra un Supabase falso.
 *
 * Lo que se verifica aquí no es que un `insert` funcione —eso lo prueba la base
 * de datos— sino las tres promesas que hacen que esta capa pueda vivir en el
 * camino de guardado de una obra: que un proveedor caído no rompa nada, que lo
 * esencial sobreviva al cierre del proceso y que un reenvío no duplique filas.
 */
const rpc = vi.fn();
let configurationErrorValue = false;

vi.mock('../services', () => ({
  get configurationError() {
    return configurationErrorValue;
  },
  supabase: {
    rpc: (...args: unknown[]) => rpc(...args),
  },
}));

const { INGEST_RPC, ObservabilityTransport } = await import('./observability.transport');
const { ObservabilityConfigService } = await import('./observability.config');
const { domainOf, severityOf, levelOf } = await import('./observability.models');
type ObservabilityEvent = import('./observability.models').ObservabilityEvent;
type ObservabilityEventCode = import('./observability.models').ObservabilityEventCode;

/** `localStorage` de mentira, con cuota conmutable para probar el modo privado. */
class MemoryStorage {
  private readonly map = new Map<string, string>();
  failWrites = false;

  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    if (this.failWrites) throw new DOMException('QuotaExceededError');
    this.map.set(key, value);
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  get length(): number {
    return this.map.size;
  }

  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null;
  }

  clear(): void {
    this.map.clear();
  }
}

let storage: MemoryStorage;

function event(code: ObservabilityEventCode, overrides: Partial<ObservabilityEvent> = {}): ObservabilityEvent {
  return {
    eventId: overrides.eventId ?? `event-${code}-${Math.random().toString(16).slice(2)}`,
    code,
    level: levelOf(code),
    severity: severityOf(code),
    domain: domainOf(code),
    module: 'OFFLINE',
    traceId: 'trace-0123456789',
    correlationId: null,
    runId: 'run-0123456789',
    occurredAt: '2026-10-28T23:00:00.000Z',
    platform: 'ANDROID',
    appVersion: '1.1.4',
    channel: 'PRODUCTION',
    osVersion: 'Android 14',
    fingerprint: overrides.fingerprint ?? `${code.toLowerCase()}-aaaaaaaa`,
    durationMs: null,
    attempt: null,
    httpStatus: null,
    errorName: null,
    errorCode: null,
    errorSignature: null,
    measures: {},
    flags: [],
    breadcrumbs: [],
    ...overrides,
  } as ObservabilityEvent;
}

function transport(): InstanceType<typeof ObservabilityTransport> {
  const injector = Injector.create({
    providers: [
      {
        provide: ObservabilityConfigService,
        useValue: {
          enabled: true,
          debugConsole: false,
          appVersion: signal('1.1.4'),
        } as unknown as InstanceType<typeof ObservabilityConfigService>,
      },
      { provide: ObservabilityTransport, useClass: ObservabilityTransport, deps: [] },
    ],
  });
  return injector.get(ObservabilityTransport);
}

beforeEach(() => {
  vi.useFakeTimers();
  rpc.mockReset();
  rpc.mockResolvedValue({ data: 1, error: null });
  configurationErrorValue = false;
  storage = new MemoryStorage();
  vi.stubGlobal('localStorage', storage);
});

afterEach(() => {
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('transporte: envío', () => {
  it('envía los eventos esenciales de inmediato, sin esperar a juntar lote', async () => {
    const sink = transport();
    sink.enqueue(event('LOCAL_WRITE_FAILED'));
    await vi.advanceTimersByTimeAsync(0);

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls[0]?.[0]).toBe(INGEST_RPC);
    expect((rpc.mock.calls[0]?.[1] as { events: unknown[] }).events).toHaveLength(1);
  });

  it('agrupa los eventos corrientes en un lote diferido en lugar de una llamada por evento', async () => {
    const sink = transport();
    for (let index = 0; index < 4; index += 1) {
      sink.enqueue(event('AD_LOAD_FAILED', { fingerprint: `ad-${index}` }));
    }
    expect(rpc).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(5_000);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect((rpc.mock.calls[0]?.[1] as { events: unknown[] }).events).toHaveLength(4);
  });

  it('no envía nada cuando Supabase no está configurado, pero conserva la cola', async () => {
    configurationErrorValue = true;
    const sink = transport();
    sink.enqueue(event('RPC_FAILED'));
    await vi.advanceTimersByTimeAsync(10_000);

    expect(rpc).not.toHaveBeenCalled();
    expect(sink.queue.size).toBe(1);
  });

  it('no abre dos envíos simultáneos para el mismo lote', async () => {
    const sink = transport();
    sink.enqueue(event('RPC_FAILED'));
    const [first, second] = [sink.flush(), sink.flush()];
    await vi.advanceTimersByTimeAsync(0);
    await Promise.all([first, second]);

    expect(rpc).toHaveBeenCalledTimes(1);
  });
});

describe('transporte: un proveedor caído no puede romper Scriptoria', () => {
  it('no propaga el error cuando la RPC devuelve un error', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'relation does not exist', code: '42P01' } });
    const sink = transport();

    expect(() => sink.enqueue(event('LOCAL_WRITE_FAILED'))).not.toThrow();
    await expect(sink.flush()).resolves.toMatchObject({ sent: 0 });
  });

  it('no propaga el error cuando la llamada lanza', async () => {
    rpc.mockRejectedValue(new Error('Failed to fetch'));
    const sink = transport();
    sink.enqueue(event('RPC_FAILED'));
    await expect(sink.flush()).resolves.toMatchObject({ failed: expect.any(Number) });
  });

  it('devuelve el lote fallido a la cola en lugar de perderlo', async () => {
    rpc.mockRejectedValue(new Error('offline'));
    const sink = transport();
    sink.enqueue(event('DATA_LOSS_RISK'));
    await vi.advanceTimersByTimeAsync(0);

    expect(sink.queue.size).toBe(1);
  });

  it('espacia los reintentos de forma creciente en lugar de insistir cada segundo', async () => {
    rpc.mockRejectedValue(new Error('offline'));
    const sink = transport();
    sink.enqueue(event('DATA_LOSS_RISK'));

    await vi.advanceTimersByTimeAsync(0);
    const afterFirst = rpc.mock.calls.length;

    // Un segundo después todavía no toca: el primer backoff son dos segundos.
    await vi.advanceTimersByTimeAsync(1_000);
    expect(rpc.mock.calls.length).toBe(afterFirst);

    await vi.advanceTimersByTimeAsync(1_500);
    expect(rpc.mock.calls.length).toBeGreaterThan(afterFirst);
  });

  it('no lanza cuando el almacenamiento local está lleno', () => {
    storage.failWrites = true;
    const sink = transport();
    expect(() => sink.enqueue(event('LOCAL_WRITE_FAILED'))).not.toThrow();
  });
});

describe('transporte: lo esencial sobrevive al cierre del proceso', () => {
  it('guarda en disco un evento esencial antes de intentar enviarlo', () => {
    rpc.mockRejectedValue(new Error('offline'));
    const sink = transport();
    sink.enqueue(event('LOCAL_WRITE_FAILED', { eventId: 'persistente-1' }));

    const stored = JSON.parse(storage.getItem('scriptoria.observability.pending.v1') ?? '[]') as unknown[];
    expect(stored).toHaveLength(1);
  });

  it('no guarda en disco un evento trivial: el depósito es para lo que importa', () => {
    const sink = transport();
    sink.enqueue(event('AD_LOAD_FAILED'));
    expect(storage.getItem('scriptoria.observability.pending.v1')).toBeNull();
  });

  it('reenvía en el siguiente arranque lo que quedó guardado, marcándolo como `replayed`', async () => {
    rpc.mockRejectedValue(new Error('offline'));
    const first = transport();
    first.enqueue(event('DATA_LOSS_RISK', { eventId: 'sobrevive-1' }));
    await vi.advanceTimersByTimeAsync(0);

    // Nueva ejecución de la app: el proceso anterior murió.
    rpc.mockResolvedValue({ data: 1, error: null });
    const second = transport();
    second.replayPersisted();
    await vi.advanceTimersByTimeAsync(0);

    const sent = (rpc.mock.calls.at(-1)?.[1] as { events: { eventId: string; flags: string[] }[] }).events;
    expect(sent[0]?.eventId).toBe('sobrevive-1');
    expect(sent[0]?.flags).toContain('replayed');
  });

  it('limpia del depósito lo que ya llegó, para no reenviarlo cada arranque', async () => {
    const sink = transport();
    sink.enqueue(event('LOCAL_WRITE_FAILED', { eventId: 'entregado-1' }));
    await vi.advanceTimersByTimeAsync(0);

    expect(storage.getItem('scriptoria.observability.pending.v1')).toBeNull();
  });

  it('descarta un depósito manipulado en lugar de reenviar filas arbitrarias', () => {
    // `localStorage` lo puede escribir cualquier script de la página. Sin esta
    // validación, un depósito falseado inyectaría filas en nuestra base de
    // datos usando el token del usuario.
    storage.setItem('scriptoria.observability.pending.v1', JSON.stringify([
      { code: 'LOCAL_WRITE_FAILED', inyectado: 'contenido arbitrario' },
      'no soy un evento',
    ]));
    const sink = transport();
    sink.replayPersisted();

    expect(sink.queue.size).toBe(0);
  });

  it('sobrevive a un depósito con JSON corrupto', () => {
    storage.setItem('scriptoria.observability.pending.v1', '{esto no es json');
    const sink = transport();
    expect(() => sink.replayPersisted()).not.toThrow();
    expect(storage.getItem('scriptoria.observability.pending.v1')).toBeNull();
  });
});
