import { describe, expect, it } from 'vitest';

import { EMPTY_INK_WALLET, inkReasonLabel } from './ink.models';

describe('Tinta presentation', () => {
  it('starts from a zero, non-authoritative client fallback', () => {
    expect(EMPTY_INK_WALLET.balance).toBe(0);
    expect(EMPTY_INK_WALLET.lifetimeEarned).toBe(0);
  });

  it('names known sources and degrades unknown sources readably', () => {
    expect(inkReasonLabel('ACHIEVEMENT')).toBe('Logro desbloqueado');
    expect(inkReasonLabel('SEASON_EVENT')).toBe('season event');
  });
});
