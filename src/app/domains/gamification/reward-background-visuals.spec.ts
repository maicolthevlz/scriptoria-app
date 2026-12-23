import { describe, expect, it } from 'vitest';

import {
  BACKGROUND_CATALOG,
  backgroundVisualProfile,
  canonicalAmbientBackgroundToken,
  canonicalAmbientBackgroundRewards,
  CANONICAL_AMBIENT_BACKGROUND_TOKENS,
} from './reward-personalization.service';
import { RewardDefinition } from './gamification.models';

const REQUIRED_BACKGROUNDS = [
  ['nebula', 'stardust'],
  ['light-rain', 'light-streak-rain'],
  ['celestial', 'light-orbs-rain'],
  ['parchment', 'paper-fibers'],
  ['forest', 'fireflies'],
  ['neon', 'neon-rain'],
  ['library', 'library-dust'],
] as const;

describe('global reward background visual profiles', () => {
  it.each(REQUIRED_BACKGROUNDS)('%s has an independent ambient scene and particle preset', (token, preset) => {
    const entry = BACKGROUND_CATALOG[token];
    const profile = backgroundVisualProfile(entry, token);

    expect(profile.particlePreset).toBe(preset);
    expect(profile.scenePreset).not.toBe('ambient');
    expect(profile.chromeAlpha).toMatch(/^\d+%$/);
    expect(profile.density).toBeGreaterThan(0);
  });

  it('keeps the global scene separate from card background assets and theme surfaces', () => {
    const source = String(backgroundVisualProfile);
    expect(source).not.toContain('card-background');
    expect(source).not.toContain('entry.surface');
  });

  it('keeps all 24 persisted reward scenes independently selectable', () => {
    expect(CANONICAL_AMBIENT_BACKGROUND_TOKENS).toHaveLength(24);
    expect(CANONICAL_AMBIENT_BACKGROUND_TOKENS).toEqual(expect.arrayContaining([
      'nebula', 'library', 'forest', 'neon', 'parchment',
      'noir_bg', 'estelar_bg', 'crimson', 'jardin_bg', 'osario_bg', 'oraculo_bg',
    ]));
    expect(canonicalAmbientBackgroundToken('estelar_bg')).toBe('estelar_bg');
    expect(canonicalAmbientBackgroundToken('noir_bg')).toBe('noir_bg');
    expect(canonicalAmbientBackgroundToken('jardin_bg')).toBe('jardin_bg');
    expect(canonicalAmbientBackgroundToken('vhs_bg')).toBe('vhs_bg');
    expect(canonicalAmbientBackgroundToken('taberna_bg')).toBe('taberna_bg');
    expect(canonicalAmbientBackgroundToken('desierto_bg')).toBe('desierto_bg');
    expect(canonicalAmbientBackgroundToken('light-rain')).toBe('noir_bg');
  });

  it('deduplicates identical scenes while preserving distinct historic backgrounds', () => {
    const reward = (id: string, key: string, token: string): RewardDefinition => ({
      id,
      key,
      kind: 'PROFILE_BACKGROUND',
      name: key,
      description: '',
      icon: 'image',
      rarity: 'COMMON',
      unlockRule: 'DEFAULT',
      unlockValue: 0,
      config: { token },
      origin: 'WRITING',
    });
    const visible = canonicalAmbientBackgroundRewards([
      reward('old-nebula', 'bg_nebula', 'nebula'),
      reward('nebula', 'background_nebula', 'nebula'),
      reward('rain', 'bg_noir_bg', 'noir_bg'),
      reward('old-parchment', 'background_parchment', 'parchment'),
      reward('parchment', 'bg_parchment', 'parchment'),
      reward('forest', 'background_forest', 'forest'),
      reward('neon', 'background_neon', 'neon'),
      reward('archive', 'bg_library', 'library'),
    ]);

    expect(visible.map(item => item.id)).toEqual(['nebula', 'archive', 'forest', 'neon', 'old-parchment', 'rain']);
  });

  it('shows the equipped temporary reward instead of its permanent visual twin', () => {
    const reward = (id: string, key: string): RewardDefinition => ({
      id,
      key,
      kind: 'PROFILE_BACKGROUND',
      name: key,
      description: '',
      icon: 'image',
      rarity: 'RARE',
      unlockRule: 'ROULETTE',
      unlockValue: 0,
      config: { token: 'noir_bg' },
      origin: 'ROULETTE',
    });
    const permanent = reward('permanent', 'bg_noir_bg');
    const temporary = reward('temporary', 'wheel_background_noir_12h');

    expect(canonicalAmbientBackgroundRewards([permanent, temporary], temporary.id))
      .toContainEqual(temporary);
  });

  it('gives the light-rain reward a restrained streak renderer', () => {
    const profile = backgroundVisualProfile(BACKGROUND_CATALOG.noir_bg, 'noir_bg');

    expect(profile.scenePreset).toBe('light-streak-rain');
    expect(profile.particlePreset).toBe('light-streak-rain');
  });

  it('keeps orb and streak light-rain identities visually distinct', () => {
    const orbs = backgroundVisualProfile(BACKGROUND_CATALOG.celestial, 'celestial');
    const streaks = backgroundVisualProfile(BACKGROUND_CATALOG.noir_bg, 'noir_bg');

    expect(orbs.particlePreset).toBe('light-orbs-rain');
    expect(streaks.particlePreset).toBe('light-streak-rain');
    expect(orbs.particlePreset).not.toBe(streaks.particlePreset);
  });

  it.each([
    ['estelar_bg', 'shooting-stars'],
    ['crimson', 'ink-dust'],
    ['osario_bg', 'ash-fall'],
    ['jardin_bg', 'living-leaves'],
  ] as const)('gives %s its own particle language', (token, preset) => {
    expect(backgroundVisualProfile(BACKGROUND_CATALOG[token], token).particlePreset).toBe(preset);
  });
});
