import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { SessionService } from '../../../core/services';

import { BrandAnimationStore } from './brand-animation.store';
import { SoundService } from '../../sound/sound.service';
import { animationFor } from './brand-animation.registry';
import {
  BrandPiece,
  INTRO_COOLDOWN_MS,
  PIECE_DURATION_MS,
  admit,
  flagsAfter,
  isOverlay,
  pieceForAppOpen,
  shouldCelebrateLevel,
  shouldCelebrateStreak,
} from './brand-animation.policy';

/**
 * El único sitio que decide qué animación de marca se ve.
 *
 * Las reglas viven en `brand-animation.policy`, que es puro y se prueba sin
 * montar nada. Aquí solo está lo que necesita a Angular: la señal que el
 * overlay observa, el temporizador que la desmonta y la pausa cuando la
 * pestaña se va a segundo plano.
 *
 * **Nunca hay dos a la vez.** No por una comprobación defensiva, sino porque
 * solo existe una señal: mientras `playing()` no sea nulo, lo que llegue pasa
 * por `admit()` y se descarta o se guarda en el hueco de espera —uno, no una
 * lista— para sonar cuando termine la actual.
 */
@Injectable({ providedIn: 'root' })
export class BrandOrchestratorService {
  private readonly store = inject(BrandAnimationStore);
  private readonly document = inject(DOCUMENT);
  private readonly sound = inject(SoundService);

  /** La pieza que está sonando ahora, o nada. */
  private readonly current = signal<BrandPiece | null>(null);
  /** La que espera turno. Como mucho una: una cola sería un secuestro. */
  private readonly waiting = signal<{piece:BrandPiece;amount:number;achievementKey:string|null} | null>(null);
  /** El nivel o la racha que acompaña a la pieza en curso. */
  private readonly amount = signal<number>(0);
  private readonly achievementKeyState = signal<string | null>(null);

  readonly playing = this.current.asReadonly();
  readonly value = this.amount.asReadonly();
  readonly achievementKey = this.achievementKeyState.asReadonly();
  readonly overlayVisible = computed(() => {
    const piece = this.current();
    return piece !== null && isOverlay(piece);
  });

  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Cuánto le quedaba a la pieza cuando la pestaña se ocultó. */
  private remaining = 0;
  private startedAt = 0;
  private visibilityBound = false;
  private rendererReady = false;
  /** A split chunk must not consume an unseen intro/level reward while loading. */
  rendererMounted():void {
    if(this.rendererReady)return;
    this.rendererReady=true;
    const piece=this.current();
    if(piece){const cue=animationFor(piece).sound;if(cue)this.sound.play(cue);this.arm();}
  }

  /** Puede cambiarse desde ajustes sin tocar la política. */
  cooldownMs = INTRO_COOLDOWN_MS;

  constructor() {
    const destroy = inject(DestroyRef);
    let account: string | null | undefined;
    const unsubscribe = inject(SessionService).onUserChange(user => {
      const id = user?.id ?? null;
      if (id === account) return;
      account = id;
      this.reset();
      this.store.bindUser(id);
    });
    destroy.onDestroy(() => {
      unsubscribe();
      this.reset();
      this.document.removeEventListener('visibilitychange', this.onVisibility);
    });
  }

  /** Dismissing the reward summary must also cancel its pending seal. */
  dismissLevelUp(): void {
    if (this.waiting()?.piece === 'LEVEL_UP') this.waiting.set(null);
    if (this.current() === 'LEVEL_UP') this.finish();
  }

  private reset(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.waiting.set(null);
    this.current.set(null);
    this.amount.set(0);
    this.achievementKeyState.set(null);
    this.remaining = 0;
  }

  /**
   * Al abrir la aplicación. La política elige entre el libro y la bienvenida,
   * o decide que hoy no toca ninguna.
   */
  openApp(): void {
    const piece = pieceForAppOpen(this.store.read(), Date.now(), this.cooldownMs);
    if (piece) this.request(piece);
  }

  /** Al llegar las estadísticas: la vela solo crece si la racha subió. */
  streakChanged(currentStreak: number): void {
    if (!shouldCelebrateStreak(currentStreak, this.store.read())) return;
    this.request('STREAK_GROW', currentStreak);
  }

  /** Al llegar las estadísticas: el sello solo baja si el nivel subió. */
  levelChanged(currentLevel: number): void {
    if (!shouldCelebrateLevel(currentLevel, this.store.read())) return;
    this.request('LEVEL_UP', currentLevel);
  }

  /** Al cerrar una sesión de escritura. */
  sessionFinished(): void {
    this.request('SESSION_END');
  }

  achievementUnlocked(key?: string | null): void {
    this.request('ACHIEVEMENT_UNLOCK', 0, key ?? null);
  }
  premiumUnlocked(): void { this.request('PREMIUM_UNLOCKED'); }
  firstCharacterCreated(): void { this.request('FIRST_CHARACTER'); }
  legendaryWriterReached(): void { this.request('LEGENDARY_WRITER'); }
  ranksOpened(): void { this.request('RANKS_GALLERY'); }
  anniversaryReached(): void { this.request('ANNIVERSARY'); }

  /**
   * Omitir.
   *
   * Marca la pieza como vista antes de cortarla: quien pulsa «Omitir» está
   * diciendo «ya, gracias», y volver a enseñársela mañana porque no llegó al
   * final sería no escuchar.
   */
  skip(): void {
    this.finish();
  }

  private request(piece: BrandPiece, amount = 0, achievementKey: string | null = null): void {
    if (piece === 'LEVEL_UP' && this.current() === 'LEVEL_UP') {
      this.amount.set(Math.max(amount, this.amount()));
      return;
    }
    const verdict = admit(piece, this.current());
    if (verdict === 'DISCARD') return;
    if (verdict === 'QUEUE') {
      const pending = this.waiting();
      if (!pending || celebrationPriority(piece) > celebrationPriority(pending.piece)
        || (piece === pending.piece && amount > pending.amount)) {
        this.waiting.set({piece, amount, achievementKey});
      }
      return;
    }
    this.play(piece, amount, achievementKey);
  }

  private play(piece: BrandPiece, amount: number, achievementKey: string | null = null): void {
    this.bindVisibility();
    this.current.set(piece);
    this.amount.set(amount);
    this.achievementKeyState.set(achievementKey);
    const cue = animationFor(piece).sound;
    if (cue && this.rendererReady) this.sound.play(cue);
    this.remaining = PIECE_DURATION_MS[piece];
    this.arm();
  }

  /** Arranca el reloj para lo que quede. */
  private arm(): void {
    clearTimeout(this.timer);
    if (this.document.hidden || !this.rendererReady) return;
    this.startedAt = Date.now();
    this.timer = setTimeout(() => this.finish(), this.remaining);
  }

  /**
   * Cierra la pieza actual, anota lo que corresponda y da paso a la que espera.
   *
   * El temporizador se limpia siempre: una animación que termina sola y otra
   * que se omite tienen que dejar el mismo estado, o el siguiente arranque
   * heredaría un `setTimeout` vivo apuntando a una pieza ya desmontada.
   */
  private finish(): void {
    clearTimeout(this.timer);
    this.timer = undefined;

    const piece = this.current();
    if (piece) {
      this.store.write(flagsAfter(piece, this.store.read(), Date.now(), this.amount()));
    }
    const next = this.waiting();
    this.achievementKeyState.set(null);
    this.waiting.set(null);
    this.current.set(null);

    // El hueco de espera se vacía antes de arrancar la siguiente, para que si
    // esa a su vez encolara algo no se pisara a sí misma.
    if (next) this.play(next.piece, next.amount, next.achievementKey);
  }

  /**
   * Pausa al irse a segundo plano.
   *
   * Una animación que sigue corriendo con la pestaña oculta gasta batería para
   * nadie, y al volver el escritor encuentra el final en vez del principio.
   * Se guarda lo que quedaba y se retoma al reaparecer.
   */
  private bindVisibility(): void {
    if (this.visibilityBound) return;
    this.visibilityBound = true;
    this.document.addEventListener('visibilitychange', this.onVisibility, { passive: true });
  }

  private readonly onVisibility = () => {
      if (!this.rendererReady) return;
      if (!this.current()) return;
      if (this.document.hidden) {
        clearTimeout(this.timer);
        this.timer = undefined;
        this.remaining = Math.max(0, this.remaining - (Date.now() - this.startedAt));
      } else {
        this.arm();
      }
  };
}

/** One pending slot, not an unbounded chain. Never evict earned level rewards. */
function celebrationPriority(piece: BrandPiece): number {
  return piece === 'LEVEL_UP' ? 100 : piece === 'LEGENDARY_WRITER' ? 90
    : piece === 'PREMIUM_UNLOCKED' ? 80 : piece === 'ACHIEVEMENT_UNLOCK' ? 70 : 50;
}
