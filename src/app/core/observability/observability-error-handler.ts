import { ErrorHandler, Injectable, inject } from '@angular/core';

import { ObservabilityService } from './observability.service';
import { ObservabilityConfigService } from './observability.config';
import type { ObservabilityEventCode } from './observability.models';

/**
 * El `ErrorHandler` de Angular.
 *
 * Antes de esto, el único tratamiento de un error no capturado en Scriptoria
 * era el `.catch(error => console.error(error))` del arranque. En un navegador
 * de escritorio eso al menos deja rastro en una consola que alguien puede
 * abrir; en el WebView de un APK instalado, `console.error` no va a ninguna
 * parte. Cada excepción de Angular en un dispositivo real era invisible.
 *
 * Mantiene el `console.error` además de registrar. Quitarlo habría empeorado
 * el desarrollo local para ganar nada: el coste de una línea en consola es
 * cero y es lo primero que busca quien depura.
 */
// `providedIn: 'root'` para que el arranque diferido pueda pedirlo al inyector
// sin registrarlo en `main.ts`: lo que lo registraba allí era justo el import
// que metía 32,8 kB en el bundle inicial.
@Injectable({ providedIn: 'root' })
export class ObservabilityErrorHandler implements ErrorHandler {
  private readonly observability = inject(ObservabilityService);

  handleError(error: unknown): void {
    try {
      this.observability.event({
        code: classify(error),
        error,
        severity: 'HIGH',
        level: 'ERROR',
      });
    } catch {
      // Un fallo aquí no puede impedir el `console.error` de abajo.
    }
    // El comportamiento por defecto de Angular, conservado.
    console.error(error);
  }
}

/**
 * Instala los cazadores que Angular no cubre.
 *
 * Angular solo ve lo que pasa dentro de su zona. Quedan fuera tres cosas que
 * sí rompen la aplicación:
 *
 *   · Las promesas rechazadas sin `catch`, que en Angular 20 con `zone.js`
 *     llegan al `ErrorHandler` unas veces y otras no, según dónde nazca la
 *     promesa. Duplicarlas es mejor que perderlas: el agrupado por huella
 *     colapsa la repetición.
 *   · Los errores de carga de recursos —un `chunk` que no baja, una imagen que
 *     falla—, que son eventos de captura sobre `window` y nunca excepciones.
 *   · La presión de memoria, que en Android es la causa real de muchos
 *     «se cerró sola» y no genera ningún error observable.
 *
 * Devuelve la función que lo desinstala todo, para las pruebas y para un
 * eventual cierre ordenado.
 */
export function installGlobalCaptures(
  observability: ObservabilityService,
  config: ObservabilityConfigService,
  target: Window | undefined = typeof window === 'undefined' ? undefined : window,
): () => void {
  if (!target) return () => undefined;

  const onRejection = (eventObject: Event): void => {
    const reason = (eventObject as PromiseRejectionEvent).reason;
    observability.event({ code: 'APP_UNHANDLED_REJECTION', error: reason, severity: 'MEDIUM' });
  };

  const onError = (eventObject: Event): void => {
    // Un `ErrorEvent` es una excepción; cualquier otro `error` que llegue en
    // fase de captura es un recurso que no se pudo cargar. Distinguirlos
    // importa: un `chunk` perdido rompe una ruta entera y una imagen no.
    //
    // Se comprueba por forma y no con `instanceof ErrorEvent`: ese global no
    // existe en Node ni en algunos WebView antiguos, y allí `instanceof` no
    // devuelve `false`, lanza `ReferenceError`. Dentro del manejador global de
    // errores, eso convierte la capa de diagnóstico en la causa del fallo. Lo
    // encontró una prueba, no un dispositivo.
    const carried = (eventObject as { error?: unknown }).error;
    if (carried !== undefined && carried !== null) {
      observability.event({
        code: classify(carried),
        error: carried,
        severity: 'HIGH',
      });
      return;
    }
    const element = eventObject.target as { tagName?: string } | null;
    const tag = typeof element?.tagName === 'string' ? element.tagName.toLowerCase() : null;
    if (!tag || tag === 'window') return;
    observability.event({
      code: tag === 'script' ? 'APP_CHUNK_LOAD_FAILED' : 'APP_RESOURCE_LOAD_FAILED',
      fingerprintHint: tag,
    });
  };

  const onFlush = (): void => {
    // `pagehide` y no `beforeunload`: en Android y en Safari, `beforeunload` no
    // se dispara de forma fiable cuando el sistema mata el WebView.
    void observability.flush();
  };

  target.addEventListener('unhandledrejection', onRejection);
  target.addEventListener('error', onError, true);
  target.addEventListener('pagehide', onFlush);

  const stopMemoryWatch = watchMemoryPressure(observability, target);

  if (config.debugConsole) console.debug('[observability] capturas globales instaladas');

  return () => {
    target.removeEventListener('unhandledrejection', onRejection);
    target.removeEventListener('error', onError, true);
    target.removeEventListener('pagehide', onFlush);
    stopMemoryWatch();
  };
}

/**
 * Vigila el montón de JavaScript.
 *
 * `performance.memory` es una extensión de Chromium y no está estandarizada,
 * pero el WebView de Android **es** Chromium, que es donde este dato importa.
 * Cuando no existe, la función no hace nada y nadie se entera.
 *
 * El umbral es el 90 % del límite y solo se avisa una vez por ejecución: la
 * presión de memoria es un estado, no un suceso, y repetirlo cada minuto
 * llenaría la cola justo cuando queda poca memoria para la cola.
 */
function watchMemoryPressure(observability: ObservabilityService, target: Window): () => void {
  const memory = (target.performance as { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } } | undefined)?.memory;
  if (!memory) return () => undefined;

  let reported = false;
  const timer = target.setInterval(() => {
    if (reported || !memory.jsHeapSizeLimit) return;
    const ratio = memory.usedJSHeapSize / memory.jsHeapSizeLimit;
    if (ratio < 0.9) return;
    reported = true;
    observability.event({
      code: 'APP_MEMORY_PRESSURE',
      flags: ['low-memory'],
      measures: {
        heapUsedMb: Math.round(memory.usedJSHeapSize / 1_048_576),
        heapLimitMb: Math.round(memory.jsHeapSizeLimit / 1_048_576),
      },
    });
  }, 60_000);

  return () => target.clearInterval(timer);
}

/**
 * Traduce un error a su código del catálogo.
 *
 * Reconocer un `chunk` que no carga es lo que diferencia «la aplicación tiene
 * errores de JavaScript» de «un despliegue dejó a los clientes con un índice
 * que apunta a ficheros que ya no existen», que se arregla de otra manera.
 */
export function classify(error: unknown): ObservabilityEventCode {
  const text = errorText(error);
  if (/Loading chunk|ChunkLoadError|Failed to fetch dynamically imported module|Importing a module script failed/iu.test(text)) {
    return 'APP_CHUNK_LOAD_FAILED';
  }
  if (/NG04002|Cannot match any routes|NavigationCancel|Navigation(?: to)? .* failed/iu.test(text)) {
    return 'NAVIGATION_FAILED';
  }
  if (/QuotaExceededError|quota.*exceed/iu.test(text)) return 'LOCAL_QUOTA_EXCEEDED';
  if (/IndexedDB|IDBDatabase|transaction.*(?:abort|inactive)|NotFoundError: .*store/iu.test(text)) {
    return 'LOCAL_WRITE_FAILED';
  }
  if (/sqlite/iu.test(text)) return 'SQLITE_FAILURE';
  if (/\bplugin\b.*(?:not implemented|unavailable|unimplemented)|UNIMPLEMENTED/iu.test(text)) {
    return 'PLUGIN_UNAVAILABLE';
  }
  return 'APP_UNHANDLED_EXCEPTION';
}

function errorText(error: unknown): string {
  if (typeof error === 'string') return error;
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  if (error && typeof error === 'object') {
    const row = error as Record<string, unknown>;
    const parts = [row['name'], row['code'], row['message']].filter(part => typeof part === 'string');
    return parts.join(': ');
  }
  return '';
}
