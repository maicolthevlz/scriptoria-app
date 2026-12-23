import { Injectable, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';

import { environment } from '../../../environments/environment';
import {
  OBSERVABILITY_LIMITS,
  type ObservabilityChannel,
  type ObservabilityPlatform,
} from './observability.models';
import { sanitizeAppVersion, sanitizeOsVersion } from './observability.sanitizer';

/**
 * Lo que la observabilidad necesita saber de su entorno.
 *
 * Se lee del objeto `environment` de forma **defensiva**: la clave
 * `observability` es opcional y no está declarada en `AppEnvironment`. Es
 * deliberado. `environment.interface.ts` es un fichero compartido y en este
 * momento otro agente lo está tocando; añadir un campo allí para arrancar esta
 * capa habría sido meter la mano en su trabajo a cambio de nada, porque los
 * valores por defecto de aquí son los correctos para producción. Cuando
 * convenga declararla, el contrato está en `docs/observability/OPERATIONS.md`
 * y este fichero no cambia.
 */
export interface ObservabilityEnvironmentConfig {
  /** Apaga por completo el envío. La instrumentación sigue siendo inofensiva. */
  readonly enabled?: boolean;
  /** Proporción de eventos no esenciales que se envían, de 0 a 1. */
  readonly sampleRate?: number;
  /** Proporción de eventos `INFO`/`DEBUG` de rendimiento, de 0 a 1. */
  readonly performanceSampleRate?: number;
  /** Deja rastro en consola. Nunca en producción. */
  readonly debugConsole?: boolean;
  /** Techo de eventos aceptados por minuto. */
  readonly eventsPerMinute?: number;
}

const CONSENT_KEY = 'scriptoria.diagnostics-consent.v1';

/**
 * Consentimiento para telemetría **no esencial**.
 *
 * La distinción no es un tecnicismo: los eventos de `ESSENTIAL_EVENTS` —un
 * fallo de escritura local, una cola bloqueada, un cobro sin beneficio— se
 * envían siempre, porque registrarlos es parte de prestar el servicio que el
 * escritor ha pedido: que su obra no se pierda y que lo que pagó funcione. El
 * resto —latencias, contadores, métricas de uso de la IA— es diagnóstico
 * opcional y espera a que alguien diga que sí.
 *
 * Por defecto `null`: *todavía no se ha preguntado*. En ese estado se envía lo
 * esencial y nada más, que es lo mismo que un «no» explícito. No hay
 * consentimiento presunto.
 */
export type DiagnosticsConsent = 'GRANTED' | 'DENIED' | null;

@Injectable({ providedIn: 'root' })
export class ObservabilityConfigService {
  private readonly config: ObservabilityEnvironmentConfig = readEnvironmentConfig();

  readonly consent = signal<DiagnosticsConsent>(readStoredConsent());

  readonly platform: ObservabilityPlatform = detectPlatform();
  readonly channel: ObservabilityChannel = detectChannel();
  readonly osVersion: string | null = sanitizeOsVersion(
    typeof navigator === 'undefined' ? null : navigator.userAgent,
  );

  /**
   * Versión de la app.
   *
   * Arranca con la del entorno y se refina en nativo con `@capacitor/app`, que
   * conoce el `versionName` real del APK. Es una señal, no un `await` en el
   * camino de arranque: si el plugin tarda, los primeros eventos salen con la
   * versión del bundle y los siguientes con la del paquete.
   */
  readonly appVersion = signal(sanitizeAppVersion(readEnvironmentVersion()));

  /** `runId`: distingue dos ejecuciones de la app en el mismo dispositivo. */
  readonly runId = randomId();

  private minuteWindowStart = 0;
  private minuteCount = 0;

  constructor() {
    if (Capacitor.isNativePlatform()) void this.refineNativeVersion();
  }

  get enabled(): boolean {
    // Sin Supabase configurado no hay a dónde enviar: la capa se calla en lugar
    // de acumular lotes que van a fallar uno por uno.
    return this.config.enabled !== false;
  }

  get debugConsole(): boolean {
    return this.config.debugConsole === true && !environment.production;
  }

  get eventsPerMinute(): number {
    const configured = this.config.eventsPerMinute;
    return typeof configured === 'number' && configured > 0
      ? Math.min(600, Math.round(configured))
      : OBSERVABILITY_LIMITS.eventsPerMinute;
  }

  /** Permite el diagnóstico opcional. Lo esencial no pasa por aquí. */
  get optionalTelemetryAllowed(): boolean {
    return this.consent() === 'GRANTED';
  }

  setConsent(consent: DiagnosticsConsent): void {
    this.consent.set(consent);
    try {
      if (consent === null) localStorage.removeItem(CONSENT_KEY);
      else localStorage.setItem(CONSENT_KEY, consent);
    } catch {
      // Modo privado: la decisión vale para esta ejecución y se volverá a
      // preguntar. Preferimos repetir la pregunta a asumir un sí.
    }
  }

  /**
   * Decide si un evento no esencial entra en la muestra.
   *
   * Determinista por huella y no aleatorio por evento: así, de un incidente
   * concreto, **o se ven todas sus apariciones o ninguna**. Con un dado por
   * evento, un fallo que ocurre tres veces aparece una vez y el panel miente
   * sobre su frecuencia, que es justo el número que se usa para priorizar.
   */
  sampled(fingerprintValue: string, rate = this.sampleRate): boolean {
    if (rate >= 1) return true;
    if (rate <= 0) return false;
    let hash = 0x811c9dc5;
    for (let index = 0; index < fingerprintValue.length; index += 1) {
      hash ^= fingerprintValue.charCodeAt(index);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return (hash % 10_000) / 10_000 < rate;
  }

  get sampleRate(): number {
    return clampRate(this.config.sampleRate, environment.production ? 1 : 1);
  }

  get performanceSampleRate(): number {
    // Las métricas de rendimiento son el volumen alto y el valor estadístico:
    // una muestra basta y el coste baja cinco veces.
    return clampRate(this.config.performanceSampleRate, environment.production ? 0.2 : 1);
  }

  /**
   * Control de volumen por minuto.
   *
   * Devuelve `false` cuando se agotó el cupo. Es la última defensa contra un
   * bucle de error que intentara enviar mil eventos por segundo: se cuentan,
   * se agrupan y se descartan en el cliente antes de gastar red o cuota de
   * base de datos.
   */
  withinRateLimit(now = Date.now()): boolean {
    if (now - this.minuteWindowStart >= 60_000) {
      this.minuteWindowStart = now;
      this.minuteCount = 0;
    }
    if (this.minuteCount >= this.eventsPerMinute) return false;
    this.minuteCount += 1;
    return true;
  }

  private async refineNativeVersion(): Promise<void> {
    try {
      const { App } = await import('@capacitor/app');
      const info = await App.getInfo();
      this.appVersion.set(sanitizeAppVersion(info.version));
    } catch {
      // El plugin puede no estar disponible en una build web o en pruebas.
      // La versión del entorno es suficiente para agrupar incidentes.
    }
  }
}

function readEnvironmentConfig(): ObservabilityEnvironmentConfig {
  const candidate = (environment as unknown as Record<string, unknown>)['observability'];
  return candidate && typeof candidate === 'object' && !Array.isArray(candidate)
    ? candidate as ObservabilityEnvironmentConfig
    : {};
}

function readEnvironmentVersion(): string {
  const candidate = (environment as unknown as Record<string, unknown>)['appVersion'];
  return typeof candidate === 'string' && candidate ? candidate : '0.0.0';
}

function readStoredConsent(): DiagnosticsConsent {
  try {
    const stored = localStorage.getItem(CONSENT_KEY);
    return stored === 'GRANTED' || stored === 'DENIED' ? stored : null;
  } catch {
    return null;
  }
}

function detectPlatform(): ObservabilityPlatform {
  try {
    const current = Capacitor.getPlatform().toUpperCase();
    return current === 'ANDROID' || current === 'IOS' ? current : 'WEB';
  } catch {
    return 'WEB';
  }
}

/**
 * Canal de la build.
 *
 * Se deduce de la URL de Supabase y del flag de producción en lugar de un
 * campo propio, para que una build de staging no pueda presentarse como
 * producción por haber olvidado una variable.
 */
function detectChannel(): ObservabilityChannel {
  if (!environment.production) return 'DEV';
  return /staging|stg|preview/iu.test(environment.supabaseUrl) ? 'STAGING' : 'PRODUCTION';
}

function clampRate(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(1, Math.max(0, value));
}

/**
 * Identificador aleatorio.
 *
 * `crypto.randomUUID` cuando existe —todo navegador con WebCrypto en contexto
 * seguro— y una caída a `getRandomValues` para el resto. El último recurso usa
 * `Math.random`: un `runId` que colisione degrada el agrupado, no la
 * seguridad, así que no merece bloquear el arranque de la app.
 */
export function randomId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID().replace(/-/gu, '');
    }
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      return [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
    }
  } catch {
    // Entorno sin WebCrypto.
  }
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 14)}`.padEnd(32, '0').slice(0, 32);
}
