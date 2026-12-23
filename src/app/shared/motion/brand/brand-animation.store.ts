import { Injectable, inject } from '@angular/core';
import { DOCUMENT } from '@angular/common';

import { BrandFlags, EMPTY_BRAND_FLAGS } from './brand-animation.policy';

/**
 * Dónde se recuerda lo que ya se vio.
 *
 * Todo va en el dispositivo, y es a propósito. La bienvenida es de *esta*
 * instalación: reinstalar la app y volver a verla es correcto, igual que abrir
 * un libro nuevo por la primera página.
 *
 * La progresión y sus premios son del servidor; estas marcas de presentación
 * son locales y se separan por cuenta. No son entitlements ni garantizan una
 * única celebración entre dispositivos. El flujo de actividad exige además
 * un incremento confirmado de nivel antes de pedir el sello.
 *
 * Nada de esto puede tirar la aplicación. Un `localStorage` lleno, un modo
 * privado o un WebView con almacenamiento capado devuelven el estado vacío y
 * la app sigue: perder una animación no es un error que merezca una pantalla
 * en rojo.
 */

const STORAGE_KEY = 'scriptoria.brand-animations.v1';

@Injectable({ providedIn: 'root' })
export class BrandAnimationStore {
  private readonly document = inject(DOCUMENT);
  /** Copia en memoria: sobrevive aunque el disco no esté disponible. */
  private memory: BrandFlags = EMPTY_BRAND_FLAGS;
  private loaded = false;
  private userId: string | null = null;

  /** Local celebration flags are not reward ownership and must not cross accounts. */
  bindUser(userId: string | null): void {
    if (this.userId === userId) return;
    this.userId = userId;
    this.memory = EMPTY_BRAND_FLAGS;
    this.loaded = false;
  }

  private key(): string {
    return this.userId ? `${STORAGE_KEY}.${this.userId}` : STORAGE_KEY;
  }

  read(): BrandFlags {
    if (this.loaded) return this.memory;
    this.loaded = true;
    try {
      const raw = this.storage()?.getItem(this.key());
      if (raw) this.memory = normalize(JSON.parse(raw) as Partial<BrandFlags>);
    } catch {
      // Datos corruptos de una versión anterior: se empieza de cero antes que
      // dejar la app sin arrancar por una marca de animación.
    }
    return this.memory;
  }

  write(flags: BrandFlags): void {
    this.memory = flags;
    this.loaded = true;
    try {
      this.storage()?.setItem(this.key(), JSON.stringify(flags));
    } catch {
      // Cuota llena o modo privado. Se sigue con la copia en memoria, que
      // basta para no repetir la animación dentro de esta misma sesión.
    }
  }

  /** Para pruebas y para el botón de reiniciar la primera experiencia. */
  clear(): void {
    this.memory = EMPTY_BRAND_FLAGS;
    this.loaded = true;
    try {
      this.storage()?.removeItem(this.key());
    } catch {
      // Igual que arriba: no hay nada que rescatar.
    }
  }

  private storage(): Storage | null {
    try {
      return this.document.defaultView?.localStorage ?? null;
    } catch {
      return null;
    }
  }
}

/**
 * Deja el objeto en la forma esperada, venga de donde venga.
 *
 * Un JSON guardado por una versión anterior puede traer campos de menos o
 * valores de otro tipo. Sin esto, un `lastIntroShownAt` que fuera cadena haría
 * que la resta del enfriamiento diera `NaN` y la bienvenida no saliera nunca.
 */
function normalize(raw: Partial<BrandFlags>): BrandFlags {
  const number = (value: unknown): number | null =>
    typeof value === 'number' && Number.isFinite(value) ? value : null;

  return {
    hasSeenWelcomeIntro: raw.hasSeenWelcomeIntro === true,
    lastIntroShownAt: number(raw.lastIntroShownAt),
    streakLastCelebrated: number(raw.streakLastCelebrated),
    levelLastCelebrated: number(raw.levelLastCelebrated),
  };
}
