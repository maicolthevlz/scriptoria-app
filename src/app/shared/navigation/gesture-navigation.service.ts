import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { Location } from '@angular/common';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs/operators';

import { HapticsAdapter } from './haptics.adapter';
import {
  DEFAULT_EDGE_SWIPE,
  EdgeSwipeConfig,
  GestureGuard,
  GestureRejection,
  canStartEdgeSwipe,
  edgeSwipeProgress,
  shouldCompleteEdgeSwipe,
} from './navigation-intent';

/**
 * Edge-swipe back navigation.
 *
 * Owns only the *stateful* half of the gesture — listeners, guards, history
 * and the drag transform. Every threshold decision lives in the pure helpers
 * in `navigation-intent.ts`, where it is unit-tested without a touch device.
 *
 * Three deliberate refusals:
 *  - Never the only way back (§1.4). Back buttons stay everywhere; this is a
 *    comfort, so failing silently is always the correct failure.
 *  - Never fires without in-app history. Popping past the entry point would
 *    drop the writer out of the app entirely.
 *  - Never overrides a guard. Writer Mode blocks while a save is in flight or
 *    text is selected (§1.3).
 */
@Injectable({ providedIn: 'root' })
export class GestureNavigationService {
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly haptics = inject(HapticsAdapter);
  private readonly destroyRef = inject(DestroyRef);

  /** 0–1 while dragging; drives the interactive transition. */
  readonly progress = signal(0);
  readonly dragging = signal(false);

  private readonly guards = new Map<string, GestureGuard>();
  private config: EdgeSwipeConfig = DEFAULT_EDGE_SWIPE;
  private enabled = false;

  /** In-app navigations only — `history.length` also counts other origins. */
  private depth = 0;

  private startX = 0;
  private startY = 0;
  private startedAt = 0;
  private lastX = 0;
  private lastAt = 0;
  private thresholdReached = false;
  private direction: 'ltr' | 'rtl' = 'ltr';
  private lastRejection: GestureRejection | null = null;

  constructor() {
    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe(() => {
        this.depth += 1;
        this.reset();
      });
  }

  /**
   * A surface can veto the gesture for as long as it is mounted.
   * Returns the disposer; callers register in a constructor/effect and drop
   * it on destroy.
   */
  registerGuard(guard: GestureGuard): () => void {
    this.guards.set(guard.id, guard);
    return () => this.guards.delete(guard.id);
  }

  /** Why the last attempt was refused. Diagnostics only — never shown. */
  lastRefusal(): GestureRejection | null {
    return this.lastRejection;
  }

  /**
   * Starts listening on the shell element. Touch-only by design: a mouse has
   * a back button and a keyboard, and a click-drag from the window edge is
   * far more likely to be a text selection than a navigation.
   */
  attach(host: HTMLElement, config: EdgeSwipeConfig = DEFAULT_EDGE_SWIPE): void {
    if (this.enabled || typeof window === 'undefined') return;
    this.enabled = true;
    this.config = config;

    const options: AddEventListenerOptions = { passive: true };
    const onStart = (event: TouchEvent) => this.onTouchStart(event);
    const onMove = (event: TouchEvent) => this.onTouchMove(event);
    const onEnd = () => this.onTouchEnd();

    host.addEventListener('touchstart', onStart, options);
    host.addEventListener('touchmove', onMove, options);
    host.addEventListener('touchend', onEnd, options);
    host.addEventListener('touchcancel', onEnd, options);

    this.destroyRef.onDestroy(() => {
      host.removeEventListener('touchstart', onStart);
      host.removeEventListener('touchmove', onMove);
      host.removeEventListener('touchend', onEnd);
      host.removeEventListener('touchcancel', onEnd);
      this.enabled = false;
    });
  }

  private onTouchStart(event: TouchEvent): void {
    this.reset();

    if (this.blocked()) {
      this.lastRejection = 'GUARDED';
      return;
    }
    if (this.depth <= 1) {
      this.lastRejection = 'NO_HISTORY';
      return;
    }

    const touch = event.touches[0];
    if (!touch) return;

    this.direction = documentDirection();
    const verdict = canStartEdgeSwipe(
      {
        clientX: touch.clientX,
        viewportWidth: window.innerWidth,
        direction: this.direction,
        touchCount: event.touches.length,
      },
      this.config,
    );

    if (!verdict.allowed) {
      this.lastRejection = verdict.reason;
      return;
    }

    this.lastRejection = null;
    this.startX = touch.clientX;
    this.startY = touch.clientY;
    this.lastX = touch.clientX;
    this.startedAt = performance.now();
    this.lastAt = this.startedAt;
  }

  private onTouchMove(event: TouchEvent): void {
    if (!this.startedAt) return;

    const touch = event.touches[0];
    if (!touch || event.touches.length > 1) {
      this.reset();
      return;
    }

    const travelled = Math.abs(touch.clientX - this.startX);
    const verticalDrift = Math.abs(touch.clientY - this.startY);

    // A mostly-vertical drag from the edge is a scroll, not a back gesture.
    if (!this.dragging() && verticalDrift > travelled) {
      this.reset();
      return;
    }

    if (!this.dragging() && travelled < this.config.activationDistance) return;

    // A guard can appear mid-drag (autosave starting); honour it immediately.
    if (this.blocked()) {
      this.lastRejection = 'GUARDED';
      this.reset();
      return;
    }

    this.dragging.set(true);
    const progress = edgeSwipeProgress({
      startX: this.startX,
      currentX: touch.clientX,
      viewportWidth: window.innerWidth,
      direction: this.direction,
    });
    this.progress.set(progress);

    if (!this.thresholdReached && progress >= this.config.completionRatio) {
      this.thresholdReached = true;
      void this.haptics.threshold();
    }

    this.lastX = touch.clientX;
    this.lastAt = performance.now();
  }

  private onTouchEnd(): void {
    if (!this.dragging()) {
      this.reset();
      return;
    }

    const elapsed = Math.max(1, performance.now() - this.lastAt);
    const travelled = this.direction === 'ltr'
      ? this.lastX - this.startX
      : this.startX - this.lastX;
    const velocity = Math.max(0, travelled) / elapsed;

    const complete = shouldCompleteEdgeSwipe({
      progress: this.progress(),
      velocity,
      config: this.config,
    });

    this.reset();
    if (complete) this.location.back();
  }

  private blocked(): boolean {
    for (const guard of this.guards.values()) {
      if (guard.blocks()) return true;
    }
    return false;
  }

  private reset(): void {
    this.startedAt = 0;
    this.thresholdReached = false;
    if (this.dragging()) this.dragging.set(false);
    if (this.progress() !== 0) this.progress.set(0);
  }
}

function documentDirection(): 'ltr' | 'rtl' {
  if (typeof document === 'undefined') return 'ltr';
  return document.documentElement.dir === 'rtl' ? 'rtl' : 'ltr';
}
