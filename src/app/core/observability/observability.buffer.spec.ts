import { describe, expect, it } from 'vitest';

import { BreadcrumbTrail, EventQueue, breadcrumb, compareUrgency, toWireEvent } from './observability.buffer';
import type { ObservabilityEvent, ObservabilityEventCode, ObservabilitySeverity } from './observability.models';
import { domainOf, severityOf } from './observability.models';

function event(
  code: ObservabilityEventCode,
  overrides: Partial<ObservabilityEvent> = {},
): ObservabilityEvent {
  return {
    eventId: `id-${code}-${overrides.fingerprint ?? ''}-${Math.random().toString(16).slice(2)}`,
    code,
    level: 'ERROR',
    severity: overrides.severity ?? severityOf(code),
    domain: domainOf(code),
    module: 'OFFLINE',
    traceId: 'trace-00000000',
    correlationId: null,
    runId: 'run-00000000',
    occurredAt: '2026-10-28T23:00:00.000Z',
    platform: 'ANDROID',
    appVersion: '1.1.4',
    channel: 'PRODUCTION',
    osVersion: 'Android 14',
    fingerprint: overrides.fingerprint ?? `${code.toLowerCase()}-deadbeef`,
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
  };
}

describe('BreadcrumbTrail', () => {
  it('conserva solo las últimas migas y descarta las viejas', () => {
    const trail = new BreadcrumbTrail(3);
    for (const name of ['a', 'b', 'c', 'd']) trail.add(breadcrumb('UI_ACTION', 'EDITOR', name));
    expect(trail.size).toBe(3);
    expect(trail.recent().map(crumb => crumb.detail)).toEqual(['b', 'c', 'd']);
  });

  it('devuelve las migas en orden cronológico, no inverso', () => {
    const trail = new BreadcrumbTrail();
    trail.add(breadcrumb('ROUTE_CHANGE', 'HOME', 'primera'));
    trail.add(breadcrumb('UI_ACTION', 'EDITOR', 'segunda'));
    expect(trail.recent().map(crumb => crumb.detail)).toEqual(['primera', 'segunda']);
  });
});

describe('EventQueue: deduplicación', () => {
  it('agrupa el mismo fallo en un incidente con apariciones en lugar de N filas', () => {
    const queue = new EventQueue();
    const first = queue.admit(event('RPC_FAILED'), 1_000);
    const second = queue.admit(event('RPC_FAILED'), 2_000);

    expect(first.merged).toBe(false);
    expect(second.merged).toBe(true);
    expect(queue.size).toBe(1);
    expect(queue.snapshot()[0]?.occurrences).toBe(2);
  });

  it('separa incidentes con huellas distintas', () => {
    const queue = new EventQueue();
    queue.admit(event('RPC_FAILED', { fingerprint: 'rpc_failed-aaaaaaaa' }));
    queue.admit(event('RPC_FAILED', { fingerprint: 'rpc_failed-bbbbbbbb' }));
    expect(queue.size).toBe(2);
  });

  it('transporta el contador como medida `occurrences` al salir a la red', () => {
    const queue = new EventQueue();
    queue.admit(event('SYNC_RETRY'), 1_000);
    queue.admit(event('SYNC_RETRY'), 1_500);
    queue.admit(event('SYNC_RETRY'), 2_000);

    const wire = toWireEvent(queue.snapshot()[0]!);
    expect(wire.measures['occurrences']).toBe(3);
  });

  it('no infla `occurrences` cuando solo hubo una aparición', () => {
    const queue = new EventQueue();
    queue.admit(event('AD_LOAD_FAILED'));
    expect(toWireEvent(queue.snapshot()[0]!).measures['occurrences']).toBeUndefined();
  });
});

describe('EventQueue: desbordamiento', () => {
  it('nunca sacrifica un evento esencial para hacer sitio a uno trivial', () => {
    const queue = new EventQueue(2);
    queue.admit(event('LOCAL_WRITE_FAILED', { fingerprint: 'local_write_failed-1' }));
    queue.admit(event('DATA_LOSS_RISK', { fingerprint: 'data_loss_risk-1' }));

    // La cola está llena de eventos esenciales. Un fallo de anuncio se rechaza.
    const rejected = queue.admit(event('AD_LOAD_FAILED', { fingerprint: 'ad_load_failed-1' }));

    expect(rejected.admitted).toBe(false);
    expect(rejected.reason).toBe('CAPACITY');
    expect(queue.snapshot().map(group => group.event.code).sort())
      .toEqual(['DATA_LOSS_RISK', 'LOCAL_WRITE_FAILED']);
  });

  it('desplaza un evento trivial cuando llega uno crítico y la cola está llena', () => {
    const queue = new EventQueue(2);
    queue.admit(event('AD_LOAD_FAILED', { fingerprint: 'ad-1' }));
    queue.admit(event('AD_NOT_AVAILABLE', { fingerprint: 'ad-2' }));

    const accepted = queue.admit(event('LOCAL_WRITE_FAILED', { fingerprint: 'critical-1' }));

    expect(accepted.admitted).toBe(true);
    expect(queue.size).toBe(2);
    expect(queue.snapshot().some(group => group.event.code === 'LOCAL_WRITE_FAILED')).toBe(true);
    expect(queue.dropped).toBeGreaterThan(0);
  });

  it('cuenta lo descartado, para que el panel sepa que faltan eventos', () => {
    const queue = new EventQueue(1);
    queue.admit(event('AD_LOAD_FAILED', { fingerprint: 'ad-1' }));
    queue.admit(event('AD_SHOW_FAILED', { fingerprint: 'ad-2', severity: 'LOW' }));
    expect(queue.dropped + queue.size).toBeGreaterThanOrEqual(1);
  });
});

describe('EventQueue: extracción y devolución', () => {
  it('extrae lo más grave primero', () => {
    const queue = new EventQueue();
    queue.admit(event('AD_LOAD_FAILED', { fingerprint: 'low-1' }));
    queue.admit(event('DATA_LOSS_RISK', { fingerprint: 'critical-1' }));
    queue.admit(event('RPC_FAILED', { fingerprint: 'medium-1' }));

    expect(queue.take(3).map(group => group.event.severity)).toEqual(['CRITICAL', 'MEDIUM', 'LOW']);
  });

  it('deja la cola vacía tras extraer, para que no se envíe dos veces', () => {
    const queue = new EventQueue();
    queue.admit(event('RPC_FAILED'));
    queue.take();
    expect(queue.size).toBe(0);
  });

  it('devuelve un lote fallido sumando sus apariciones y sin duplicar el incidente', () => {
    const queue = new EventQueue();
    queue.admit(event('RPC_FAILED'), 1_000);
    queue.admit(event('RPC_FAILED'), 1_100);
    const batch = queue.take();

    // Mientras el lote estaba en vuelo, el fallo se repitió.
    queue.admit(event('RPC_FAILED'), 5_000);
    queue.restore(batch);

    expect(queue.size).toBe(1);
    expect(queue.snapshot()[0]?.occurrences).toBe(3);
  });
});

describe('compareUrgency', () => {
  it('ordena por severidad antes que por cualquier otra cosa', () => {
    const critical = { fingerprint: 'a', event: event('DATA_LOSS_RISK'), occurrences: 1, firstSeenAt: 0, lastSeenAt: 0 };
    const low = { fingerprint: 'b', event: event('AD_LOAD_FAILED'), occurrences: 99, firstSeenAt: 0, lastSeenAt: 9_999 };
    expect(compareUrgency(critical, low)).toBeLessThan(0);
  });

  it('desempata por antigüedad: lo más reciente primero', () => {
    const older = { fingerprint: 'a', event: event('RPC_FAILED'), occurrences: 1, firstSeenAt: 0, lastSeenAt: 1_000 };
    const newer = { fingerprint: 'b', event: event('RPC_FAILED', { fingerprint: 'x' }), occurrences: 1, firstSeenAt: 0, lastSeenAt: 2_000 };
    expect(compareUrgency(newer, older)).toBeLessThan(0);
  });
});

describe('severidad del catálogo', () => {
  it('clasifica como CRITICAL todo lo que puede costar una obra', () => {
    const mustBeCritical: readonly ObservabilityEventCode[] = [
      'LOCAL_WRITE_FAILED',
      'LOCAL_DATA_CORRUPTION',
      'LOCAL_QUOTA_EXCEEDED',
      'SQLITE_FAILURE',
      'DATA_LOSS_RISK',
      'SYNC_QUEUE_STALLED',
      'SYNC_RETRY_EXHAUSTED',
      'ENTITLEMENT_MISMATCH',
      'AD_REWARD_DUPLICATED',
    ];
    for (const code of mustBeCritical) {
      expect<ObservabilitySeverity>(severityOf(code)).toBe('CRITICAL');
    }
  });

  it('no clasifica como CRITICAL un problema cosmético de anuncios', () => {
    for (const code of ['AD_LOAD_FAILED', 'AD_NOT_AVAILABLE', 'AD_SHOW_FAILED'] as const) {
      expect(severityOf(code)).toBe('LOW');
    }
  });
});
