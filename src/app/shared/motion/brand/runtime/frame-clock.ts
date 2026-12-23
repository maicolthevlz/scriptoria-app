import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { DOCUMENT } from '@angular/common';

/**
 * El reloj que mueve las piezas portadas.
 *
 * Las animaciones originales se evalúan en función de un tiempo `T` en
 * segundos: no hay `@keyframes`, hay una función que dice cómo está todo en
 * cada instante. Esto es lo que avanza ese instante.
 *
 * Un solo `requestAnimationFrame` para toda la app, no uno por pieza: como el
 * árbitro garantiza que solo suena una a la vez, un reloj compartido basta y
 * evita que dos bucles compitan por el mismo fotograma.
 *
 * **Se para solo.** Al llegar al final, al ocultarse la pestaña y al destruirse
 * el servicio. Un `requestAnimationFrame` que sigue vivo detrás de una pieza ya
 * desmontada es la fuga más fácil de dejarse y la más difícil de ver.
 */
@Injectable({ providedIn: 'root' })
export class FrameClock {
  private readonly document = inject(DOCUMENT);

  /** El instante actual, en segundos desde que arrancó la pieza. */
  private readonly time = signal(0);
  readonly T = this.time.asReadonly();

  private handle = 0;
  private startedAt = 0;
  /** Lo que llevaba andado cuando la pestaña se ocultó. */
  private carried = 0;
  private duration = 0;
  private onDone: (() => void) | null = null;
  private bound = false;
  private running = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.stop();
      this.document.removeEventListener('visibilitychange', this.onVisibility);
    });
  }

  /** Arranca desde cero y avisa al terminar. */
  start(durationSeconds: number, done?: () => void): void {
    this.stop();
    this.bindVisibility();
    this.duration = durationSeconds;
    this.onDone = done ?? null;
    this.carried = 0;
    this.time.set(0);
    this.running = true;
    this.resume();
  }

  stop(): void {
    this.running = false;
    this.onDone = null;
    this.cancelFrame();
  }

  private cancelFrame(): void {
    if (this.handle) {
      this.document.defaultView?.cancelAnimationFrame(this.handle);
      this.handle = 0;
    }
  }

  private resume(): void {
    const view = this.document.defaultView;
    if (!view || this.handle || !this.running || this.document.hidden) return;
    this.startedAt = view.performance.now();

    const step = (now: number) => {
      const elapsed = this.carried + (now - this.startedAt) / 1000;
      if (elapsed >= this.duration) {
        this.time.set(this.duration);
        this.handle = 0;
        this.running = false;
        const done = this.onDone;
        this.onDone = null;
        done?.();
        return;
      }
      this.time.set(elapsed);
      this.handle = view.requestAnimationFrame(step);
    };

    this.handle = view.requestAnimationFrame(step);
  }

  /**
   * Con la pestaña oculta el navegador ya frena el `rAF`, pero no lo garantiza
   * en todas partes y el WebView de Android es de los que a veces sigue. Se
   * para a mano y se guarda lo andado: al volver, la pieza continúa donde
   * estaba en vez de aparecer terminada.
   */
  private bindVisibility(): void {
    if (this.bound) return;
    this.bound = true;
    this.document.addEventListener('visibilitychange', this.onVisibility, { passive: true });
  }

  private readonly onVisibility = () => {
      if (!this.running) return;
      if (this.document.hidden) {
        this.carried = this.time();
        this.cancelFrame();
      } else {
        this.resume();
      }
  };
}
