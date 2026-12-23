import { Injector, signal } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ObservabilityConfigService } from './observability.config';
import { ObservabilityErrorHandler, classify, installGlobalCaptures } from './observability-error-handler';
import { ObservabilityService } from './observability.service';
import { ObservabilityTransport } from './observability.transport';
import { EventQueue } from './observability.buffer';
import type { ObservabilityEvent } from './observability.models';

class RecordingTransport {
  readonly sent: ObservabilityEvent[] = [];
  readonly queue = new EventQueue();

  enqueue(event: ObservabilityEvent): void {
    this.sent.push(event);
  }

  flush(): Promise<unknown> {
    return Promise.resolve({ sent: 0, failed: 0, skipped: false });
  }

  replayPersisted(): void {
    /* No aplica aquí. */
  }
}

function build(): { readonly service: ObservabilityService; readonly transport: RecordingTransport; readonly config: ObservabilityConfigService } {
  const transport = new RecordingTransport();
  const config = {
    appVersion: signal('1.1.4'),
    runId: 'run-0123456789abcdef',
    platform: 'WEB',
    channel: 'PRODUCTION',
    osVersion: null,
    enabled: true,
    debugConsole: false,
    eventsPerMinute: 1_000,
    optionalTelemetryAllowed: true,
    sampleRate: 1,
    performanceSampleRate: 1,
    sampled: () => true,
    withinRateLimit: () => true,
  } as unknown as ObservabilityConfigService;

  const injector = Injector.create({
    providers: [
      { provide: ObservabilityConfigService, useValue: config },
      { provide: ObservabilityTransport, useValue: transport },
      { provide: ObservabilityService, useClass: ObservabilityService, deps: [] },
    ],
  });
  return { service: injector.get(ObservabilityService), transport, config };
}

/** Ventana mínima: `addEventListener`, `removeEventListener` y nada más. */
function fakeWindow(): Window & { emit(type: string, event: Event): void } {
  const listeners = new Map<string, Set<EventListener>>();
  return {
    addEventListener(type: string, listener: EventListener) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(listener);
    },
    removeEventListener(type: string, listener: EventListener) {
      listeners.get(type)?.delete(listener);
    },
    setInterval: () => 0 as unknown as number,
    clearInterval: () => undefined,
    performance: {},
    emit(type: string, event: Event) {
      for (const listener of listeners.get(type) ?? []) listener(event);
    },
  } as unknown as Window & { emit(type: string, event: Event): void };
}

let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => vi.restoreAllMocks());

describe('ObservabilityErrorHandler', () => {
  it('registra la excepción de Angular que antes se perdía en el WebView', () => {
    const { service, transport } = build();
    const injector = Injector.create({
      providers: [
        { provide: ObservabilityService, useValue: service },
        { provide: ObservabilityErrorHandler, useClass: ObservabilityErrorHandler, deps: [] },
      ],
    });

    injector.get(ObservabilityErrorHandler).handleError(new TypeError('Cannot read properties of null'));

    expect(transport.sent[0]).toMatchObject({
      code: 'APP_UNHANDLED_EXCEPTION',
      severity: 'HIGH',
      errorName: 'TypeError',
    });
  });

  it('conserva el `console.error` de Angular: quitarlo solo empeora el desarrollo', () => {
    const { service } = build();
    const injector = Injector.create({
      providers: [
        { provide: ObservabilityService, useValue: service },
        { provide: ObservabilityErrorHandler, useClass: ObservabilityErrorHandler, deps: [] },
      ],
    });
    const error = new Error('visible en consola');
    injector.get(ObservabilityErrorHandler).handleError(error);
    expect(consoleError).toHaveBeenCalledWith(error);
  });

  it('sigue registrando en consola aunque la observabilidad falle', () => {
    const broken = {
      event: () => {
        throw new Error('observabilidad rota');
      },
    } as unknown as ObservabilityService;
    const injector = Injector.create({
      providers: [
        { provide: ObservabilityService, useValue: broken },
        { provide: ObservabilityErrorHandler, useClass: ObservabilityErrorHandler, deps: [] },
      ],
    });

    expect(() => injector.get(ObservabilityErrorHandler).handleError(new Error('x'))).not.toThrow();
    expect(consoleError).toHaveBeenCalled();
  });
});

describe('capturas globales', () => {
  it('captura una promesa rechazada sin `catch`', () => {
    const { service, transport, config } = build();
    const target = fakeWindow();
    installGlobalCaptures(service, config, target);

    const rejection = new Event('unhandledrejection') as Event & { reason?: unknown };
    rejection.reason = new Error('fallo de red no capturado');
    target.emit('unhandledrejection', rejection);

    expect(transport.sent[0]?.code).toBe('APP_UNHANDLED_REJECTION');
  });

  it('distingue un script que no carga de una imagen que no carga', () => {
    const { service, transport, config } = build();
    const target = fakeWindow();
    installGlobalCaptures(service, config, target);

    const scriptFailure = new Event('error');
    Object.defineProperty(scriptFailure, 'target', { value: { tagName: 'SCRIPT' } });
    target.emit('error', scriptFailure);

    const imageFailure = new Event('error');
    Object.defineProperty(imageFailure, 'target', { value: { tagName: 'IMG' } });
    target.emit('error', imageFailure);

    expect(transport.sent.map(item => item.code)).toEqual([
      'APP_CHUNK_LOAD_FAILED',
      'APP_RESOURCE_LOAD_FAILED',
    ]);
  });

  it('vacía la cola al ocultarse la página, que es cuando Android mata el WebView', () => {
    const { service, config } = build();
    const flush = vi.spyOn(service, 'flush');
    const target = fakeWindow();
    installGlobalCaptures(service, config, target);

    target.emit('pagehide', new Event('pagehide'));
    expect(flush).toHaveBeenCalled();
  });

  it('se desinstala por completo cuando se le pide', () => {
    const { service, transport, config } = build();
    const target = fakeWindow();
    installGlobalCaptures(service, config, target)();

    const rejection = new Event('unhandledrejection') as Event & { reason?: unknown };
    rejection.reason = new Error('ya no debería registrarse');
    target.emit('unhandledrejection', rejection);

    expect(transport.sent).toHaveLength(0);
  });

  it('no falla en un entorno sin `window`', () => {
    const { service, config } = build();
    expect(() => installGlobalCaptures(service, config, undefined)()).not.toThrow();
  });
});

describe('classify: traducir un error a su código del catálogo', () => {
  it('reconoce un chunk perdido, que es un despliegue roto y no un error de código', () => {
    expect(classify(new Error('Loading chunk 482 failed'))).toBe('APP_CHUNK_LOAD_FAILED');
    expect(classify(new Error('Failed to fetch dynamically imported module: /chunk-ABC.js')))
      .toBe('APP_CHUNK_LOAD_FAILED');
  });

  it('reconoce una ruta que no existe', () => {
    expect(classify(new Error('NG04002: Cannot match any routes. URL Segment: proyecto'))).toBe('NAVIGATION_FAILED');
  });

  it('reconoce la cuota de almacenamiento agotada como riesgo de persistencia', () => {
    expect(classify(new DOMException('QuotaExceededError', 'QuotaExceededError'))).toBe('LOCAL_QUOTA_EXCEEDED');
  });

  it('reconoce un fallo de IndexedDB como fallo de escritura local', () => {
    expect(classify(new Error('IDBDatabase transaction aborted'))).toBe('LOCAL_WRITE_FAILED');
  });

  it('reconoce un fallo de SQLite en Android', () => {
    expect(classify(new Error('sqlite: database is locked'))).toBe('SQLITE_FAILURE');
  });

  it('reconoce un plugin Capacitor ausente', () => {
    expect(classify(new Error('AdMob plugin is not implemented on web'))).toBe('PLUGIN_UNAVAILABLE');
  });

  it('cae en la excepción genérica cuando no reconoce nada, sin lanzar', () => {
    expect(classify(new Error('algo raro'))).toBe('APP_UNHANDLED_EXCEPTION');
    expect(classify(null)).toBe('APP_UNHANDLED_EXCEPTION');
    expect(classify({ code: 'X', message: 'y' })).toBe('APP_UNHANDLED_EXCEPTION');
  });
});
