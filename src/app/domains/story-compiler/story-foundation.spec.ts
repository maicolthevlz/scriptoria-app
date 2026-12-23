import { describe, expect, it } from 'vitest';

import { ContinuityContext } from '../continuity/continuity.models';
import { StoryDirtyNode, StoryRuleDefinition } from './story-compiler.models';
import { stableHash, stableSerialize } from './story-fingerprint';
import { planStoryAnalysis } from './story-incremental';
import {
  DEFAULT_STORY_RULE_REGISTRY,
  STORY_COMPILER_RULES,
  StoryRuleRegistry,
} from './story-rule-registry';

const context: ContinuityContext = {
  documents: [
    { id: 'c1', title: 'Uno', order: 1, wordCount: 100 },
    { id: 'c2', title: 'Dos', order: 2, wordCount: 100 },
    { id: 'c3', title: 'Tres', order: 3, wordCount: 100 },
  ],
  entities: [{ id: 'ana', name: 'Ana', typeKey: 'CHARACTER', enumeratedFields: [] }],
  mentions: [{ documentId: 'c2', entityId: 'ana' }],
  events: [{ id: 'event-2', title: 'Llegada', sortValue: 2, documentId: 'c2', roles: { ana: 'PARTICIPA' } }],
  threads: [{ id: 'thread-a', name: 'La llegada', entityIds: ['ana'] }],
};

describe('StoryRuleRegistry', () => {
  it('has one versioned definition for every Phase 1 adapter rule', () => {
    expect(DEFAULT_STORY_RULE_REGISTRY.list()).toHaveLength(STORY_COMPILER_RULES.length);
    expect(DEFAULT_STORY_RULE_REGISTRY.list().every(rule => /^\d+\.\d+\.\d+$/u.test(rule.version))).toBe(true);
    expect(DEFAULT_STORY_RULE_REGISTRY.require('CANON_ENTITY_FIELD_CONTRADICTION_001').defaultSeverity).toBe('ERROR');
    expect(DEFAULT_STORY_RULE_REGISTRY.require('REVISION_EXTERNAL_ASSISTED_001').execution).toBe('AI_ASSISTED');
  });

  it('rejects duplicate ids instead of silently replacing a rule', () => {
    const definition = STORY_COMPILER_RULES[0]!;
    expect(() => new StoryRuleRegistry([definition, definition])).toThrow(/Duplicate/u);
  });

  it('rejects unversioned rules', () => {
    const invalid = { ...STORY_COMPILER_RULES[0]!, id: 'TEST_RULE_999', version: 'latest' } as StoryRuleDefinition;
    expect(() => new StoryRuleRegistry([invalid])).toThrow(/version/u);
  });
});

describe('stable fingerprints', () => {
  it('ignores object key insertion order', () => {
    expect(stableHash({ b: 2, a: { y: 2, x: 1 } })).toBe(stableHash({ a: { x: 1, y: 2 }, b: 2 }));
  });

  it('does not crash on circular diagnostic metadata', () => {
    const value: Record<string, unknown> = { name: 'círculo ∞' };
    value['self'] = value;
    expect(stableSerialize(value)).toContain('[Circular]');
    expect(stableHash(value)).toHaveLength(16);
  });
});

describe('incremental invalidation plan', () => {
  it('walks document → entity → downstream chapters', () => {
    const dirty: StoryDirtyNode[] = [{ kind: 'DOCUMENT', id: 'c2', projectId: 'p1' }];
    const plan = planStoryAnalysis('p1', context, STORY_COMPILER_RULES, dirty, true);
    expect(plan.mode).toBe('INCREMENTAL');
    expect(plan.affectedDocumentIds).toEqual(['c2']);
    expect(plan.affectedEntityIds).toEqual(['ana']);
    expect(plan.downstreamDocumentIds).toEqual(['c2', 'c3']);
    expect(plan.affectedRuleIds).toContain('CHARACTER_EXIT_APPEARANCE_001');
    expect(plan.requiresFullExecution).toBe(false);
  });

  it('invalidates the complete registry after an engine change', () => {
    const dirty: StoryDirtyNode[] = [{ kind: 'ENGINE', id: '1.0.1', projectId: 'p1' }];
    const plan = planStoryAnalysis('p1', context, STORY_COMPILER_RULES, dirty, true);
    expect(plan.mode).toBe('FULL');
    expect(plan.affectedRuleIds).toHaveLength(STORY_COMPILER_RULES.length);
  });

  it('ignores dirty nodes belonging to another project', () => {
    const dirty: StoryDirtyNode[] = [{ kind: 'DOCUMENT', id: 'c2', projectId: 'another' }];
    const plan = planStoryAnalysis('p1', context, STORY_COMPILER_RULES, dirty, true);
    expect(plan.mode).toBe('INCREMENTAL');
    expect(plan.dirtyNodes).toEqual([]);
  });
});
