import { describe, expect, it } from 'vitest';

import { resolveWritingProfile, workspaceFor } from './writing-engine.models';

describe('adaptive writing profiles', () => {
  it('maps new formats to their specialised workspace profiles', () => {
    expect(resolveWritingProfile({ projectType: 'BOOK', formatKey: 'FANFICTION' })).toBe('FANFICTION');
    expect(resolveWritingProfile({ projectType: 'COMIC', formatKey: 'WEBTOON' })).toBe('WEBTOON');
    expect(resolveWritingProfile({ projectType: 'SCRIPT' })).toBe('SCREENPLAY');
    expect(resolveWritingProfile({ projectType: 'BOOK', formatKey: 'NON_FICTION' })).toBe('NONFICTION');
  });

  it('keeps a stored profile authoritative and exposes shared capabilities', () => {
    const profile = resolveWritingProfile({ projectType: 'BOOK', storedProfile: 'FANFICTION' });
    expect(profile).toBe('FANFICTION');
    expect(workspaceFor(profile).capabilities).toContain('AUTOSAVE');
    expect(workspaceFor(profile).capabilities).toContain('CANON');
  });

  it('uses a safe novel fallback for legacy projects', () => {
    expect(resolveWritingProfile({ projectType: 'CUSTOM' })).toBe('NOVEL');
  });
});
