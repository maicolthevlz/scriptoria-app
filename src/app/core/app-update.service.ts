import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { SwUpdate, VersionReadyEvent } from '@angular/service-worker';

/** Cada cuánto se pregunta al servidor si hay versión nueva. */
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

/**
 * La versión nueva, avisada y nunca impuesta.
 *
 * Un service worker sirve lo que tiene cacheado hasta que alguien lo cambia.
 * Sin esto, quien no cierre la pestaña se queda con el JavaScript del día del
 * despliegue **para siempre**: es el fallo clásico de las aplicaciones que
 * añaden un worker y se olvidan de la otra mitad.
 *
 * Y se avisa, no se recarga solo. Recargar la página bajo las manos de alguien
 * que está escribiendo es perderle texto, que es lo único que este producto no
 * se puede permitir. La franja se queda ahí hasta que la persona decida —o la
 * cierre—, y la versión nueva entra en la siguiente apertura de todos modos.
 */
@Injectable({ providedIn: 'root' })
export class AppUpdateService {
  private readonly updates = inject(SwUpdate);

  /** Hay una versión descargada y lista para entrar. */
  readonly ready = signal(false);
  /**
   * El caché quedó inservible —faltan archivos que el worker esperaba— y solo
   * una recarga lo arregla. Es raro, pero cuando pasa la aplicación se rompe
   * de formas que no parecen tener que ver con el caché.
   */
  readonly broken = signal(false);

  private timer: ReturnType<typeof setInterval> | undefined;

  constructor() {
    if (!this.updates.isEnabled) return;

    this.updates.versionUpdates.subscribe(event => {
      if (event.type === 'VERSION_READY') this.onVersionReady(event);
    });

    this.updates.unrecoverable.subscribe(() => this.broken.set(true));

    // La primera comprobación no es inmediata: al arrancar hay cosas más
    // urgentes que hacer con la red que preguntar por una versión.
    this.timer = setInterval(() => void this.check(), CHECK_EVERY_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(this.timer));
  }

  /** Pregunta si hay algo nuevo. Nunca lanza: es una consulta opcional. */
  async check(): Promise<void> {
    if (!this.updates.isEnabled) return;
    try {
      await this.updates.checkForUpdate();
    } catch {
      // Sin red o con el servidor caído. Se vuelve a intentar en seis horas.
    }
  }

  /** Entra en la versión nueva. Solo desde un gesto explícito. */
  async apply(): Promise<void> {
    try {
      await this.updates.activateUpdate();
    } finally {
      // Se recarga incluso si activar falló: en ese punto el estado en memoria
      // ya no es de fiar, y una recarga limpia es mejor que media versión.
      location.reload();
    }
  }

  dismiss(): void {
    this.ready.set(false);
  }

  private onVersionReady(event: VersionReadyEvent): void {
    // Una versión «nueva» idéntica a la que corre no es noticia. Pasa al
    // volver a desplegar el mismo commit.
    if (event.currentVersion?.hash === event.latestVersion?.hash) return;
    this.ready.set(true);
  }
}
