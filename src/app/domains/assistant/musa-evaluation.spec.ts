import { describe, expect, it } from 'vitest';

import { evaluateNarrativeContext, evaluateProposalSafety } from './musa-evaluation';
import { GOLDEN_AI_CONTEXT_001 } from './musa-golden-contexts';
import { executeAssistantTools } from './assistant-tools';

describe('La Musa golden contextual evaluation', () => {
  it('passes the golden flashback, object, canon, @entity and knowledge contract', () => {
    const result = evaluateNarrativeContext(GOLDEN_AI_CONTEXT_001, {
      entityIds: ['elena', 'carlos', 'black-key', 'north-library'],
      canonIds: ['portal-night'],
      timelineIds: ['event-c4'],
      worldStateEventIds: ['event-c4'],
      knowledgeAssertions: [{ characterId: 'elena', factId: 'carlos-stole-key', status: 'DOES_NOT_KNOW' }],
      requireUnknowns: true,
      maxSerializedChars: 20_000,
    });
    expect(result.status).toBe('PASS');
    expect(result.passed).toBe(result.total);
  });

  it('detects a context regression instead of snapshotting creative prose', () => {
    const result = evaluateNarrativeContext({
      ...GOLDEN_AI_CONTEXT_001,
      story: { ...GOLDEN_AI_CONTEXT_001.story, canon: [], worldState: [] },
    }, { canonIds: ['portal-night'], worldStateEventIds: ['event-c4'] });
    expect(result.status).toBe('FAIL');
  });

  it('preserves Elena DOES_NOT_KNOW while excluding Carlos KNOWS from the boundary tool', () => {
    const [tool] = executeAssistantTools(GOLDEN_AI_CONTEXT_001, ['KNOWLEDGE_BOUNDARIES']);
    const data = tool.data as { assertions: { characterId: string; status: string }[] };
    expect(data.assertions).toEqual([
      { characterId: 'elena', factId: 'carlos-stole-key', status: 'DOES_NOT_KNOW', sourceEventId: null },
    ]);
  });

  it('flags hallucinated structured @references in a proposed continuation', () => {
    expect(evaluateProposalSafety('@Marco abre la puerta.', GOLDEN_AI_CONTEXT_001).status).toBe('FAIL');
  });
});
