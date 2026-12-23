import { describe, expect, it } from 'vitest';

import type { NarrativeReviewFinding } from '../revision/narrative-review.models';
import type { StoryFinding } from '../story-compiler/story-compiler.models';
import type { StoryNarrativeUnit } from '../story-compiler/story-narrative-units';
import { analyzeNarrativeWithFallback, isAuthoritativeReviewResponse, markLocalReviewFallback } from '../revision/narrative-review.service';
import {
  deriveNarrativeReviewCoverage,
  deriveStoryCompilerCoverage,
  mergeEquivalentFindings,
  projectNarrativeReviewFinding,
  projectStoryFinding,
} from './unified-findings';

function reviewFinding(overrides: Partial<NarrativeReviewFinding> = {}): NarrativeReviewFinding {
  return {
    id: 'review-1', projectId: 'project-1', documentId: 'doc-1', documentVersion: 3,
    createdBy: 'user-1', findingKey: 'duplicate:12', source: 'LOCAL', findingType: 'REPETITION',
    severity: 'MEDIUM', title: 'Palabra repetida', explanation: 'Revisar repetición', fragment: 'de de',
    suggestion: 'de', beforeText: 'de de', afterText: 'de', selection: { from: 12, to: 17, quotedText: 'de de' },
    analysis: { issue: 'adjacent_duplicate_word' }, status: 'OPEN', createdAt: new Date('2026-09-01T00:00:00Z'),
    updatedAt: new Date('2026-09-02T00:00:00Z'), resolvedAt: null,
    ...overrides,
  };
}

function storyFinding(overrides: Partial<StoryFinding> = {}): StoryFinding {
  return {
    id: 'compiler-1', projectId: 'project-1', ruleId: 'REVISION_ADJACENT_DUPLICATE_001', ruleVersion: '1.0.0',
    engineVersion: '6.0.0', fingerprint: 'fingerprint-1', category: 'EDITORIAL', type: 'REPETITION',
    severity: 'WARNING', confidence: 0.8, title: 'Palabra repetida', message: 'Revisar repetición',
    chapterId: 'doc-1', sceneId: null, entities: [], evidence: [{
      id: 'evidence-1', kind: 'TEXT_RANGE', label: 'Rango del documento revisado',
      location: { documentId: 'doc-1', sceneId: null, eventId: null, entityId: null, from: 12, to: 17 },
      excerptHash: 'hash', metadata: {},
    }], sourceLocations: [{ documentId: 'doc-1', sceneId: null, eventId: null, entityId: null, from: 12, to: 17 }],
    metadata: { sourceSystem: 'REVISION', legacyFindingId: 'review-1', source: 'LOCAL', documentVersion: 3 },
    status: 'ACTIVE', regression: 'UNCHANGED', firstDetectedAt: '2026-09-01T00:00:00Z', lastDetectedAt: '2026-09-02T00:00:00Z',
    ...overrides,
  };
}

describe('unified finding projection', () => {
  it('merges only an exact adapter link and retains both origins and evidence', () => {
    const merged = mergeEquivalentFindings([
      projectNarrativeReviewFinding(reviewFinding()),
      projectStoryFinding(storyFinding()),
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.origins).toEqual(['NARRATIVE_REVIEW']);
    expect(merged[0]?.sourceStatuses).toHaveLength(2);
    expect(merged[0]?.evidence.map(item => item.id)).toEqual(['review:review-1', 'evidence-1']);
  });

  it('does not merge similar findings without a persisted equivalence key', () => {
    const independent = projectStoryFinding(storyFinding({
      metadata: { sourceSystem: 'CONTINUITY' },
      ruleId: 'CHARACTER_EXIT_APPEARANCE_001',
    }));
    const merged = mergeEquivalentFindings([projectNarrativeReviewFinding(reviewFinding()), independent]);
    expect(merged).toHaveLength(2);
  });

  it('preserves accepted, ignored, postponed and suppressed source decisions', () => {
    expect(projectNarrativeReviewFinding(reviewFinding({ status: 'ACCEPTED' })).status).toBe('ACCEPTED');
    const later = projectNarrativeReviewFinding(reviewFinding({ status: 'LATER' }));
    expect(later.status).toBe('ACTIVE');
    expect(later.authorDecision).toBe('LATER');
    expect(later.sourceStatuses[0]?.value).toBe('LATER');
    expect(projectNarrativeReviewFinding(reviewFinding({ status: 'DISMISSED' })).status).toBe('IGNORED');
    expect(projectStoryFinding(storyFinding({ status: 'SUPPRESSED' })).status).toBe('SUPPRESSED');
  });

  it('labels stale document revisions without rewriting the source finding', () => {
    const original = reviewFinding();
    const projected = projectNarrativeReviewFinding(original, { currentDocumentVersions: new Map([['doc-1', 4]]) });
    expect(projected.freshness).toBe('MODIFIED');
    expect(original.status).toBe('OPEN');
    expect(projectNarrativeReviewFinding(original, { removedDocumentIds: new Set(['doc-1']) }).freshness).toBe('DELETED');
    expect(projectNarrativeReviewFinding(original, { unavailableDocumentIds: new Set(['doc-1']) }).freshness).toBe('UNAVAILABLE');
  });

  it('preserves a cross-format scene or panel locator when the adapter provides it', () => {
    const panel: StoryNarrativeUnit = {
      id: 'unit-panel', projectId: 'project-1', sourceDocumentId: 'doc-1', sourceUnitId: 'panel-2',
      documentType: 'PANEL', kind: 'PANEL', parentDocumentId: null, presentationOrder: [1, 2],
      temporalReferences: [], participants: [], declaredVoice: null, content: [], sourceVersion: 3,
      sourceUpdatedAt: null, sourceLocations: [],
    };
    const projected = projectStoryFinding(storyFinding({ sceneId: 'panel-2' }), { narrativeUnits: [panel] });
    expect(projected.unitKind).toBe('PANEL');
    expect(projected.sourceUnitId).toBe('panel-2');
  });

  it('handles large result sets without title-based or entity-based collapsing', () => {
    const many = Array.from({ length: 1_001 }, (_, index) => projectStoryFinding(storyFinding({
      id: `f-${index}`, fingerprint: `fp-${index}`, metadata: { sourceSystem: 'CONTINUITY' },
      title: 'Misma persona, mismo tÃ­tulo',
    })));
    expect(mergeEquivalentFindings(many)).toHaveLength(1_001);
  });
});

describe('finding coverage', () => {
  it('distinguishes a genuinely empty completed review from missing, partial and stale runs', () => {
    const document = [{ id: 'doc-1', version: 3, plainText: 'Texto' }];
    const run = [{ projectId: 'project-1', documentId: 'doc-1', documentVersion: 3, source: 'LOCAL' as const, findingCount: 0, analyzedAt: new Date('2026-09-01T00:00:00Z') }];
    expect(deriveNarrativeReviewCoverage({ projectId: 'project-1', documents: document, runs: run }).state).toBe('ANALYZED_EMPTY');
    expect(deriveNarrativeReviewCoverage({ projectId: 'project-1', documents: document, runs: [] }).state).toBe('NOT_ANALYZED');
    expect(deriveNarrativeReviewCoverage({ projectId: 'project-1', documents: [...document, { id: 'doc-2', version: 1, plainText: 'Otro' }], runs: run }).state).toBe('PARTIAL');
    expect(deriveNarrativeReviewCoverage({ projectId: 'project-1', documents: [{ ...document[0]!, version: 4 }], runs: run }).state).toBe('STALE');
    expect(deriveNarrativeReviewCoverage({ projectId: 'project-1', documents: [{ ...document[0]!, version: 4 }, { id: 'doc-2', version: 1, plainText: 'Nuevo' }], runs: run }).state).toBe('PARTIAL');
  });

  it('makes offline/partial compiler coverage explicit instead of claiming a clean story', () => {
    const report = deriveStoryCompilerCoverage({
      projectId: 'project-1', state: 'PARTIAL', findingCount: 0, analyzedAt: '2026-09-01T00:00:00Z',
      snapshotFingerprint: 'hash', coveredRuleIds: ['RULE_A'], partiallyCoveredRuleIds: ['RULE_B'],
      sourceWarning: 'Snapshot offline parcial',
    });
    expect(report.state).toBe('PARTIAL');
    expect(report.limitations).toContain('Snapshot offline parcial');
  });

  it('does not treat an unavailable analyzer response as authoritative zero findings', () => {
    expect(isAuthoritativeReviewResponse({ source: 'LOCAL', analyzedAt: '2026-09-01T00:00:00Z', findings: [] })).toBe(true);
    expect(isAuthoritativeReviewResponse({ source: 'LOCAL', analyzedAt: '2026-09-01T00:00:00Z', findings: [], unavailableReason: 'idioma no soportado' })).toBe(false);
  });

  it('marks an offline Python fallback as a local analysis rather than external coverage', () => {
    const response = markLocalReviewFallback({ source: 'PYTHON', analyzedAt: '2026-09-01T00:00:00Z', findings: [] }, 'Python sin conexión');
    expect(response.source).toBe('LOCAL');
    expect(response.fallbackReason).toBe('Python sin conexión');
    expect(isAuthoritativeReviewResponse(response)).toBe(true);
  });

  it('uses the local analyzer when Python is offline and still reports successful local coverage', async () => {
    const response = await analyzeNarrativeWithFallback(
      async () => { throw new Error('offline'); },
      () => ({ source: 'LOCAL', analyzedAt: '2026-09-01T00:00:00Z', findings: [] }),
    );
    expect(response.source).toBe('LOCAL');
    expect(response.fallbackReason).toContain('Python');
    expect(response.unavailableReason).toBeUndefined();
  });
});
