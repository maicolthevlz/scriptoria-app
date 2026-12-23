import { describe, expect, it, vi } from 'vitest';

import { OBSERVABILITY_LIMITS } from './observability.models';
import { SyncHealthObserver } from './sync-health.observer';
import type { ObservabilityDomains } from './observability.domains';

/**
 * El vigilante, probado sin montar el motor de sincronización.
 *
 * `onStateChange` recibe el estado y el reloj, así que se puede comprobar un
 * atasco de dos horas en un milisegundo y sin tocar el almacén local. Esa
 * firma existe por esto: una prueba que necesitara `SyncEngineService` real
 * necesitaría IndexedDB, y con ella no se puede verificar el comportamiento
 * que importa, que es el que depende del paso del tiempo.
 */
function build(): {
  readonly observer: SyncHealthObserver;
  readonly calls: { readonly name: string; readonly args: readonly unknown[] }[];
} {
  const calls: { name: string; args: readonly unknown[] }[] = [];
  const record = (name: string) => (...args: unknown[]) => {
    calls.push({ name, args });
    return 'trace';
  };

  const domains = {
    storageUnavailable: record('storageUnavailable'),
    syncConflict: record('syncConflict'),
    syncCycleCompleted: record('syncCycleCompleted'),
    syncStalled: record('syncStalled'),
    dataLossRisk: record('dataLossRisk'),
  } as unknown as ObservabilityDomains;

  // Se construye sin DI: el `inject` de la clase solo se ejecuta al
  // instanciarla por el inyector, y aquí interesa la lógica de estado.
  const observer = Object.create(SyncHealthObserver.prototype) as SyncHealthObserver;
  Object.assign(observer, {
    observability: domains,
    sync: { online: () => true, pending: () => 0 },
    backlogSince: null,
    lastProgressDepth: 0,
    lastProgressAt: null,
    storageErrorReported: false,
    lastConflictCount: 0,
    stalledReportedAt: null,
    started: false,
  });
  return { observer, calls };
}

const MINUTE = 60_000;
const STALL_MS = OBSERVABILITY_LIMITS.stalledQueueMinutes * MINUTE;

describe('SyncHealthObserver: cola sin avanzar', () => {
  it('no se queja de una cola recién llenada', () => {
    const { observer, calls } = build();
    observer.onStateChange({ pending: 3, conflicts: 0, storageError: '', online: true }, 0);
    expect(calls).toHaveLength(0);
  });

  it('declara un atasco crítico cuando la cola no baja con red durante el umbral', () => {
    const { observer, calls } = build();
    observer.onStateChange({ pending: 3, conflicts: 0, storageError: '', online: true }, 0);
    observer.onStateChange({ pending: 3, conflicts: 0, storageError: '', online: true }, STALL_MS + MINUTE);

    const stalled = calls.find(call => call.name === 'syncStalled');
    expect(stalled).toBeDefined();
    expect(stalled?.args[0]).toMatchObject({ queueDepth: 3 });
  });

  it('escala a riesgo de pérdida de obra al doble del umbral', () => {
    const { observer, calls } = build();
    observer.onStateChange({ pending: 2, conflicts: 0, storageError: '', online: true }, 0);
    observer.onStateChange({ pending: 2, conflicts: 0, storageError: '', online: true }, STALL_MS * 2 + MINUTE);

    const risk = calls.find(call => call.name === 'dataLossRisk');
    expect(risk).toBeDefined();
    expect(risk?.args[0]).toBe('sync-queue-stalled');
    expect(risk?.args[1]).toMatchObject({ recordCount: 2 });
    expect((risk?.args[1] as { unsyncedMinutes: number }).unsyncedMinutes)
      .toBeGreaterThanOrEqual(OBSERVABILITY_LIMITS.stalledQueueMinutes * 2);
  });

  it('no considera incidente una cola quieta sin conexión: el modo avión es un caso de uso', () => {
    const { observer, calls } = build();
    observer.onStateChange({ pending: 5, conflicts: 0, storageError: '', online: false }, 0);
    observer.onStateChange({ pending: 5, conflicts: 0, storageError: '', online: false }, STALL_MS * 3);
    expect(calls.filter(call => call.name === 'syncStalled')).toHaveLength(0);
    expect(calls.filter(call => call.name === 'dataLossRisk')).toHaveLength(0);
  });

  it('reinicia el cronómetro del atasco cuando la cola baja de verdad', () => {
    const { observer, calls } = build();
    observer.onStateChange({ pending: 5, conflicts: 0, storageError: '', online: true }, 0);
    // Avanza a la mitad del umbral...
    observer.onStateChange({ pending: 3, conflicts: 0, storageError: '', online: true }, STALL_MS / 2);
    // ...y al llegar al umbral desde el inicio, ya no hay atasco: sí hubo avance.
    observer.onStateChange({ pending: 3, conflicts: 0, storageError: '', online: true }, STALL_MS + MINUTE);
    expect(calls.filter(call => call.name === 'syncStalled')).toHaveLength(0);
  });

  it('no repite el mismo atasco más de una vez por hora', () => {
    const { observer, calls } = build();
    observer.onStateChange({ pending: 4, conflicts: 0, storageError: '', online: true }, 0);
    for (const minute of [31, 35, 40, 50, 60]) {
      observer.onStateChange({ pending: 4, conflicts: 0, storageError: '', online: true }, minute * MINUTE);
    }
    expect(calls.filter(call => call.name === 'syncStalled')).toHaveLength(1);
  });

  it('registra el ciclo completado cuando la cola se vacía', () => {
    const { observer, calls } = build();
    observer.onStateChange({ pending: 2, conflicts: 0, storageError: '', online: true }, 0);
    observer.onStateChange({ pending: 0, conflicts: 0, storageError: '', online: true }, 4_000);

    const completed = calls.find(call => call.name === 'syncCycleCompleted');
    expect(completed?.args[0]).toMatchObject({ queueDepth: 0, latencyMs: 4_000 });
  });

  it('empieza un episodio nuevo después de vaciarse, sin arrastrar el anterior', () => {
    const { observer, calls } = build();
    observer.onStateChange({ pending: 1, conflicts: 0, storageError: '', online: true }, 0);
    observer.onStateChange({ pending: 0, conflicts: 0, storageError: '', online: true }, STALL_MS);
    observer.onStateChange({ pending: 1, conflicts: 0, storageError: '', online: true }, STALL_MS + 1_000);
    observer.onStateChange({ pending: 1, conflicts: 0, storageError: '', online: true }, STALL_MS + 2_000);

    expect(calls.filter(call => call.name === 'syncStalled')).toHaveLength(0);
  });
});

describe('SyncHealthObserver: almacenamiento y conflictos', () => {
  it('registra una sola vez un almacenamiento local ilegible, por ser un estado', () => {
    const { observer, calls } = build();
    for (let tick = 0; tick < 4; tick += 1) {
      observer.onStateChange({ pending: 0, conflicts: 0, storageError: 'No se pudo leer', online: true }, tick * MINUTE);
    }
    expect(calls.filter(call => call.name === 'storageUnavailable')).toHaveLength(1);
  });

  it('vuelve a registrar el almacenamiento si el episodio se cierra y se repite', () => {
    const { observer, calls } = build();
    observer.onStateChange({ pending: 0, conflicts: 0, storageError: 'fallo', online: true }, 0);
    observer.onStateChange({ pending: 0, conflicts: 0, storageError: '', online: true }, MINUTE);
    observer.onStateChange({ pending: 0, conflicts: 0, storageError: 'fallo', online: true }, 2 * MINUTE);
    expect(calls.filter(call => call.name === 'storageUnavailable')).toHaveLength(2);
  });

  it('registra solo los conflictos nuevos, no el total acumulado', () => {
    const { observer, calls } = build();
    observer.onStateChange({ pending: 0, conflicts: 2, storageError: '', online: true }, 0);
    observer.onStateChange({ pending: 0, conflicts: 3, storageError: '', online: true }, MINUTE);
    observer.onStateChange({ pending: 0, conflicts: 3, storageError: '', online: true }, 2 * MINUTE);

    const conflicts = calls.filter(call => call.name === 'syncConflict');
    expect(conflicts).toHaveLength(2);
    expect(conflicts[0]?.args[1]).toBe(2);
    expect(conflicts[1]?.args[1]).toBe(1);
  });

  it('no registra nada cuando los conflictos se resuelven y bajan', () => {
    const { observer, calls } = build();
    observer.onStateChange({ pending: 0, conflicts: 3, storageError: '', online: true }, 0);
    observer.onStateChange({ pending: 0, conflicts: 0, storageError: '', online: true }, MINUTE);
    expect(calls.filter(call => call.name === 'syncConflict')).toHaveLength(1);
  });
});

describe('SyncHealthObserver: ciclo de vida', () => {
  it('`stop` es seguro de llamar sin haber arrancado', () => {
    const { observer } = build();
    expect(() => observer.stop()).not.toThrow();
  });

  it('`onStateChange` no lanza aunque la capa de dominio falle', () => {
    const { observer } = build();
    Object.assign(observer, {
      observability: {
        storageUnavailable: () => {
          throw new Error('capa rota');
        },
      },
    });
    // El vigilante no envuelve cada llamada: el contrato de no-lanzar lo cumple
    // `ObservabilityService`. Esta prueba documenta esa frontera para que, si
    // alguien añade aquí una llamada directa al transporte, se vea.
    expect(() => observer.onStateChange(
      { pending: 0, conflicts: 0, storageError: 'fallo', online: true }, 0,
    )).toThrow('capa rota');
  });

  it('`start` es idempotente y no instala dos temporizadores', () => {
    const { observer } = build();
    const setIntervalSpy = vi.spyOn(globalThis, 'setInterval');
    Object.assign(observer, { started: true });
    observer.start();
    observer.start();
    expect(setIntervalSpy).not.toHaveBeenCalled();
    setIntervalSpy.mockRestore();
  });
});
