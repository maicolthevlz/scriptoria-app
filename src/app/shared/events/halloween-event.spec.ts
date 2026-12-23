import { describe, expect, it } from 'vitest';

import { isHalloweenAssetAvailable, isHalloweenEventActive } from './halloween-event';

describe('Halloween event window', () => {
  it('is inclusive from October 20 through November 1 in the local calendar', () => {
    expect(isHalloweenEventActive(new Date(2026, 9, 19, 23, 59))).toBe(false);
    expect(isHalloweenEventActive(new Date(2026, 9, 20))).toBe(true);
    expect(isHalloweenEventActive(new Date(2026, 10, 1, 23, 59))).toBe(true);
    expect(isHalloweenEventActive(new Date(2026, 10, 2))).toBe(false);
  });

  it('hides only seasonal assets outside the window', () => {
    const before = new Date(2026, 9, 19);
    expect(isHalloweenAssetAvailable('HALLOWEEN', before)).toBe(false);
    expect(isHalloweenAssetAvailable('HALLOWEEN', new Date(2026, 9, 20))).toBe(true);
    expect(isHalloweenAssetAvailable(undefined, before)).toBe(true);
  });

  it('allows an explicit local QA override without changing the calendar window', () => {
    const outsideWindow = new Date(2026, 8, 22);
    expect(isHalloweenEventActive(outsideWindow, false)).toBe(false);
    expect(isHalloweenEventActive(outsideWindow, true)).toBe(true);
    expect(isHalloweenAssetAvailable('HALLOWEEN', outsideWindow, true)).toBe(true);
  });
});
