import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { MascotKey } from './mascot.models';
import { MASCOT_VISUAL_VARIANTS } from './mascot-visuals.catalog';
import {
  AMBIENT_IDLE_KEEP_PROBABILITY,
  normalizeMascotNickname,
  pickAmbientMascotVariant,
  shouldPlayAmbientReaction,
  type AmbientReactionContext,
} from './mascot.service';

describe('mascot nicknames', () => {
  it('normalizes whitespace, bounds length and allows clearing', () => {
    expect(normalizeMascotNickname('  Luma   de   tinta  ')).toBe('Luma de tinta');
    expect(normalizeMascotNickname('x'.repeat(40))).toHaveLength(32);
    expect(normalizeMascotNickname('   ')).toBeNull();
  });
});

const ROOT = process.cwd();
const read = (...segments: string[]) => readFileSync(join(ROOT, ...segments), 'utf8');

const NON_AMBIENT: readonly string[] = [
  'celebrate',
  'tiny-icon',
  'portrait',
  'sticker',
  'egg-closed',
  'egg-cracking',
  'hatch',
];

function idleContext(overrides: Partial<AmbientReactionContext> = {}): AmbientReactionContext {
  return {
    variant: 'idle-front',
    hidden: false,
    reduceMotion: false,
    previewing: false,
    hatching: false,
    hatched: true,
    pendingHatch: false,
    ...overrides,
  };
}

describe('ambient mascot pools (existing assets only)', () => {
  it('documents the real per-mascot pools', () => {
    // LUMA de día: feliz, pensativa, sorprendida, saludando o quieta.
    expect(pickAmbientMascotVariant('LUMA', 'idle-front', 12, 0)).toBe('happy');
    // FOLIO de día: piensa primero; nunca `sleepy` fuera de la noche.
    expect(pickAmbientMascotVariant('FOLIO', 'idle-front', 12, 0)).toBe('thinking');
    // De noche (22-7) ambas usan el pool nocturno.
    expect(pickAmbientMascotVariant('LUMA', 'idle-front', 23, 0)).toBe('sleepy');
    expect(pickAmbientMascotVariant('FOLIO', 'idle-front', 3, 0)).toBe('sleepy');
  });

  it('never leaves the shipped catalog nor uses egg/hatch/icon states', () => {
    const mascots: readonly MascotKey[] = ['LUMA', 'FOLIO'];
    for (const mascot of mascots) {
      for (let hour = 0; hour < 24; hour++) {
        for (let step = 0; step < 20; step++) {
          const selected = pickAmbientMascotVariant(mascot, 'idle-front', hour, step / 20);
          expect([...MASCOT_VISUAL_VARIANTS]).toContain(selected);
          expect(NON_AMBIENT).not.toContain(selected);
        }
      }
    }
  });

  it('never repeats the current pose back-to-back', () => {
    let previous = 'idle-front' as const;
    for (let step = 0; step < 50; step++) {
      const selected = pickAmbientMascotVariant('LUMA', previous, 12, (step * 0.37) % 1);
      expect(selected).not.toBe(previous);
      previous = selected;
    }
  });

  it('is deterministic: same inputs, same variant, no remote calls possible', () => {
    expect(pickAmbientMascotVariant('FOLIO', 'happy', 12, 0.5))
      .toBe(pickAmbientMascotVariant('FOLIO', 'happy', 12, 0.5));
    expect(shouldPlayAmbientReaction(idleContext()))
      .toBe(shouldPlayAmbientReaction(idleContext()));
  });

  it('returns to idle through react() with a restrained timeout', () => {
    const service = read('src', 'app', 'domains', 'mascots', 'mascot.service.ts');
    expect(service).toContain('this.react(mascot, selected, 5_800)');
    expect(service).toContain(`'idle-front'`);
  });
});

describe('ambient priority (low by design)', () => {
  it('plays only when the mascot is idle and visible', () => {
    expect(shouldPlayAmbientReaction(idleContext())).toBe(true);
  });

  it('yields to any real animation in progress', () => {
    for (const variant of ['happy', 'celebrate', 'surprised', 'wave', 'sleepy'] as const) {
      expect(shouldPlayAmbientReaction(idleContext({ variant }))).toBe(false);
    }
  });

  it('respects visibility, motion, preview, hatch and egg states', () => {
    expect(shouldPlayAmbientReaction(idleContext({ hidden: true }))).toBe(false);
    expect(shouldPlayAmbientReaction(idleContext({ reduceMotion: true }))).toBe(false);
    expect(shouldPlayAmbientReaction(idleContext({ previewing: true }))).toBe(false);
    expect(shouldPlayAmbientReaction(idleContext({ hatching: true }))).toBe(false);
    expect(shouldPlayAmbientReaction(idleContext({ hatched: false }))).toBe(false);
    expect(shouldPlayAmbientReaction(idleContext({ pendingHatch: true }))).toBe(false);
  });

  it('keeps the idle bias inside a calm range', () => {
    expect(AMBIENT_IDLE_KEEP_PROBABILITY).toBeGreaterThanOrEqual(0.5);
    expect(AMBIENT_IDLE_KEEP_PROBABILITY).toBeLessThanOrEqual(0.8);
  });

  it('cleans the single timer when the room is destroyed', () => {
    const page = read('src', 'app', 'domains', 'mascots', 'companions.page.ts');
    expect(page).toContain('ngOnDestroy');
    expect(page).toMatch(/ngOnDestroy\(\): void \{\s*if \(this\.ambientTimer\) clearTimeout\(this\.ambientTimer\);\s*\}/u);
  });
});
