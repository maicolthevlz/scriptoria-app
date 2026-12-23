import { describe, expect, it } from 'vitest';

import { contextualPinsStorageKey } from './project-context.models';

describe('contextual pin account isolation', () => {
  it('gives each authenticated account an independent local pin namespace', () => {
    expect(contextualPinsStorageKey('writer-a')).not.toBe(contextualPinsStorageKey('writer-b'));
    expect(contextualPinsStorageKey('writer-a')).not.toBe(contextualPinsStorageKey(null));
    expect(contextualPinsStorageKey('writer/a')).toContain(encodeURIComponent('writer/a'));
  });
});
