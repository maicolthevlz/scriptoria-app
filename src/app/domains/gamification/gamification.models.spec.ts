import { describe, it, expect } from 'vitest';
import { achievementVisualTier, calculateLevel, findRankForLevel, xpForLevel, RANK_DEFINITIONS, formatXp } from './gamification.models';
import { MAX_LEVEL } from './xp-model';

describe('calculateLevel', () => {
  it('should return level 1 for 0 XP', () => {
    const result = calculateLevel(0);
    expect(result.level).toBe(1);
    expect(result.currentXp).toBe(0);
    expect(result.xpForNext).toBeGreaterThan(0);
    expect(result.totalXp).toBe(0);
  });

  it('should return level 1 for small XP values', () => {
    const result = calculateLevel(30);
    expect(result.level).toBe(1);
    expect(result.currentXp).toBe(30);
  });

  it('should level up when exceeding xpForNext threshold', () => {
    const needed = xpForLevel(1);
    const result = calculateLevel(needed + 1);
    expect(result.level).toBeGreaterThanOrEqual(2);
  });

  it('should calculate correct progress percentage', () => {
    const result = calculateLevel(0);
    expect(result.progressPercent).toBeGreaterThanOrEqual(0);
    expect(result.progressPercent).toBeLessThanOrEqual(100);
  });

  it('should return consistent totalXp', () => {
    const result = calculateLevel(12345);
    expect(result.totalXp).toBe(12345);
  });

  it('should produce valid results for high XP values', () => {
    const result = calculateLevel(1000000);
    expect(result.level).toBe(MAX_LEVEL);
    expect(result.xpForNext).toBe(0);
    expect(result.progressPercent).toBe(100);
  });
});

describe('findRankForLevel', () => {
  it('should find Aprendiz for level 1', () => {
    const rank = findRankForLevel(1);
    expect(rank.name).toBe('Aprendiz');
  });

  it('should find Estrella Guía for level 50+', () => {
    const rank = findRankForLevel(50);
    expect(rank.name).toBe('Estrella Guía');
  });

  it('should find Demiurgo for level 35', () => {
    const rank = findRankForLevel(35);
    expect(rank.name).toBe('Demiurgo');
  });

  it('should find Astrógrafo for level 40', () => {
    const rank = findRankForLevel(40);
    expect(rank.name).toBe('Astrógrafo');
  });

  it('should always return a valid rank', () => {
    for (let level = 1; level <= 100; level++) {
      const rank = findRankForLevel(level);
      expect(rank).toBeDefined();
      expect(rank.name.length).toBeGreaterThan(0);
    }
  });

  // Thresholds are the contract with the XP curve — renaming must never move
  // them, and every rank must be reachable by shape as well as by name.
  it('keeps the level thresholds contiguous and gap-free', () => {
    for (let index = 1; index < RANK_DEFINITIONS.length; index++) {
      expect(RANK_DEFINITIONS[index].minLevel).toBe(RANK_DEFINITIONS[index - 1].maxLevel + 1);
    }
    expect(RANK_DEFINITIONS[0].minLevel).toBe(1);
  });

  it('gives every rank a distinct icon', () => {
    const icons = RANK_DEFINITIONS.map(rank => rank.icon);
    expect(new Set(icons).size).toBe(icons.length);
  });

  it('names every rank in Spanish', () => {
    const englishLeftovers = ['Worldbuilder', 'Lore Master', 'Story Master', 'Legend', 'God of Stories'];
    for (const rank of RANK_DEFINITIONS) {
      expect(englishLeftovers).not.toContain(rank.name);
    }
  });
});

describe('achievementVisualTier', () => {
  // Thresholds track the real seeded distribution: the 10–50 band is the bulk,
  // 75–150 is the middle, 200+ is the tail.
  it('keeps the largest reward band as the base weight', () => {
    for (const xp of [10, 15, 20, 25, 30, 50]) {
      expect(achievementVisualTier(xp)).toBe('basico');
    }
  });

  it('lifts the middle band', () => {
    for (const xp of [75, 100, 150]) {
      expect(achievementVisualTier(xp)).toBe('destacado');
    }
  });

  it('reserves the top weight for the tail', () => {
    for (const xp of [200, 500, 1000]) {
      expect(achievementVisualTier(xp)).toBe('excepcional');
    }
  });

  it('is total: never throws and never returns undefined for odd input', () => {
    for (const xp of [0, -50, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(['basico', 'destacado', 'excepcional']).toContain(achievementVisualTier(xp));
    }
  });
});

describe('RANK_DEFINITIONS', () => {
  it('should have 11 ranks', () => {
    expect(RANK_DEFINITIONS.length).toBe(11);
  });

  it('should have unique rank numbers', () => {
    const numbers = RANK_DEFINITIONS.map(r => r.rank);
    expect(new Set(numbers).size).toBe(numbers.length);
  });

  it('should have non-overlapping level ranges', () => {
    for (let i = 1; i < RANK_DEFINITIONS.length; i++) {
      expect(RANK_DEFINITIONS[i].minLevel).toBe(RANK_DEFINITIONS[i - 1].maxLevel + 1);
    }
  });
});

describe('formatXp', () => {
  it('should format zero', () => {
    expect(formatXp(0)).toBe('0');
  });

  it('should format thousands', () => {
    expect(formatXp(1500)).toBe('1.500');
  });

  it('should handle negative values gracefully', () => {
    const result = formatXp(-100);
    expect(result).toBe('0');
  });
});

describe('xpForLevel', () => {
  it('should produce positive values', () => {
    for (let i = 1; i <= 100; i++) {
      expect(xpForLevel(i)).toBeGreaterThan(0);
    }
  });

  it('should be monotonically increasing', () => {
    for (let i = 2; i <= 50; i++) {
      expect(xpForLevel(i)).toBeGreaterThan(xpForLevel(i - 1));
    }
  });
});
