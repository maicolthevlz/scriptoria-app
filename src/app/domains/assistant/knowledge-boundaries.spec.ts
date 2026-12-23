import { describe, expect, it } from 'vitest';
import type { StoryKnowledgeGraph } from '../story-compiler/story-knowledge';
import { scopeKnowledgeForScene } from './knowledge-boundaries';

const events = [{ id: 'early', sortValue: 1 }, { id: 'late', sortValue: 9 }];
const graph: StoryKnowledgeGraph = {
  facts: [{ id: 'f', label: 'La reina es Ada', kind: 'SECRET', truthStatus: 'TRUE', secret: true,
    readerRevealEventId: 'late', aliasEntityId: 'ada', alias: 'La reina' }],
  assertions: [{ id: 'k', characterId: 'hero', factId: 'f', status: 'KNOWS', startsAtEventId: 'late',
    endsAtEventId: null, sourceEventId: 'late', sourceEntityId: null, confidence: 1 }],
  aliases: [{ entityId: 'ada', canonicalName: 'Ada', aliases: ['La reina', 'A'] }],
  usages: [], perspectives: [], projectPov: 'FIRST',
};

describe('scene knowledge boundary corpus', () => {
  it('does not borrow another character knowledge for the current POV', () => {
    const mixed = { ...graph, assertions: [
      { ...graph.assertions[0], id: 'rival-knows', characterId: 'rival' },
      { ...graph.assertions[0], id: 'hero-does-not', status: 'DOES_NOT_KNOW' as const },
    ] };
    const context = scopeKnowledgeForScene(mixed, events, 'late', 'hero');
    expect(context.facts[0].label).not.toContain('Ada');
    expect(context.aliases[0].aliases).not.toContain('La reina');
    expect(context.assertions.every(assertion => assertion.characterId === 'hero')).toBe(true);
  });

  it('withholds protected facts if the POV is not confirmed', () => {
    expect(scopeKnowledgeForScene(graph, events, 'late').facts[0].label).not.toContain('Ada');
  });

  it('does not promote a belief to world truth in a POV context', () => {
    const context = scopeKnowledgeForScene({ ...graph, assertions: [{ ...graph.assertions[0], status: 'BELIEVES' }] }, events, 'late', 'hero');
    expect(context.facts[0].label).toBe('La reina es Ada');
    expect(context.facts[0].truthStatus).toBe('UNKNOWN');
    expect(context.assertions[0].status).toBe('BELIEVES');
  });

  it('withholds conflicting active assertions instead of choosing the positive one', () => {
    const context = scopeKnowledgeForScene({ ...graph, assertions: [graph.assertions[0],
      { ...graph.assertions[0], id: 'negative', status: 'DOES_NOT_KNOW' },
    ] }, events, 'late', 'hero');
    expect(context.facts[0].label).not.toContain('Ada');
    expect(context.assertions.every(assertion => assertion.status === 'CONFLICTING')).toBe(true);
  });

  it('matches the canonical compiler conflict semantics and never downgrades explicit knowledge to belief', () => {
    for (const statuses of [['KNOWS', 'BELIEVES'], ['BELIEVES', 'KNOWS']] as const) {
      const context = scopeKnowledgeForScene({ ...graph, assertions: statuses.map((status,index) => ({ ...graph.assertions[0], id: `compatible-${index}`, status })) }, events, 'late', 'hero');
      expect(context.assertions.some(assertion => assertion.status === 'CONFLICTING')).toBe(false);
      expect(context.facts[0].label).toBe('La reina es Ada');
      expect(context.facts[0].truthStatus).toBe('TRUE');
    }
  });

  it('scopes to the POV before applying the bounded assertion projection', () => {
    const irrelevant = Array.from({ length: 121 }, (_, index) => ({ ...graph.assertions[0], id: `other-${index}`, characterId: 'other' }));
    const context = scopeKnowledgeForScene({ ...graph, assertions: [...irrelevant, graph.assertions[0]] }, events, 'late', 'hero');
    expect(context.facts[0].label).toBe('La reina es Ada');
    expect(context.assertions).toHaveLength(1);
  });
  it('withholds future secrets and secret aliases', () => {
    const context = scopeKnowledgeForScene(graph, events, 'early', 'hero');
    expect(context.assertions[0].status).toBe('UNKNOWN');
    expect(context.facts[0].label).not.toContain('Ada');
    expect(context.aliases[0].aliases).toEqual(['A']);
  });
  it('makes knowledge available at the confirmed acquisition/reveal', () => {
    const context = scopeKnowledgeForScene(graph, events, 'late', 'hero');
    expect(context.assertions[0].status).toBe('KNOWS');
    expect(context.facts[0].label).toBe('La reina es Ada');
  });
  it('does not guess chronology for an unplaced scene', () => {
    expect(scopeKnowledgeForScene(graph, events, null, 'hero').assertions[0].status).toBe('UNKNOWN');
  });
  it('does not infer active knowledge from an end date when the scene is unplaced', () => {
    const scoped = scopeKnowledgeForScene({ ...graph, assertions: [{ ...graph.assertions[0], startsAtEventId: null, sourceEventId: null, endsAtEventId: 'late' }] }, events, null, 'hero');
    expect(scoped.assertions[0].status).toBe('UNKNOWN');
  });
  it('treats invalid chronology as unknown', () => {
    const scoped = scopeKnowledgeForScene(graph, [{ id: 'late', sortValue: Number.NaN }], 'late', 'hero');
    expect(scoped.assertions[0].status).toBe('UNKNOWN');
  });
  it.each(['BELIEVES', 'SUSPECTS', 'LIES_ABOUT', 'DOES_NOT_KNOW'] as const)('preserves epistemic status %s', status => {
    const scoped = scopeKnowledgeForScene({ ...graph, assertions: [{ ...graph.assertions[0], status }] }, events, 'late', 'hero');
    expect(scoped.assertions[0].status).toBe(status);
  });
  it('does not keep an ended knowledge assertion active', () => {
    const scoped = scopeKnowledgeForScene({ ...graph, assertions: [{ ...graph.assertions[0], startsAtEventId: 'early', sourceEventId: 'early', endsAtEventId: 'late' }] }, events, 'late', 'hero');
    expect(scoped.assertions[0].status).toBe('UNKNOWN');
  });

  it.each([
    ['before start', 'before', 'UNKNOWN'],
    ['at start', 'start', 'KNOWS'],
    ['between', 'middle', 'KNOWS'],
    ['at end', 'end', 'UNKNOWN'],
    ['after end', 'after', 'UNKNOWN'],
  ] as const)('applies the shared boundary contract %s', (_label, currentEventId, expected) => {
    const scoped = scopeKnowledgeForScene({
      ...graph,
      assertions: [{
        ...graph.assertions[0],
        startsAtEventId: 'start',
        sourceEventId: 'start',
        endsAtEventId: 'end',
      }],
    }, [
      { id: 'before', sortValue: 0 },
      { id: 'start', sortValue: 1 },
      { id: 'middle', sortValue: 2 },
      { id: 'end', sortValue: 3 },
      { id: 'after', sortValue: 4 },
    ], currentEventId, 'hero');
    expect(scoped.assertions[0].status).toBe(expected);
  });
});
