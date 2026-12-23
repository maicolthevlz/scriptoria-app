import { describe, expect, it } from 'vitest';

import { WHEEL_PRIZES, chanceLabel, drawPrize, prizeByKey } from './daily-wheel';

describe('rewarded wheel public odds', () => {
  it('sum exactly one and stay ordered from common to rare', () => {
    expect(WHEEL_PRIZES.reduce((sum, prize) => sum + prize.chance, 0)).toBeCloseTo(1, 10);
    expect([...WHEEL_PRIZES].sort((a, b) => b.chance - a.chance)).toEqual(WHEEL_PRIZES);
  });

  it('shows understandable percentages', () => {
    expect(chanceLabel(WHEEL_PRIZES[0]!)).toBe('45 %');
    expect(chanceLabel(WHEEL_PRIZES.at(-1)!)).toBe('1 %');
  });

  it('draws the exact SQL ranges', () => {
    expect(drawPrize(0).key).toBe('XP_50');
    expect(drawPrize(0.4499).key).toBe('XP_50');
    expect(drawPrize(0.45).key).toBe('XP_120');
    expect(drawPrize(0.68).key).toBe('THEME_12H');
    expect(drawPrize(0.80).key).toBe('BACKGROUND_12H');
    expect(drawPrize(0.89).key).toBe('FRAME_PERMANENT');
    expect(drawPrize(0.95).key).toBe('PREMIUM_12H');
    expect(drawPrize(0.995).key).toBe('EVENT_REWARD');
  });

  it('clamps impossible random inputs and never invents catalog entries', () => {
    expect(drawPrize(Number.NaN).key).toBe('XP_50');
    expect(drawPrize(-1).key).toBe('XP_50');
    expect(drawPrize(2).key).toBe('EVENT_REWARD');
    expect(prizeByKey('missing')).toBeNull();
  });
});

