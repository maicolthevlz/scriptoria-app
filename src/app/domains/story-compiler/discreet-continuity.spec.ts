import { describe, expect, it } from 'vitest';

import { StoryFinding } from './story-compiler.models';
import { StoryCompilerExecution } from './story-compiler.service';
import { discreetContinuityCandidate } from './discreet-continuity';

function finding(id: string, status: StoryFinding['status'], documentId = 'chapter'): StoryFinding {
  return {
    id, projectId: 'project', ruleId: 'TIMELINE_TEST_001', ruleVersion: '1', engineVersion: '1',
    category: 'TIMELINE', type: 'TEST', severity: 'WARNING', confidence: 1,
    title: `Finding ${id}`, message: 'Structured evidence', chapterId: documentId, sceneId: null,
    entities: [], evidence: [], sourceLocations: [{ documentId, sceneId: null, eventId: null, entityId: null, from: null, to: null }],
    metadata: {}, fingerprint: id, status, regression: 'NEW',
    firstDetectedAt: '2026-01-01', lastDetectedAt: '2026-01-01',
  };
}

function execution(findings: readonly StoryFinding[]): StoryCompilerExecution {
  return { build: { newFindings: findings } } as unknown as StoryCompilerExecution;
}

describe('P2.3 discreet continuity', () => {
  it('offers one notice only for new active findings in the current document', () => {
    const candidate = discreetContinuityCandidate(execution([
      finding('accepted', 'ACCEPTED'),
      finding('ignored', 'IGNORED'),
      finding('suppressed', 'SUPPRESSED'),
      finding('other-document', 'ACTIVE', 'other'),
      finding('current', 'ACTIVE'),
    ]), 'chapter');
    expect(candidate).toMatchObject({ kind: 'CONTINUITY' });
    expect(candidate?.id).toMatch(/^continuity:[a-f0-9]+$/);
    expect(candidate?.id).toBe(discreetContinuityCandidate(execution([
      finding('current', 'ACTIVE'),
    ]), 'chapter')?.id);
  });

  it('stays silent when no relevant contradiction was introduced', () => {
    expect(discreetContinuityCandidate(execution([
      finding('accepted', 'ACCEPTED'),
      finding('other', 'ACTIVE', 'other'),
    ]), 'chapter')).toBeNull();
  });

  it('remains bounded and produces a single candidate for more than 1,000 findings', () => {
    const findings = Array.from({ length: 1_100 }, (_, index) => finding(`f-${index}`, 'ACTIVE'));
    const candidate = discreetContinuityCandidate(execution(findings), 'chapter');
    expect(candidate?.kind).toBe('CONTINUITY');
    expect(candidate?.message).toContain('1099 hallazgos nuevos relacionados');
  });
});
