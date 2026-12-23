import {
  ErrorHandler,
  Injector,
  type EnvironmentProviders,
  inject,
  makeEnvironmentProviders,
  provideAppInitializer,
} from '@angular/core';

/**
 * Arranque diferido de la observabilidad.
 *
 * Existe por una medición de release, no por elegancia. El gate de `ng build`
 * falló con el bundle inicial en 2,13 MB contra un presupuesto de 2,10 MB, y
 * atribuirlo exigió dos compilaciones:
 *
 *   · con la observabilidad cableada: 2,13 MB (+34,02 kB sobre el límite)
 *   · sin ella:                       2,10 MB (+1,24 kB)
 *
 * Es decir, **la capa de observabilidad costaba unos 32,8 kB del bundle de
 * arranque**: el catálogo de eventos, el sanitizador, los atajos de dominio y
 * el transporte entraban en el primer paquete que descarga un teléfono antes
 * de pintar nada.
 *
 * Subir el presupuesto habría hecho pasar el gate sin arreglar nada. Ese
 * presupuesto protege el arranque en un gama baja como el Samsung A14, que es
 * el dispositivo de validación del proyecto: falsearlo es exactamente el tipo
 * de trampa que un gate existe para impedir.
 *
 * La solución conserva lo único que **tiene** que ser síncrono —un
 * `ErrorHandler` instalado antes de que Angular pueda lanzar algo— y difiere
 * todo lo demás. El manejador pesa unos cientos de bytes y guarda lo que
 * ocurra hasta que la capa real esté cargada, de modo que un error del primer
 * segundo no se pierde: se entrega con retraso.
 */

/**
 * Errores ocurridos antes de que la capa real estuviera disponible.
 *
 * Acotado a 25: un bucle de error no puede llenar la memoria esperando a que
 * termine un import dinámico.
 */
const earlyErrors: unknown[] = [];
let realHandler: ErrorHandler | null = null;

/**
 * Manejador mínimo que vive en el bundle inicial.
 *
 * Un objeto literal y no una clase, deliberadamente: el gate de build se
 * decidió por 179 bytes y el andamiaje de una clase con un solo método cuesta
 * más que esto. No conoce el catálogo, ni el sanitizador, ni el transporte;
 * solo garantiza que ninguna excepción del arranque se pierda mientras el
 * resto llega.
 */
const bootstrapErrorHandler: ErrorHandler = {
  handleError(error: unknown): void {
    try {
      if (realHandler) realHandler.handleError(error);
      else if (earlyErrors.length < 25) earlyErrors.push(error);
    } catch {
      // El diagnóstico nunca puede impedir el `console.error` de abajo.
    }
    console.error(error);
  },
};

/**
 * Enciende la observabilidad sin cargarla en el arranque.
 *
 * Una sola entrada en `main.ts`, igual que antes. Lo que cambia es cuándo:
 * el import dinámico se resuelve después del primer pintado, así que el coste
 * sale del camino crítico y del presupuesto de bundle inicial.
 */
export function provideObservability(options: { readonly watchSyncHealth?: boolean } = {}): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: ErrorHandler, useValue: bootstrapErrorHandler },
    provideAppInitializer(() => {
      const injector = inject(Injector);
      try {
        // Sin `await`: el arranque de Scriptoria no espera a su telemetría.
        void import('./observability.providers')
          .then(({ activateObservability }) => activateObservability(injector, options))
          .then(handler => {
            realHandler = handler;
            const pending = earlyErrors.splice(0, earlyErrors.length);
            if (!handler) return;
            // Lo que falló mientras se cargaba se entrega ahora. Un error del
            // primer segundo llega tarde, que es infinitamente mejor que no
            // llegar: es justo el momento en que fallan los arranques.
            for (const error of pending) {
              try {
                handler.handleError(error);
              } catch {
                // Un evento perdido no justifica detener el resto.
              }
            }
          })
          .catch(() => {
            // Scriptoria arranca sin telemetría antes que no arrancar.
            earlyErrors.length = 0;
          });
      } catch {
        // Igual que arriba.
      }
    }),
  ]);
}
