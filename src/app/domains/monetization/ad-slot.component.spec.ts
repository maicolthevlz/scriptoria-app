import { describe, expect, it } from 'vitest';
import { shouldShowAdSlot } from './ad-slot.visibility';

describe('ad slot visibility', () => {
  it('renders an authorized Free placement only after its real content', () => {
    expect(shouldShowAdSlot(true, 4, 4)).toBe(true);
    expect(shouldShowAdSlot(true, 3, 4)).toBe(false);
  });

  it('leaves neither placement nor layout gap for Supporter or unresolved rights', () => {
    expect(shouldShowAdSlot(false, 10, 0)).toBe(false);
  });
});
