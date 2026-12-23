import { Injector, signal } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { EventQueue } from './observability.buffer';
import { ObservabilityConfigService } from './observability.config';
import { ObservabilityDomains } from './observability.domains';
import { ObservabilityService } from './observability.service';
import { ObservabilityTransport } from './observability.transport';
import { resetTrace } from './observability.correlation';
import type { ObservabilityEvent } from './observability.models';

/**
 * Doble del transporte que solo recoge.
 *
 * Mantiene una `EventQueue` real porque el servicio consulta `queue.dropped` y
 * `queue.snapshot()`: cambiarla por un objeto vacío probaría el doble en lugar
 * del comportamiento.
 */
class RecordingTransport {
  readonly sent: ObservabilityEvent[] = [];
  readonly queue = new EventQueue();

  enqueue(event: ObservabilityEvent): void {
    this.sent.push(event);
    this.queue.admit(event);
  }

  flush(): Promise<unknown> {
    return Promise.resolve({ sent: this.sent.length, failed: 0, skipped: false });
  }

  replayPersisted(): void {
    /* El reenvío se prueba en la especificación del transporte. */
  }
}

interface FakeConfigOptions {
  readonly consent?: boolean;
  readonly sampleRate?: number;
  readonly performanceSampleRate?: number;
  readonly rateLimit?: number;
  readonly enabled?: boolean;
}

function fakeConfig(options: FakeConfigOptions = {}): ObservabilityConfigService {
  let minuteCount = 0;
  const limit = options.rateLimit ?? 1_000;
  return {
    appVersion: signal('1.1.4'),
    consent: signal(options.consent === false ? 'DENIED' : 'GRANTED'),
    runId: 'run-0123456789abcdef',
    platform: 'ANDROID',
    channel: 'PRODUCTION',
    osVersion: 'Android 14',
    enabled: options.enabled !== false,
    debugConsole: false,
    eventsPerMinute: limit,
    optionalTelemetryAllowed: options.consent !== false,
    sampleRate: options.sampleRate ?? 1,
    performanceSampleRate: options.performanceSampleRate ?? 1,
    sampled: (_print: string, rate = options.sampleRate ?? 1) => rate > 0,
    withinRateLimit: () => {
      minuteCount += 1;
      return minuteCount <= limit;
    },
    setConsent: () => undefined,
  } as unknown as ObservabilityConfigService;
}

function build(options: FakeConfigOptions = {}): {
  readonly service: ObservabilityService;
  readonly domains: ObservabilityDomains;
  readonly transport: RecordingTransport;
} {
  const transport = new RecordingTransport();
  const injector = Injector.create({
    providers: [
      { provide: ObservabilityConfigService, useValue: fakeConfig(options) },
      { provide: ObservabilityTransport, useValue: transport },
      { provide: ObservabilityService, useClass: ObservabilityService, deps: [] },
      { provide: ObservabilityDomains, useClass: ObservabilityDomains, deps: [] },
    ],
  });
  return {
    service: injector.get(ObservabilityService),
    domains: injector.get(ObservabilityDomains),
    transport,
  };
}

beforeEach(() => resetTrace());
afterEach(() => vi.restoreAllMocks());

describe('ObservabilityService: forma del evento', () => {
  it('completa el evento con el contexto del dispositivo y la traza', () => {
    const { service, transport } = build();
    service.event({ code: 'RPC_FAILED', module: 'EDITOR' });

    const event = transport.sent[0]!;
    expect(event).toMatchObject({
      code: 'RPC_FAILED',
      domain: 'BACKEND',
      module: 'EDITOR',
      severity: 'MEDIUM',
      platform: 'ANDROID',
      channel: 'PRODUCTION',
      appVersion: '1.1.4',
      osVersion: 'Android 14',
      runId: 'run-0123456789abcdef',
    });
    expect(event.traceId).toMatch(/^[a-z0-9]{8,}$/u);
    expect(event.eventId).toMatch(/^[a-z0-9]{8,}$/u);
  });

  it('no expone ningún campo de texto libre en el evento emitido', () => {
    const { service, transport } = build();
    service.error('LOCAL_WRITE_FAILED', new Error('IndexedDB transaction aborted'));

    // La forma del evento es el contrato de privacidad: si aparece una clave
    // nueva con texto libre, esta prueba debe fallar y obligar a justificarla.
    expect(Object.keys(transport.sent[0]!).sort()).toEqual([
      'appVersion', 'attempt', 'breadcrumbs', 'channel', 'code', 'correlationId',
      'domain', 'durationMs', 'errorCode', 'errorName', 'errorSignature',
      'eventId', 'fingerprint', 'flags', 'httpStatus', 'level', 'measures',
      'module', 'occurredAt', 'osVersion', 'platform', 'runId', 'severity', 'traceId',
    ]);
  });

  it('deriva dominio, nivel y severidad del catálogo, sin dejarlos elegir al azar', () => {
    const { service, transport } = build();
    service.event({ code: 'DATA_LOSS_RISK' });
    expect(transport.sent[0]).toMatchObject({ domain: 'PERSISTENCE', level: 'FATAL', severity: 'CRITICAL' });
  });

  it('adjunta las migas de pan acumuladas, saneadas', () => {
    const { service, transport } = build();
    service.breadcrumb('UI_ACTION', 'guardar capítulo', 'EDITOR');
    service.breadcrumb('NETWORK_CHANGE', 'offline');
    service.event({ code: 'LOCAL_WRITE_FAILED' });

    const crumbs = transport.sent[0]!.breadcrumbs;
    expect(crumbs.map(crumb => crumb.detail)).toEqual(['guardar-capítulo', 'offline']);
  });

  it('nunca lanza, por mucho que se le pase un error extraño', () => {
    const { service } = build();
    const hostile = { get message(): string { throw new Error('getter hostil'); } };
    expect(() => service.error('APP_UNHANDLED_EXCEPTION', hostile)).not.toThrow();
    expect(() => service.error('APP_UNHANDLED_EXCEPTION', undefined)).not.toThrow();
  });
});

describe('ObservabilityService: control de volumen', () => {
  it('descarta eventos INFO sin consentimiento de diagnóstico opcional', () => {
    const { service, transport } = build({ consent: false });
    service.event({ code: 'SYNC_CYCLE_COMPLETED', measures: { queueDepth: 0 } });
    expect(transport.sent).toHaveLength(0);
    expect(service.stats().suppressed).toBe(1);
  });

  it('envía un fallo de escritura local aunque el consentimiento esté denegado', () => {
    // La regla más importante del sistema: lo esencial no pasa por las puertas
    // de volumen. Si esta prueba falla, un escritor puede perder su obra sin
    // que nos enteremos.
    const { service, transport } = build({ consent: false });
    service.error('LOCAL_WRITE_FAILED', new Error('QuotaExceededError'));
    expect(transport.sent).toHaveLength(1);
    expect(transport.sent[0]?.code).toBe('LOCAL_WRITE_FAILED');
  });

  it('envía lo esencial aunque el muestreo esté a cero y el cupo agotado', () => {
    const { service, transport } = build({ sampleRate: 0, rateLimit: 0 });
    service.error('ENTITLEMENT_MISMATCH', null);
    service.error('AD_REWARD_DUPLICATED', null);
    service.error('RPC_FAILED', new Error('network'));

    expect(transport.sent.map(event => event.code)).toEqual(['ENTITLEMENT_MISMATCH', 'AD_REWARD_DUPLICATED']);
  });

  it('respeta el cupo por minuto para lo no esencial', () => {
    const { service, transport } = build({ rateLimit: 2 });
    for (let index = 0; index < 5; index += 1) {
      service.event({ code: 'RPC_FAILED', fingerprintHint: `op-${index}` });
    }
    expect(transport.sent).toHaveLength(2);
    expect(service.stats().suppressed).toBe(3);
  });

  it('marca con `consent-limited` los eventos esenciales enviados sin consentimiento', () => {
    const { service, transport } = build({ consent: false });
    service.error('SQLITE_FAILURE', new Error('sqlite disk I/O error'));
    expect(transport.sent[0]?.flags).toContain('consent-limited');
  });
});

describe('ObservabilityService: medición', () => {
  it('mide la duración y la publica como latencia', async () => {
    const { service, transport } = build();
    const span = service.measure('document-save', 'EDITOR');
    await new Promise(resolve => setTimeout(resolve, 12));
    const duration = span.end();

    expect(duration).toBeGreaterThanOrEqual(8);
    expect(transport.sent[0]?.code).toBe('PERFORMANCE_SPAN');
    expect(transport.sent[0]?.measures['latencyMs']).toBeGreaterThanOrEqual(8);
  });

  it('cerrar un tramo dos veces no emite dos eventos', () => {
    const { service, transport } = build();
    const span = service.measure('idempotente');
    span.end();
    span.end();
    expect(transport.sent).toHaveLength(1);
  });

  it('un tramo cerrado con error se registra en nivel ERROR', () => {
    const { service, transport } = build();
    service.measure('falla').end({ error: new Error('TypeError: null is not an object') });
    expect(transport.sent[0]?.level).toBe('ERROR');
  });

  it('`track` reemite el error original sin alterarlo', async () => {
    const { service } = build();
    const original = new Error('fallo del repositorio');
    await expect(service.track('guardar', () => Promise.reject(original))).rejects.toBe(original);
  });

  it('`track` devuelve el resultado intacto cuando todo va bien', async () => {
    const { service } = build();
    await expect(service.track('leer', () => Promise.resolve({ ok: 42 }))).resolves.toEqual({ ok: 42 });
  });

  it('`track` registra el código de fallo pedido y mantiene la traza', async () => {
    const { service, transport } = build();
    await service
      .track('subir-imagen', () => Promise.reject(new Error('network timeout')), {
        module: 'MEDIA',
        failureCode: 'MEDIA_UPLOAD_FAILED',
      })
      .catch(() => undefined);

    const failure = transport.sent.find(event => event.code === 'MEDIA_UPLOAD_FAILED');
    expect(failure).toBeDefined();
    expect(failure?.module).toBe('MEDIA');
  });
});

describe('ObservabilityDomains: atajos por dominio', () => {
  it('clasifica un timeout de medios como MEDIA_TIMEOUT y no como fallo genérico', () => {
    const { domains, transport } = build();
    domains.mediaFailed('UPLOAD', 'put', new Error('Request timed out'));
    expect(transport.sent[0]?.code).toBe('MEDIA_TIMEOUT');
    expect(transport.sent[0]?.flags).toContain('timeout');
  });

  it('clasifica un 403 de R2 como permiso denegado', () => {
    const { domains, transport } = build();
    domains.mediaFailed('DOWNLOAD', 'read-url', { status: 403, message: 'Forbidden' });
    expect(transport.sent[0]?.code).toBe('MEDIA_PERMISSION_DENIED');
  });

  it('distingue un permiso denegado de Postgres de un fallo de RPC corriente', () => {
    const { domains, transport } = build();
    domains.rpcFailed('create_project_with_modules', { code: '42501', message: 'permission denied' });
    domains.rpcFailed('list_projects', { message: 'Failed to fetch' });
    expect(transport.sent.map(event => event.code)).toEqual(['PERMISSION_DENIED', 'RPC_FAILED']);
  });

  it('no emite firma de error en el dominio de IA ni cuando el proveedor la da', () => {
    const { domains, transport } = build();
    domains.aiFailed('gemini', new Error('400 invalid prompt: "Elena cerró la puerta"'));
    expect(transport.sent[0]?.domain).toBe('AI');
    expect(transport.sent[0]?.errorSignature).toBeNull();
  });

  it('clasifica el 429 de un proveedor de IA como cuota agotada', () => {
    const { domains, transport } = build();
    domains.aiFailed('gemini', { status: 429, message: 'rate limit exceeded' });
    expect(transport.sent[0]?.code).toBe('AI_QUOTA_EXCEEDED');
  });

  it('escala a reintentos agotados a partir del quinto intento', () => {
    const { domains, transport } = build();
    domains.syncRetry(2, new Error('network'));
    domains.syncRetry(5, new Error('network'));
    expect(transport.sent.map(event => event.code)).toEqual(['SYNC_RETRY', 'SYNC_RETRY_EXHAUSTED']);
  });

  it('no emite nada cuando una operación no supera el umbral de lentitud', () => {
    const { domains, transport } = build();
    expect(domains.syncSlow(1_000, 'upsert')).toBeNull();
    expect(transport.sent).toHaveLength(0);
  });

  it('emite SYNC_SLOW al superar el umbral y timeout muy por encima', () => {
    const { domains, transport } = build();
    domains.syncSlow(20_000, 'upsert');
    domains.syncSlow(300_000, 'upsert');
    expect(transport.sent.map(event => event.code)).toEqual(['SYNC_SLOW', 'SYNC_OPERATION_TIMEOUT']);
  });

  it('registra el riesgo de pérdida con las medidas que deciden la urgencia', () => {
    const { domains, transport } = build();
    domains.dataLossRisk('sync-queue-stalled', { recordCount: 4, unsyncedMinutes: 125, queueDepth: 4 });
    expect(transport.sent[0]).toMatchObject({ code: 'DATA_LOSS_RISK', severity: 'CRITICAL' });
    expect(transport.sent[0]?.measures).toMatchObject({ recordCount: 4, unsyncedMinutes: 125 });
  });

  it('distingue un plugin ausente de un plugin que falla al ejecutarse', () => {
    const { domains, transport } = build();
    domains.pluginFailed('AdMob', 'showRewarded', new Error('AdMob does not have web implementation'));
    domains.pluginFailed('SQLite', 'execute', new Error('database is locked'));
    expect(transport.sent.map(event => event.code)).toEqual(['PLUGIN_CALL_FAILED', 'PLUGIN_CALL_FAILED']);
  });

  it('marca como no disponible un plugin no implementado', () => {
    const { domains, transport } = build();
    domains.pluginFailed('AdMob', 'showRewarded', new Error('not implemented on web'));
    expect(transport.sent[0]?.code).toBe('PLUGIN_UNAVAILABLE');
  });

  it('`plugin` reemite el error del puente nativo tras registrarlo', async () => {
    const { domains, transport } = build();
    const original = new Error('UNIMPLEMENTED');
    await expect(domains.plugin('Haptics', 'impact', () => Promise.reject(original))).rejects.toBe(original);
    expect(transport.sent[0]?.code).toBe('PLUGIN_UNAVAILABLE');
  });

  it('no registra importes ni tokens al reportar un desajuste de derechos', () => {
    const { domains, transport } = build();
    domains.entitlementMismatch('PREMIUM_FILE_STORAGE', 'REMOTE_ONLY');
    const event = transport.sent[0]!;
    expect(event.severity).toBe('CRITICAL');
    expect(event.errorSignature).toBeNull();
    expect(JSON.stringify(event)).not.toMatch(/token|purchase|receipt/iu);
  });

  it('registra tokens y coste de IA solo como números', () => {
    const { domains, transport } = build();
    domains.aiCompleted('gemini', { latencyMs: 1_800, promptTokens: 900, completionTokens: 150, costMicros: 420 });
    expect(transport.sent[0]?.measures).toEqual({
      latencyMs: 1_800, promptTokens: 900, completionTokens: 150, costMicros: 420,
    });
  });
});
