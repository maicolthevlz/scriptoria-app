import { describe, expect, it } from 'vitest';
import { stripNul, stripNulDeep } from './strip-nul';

describe('stripNul (A-08)', () => {
  it('removes U+0000 and leaves every other character intact', () => {
    expect(stripNul('a\u0000b ñ 🙂\u0000')).toBe('ab ñ 🙂');
    expect(stripNul(null)).toBeNull();
  });

  it('cleans nested editor JSON and keeps identity when there is nothing to clean', () => {
    const doc = { type: 'doc', content: [{ type: 'text', text: 'x\u0000y', marks: [] }] };
    expect(stripNulDeep(doc)).toEqual({ type: 'doc', content: [{ type: 'text', text: 'xy', marks: [] }] });
    const clean = { type: 'doc', content: [{ type: 'text', text: 'ok' }] };
    expect(stripNulDeep(clean)).toBe(clean);
  });
});
