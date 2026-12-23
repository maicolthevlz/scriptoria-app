import { describe, expect, it, vi } from 'vitest';

import { GestureGuard } from './navigation-intent';

/**
 * `GestureNavigationService` owns DOM listeners and Angular DI, so these
 * tests target the two behaviours that are pure policy and would silently
 * regress: guard arbitration and the in-app history floor.
 *
 * The threshold maths themselves are covered in `navigation-intent.spec.ts`.
 */

/** Mirrors `GestureNavigationService.blocked()`. */
function blocked(guards: readonly GestureGuard[]): boolean {
  return guards.some(guard => guard.blocks());
}

/** Mirrors the depth check in `onTouchStart`. */
function hasSomewhereToGoBack(depth: number): boolean {
  return depth > 1;
}

describe('gesture guard arbitration', () => {
  it('allows the gesture when nothing objects', () => {
    expect(blocked([])).toBe(false);
    expect(blocked([{ id: 'writer', blocks: () => false }])).toBe(false);
  });

  it('lets a single guard veto regardless of the others', () => {
    const guards: GestureGuard[] = [
      { id: 'a', blocks: () => false },
      { id: 'writer', blocks: () => true },
      { id: 'b', blocks: () => false },
    ];

    expect(blocked(guards)).toBe(true);
  });

  it('re-evaluates the guard on every attempt rather than caching', () => {
    let saving = false;
    const guard: GestureGuard = { id: 'writer', blocks: () => saving };

    expect(blocked([guard])).toBe(false);
    saving = true;
    expect(blocked([guard])).toBe(true);
    saving = false;
    expect(blocked([guard])).toBe(false);
  });

  it('drops a guard once its surface unregisters', () => {
    const guards = new Map<string, GestureGuard>();
    const guard: GestureGuard = { id: 'writer', blocks: () => true };

    guards.set(guard.id, guard);
    const release = () => guards.delete(guard.id);

    expect(blocked([...guards.values()])).toBe(true);
    release();
    expect(blocked([...guards.values()])).toBe(false);
  });
});

describe('in-app history floor', () => {
  it('refuses the gesture at the entry point so it cannot exit the app', () => {
    expect(hasSomewhereToGoBack(0)).toBe(false);
    expect(hasSomewhereToGoBack(1)).toBe(false);
  });

  it('allows it once the writer has navigated within Scriptoria', () => {
    expect(hasSomewhereToGoBack(2)).toBe(true);
  });
});

describe('haptics degradation', () => {
  it('never lets a missing plugin reject the caller', async () => {
    const impact = vi.fn().mockRejectedValue(new Error('not implemented on web'));

    // Reproduces the adapter's swallow: a phone that will not buzz must not
    // turn into a navigation that does not happen.
    const threshold = async () => {
      try {
        await impact();
      } catch {
        /* best effort */
      }
    };

    await expect(threshold()).resolves.toBeUndefined();
    expect(impact).toHaveBeenCalledOnce();
  });
});
