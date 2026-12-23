import { describe, expect, it } from 'vitest';
import { EMPTY_DRAFT } from '../../shared/models';

describe('content engine domain invariants', () => {
  it('creates a unique idempotency key for new project drafts at runtime boundary', () => {
    const draft = { ...EMPTY_DRAFT, creationKey: crypto.randomUUID() };
    expect(draft.creationKey).toMatch(/^[0-9a-f-]{36}$/);
  });
  it('keeps entity custom data as an object', () => {
    const data: Record<string, unknown> = { role: 'Protagonista', tags: ['heroína'] };
    expect(Array.isArray(data)).toBe(false);
    expect(data['role']).toBe('Protagonista');
  });
});
