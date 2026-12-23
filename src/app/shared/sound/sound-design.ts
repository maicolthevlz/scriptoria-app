/** Identidad sonora original de Scriptoria, sintetizada con Web Audio. */
export type SoundCategory = 'UI' | 'PROGRESS' | 'REWARD' | 'CELEBRATION' | 'MASCOT' | 'SYSTEM';

export type SoundCue =
  | 'preview' | 'importantXp' | 'goalCompleted' | 'streak' | 'levelUp'
  | 'achievementUnlocked' | 'rewardUnlocked' | 'wheelStart' | 'wheelTick'
  | 'wheelSlow' | 'wheelPrize' | 'premiumUnlocked' | 'founderBadge'
  | 'legendaryWriter' | 'firstCharacter' | 'storyCompleted' | 'mascotAction'
  | 'sessionEnd' | 'error' | 'syncCompleted';

export interface SoundNote {
  readonly frequency: number;
  readonly at: number;
  readonly duration: number;
  readonly gain: number;
  readonly type: OscillatorType;
}

export interface SoundCueMeta {
  readonly category: SoundCategory;
  /** Una celebración puede interrumpir feedback menor, nunca al revés. */
  readonly priority: 1 | 2 | 3 | 4;
  readonly cooldownMs: number;
}

export const SOUND_CUE_META: Readonly<Record<SoundCue, SoundCueMeta>> = {
  preview:             { category: 'UI',          priority: 1, cooldownMs: 200 },
  importantXp:         { category: 'PROGRESS',    priority: 1, cooldownMs: 900 },
  goalCompleted:       { category: 'PROGRESS',    priority: 2, cooldownMs: 1400 },
  streak:              { category: 'PROGRESS',    priority: 2, cooldownMs: 1400 },
  levelUp:             { category: 'CELEBRATION', priority: 3, cooldownMs: 2000 },
  achievementUnlocked: { category: 'REWARD',      priority: 2, cooldownMs: 1200 },
  rewardUnlocked:      { category: 'REWARD',      priority: 2, cooldownMs: 1000 },
  wheelStart:          { category: 'UI',          priority: 1, cooldownMs: 300 },
  wheelTick:           { category: 'UI',          priority: 1, cooldownMs: 45 },
  wheelSlow:           { category: 'UI',          priority: 1, cooldownMs: 90 },
  wheelPrize:          { category: 'REWARD',      priority: 3, cooldownMs: 1200 },
  premiumUnlocked:     { category: 'CELEBRATION', priority: 4, cooldownMs: 3000 },
  founderBadge:        { category: 'CELEBRATION', priority: 4, cooldownMs: 3000 },
  legendaryWriter:     { category: 'CELEBRATION', priority: 4, cooldownMs: 5000 },
  firstCharacter:      { category: 'MASCOT',      priority: 3, cooldownMs: 2000 },
  storyCompleted:      { category: 'CELEBRATION', priority: 4, cooldownMs: 4000 },
  mascotAction:        { category: 'MASCOT',      priority: 2, cooldownMs: 900 },
  sessionEnd:          { category: 'PROGRESS',    priority: 2, cooldownMs: 1000 },
  error:               { category: 'SYSTEM',      priority: 3, cooldownMs: 1000 },
  syncCompleted:       { category: 'SYSTEM',      priority: 1, cooldownMs: 1800 },
};

/**
 * Timbres suaves: seno para sistema/progreso y triángulo para recompensa.
 * Las celebraciones grandes pueden respirar algo más; el feedback normal no
 * pasa de medio segundo.
 */
export const SOUND_CUES: Readonly<Record<SoundCue, readonly SoundNote[]>> = {
  preview: [
    { frequency: 523.25, at: 0, duration: 0.09, gain: 0.12, type: 'sine' },
    { frequency: 659.25, at: 0.08, duration: 0.16, gain: 0.12, type: 'sine' },
  ],
  importantXp: [
    { frequency: 440, at: 0, duration: 0.08, gain: 0.1, type: 'sine' },
    { frequency: 587.33, at: 0.08, duration: 0.18, gain: 0.12, type: 'sine' },
  ],
  goalCompleted: [
    { frequency: 392, at: 0, duration: 0.12, gain: 0.13, type: 'triangle' },
    { frequency: 523.25, at: 0.1, duration: 0.13, gain: 0.14, type: 'triangle' },
    { frequency: 659.25, at: 0.21, duration: 0.25, gain: 0.14, type: 'triangle' },
  ],
  streak: [
    { frequency: 293.66, at: 0, duration: 0.1, gain: 0.11, type: 'triangle' },
    { frequency: 440, at: 0.09, duration: 0.12, gain: 0.13, type: 'triangle' },
    { frequency: 587.33, at: 0.2, duration: 0.26, gain: 0.12, type: 'sine' },
  ],
  levelUp: [
    { frequency: 349.23, at: 0, duration: 0.16, gain: 0.13, type: 'triangle' },
    { frequency: 523.25, at: 0.13, duration: 0.18, gain: 0.15, type: 'triangle' },
    { frequency: 698.46, at: 0.28, duration: 0.36, gain: 0.16, type: 'sine' },
  ],
  achievementUnlocked: [
    { frequency: 493.88, at: 0, duration: 0.12, gain: 0.13, type: 'triangle' },
    { frequency: 659.25, at: 0.1, duration: 0.12, gain: 0.14, type: 'triangle' },
    { frequency: 783.99, at: 0.2, duration: 0.3, gain: 0.14, type: 'sine' },
  ],
  rewardUnlocked: [
    { frequency: 523.25, at: 0, duration: 0.12, gain: 0.14, type: 'triangle' },
    { frequency: 659.25, at: 0.1, duration: 0.12, gain: 0.14, type: 'triangle' },
    { frequency: 783.99, at: 0.2, duration: 0.28, gain: 0.15, type: 'triangle' },
  ],
  wheelStart: [
    { frequency: 246.94, at: 0, duration: 0.09, gain: 0.08, type: 'triangle' },
    { frequency: 369.99, at: 0.07, duration: 0.12, gain: 0.09, type: 'triangle' },
  ],
  wheelTick: [{ frequency: 1174.66, at: 0, duration: 0.025, gain: 0.045, type: 'sine' }],
  wheelSlow: [{ frequency: 880, at: 0, duration: 0.045, gain: 0.06, type: 'triangle' }],
  wheelPrize: [
    { frequency: 392, at: 0, duration: 0.1, gain: 0.13, type: 'triangle' },
    { frequency: 587.33, at: 0.09, duration: 0.14, gain: 0.15, type: 'triangle' },
    { frequency: 783.99, at: 0.21, duration: 0.36, gain: 0.16, type: 'sine' },
  ],
  premiumUnlocked: [
    { frequency: 261.63, at: 0, duration: 0.24, gain: 0.11, type: 'sine' },
    { frequency: 392, at: 0.15, duration: 0.26, gain: 0.13, type: 'triangle' },
    { frequency: 523.25, at: 0.31, duration: 0.42, gain: 0.15, type: 'sine' },
    { frequency: 659.25, at: 0.49, duration: 0.42, gain: 0.12, type: 'sine' },
  ],
  founderBadge: [
    { frequency: 220, at: 0, duration: 0.22, gain: 0.1, type: 'sine' },
    { frequency: 329.63, at: 0.15, duration: 0.25, gain: 0.12, type: 'triangle' },
    { frequency: 493.88, at: 0.32, duration: 0.45, gain: 0.14, type: 'sine' },
  ],
  legendaryWriter: [
    { frequency: 196, at: 0, duration: 0.3, gain: 0.09, type: 'sine' },
    { frequency: 293.66, at: 0.18, duration: 0.32, gain: 0.11, type: 'triangle' },
    { frequency: 440, at: 0.39, duration: 0.38, gain: 0.14, type: 'triangle' },
    { frequency: 587.33, at: 0.62, duration: 0.48, gain: 0.15, type: 'sine' },
  ],
  firstCharacter: [
    { frequency: 349.23, at: 0, duration: 0.11, gain: 0.1, type: 'sine' },
    { frequency: 466.16, at: 0.1, duration: 0.15, gain: 0.12, type: 'triangle' },
    { frequency: 698.46, at: 0.23, duration: 0.28, gain: 0.12, type: 'sine' },
  ],
  storyCompleted: [
    { frequency: 261.63, at: 0, duration: 0.25, gain: 0.1, type: 'sine' },
    { frequency: 392, at: 0.18, duration: 0.28, gain: 0.12, type: 'triangle' },
    { frequency: 523.25, at: 0.39, duration: 0.36, gain: 0.14, type: 'triangle' },
    { frequency: 783.99, at: 0.66, duration: 0.46, gain: 0.14, type: 'sine' },
  ],
  mascotAction: [
    { frequency: 659.25, at: 0, duration: 0.07, gain: 0.09, type: 'sine' },
    { frequency: 880, at: 0.08, duration: 0.12, gain: 0.1, type: 'sine' },
  ],
  sessionEnd: [
    { frequency: 587.33, at: 0, duration: 0.16, gain: 0.11, type: 'sine' },
    { frequency: 392, at: 0.16, duration: 0.34, gain: 0.12, type: 'sine' },
  ],
  error: [{ frequency: 196, at: 0, duration: 0.14, gain: 0.13, type: 'sine' }],
  syncCompleted: [
    { frequency: 523.25, at: 0, duration: 0.07, gain: 0.08, type: 'sine' },
    { frequency: 783.99, at: 0.08, duration: 0.14, gain: 0.09, type: 'sine' },
  ],
};

export function cueDuration(cue: SoundCue): number {
  return SOUND_CUES[cue].reduce((longest, note) => Math.max(longest, note.at + note.duration), 0);
}

export function shouldPlay(options: {
  readonly enabled: boolean;
  readonly lastPlayedAt: number | null;
  readonly now: number;
  readonly cooldownMs: number;
  readonly pageVisible?: boolean;
}): boolean {
  if (!options.enabled || options.pageVisible === false) return false;
  if (options.lastPlayedAt === null) return true;
  return options.now - options.lastPlayedAt >= options.cooldownMs;
}

/** Escala perceptual para el control 0–100. */
export function effectsGain(volumePercent: number): number {
  const clamped = Math.min(100, Math.max(0, Number.isFinite(volumePercent) ? volumePercent : 0));
  const normalized = clamped / 100;
  return normalized * normalized;
}
