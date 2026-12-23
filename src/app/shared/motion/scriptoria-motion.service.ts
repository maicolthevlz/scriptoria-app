import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { animate, createTimeline, spring, stagger } from 'animejs';
import { filter } from 'rxjs';

import {
  SCRIPTORIA_PAGE_PRESETS,
  ScriptoriaMotionPage,
} from './motion-presets';
import { SCRIPTORIA_MOTION } from './motion-tokens';
import { elementsIn, firstElement, isVisible, nextPaint } from './motion.utils';

const NO_MOTION_HANDLE: ScriptoriaMotionHandle = { destroy: () => undefined };

type MotionInstance = {
  readonly completed?: boolean;
  pause(): unknown;
  resume(): unknown;
  revert(): unknown;
  play(): unknown;
};

export interface ScriptoriaProgressionMoment {
  readonly reason: string;
  readonly xpGained: number;
  readonly previousStreak?: number;
  readonly currentStreak?: number;
  readonly unlockedRewards: readonly { name: string; rarity?: string }[];
  readonly unlockedAchievements?: readonly { name: string; xpReward?: number }[];
}

export interface ScriptoriaMotionHandle {
  destroy(): void;
}

/**
 * Central, v4-native Anime.js orchestration.
 *
 * Components only name meaningful moments using data attributes. This service
 * owns timelines, their clean-up, visibility pausing and the reduced-motion
 * contract, so route pages never leave a listener or animation behind.
 */
@Injectable({ providedIn: 'root' })
export class ScriptoriaMotionService {
  private readonly document = inject(DOCUMENT);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly router = inject(Router);
  private readonly scopes = new Map<HTMLElement, Set<MotionInstance>>();
  private readonly interactions = new Map<HTMLElement, ScriptoriaMotionHandle[]>();
  private initialized = false;
  private pendingFrame: number | null = null;

  initialize(): void {
    if (this.initialized || !isPlatformBrowser(this.platformId)) return;
    this.initialized = true;

    this.router.events.pipe(filter(event => event instanceof NavigationEnd)).subscribe(() => {
      this.scheduleActivePage();
    });
    this.document.addEventListener('visibilitychange', this.handleVisibilityChange, { passive: true });
    this.scheduleActivePage();
  }

  /** Re-run only nodes that appeared after asynchronous data has settled. */
  pageReady(root: HTMLElement | null): void {
    if (!root) return;
    nextPaint(() => this.playPage(root));
  }

  refreshActivePage(): void {
    this.pageReady(this.activePageRoot());
  }

  /**
   * The first empty studio is the only place where Scriptoria deliberately
   * takes a breath before asking for an action. It is still a one-shot scene:
   * returning writers get straight to their work.
   */
  welcomeNewWriter(): void {
    nextPaint(() => {
      if (this.reducedMotion()) return;
      const root = this.activePageRoot();
      const welcome = root && firstElement(root, '[data-scr-motion-welcome]');
      if (!root || !welcome || welcome.dataset['scrMotionWelcomePlayed'] || !isVisible(welcome)) return;

      welcome.dataset['scrMotionWelcomePlayed'] = 'true';
      const orbit = firstElement(welcome, '[data-scr-motion-welcome-orbit]');
      const stars = elementsIn<HTMLElement>(welcome, '[data-scr-motion-welcome-star]');
      const copy = firstElement(welcome, '[data-scr-motion-welcome-copy]');
      const steps = elementsIn<HTMLElement>(welcome, '[data-scr-motion-welcome-step]');
      const action = firstElement(welcome, '[data-scr-motion-welcome-action]');
      const targets = [welcome, orbit, copy, action, ...stars, ...steps]
        .filter((target): target is HTMLElement => Boolean(target));
      targets.forEach(target => target.style.willChange = 'transform, opacity');

      const timeline = createTimeline({ autoplay: false });
      timeline.add(welcome, {
        opacity: [0, 1],
        y: [SCRIPTORIA_MOTION.distance.deep, 0],
        scale: [0.965, 1],
        duration: 520,
        ease: SCRIPTORIA_MOTION.ease.enter,
      }, 0);
      if (orbit) {
        timeline.add(orbit, {
          opacity: [0, 1],
          scale: [0.42, 1],
          rotate: [-28, 0],
          duration: 760,
          ease: spring(SCRIPTORIA_MOTION.spring.seal),
        }, 30);
      }
      if (stars.length) {
        timeline.add(stars, {
          opacity: [0, 1],
          scale: [0.18, 1],
          duration: 460,
          delay: stagger(72, { from: 'center' }),
          ease: spring(SCRIPTORIA_MOTION.spring.settle),
        }, 150);
      }
      if (copy) {
        timeline.add(copy, {
          opacity: [0, 1],
          y: [SCRIPTORIA_MOTION.distance.enter, 0],
          duration: 460,
          ease: SCRIPTORIA_MOTION.ease.enter,
        }, 180);
      }
      if (steps.length) {
        timeline.add(steps, {
          opacity: [0, 1],
          y: [SCRIPTORIA_MOTION.distance.subtle, 0],
          scale: [0.97, 1],
          duration: 360,
          delay: stagger(84),
          ease: SCRIPTORIA_MOTION.ease.enter,
        }, 340);
      }
      if (action) {
        timeline.add(action, {
          opacity: [0, 1],
          y: [SCRIPTORIA_MOTION.distance.subtle, 0],
          scale: [0.92, 1],
          duration: 460,
          ease: spring(SCRIPTORIA_MOTION.spring.seal),
        }, 560);
      }
      this.track(root, timeline, () => this.releaseHints(targets));
      timeline.play();
    });
  }

  reveal(target: HTMLElement | null): void {
    if (!target || this.reducedMotion()) return;
    const instance = animate(target, {
      opacity: [0, 1],
      y: [SCRIPTORIA_MOTION.distance.subtle, 0],
      scale: [SCRIPTORIA_MOTION.scale.enter, 1],
      duration: SCRIPTORIA_MOTION.duration.standard,
      ease: SCRIPTORIA_MOTION.ease.enter,
    });
    this.track(this.activePageRoot() ?? target, instance);
  }

  enter(target: HTMLElement | null): void {
    this.reveal(target);
  }

  exit(target: HTMLElement | null): void {
    if (!target || this.reducedMotion()) return;
    const instance = animate(target, {
      opacity: [1, 0],
      y: [0, -SCRIPTORIA_MOTION.distance.subtle],
      scale: [1, 0.992],
      duration: SCRIPTORIA_MOTION.duration.fast,
      ease: SCRIPTORIA_MOTION.ease.exit,
    });
    this.track(this.activePageRoot() ?? target, instance);
  }

  stagger(targets: readonly HTMLElement[]): void {
    if (!targets.length || this.reducedMotion()) return;
    const instance = animate(targets, {
      opacity: [0, 1],
      y: [SCRIPTORIA_MOTION.distance.subtle, 0],
      duration: SCRIPTORIA_MOTION.duration.standard,
      delay: stagger(SCRIPTORIA_MOTION.stagger.list),
      ease: SCRIPTORIA_MOTION.ease.enter,
    });
    this.track(this.activePageRoot() ?? targets[0], instance);
  }

  hover(target: HTMLElement | null): ScriptoriaMotionHandle {
    if (!target || this.reducedMotion() || !this.pointerCanHover()) return NO_MOTION_HANDLE;
    const controller = new AbortController();
    target.addEventListener('pointerenter', () => {
      const instance = animate(target, {
        y: [0, -SCRIPTORIA_MOTION.distance.whisper],
        duration: SCRIPTORIA_MOTION.duration.fast,
        ease: SCRIPTORIA_MOTION.ease.settle,
      });
      this.track(this.activePageRoot() ?? target, instance);
    }, { signal: controller.signal });
    target.addEventListener('pointerleave', () => {
      const instance = animate(target, {
        y: 0,
        duration: SCRIPTORIA_MOTION.duration.fast,
        ease: SCRIPTORIA_MOTION.ease.settle,
      });
      this.track(this.activePageRoot() ?? target, instance);
    }, { signal: controller.signal });
    return { destroy: () => controller.abort() };
  }

  press(target: HTMLElement | null): void {
    if (!target || this.reducedMotion()) return;
    const instance = animate(target, {
      scale: [1, 0.985, 1],
      duration: SCRIPTORIA_MOTION.duration.fast,
      ease: spring(SCRIPTORIA_MOTION.spring.press),
    });
    this.track(this.activePageRoot() ?? target, instance);
  }

  unlock(target: HTMLElement | null, xpReward?: number): void {
    if (!target || this.reducedMotion()) return;
    this.unlockAchievement(target, xpReward);
  }

  reward(target: HTMLElement | null, rarity?: string): void {
    if (!target || this.reducedMotion()) return;
    this.unlockReward(target, rarity);
  }

  streak(target: HTMLElement | null, currentStreak: number): void {
    if (!target || this.reducedMotion()) return;
    this.celebrateStreak(target, currentStreak);
  }

  dossier(root: HTMLElement | null): void {
    this.pageReady(root);
  }

  pageTransition(): void {
    this.scheduleActivePage();
  }

  ambient(target: HTMLElement | null): void {
    if (!target || this.reducedMotion()) return;
    const instance = animate(target, {
      opacity: [0.82, 1],
      scale: [1.014, 1],
      duration: SCRIPTORIA_MOTION.duration.slow,
      ease: SCRIPTORIA_MOTION.ease.ambient,
    });
    this.track(this.activePageRoot() ?? target, instance);
  }

  parallax(target: HTMLElement | null): ScriptoriaMotionHandle {
    if (!target || this.reducedMotion() || !this.pointerCanHover()) return NO_MOTION_HANDLE;
    const controller = new AbortController();
    let frame: number | null = null;
    let point: { x: number; y: number } | null = null;
    const render = () => {
      frame = null;
      if (!point) return;
      const rect = target.getBoundingClientRect();
      const x = ((point.x - rect.left) / Math.max(rect.width, 1) - 0.5) * SCRIPTORIA_MOTION.distance.whisper;
      const y = ((point.y - rect.top) / Math.max(rect.height, 1) - 0.5) * SCRIPTORIA_MOTION.distance.whisper;
      target.style.setProperty('--scr-motion-parallax-x', `${x.toFixed(2)}px`);
      target.style.setProperty('--scr-motion-parallax-y', `${y.toFixed(2)}px`);
    };
    target.addEventListener('pointermove', event => {
      point = { x: event.clientX, y: event.clientY };
      if (frame === null && typeof requestAnimationFrame === 'function') frame = requestAnimationFrame(render);
    }, { signal: controller.signal, passive: true });
    target.addEventListener('pointerleave', () => {
      point = null;
      target.style.removeProperty('--scr-motion-parallax-x');
      target.style.removeProperty('--scr-motion-parallax-y');
    }, { signal: controller.signal });
    return {
      destroy: () => {
        controller.abort();
        if (frame !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame);
        target.style.removeProperty('--scr-motion-parallax-x');
        target.style.removeProperty('--scr-motion-parallax-y');
      },
    };
  }

  focus(target: HTMLElement | null): void {
    if (!target || this.reducedMotion()) return;
    const instance = animate(target, {
      opacity: [0.76, 1],
      scale: [0.996, 1],
      duration: SCRIPTORIA_MOTION.duration.fast,
      ease: SCRIPTORIA_MOTION.ease.settle,
    });
    this.track(this.activePageRoot() ?? target, instance);
  }

  celebrateProgression(moment: ScriptoriaProgressionMoment): void {
    nextPaint(() => this.playProgression(moment));
  }

  private playProgression(moment: ScriptoriaProgressionMoment): void {
    if (this.reducedMotion()) return;
    const root = this.activePageRoot();
    if (!root) return;

    const anchor = firstElement(root, '[data-scr-motion-anchor="progression"]')
      ?? firstElement(root, '[data-scr-motion-node="primary"]')
      ?? root;

    if (moment.currentStreak && moment.currentStreak !== moment.previousStreak) {
      this.celebrateStreak(anchor, moment.currentStreak);
    }
    if (moment.unlockedAchievements?.length) {
      this.unlockAchievement(anchor, moment.unlockedAchievements[0].xpReward);
    }
    if (moment.unlockedRewards.length) {
      this.unlockReward(anchor, moment.unlockedRewards[0].rarity);
    } else if (moment.xpGained) {
      this.pulse(anchor, 'settle');
    }
    if (moment.reason === 'WRITING_SESSION_COMPLETED' || moment.reason === 'REVISION_RESOLVED') {
      this.goalCompleted(firstElement(root, '[data-scr-motion-goal]') ?? anchor);
    }
  }

  equipReward(anchor: HTMLElement | null, kind: string): void {
    if (!anchor || this.reducedMotion()) return;
    this.pulse(anchor, 'seal');
    if (kind === 'PROFILE_FRAME') {
      this.avatarFrameSettles();
    }
  }

  avatarPreview(anchor: HTMLElement | null): void {
    if (!anchor || this.reducedMotion()) return;
    this.pulse(anchor, 'settle');
  }

  avatarChanged(anchor: HTMLElement | null): void {
    if (!anchor || this.reducedMotion()) return;
    const instance = animate(anchor, {
      opacity: [0.42, 1],
      scale: [SCRIPTORIA_MOTION.scale.deep, 1],
      duration: SCRIPTORIA_MOTION.duration.ceremony,
      ease: spring(SCRIPTORIA_MOTION.spring.seal),
    });
    this.track(this.activePageRoot() ?? anchor, instance);
    this.fragments(anchor, SCRIPTORIA_MOTION.fragments.normal);
  }

  themeChanged(anchor: HTMLElement | null): void {
    if (!anchor || this.reducedMotion()) return;
    const instance = animate(anchor, {
      opacity: [0.84, 1],
      scale: [0.992, 1],
      duration: SCRIPTORIA_MOTION.duration.standard,
      ease: SCRIPTORIA_MOTION.ease.settle,
    });
    this.track(this.activePageRoot() ?? anchor, instance);
  }

  goalCompleted(anchor: HTMLElement | null): void {
    if (!anchor || this.reducedMotion()) return;
    this.pulse(anchor, 'settle');
    this.fragments(anchor, SCRIPTORIA_MOTION.fragments.normal);
  }

  openModal(dialog: HTMLElement | null): void {
    if (!dialog || this.reducedMotion()) return;
    const instance = animate(dialog, {
      opacity: [0, 1],
      y: [SCRIPTORIA_MOTION.distance.deep, 0],
      scale: [0.99, 1],
      duration: SCRIPTORIA_MOTION.duration.moderate,
      ease: SCRIPTORIA_MOTION.ease.enter,
    });
    this.track(this.activePageRoot() ?? dialog, instance);
  }

  private scheduleActivePage(): void {
    this.cancelInactiveScopes();
    if (this.pendingFrame !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.pendingFrame);
    }
    this.pendingFrame = nextPaint(() => {
      this.pendingFrame = null;
      this.playPage(this.activePageRoot());
    });
  }

  private playPage(root: HTMLElement | null): void {
    if (!root) return;
    this.bindPageInteractions(root);
    const pageName = this.pageName(root);
    const nodes = elementsIn<HTMLElement>(root, '[data-scr-motion-node]')
      .filter(node => !node.dataset['scrMotionPlayed'] && isVisible(node));
    if (!nodes.length) return;

    nodes.forEach(node => {
      node.dataset['scrMotionPlayed'] = 'true';
      node.style.willChange = 'transform, opacity';
    });

    if (this.reducedMotion()) {
      this.releaseHints(nodes);
      return;
    }

    const timeline = createTimeline({ autoplay: false });
    const plan = SCRIPTORIA_PAGE_PRESETS[pageName];
    for (const step of plan) {
      const targets = nodes.filter(node => node.dataset['scrMotionNode'] === step.node);
      if (!targets.length) continue;
      timeline.add(targets, {
        opacity: [0, 1],
        y: [step.distance, 0],
        scale: [step.scale, 1],
        duration: step.duration,
        delay: targets.length > 1 ? stagger(step.stagger) : 0,
        ease: step.ease,
      }, step.at);
    }

    this.track(root, timeline, () => this.releaseHints(nodes));
    timeline.play();
  }

  private celebrateStreak(anchor: HTMLElement, currentStreak: number): void {
    const root = this.activePageRoot() ?? anchor;
    const dayNodes = elementsIn<HTMLElement>(root, '[data-scr-motion-streak-day].is-active');
    const emblem = firstElement(root, '[data-scr-motion-streak-emblem]') ?? anchor;
    const milestone = [7, 30, 50, 100, 365].includes(currentStreak);
    const timeline = createTimeline({ autoplay: false });

    if (dayNodes.length) {
      timeline.add(dayNodes, {
        opacity: [0.5, 1],
        scale: [SCRIPTORIA_MOTION.scale.seal, 1],
        duration: SCRIPTORIA_MOTION.duration.standard,
        delay: stagger(SCRIPTORIA_MOTION.stagger.streak),
        ease: spring(SCRIPTORIA_MOTION.spring.settle),
      }, 0);
    }
    timeline.add(emblem, {
      scale: [SCRIPTORIA_MOTION.scale.seal, 1],
      rotate: milestone ? [-5, 0] : [0, 0],
      duration: milestone ? SCRIPTORIA_MOTION.duration.ceremony : SCRIPTORIA_MOTION.duration.moderate,
      ease: spring(milestone ? SCRIPTORIA_MOTION.spring.seal : SCRIPTORIA_MOTION.spring.settle),
    }, 88);

    this.track(root, timeline);
    timeline.play();
    this.fragments(emblem, milestone ? SCRIPTORIA_MOTION.fragments.milestone : SCRIPTORIA_MOTION.fragments.normal);
  }

  private unlockAchievement(anchor: HTMLElement, xpReward?: number): void {
    const root = this.activePageRoot() ?? anchor;
    const emblem = firstElement(root, '[data-scr-motion-achievement-emblem]') ?? anchor;
    const timeline = createTimeline({ autoplay: false });
    timeline.add(anchor, {
      opacity: [0.72, 1],
      duration: SCRIPTORIA_MOTION.duration.fast,
      ease: SCRIPTORIA_MOTION.ease.settle,
    }, 0);
    timeline.add(emblem, {
      opacity: [0, 1],
      scale: [SCRIPTORIA_MOTION.scale.seal, 1],
      rotate: [-4, 0],
      duration: SCRIPTORIA_MOTION.duration.ceremony,
      ease: spring(SCRIPTORIA_MOTION.spring.seal),
    }, 62);
    this.track(root, timeline);
    timeline.play();
    this.fragments(emblem, (xpReward ?? 0) >= 200 ? SCRIPTORIA_MOTION.fragments.milestone : SCRIPTORIA_MOTION.fragments.normal);
  }

  private unlockReward(anchor: HTMLElement, rarity?: string): void {
    const root = this.activePageRoot() ?? anchor;
    const isRare = ['EPIC', 'LEGENDARY', 'MYTHIC'].includes(rarity ?? '');
    const instance = animate(anchor, {
      opacity: [0.62, 1],
      scale: [isRare ? SCRIPTORIA_MOTION.scale.deep : SCRIPTORIA_MOTION.scale.enter, 1],
      duration: isRare ? SCRIPTORIA_MOTION.duration.ceremony : SCRIPTORIA_MOTION.duration.moderate,
      ease: spring(isRare ? SCRIPTORIA_MOTION.spring.seal : SCRIPTORIA_MOTION.spring.settle),
    });
    this.track(root, instance);
    this.fragments(anchor, isRare ? SCRIPTORIA_MOTION.fragments.milestone : SCRIPTORIA_MOTION.fragments.normal);
  }

  private avatarFrameSettles(): void {
    const avatar = this.document.querySelector<HTMLElement>('[data-scr-motion-avatar]');
    if (!avatar) return;
    const instance = animate(avatar, {
      scale: [SCRIPTORIA_MOTION.scale.seal, 1],
      duration: SCRIPTORIA_MOTION.duration.ceremony,
      ease: spring(SCRIPTORIA_MOTION.spring.seal),
    });
    this.track(this.activePageRoot() ?? avatar, instance);
  }

  private pulse(anchor: HTMLElement, weight: 'settle' | 'seal'): void {
    const instance = animate(anchor, {
      scale: [1, SCRIPTORIA_MOTION.scale.pulse, 1],
      duration: SCRIPTORIA_MOTION.duration.moderate,
      ease: spring(weight === 'seal' ? SCRIPTORIA_MOTION.spring.seal : SCRIPTORIA_MOTION.spring.settle),
    });
    this.track(this.activePageRoot() ?? anchor, instance);
  }

  /** One-shot fragments are only created for earned moments, never ambiently. */
  private fragments(anchor: HTMLElement, amount: number): void {
    if (this.reducedMotion() || !anchor.isConnected) return;
    const rect = anchor.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const host = this.document.body;
    for (let index = 0; index < amount; index++) {
      const piece = this.document.createElement('i');
      const angle = (Math.PI * 2 * index) / amount + Math.PI / 10;
      const radius = SCRIPTORIA_MOTION.fragments.distance * (0.65 + (index % 3) * 0.16);
      piece.setAttribute('aria-hidden', 'true');
      piece.style.cssText = [
        'position:fixed',
        `left:${rect.left + rect.width / 2}px`,
        `top:${rect.top + rect.height / 2}px`,
        'z-index:9999',
        'width:4px',
        'height:4px',
        'border-radius:999px',
        'pointer-events:none',
        'background:var(--scr-gold, #d9a84f)',
        'box-shadow:0 0 10px var(--scr-accent, #7c5cff)',
      ].join(';');
      host.append(piece);
      const instance = animate(piece, {
        x: Math.cos(angle) * radius,
        y: Math.sin(angle) * radius - SCRIPTORIA_MOTION.distance.subtle,
        opacity: [0, 1, 0],
        scale: [0.4, 1, 0.3],
        duration: SCRIPTORIA_MOTION.duration.ceremony,
        delay: index * 14,
        ease: SCRIPTORIA_MOTION.ease.enter,
        onComplete: () => piece.remove(),
      });
      this.track(this.activePageRoot() ?? anchor, instance);
    }
  }

  private track(root: HTMLElement, instance: MotionInstance, done?: () => void): void {
    const scope = this.scopes.get(root) ?? new Set<MotionInstance>();
    scope.add(instance);
    this.scopes.set(root, scope);
    // Anime.js v4 exposes a Promise-like completion hook. It lets us release
    // compositing hints without keeping a component reference alive.
    const thenable = instance as MotionInstance & { then?: (callback: () => void) => Promise<unknown> };
    void thenable.then?.(() => {
      scope.delete(instance);
      if (!scope.size) this.scopes.delete(root);
      done?.();
    });
  }

  private cancelInactiveScopes(): void {
    const active = this.activePageRoot();
    for (const [root, instances] of this.scopes) {
      if (root === active && root.isConnected) continue;
      for (const instance of instances) instance.revert();
      this.scopes.delete(root);
      this.resetPage(root);
    }
    for (const [root, handles] of this.interactions) {
      if (root === active && root.isConnected) continue;
      handles.forEach(handle => handle.destroy());
      this.interactions.delete(root);
      delete root.dataset['scrMotionInteractionsBound'];
    }
    // Ionic retains route DOM in its outlet. A page that completed its timeline
    // has no active scope, so reset it independently for the next activation.
    for (const root of elementsIn<HTMLElement>(this.document, '[data-scr-motion-page]')) {
      if (root !== active || !root.isConnected) this.resetPage(root);
    }
  }

  private bindPageInteractions(root: HTMLElement): void {
    if (root.dataset['scrMotionInteractionsBound']) return;
    const handles = [
      ...elementsIn<HTMLElement>(root, '[data-scr-motion-parallax]').map(target => this.parallax(target)),
      ...elementsIn<HTMLElement>(root, '[data-scr-motion-hover]').map(target => this.hover(target)),
      ...elementsIn<HTMLElement>(root, '[data-scr-motion-press]').map(target => this.bindPress(target)),
    ];
    if (!handles.length) return;
    root.dataset['scrMotionInteractionsBound'] = 'true';
    this.interactions.set(root, handles);
  }

  private bindPress(target: HTMLElement): ScriptoriaMotionHandle {
    if (this.reducedMotion()) return NO_MOTION_HANDLE;
    const controller = new AbortController();
    target.addEventListener('pointerdown', () => this.press(target), {
      signal: controller.signal,
      passive: true,
    });
    return { destroy: () => controller.abort() };
  }

  private resetPage(root: HTMLElement): void {
    elementsIn<HTMLElement>(root, '[data-scr-motion-node]').forEach(node => {
      delete node.dataset['scrMotionPlayed'];
    });
    delete root.dataset['scrMotionWelcomePlayed'];
  }

  private readonly handleVisibilityChange = (): void => {
    for (const instances of this.scopes.values()) {
      for (const instance of instances) {
        if (this.document.visibilityState === 'hidden') instance.pause();
        else instance.resume();
      }
    }
  };

  private activePageRoot(): HTMLElement | null {
    const pages = elementsIn<HTMLElement>(this.document, '.ion-page:not(.ion-page-hidden)');
    for (const page of pages) {
      const root = firstElement(page, '[data-scr-motion-page]');
      if (root) return root;
    }
    return firstElement(this.document, '[data-scr-motion-page]');
  }

  private pageName(root: HTMLElement): ScriptoriaMotionPage {
    const page = root.dataset['scrMotionPage'] as ScriptoriaMotionPage | undefined;
    return page && page in SCRIPTORIA_PAGE_PRESETS ? page : 'default';
  }

  private releaseHints(nodes: readonly HTMLElement[]): void {
    nodes.forEach(node => node.style.removeProperty('will-change'));
  }

  private reducedMotion(): boolean {
    if (this.document.documentElement.dataset['reduceMotion'] === 'true') return true;
    return this.document.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches ?? false;
  }

  private pointerCanHover(): boolean {
    return this.document.defaultView?.matchMedia('(hover: hover) and (pointer: fine)').matches ?? false;
  }
}
