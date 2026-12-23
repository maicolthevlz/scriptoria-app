import {
  ErrorHandler,
  Injector,
  type EnvironmentProviders,
  type Provider,
  inject,
  makeEnvironmentProviders,
  provideAppInitializer,
} from '@angular/core';

import { ObservabilityConfigService } from './observability.config';
import { ObservabilityDomains } from './observability.domains';
import { ObservabilityErrorHandler, installGlobalCaptures } from './observability-error-handler';
import { ObservabilityService } from './observability.service';
import { ObservabilityTransport } from './observability.transport';

/**
 * Enciende la observabilidad.
 *
 * Una sola entrada en `main.ts`:
 *
 * ```ts
 * bootstrapApplication(AppComponent, {
 *   providers: [..., provideObservability()],
 * });
 * ```
 *
 * El inicializador es **síncrono y no puede fallar**: no devuelve una promesa
 * que el arranque tenga que esperar y su cuerpo entero va dentro de un `try`.
 * Esa es la propiedad que permite ponerlo en el camino de arranque de la
 * aplicación. Si la capa de observabilidad se rompiera —una cuota de
 * `localStorage` agotada, un plugin ausente—, Scriptoria arranca igual y sin
 * telemetría, que es exactamente el orden de prioridades correcto.
 */
export function provideObservability(options: {
  /**
   * Vigilar la salud de la cola de sincronización.
   *
   * Separable porque arrastra `SyncEngineService`, y con él el almacén local
   * entero. En una prueba o en una herramienta que solo necesite registrar
   * eventos, esto se deja en `false` y no se instancia nada de `offline/`.
   */
  readonly watchSyncHealth?: boolean;
} = {}): EnvironmentProviders {
  const providers: Provider[] = [
    ObservabilityConfigService,
    ObservabilityTransport,
    ObservabilityService,
    ObservabilityDomains,
    { provide: ErrorHandler, useClass: ObservabilityErrorHandler },
  ];

  return makeEnvironmentProviders([
    ...providers,
    provideAppInitializer(() => {
      try {
        const observability = inject(ObservabilityService);
        const config = inject(ObservabilityConfigService);
        observability.start();
        installGlobalCaptures(observability, config);
        if (options.watchSyncHealth !== false) {
          const injector = inject(Injector);
          // Keep the sync engine out of the startup dependency graph. The
          // observer starts from its current signals when this local chunk loads.
          void import('./sync-health.observer')
            .then(({ SyncHealthObserver }) => injector.get(SyncHealthObserver).start())
            .catch(() => undefined);
        }
      } catch {
        // Scriptoria arranca sin telemetría antes que no arrancar.
      }
    }),
  ]);
}

/**
 * Activa la capa desde el arranque diferido.
 *
 * Es el punto de entrada que usa `observability.bootstrap.ts` tras su import
 * dinámico. Todo lo pesado —catálogo, sanitizador, transporte, atajos de
 * dominio— vive en este módulo y por tanto fuera del bundle inicial; ver la
 * medición en el encabezado de `observability.bootstrap.ts`.
 *
 * Devuelve el `ErrorHandler` real para que el manejador mínimo del arranque le
 * entregue lo que haya ocurrido mientras tanto. No lanza: si algo falla aquí,
 * Scriptoria sigue sin telemetría.
 */
export function activateObservability(
  injector: Injector,
  options: { readonly watchSyncHealth?: boolean } = {},
): ErrorHandler | null {
  try {
    const observability = injector.get(ObservabilityService);
    const config = injector.get(ObservabilityConfigService);
    observability.start();
    installGlobalCaptures(observability, config);
    if (options.watchSyncHealth !== false) {
      void import('./sync-health.observer')
        .then(({ SyncHealthObserver }) => injector.get(SyncHealthObserver).start())
        .catch(() => undefined);
    }
    return injector.get(ObservabilityErrorHandler);
  } catch {
    return null;
  }
}

/**
 * Lo mismo, sin reemplazar el `ErrorHandler` de la aplicación.
 *
 * Para integraciones donde otro agente ya haya instalado un manejador global
 * y haya que decidir juntos quién manda: esta variante registra los servicios
 * y las capturas de `window`, y deja el `ErrorHandler` en paz. El contrato está
 * en `docs/ai/CLAUDE_OBSERVABILITY_HANDOFF.md`.
 */
export function provideObservabilityWithoutErrorHandler(): EnvironmentProviders {
  return makeEnvironmentProviders([
    ObservabilityConfigService,
    ObservabilityTransport,
    ObservabilityService,
    ObservabilityDomains,
    provideAppInitializer(() => {
      try {
        const observability = inject(ObservabilityService);
        observability.start();
        installGlobalCaptures(observability, inject(ObservabilityConfigService));
      } catch {
        // Igual que arriba.
      }
    }),
  ]);
}
