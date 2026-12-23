import { describe, expect, it } from 'vitest';

import { AssistantContextRefreshGate } from './assistant-context-refresh-gate';

describe('La Musa context refresh gate', () => {
  it('treats every reopen as a new generation and rejects an older pending read', () => {
    const gate = new AssistantContextRefreshGate();
    const firstOpen = gate.begin();
    expect(gate.isCurrent(firstOpen)).toBe(true);
    const reopenWithoutEditing = gate.begin();
    expect(gate.isCurrent(firstOpen)).toBe(false);
    expect(gate.isCurrent(reopenWithoutEditing)).toBe(true);
  });

  it('invalidates an outstanding refresh when the assistant closes', () => {
    const gate = new AssistantContextRefreshGate();
    const pending = gate.begin();
    gate.invalidate();
    expect(gate.isCurrent(pending)).toBe(false);
  });
});
