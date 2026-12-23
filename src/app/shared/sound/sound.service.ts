import { Injectable, OnDestroy, inject } from '@angular/core';

import { GlobalSettingsService } from '../../domains/settings/global-settings.service';
import {
  SOUND_CUES,
  SOUND_CUE_META,
  SoundCue,
  cueDuration,
  effectsGain,
  shouldPlay,
} from './sound-design';

export interface WheelSoundHandle {
  /** Finaliza la cadencia sin bloquear el resultado visual ni la red. */
  settle(won: boolean): void;
}

interface ActiveCue {
  readonly cue: SoundCue;
  readonly output: GainNode;
  readonly oscillators: OscillatorNode[];
  readonly priority: number;
}

/**
 * Motor único de efectos de Scriptoria.
 *
 * El AudioContext nace con el primer gesto que realmente debe sonar, mantiene
 * como máximo un aviso activo y duerme al terminar. No carga archivos ni
 * bloquea llamadas de negocio. Cualquier fallo degrada a silencio.
 */
@Injectable({ providedIn: 'root' })
export class SoundService implements OnDestroy {
  private readonly settings = inject(GlobalSettingsService);
  private context: AudioContext | null = null;
  private active: ActiveCue | null = null;
  private pending: SoundCue | null = null;
  private completionTimer?: ReturnType<typeof setTimeout>;
  private sleepTimer?: ReturnType<typeof setTimeout>;
  private readonly sequenceTimers = new Set<ReturnType<typeof setTimeout>>();
  private readonly lastPlayed = new Map<SoundCue, number>();
  private pageVisible = typeof document === 'undefined' || document.visibilityState === 'visible';

  private readonly onVisibilityChange = (): void => {
    this.pageVisible = document.visibilityState === 'visible';
    if (!this.pageVisible) this.silence();
  };

  private readonly onPageHide = (): void => this.shutdown();

  constructor() {
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.onVisibilityChange);
    if (typeof window !== 'undefined') window.addEventListener('pagehide', this.onPageHide);
  }

  /** Fire-and-forget: una señal sonora nunca forma parte de la transacción. */
  play(cue: SoundCue): void {
    const meta = SOUND_CUE_META[cue];
    const now = Date.now();
    const value = this.settings.settings();
    if (!shouldPlay({
      enabled: value.soundEffects && value.soundEffectsVolume > 0,
      pageVisible: this.pageVisible,
      lastPlayedAt: this.lastPlayed.get(cue) ?? null,
      now,
      cooldownMs: meta.cooldownMs,
    })) return;

    try {
      if (!this.active) {
        this.start(cue);
        return;
      }

      if (meta.priority > this.active.priority) {
        this.stopActive(0.025);
        this.defer(() => this.start(cue), 30);
        return;
      }

      const pendingPriority = this.pending ? SOUND_CUE_META[this.pending].priority : 0;
      if (meta.priority > pendingPriority) this.pending = cue;
    } catch {
      // Web Audio, autoplay y dispositivos antiguos pueden negarse. Silencio
      // es el fallback; nunca propagamos el fallo a la UI.
    }
  }

  /**
   * Cadencia mecánica de la ruleta: empieza ágil y desacelera al llegar el
   * resultado. El controlador permite que la respuesta de red marque el final.
   */
  beginWheel(): WheelSoundHandle {
    if (!this.effectsAvailable()) return { settle: () => undefined };

    let settled = false;
    let tickTimer: ReturnType<typeof setTimeout> | undefined;
    let elapsed = 0;
    this.play('wheelStart');

    const tick = (): void => {
      if (settled || !this.effectsAvailable()) return;
      this.play('wheelTick');
      elapsed += 90;
      const interval = elapsed < 900 ? 75 : elapsed < 1800 ? 105 : 170;
      tickTimer = this.defer(tick, interval);
    };
    tickTimer = this.defer(tick, 230);

    return {
      settle: (won: boolean): void => {
        if (settled) return;
        settled = true;
        if (tickTimer) this.clearDeferred(tickTimer);
        if (!won) {
          this.play('error');
          return;
        }
        this.play('wheelSlow');
        this.defer(() => this.play('wheelSlow'), 180);
        this.defer(() => this.play('wheelSlow'), 430);
        this.defer(() => this.play('wheelPrize'), 780);
      },
    };
  }

  ngOnDestroy(): void {
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onVisibilityChange);
    if (typeof window !== 'undefined') window.removeEventListener('pagehide', this.onPageHide);
    this.shutdown();
  }

  private effectsAvailable(): boolean {
    const value = this.settings.settings();
    return value.soundEffects && value.soundEffectsVolume > 0 && this.pageVisible;
  }

  private start(cue: SoundCue): void {
    if (!this.effectsAvailable()) return;
    const context = this.ensureContext();
    if (!context) return;
    if (context.state === 'suspended') void context.resume().catch(() => undefined);

    const value = this.settings.settings();
    const start = context.currentTime + 0.008;
    const output = context.createGain();
    output.gain.setValueAtTime(effectsGain(value.soundEffectsVolume), start);
    output.connect(context.destination);

    const oscillators: OscillatorNode[] = [];
    for (const note of SOUND_CUES[cue]) {
      const oscillator = context.createOscillator();
      const envelope = context.createGain();
      oscillator.type = note.type;
      oscillator.frequency.value = note.frequency;
      const from = start + note.at;
      const to = from + note.duration;
      envelope.gain.setValueAtTime(0.0001, from);
      envelope.gain.exponentialRampToValueAtTime(note.gain, from + Math.min(0.012, note.duration / 3));
      envelope.gain.exponentialRampToValueAtTime(0.0001, to);
      oscillator.connect(envelope);
      envelope.connect(output);
      oscillator.start(from);
      oscillator.stop(to + 0.02);
      oscillators.push(oscillator);
    }

    this.lastPlayed.set(cue, Date.now());
    this.active = { cue, output, oscillators, priority: SOUND_CUE_META[cue].priority };
    clearTimeout(this.completionTimer);
    this.completionTimer = setTimeout(() => this.complete(cue), Math.ceil(cueDuration(cue) * 1000) + 40);
  }

  private complete(cue: SoundCue): void {
    if (this.active?.cue !== cue) return;
    try { this.active.output.disconnect(); } catch { /* already disconnected */ }
    this.active = null;
    const next = this.pending;
    this.pending = null;
    if (next) {
      this.defer(() => this.play(next), 20);
      return;
    }
    this.scheduleSleep();
  }

  private stopActive(fadeSeconds = 0): void {
    const active = this.active;
    const context = this.context;
    if (!active || !context) return;
    this.active = null;
    clearTimeout(this.completionTimer);
    try {
      const now = context.currentTime;
      active.output.gain.cancelScheduledValues(now);
      active.output.gain.setValueAtTime(Math.max(0.0001, active.output.gain.value), now);
      active.output.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.005, fadeSeconds));
      for (const oscillator of active.oscillators) oscillator.stop(now + Math.max(0.01, fadeSeconds) + 0.01);
      this.defer(() => {
        try { active.output.disconnect(); } catch { /* already disconnected */ }
      }, Math.ceil(fadeSeconds * 1000) + 30);
    } catch {
      // Nodos ya finalizados por el navegador.
    }
  }

  private silence(): void {
    this.pending = null;
    this.stopActive(0.03);
    for (const timer of this.sequenceTimers) clearTimeout(timer);
    this.sequenceTimers.clear();
    clearTimeout(this.sleepTimer);
    void this.context?.suspend().catch(() => undefined);
  }

  private shutdown(): void {
    this.silence();
    const context = this.context;
    this.context = null;
    if (context && context.state !== 'closed') void context.close().catch(() => undefined);
  }

  private scheduleSleep(): void {
    clearTimeout(this.sleepTimer);
    this.sleepTimer = setTimeout(() => {
      if (!this.active) void this.context?.suspend().catch(() => undefined);
    }, 350);
  }

  private defer(callback: () => void, delayMs: number): ReturnType<typeof setTimeout> {
    const timer = setTimeout(() => {
      this.sequenceTimers.delete(timer);
      callback();
    }, delayMs);
    this.sequenceTimers.add(timer);
    return timer;
  }

  private clearDeferred(timer: ReturnType<typeof setTimeout>): void {
    clearTimeout(timer);
    this.sequenceTimers.delete(timer);
  }

  private ensureContext(): AudioContext | null {
    if (this.context) return this.context;
    const Ctor = typeof window === 'undefined'
      ? undefined
      : window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    this.context = new Ctor({ latencyHint: 'interactive' });
    return this.context;
  }
}
