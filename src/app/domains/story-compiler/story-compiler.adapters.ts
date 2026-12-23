import { ContinuityContext, ContinuityFinding, ContinuityFindingKind } from '../continuity/continuity.models';
import { NarrativeReviewFinding, NarrativeReviewStatus } from '../revision/narrative-review.models';
import { ContinuityIssue } from '../timeline/timeline.models';
import {
  StoryEvidence,
  StoryFindingDraft,
  StoryFindingStatus,
  StoryRuleDefinition,
  StorySourceLocation,
} from './story-compiler.models';
import { stableHash, stableSerialize } from './story-fingerprint';
import { StoryRuleRegistry } from './story-rule-registry';

export const CONTINUITY_RULE_IDS: Readonly<Record<ContinuityFindingKind, string>> = {
  APPEARANCE_AFTER_EXIT: 'CHARACTER_EXIT_APPEARANCE_001',
  NEVER_MENTIONED: 'REFERENCE_ENTITY_NEVER_MENTIONED_001',
  MENTIONED_ONCE: 'OBJECT_MENTIONED_ONCE_001',
  DORMANT_THREAD: 'PLOT_DORMANT_THREAD_001',
  LONG_ABSENCE: 'CHARACTER_LONG_ABSENCE_001',
  FIELD_CONTRADICTION: 'CANON_ENTITY_FIELD_CONTRADICTION_001',
};

export const TIMELINE_RULE_IDS: Readonly<Record<ContinuityIssue['kind'], string>> = {
  DOUBLE_LOCATION: 'TIMELINE_CHARACTER_LOCATION_001',
  DOUBLE_OWNER: 'OBJECT_OWNER_CONFLICT_001',
  POWER_BEFORE_ACQUISITION: 'CHARACTER_POWER_ACQUISITION_001',
  AFTER_DEATH: 'CHARACTER_DEAD_APPEARANCE_001',
  RELATIONSHIP_CONFLICT: 'RELATIONSHIP_EXCLUSIVE_CONFLICT_001',
};

export const REVIEW_ISSUE_RULE_IDS: Readonly<Record<string, string>> = {
  adjacent_duplicate_word: 'REVISION_ADJACENT_DUPLICATE_001',
  review_marker: 'REVISION_MARKER_001',
  long_sentence: 'REVISION_LONG_SENTENCE_001',
  paragraph_repetition: 'REVISION_PARAGRAPH_REPETITION_001',
  mixed_pov: 'REVISION_MIXED_POV_001',
  age_conflict: 'CONTINUITY_AGE_CONFLICT_001',
  date_conflict: 'TIMELINE_DATE_CONFLICT_001',
  chapter_reference: 'REFERENCE_CHAPTER_REFERENCE_001',
};

export function adaptContinuityFindings(
  context: ContinuityContext,
  findings: readonly ContinuityFinding[],
  registry: StoryRuleRegistry,
): StoryFindingDraft[] {
  return findings.map(finding => {
    const definition = registry.require(CONTINUITY_RULE_IDS[finding.kind]);
    const evidence = continuityEvidence(context, finding);
    return draftFromDefinition(definition, {
      type: finding.kind,
      title: finding.title,
      message: finding.detail,
      chapterId: finding.documentId,
      sceneId: null,
      entities: finding.entityId ? [finding.entityId] : [],
      evidence,
      metadata: {
        sourceSystem: 'CONTINUITY',
        legacyFindingId: finding.id,
        threadId: finding.threadId,
      },
    });
  });
}

export function adaptTimelineIssues(
  issues: readonly ContinuityIssue[],
  registry: StoryRuleRegistry,
): StoryFindingDraft[] {
  return issues.map(issue => {
    const definition = registry.require(TIMELINE_RULE_IDS[issue.kind]);
    const location = sourceLocation({ eventId: issue.eventId, entityId: issue.entityId });
    const evidence = [createEvidence(
      issue.eventId ? 'EVENT' : 'ENTITY',
      issue.eventId ? 'Evento de timeline implicado' : 'Entidad implicada',
      location,
      null,
      { issueKind: issue.kind },
    )];
    return draftFromDefinition(definition, {
      type: issue.kind,
      title: issue.title,
      message: issue.description,
      chapterId: null,
      sceneId: null,
      entities: [issue.entityId],
      evidence,
      metadata: { sourceSystem: 'TIMELINE', legacyFindingId: issue.id },
    });
  });
}

export function adaptNarrativeReviewFindings(
  findings: readonly NarrativeReviewFinding[],
  registry: StoryRuleRegistry,
): StoryFindingDraft[] {
  return findings.map(finding => {
    const issue = typeof finding.analysis['issue'] === 'string' ? finding.analysis['issue'] : '';
    const ruleId = narrativeRuleIdForFinding(finding);
    const definition = registry.require(ruleId);
    const location = sourceLocation({
      documentId: finding.documentId,
      from: finding.selection?.from ?? null,
      to: finding.selection?.to ?? null,
    });
    const evidence = [createEvidence(
      finding.selection ? 'TEXT_RANGE' : 'DOCUMENT',
      finding.selection ? 'Rango del documento revisado' : 'Documento revisado',
      location,
      finding.selection?.quotedText ?? finding.fragment,
      { documentVersion: finding.documentVersion, source: finding.source },
    )];
    return draftFromDefinition(definition, {
      type: finding.findingType,
      title: finding.title,
      message: finding.explanation,
      chapterId: finding.documentId,
      sceneId: null,
      entities: [],
      evidence,
      preferredStatus: reviewStatus(finding.status),
      metadata: {
        sourceSystem: 'REVISION',
        source: finding.source,
        documentVersion: finding.documentVersion,
        legacyFindingId: finding.id,
        legacyFindingKey: finding.findingKey,
        issue: issue || null,
      },
    });
  });
}

export function narrativeRuleIdForFinding(finding: NarrativeReviewFinding): string {
  const issue = typeof finding.analysis['issue'] === 'string' ? finding.analysis['issue'] : '';
  return REVIEW_ISSUE_RULE_IDS[issue]
    ?? (finding.source === 'PYTHON' ? 'REVISION_EXTERNAL_ASSISTED_001' : 'REVISION_LOCAL_UNCLASSIFIED_001');
}

function continuityEvidence(context: ContinuityContext, finding: ContinuityFinding): StoryEvidence[] {
  const evidence: StoryEvidence[] = [];
  const entity = finding.entityId ? context.entities.find(item => item.id === finding.entityId) : null;
  if (entity) {
    evidence.push(createEvidence('ENTITY', `Ficha: ${entity.name}`, sourceLocation({ entityId: entity.id }), null, {
      entityType: entity.typeKey,
    }));
  }
  if (finding.documentId) {
    const document = context.documents.find(item => item.id === finding.documentId);
    const mention = context.mentions.find(item =>
      item.documentId === finding.documentId && item.entityId === finding.entityId);
    evidence.push(createEvidence(
      'DOCUMENT',
      document ? `Capítulo: ${document.title}` : 'Capítulo implicado',
      sourceLocation({ documentId: finding.documentId, entityId: finding.entityId }),
      mention?.excerpts?.join('\n') ?? null,
      document ? { order: document.order } : {},
    ));
  }
  if (finding.threadId) {
    const thread = context.threads.find(item => item.id === finding.threadId);
    evidence.push(createEvidence(
      'THREAD',
      thread ? `Hilo: ${thread.name}` : 'Hilo narrativo implicado',
      sourceLocation({}),
      null,
      { threadId: finding.threadId },
    ));
  }
  if (finding.kind === 'APPEARANCE_AFTER_EXIT') {
    const eventId = finding.id.split(':')[2] ?? '';
    const event = context.events.find(item => item.id === eventId);
    if (event) {
      evidence.unshift(createEvidence(
        'EVENT',
        `Evento: ${event.title}`,
        sourceLocation({ documentId: event.documentId, eventId: event.id, entityId: finding.entityId }),
        null,
        { sortValue: event.sortValue, role: finding.entityId ? event.roles[finding.entityId] ?? null : null },
      ));
    }
  }
  return evidence;
}

function draftFromDefinition(
  definition: StoryRuleDefinition,
  input: Omit<StoryFindingDraft, 'ruleId' | 'category' | 'severity' | 'confidence' | 'sourceLocations'>,
): StoryFindingDraft {
  return {
    ...input,
    ruleId: definition.id,
    category: definition.category,
    severity: definition.defaultSeverity,
    confidence: definition.defaultConfidence,
    sourceLocations: uniqueLocations(input.evidence.map(item => item.location)),
  };
}

function createEvidence(
  kind: StoryEvidence['kind'],
  label: string,
  location: StorySourceLocation,
  excerpt: string | null,
  metadata: Readonly<Record<string, unknown>>,
): StoryEvidence {
  const excerptHash = excerpt ? stableHash(excerpt) : null;
  return {
    id: `evidence_${stableHash({ kind, location, excerptHash, metadata })}`,
    kind,
    label,
    location,
    excerptHash,
    metadata,
  };
}

function sourceLocation(input: Partial<StorySourceLocation>): StorySourceLocation {
  return {
    documentId: input.documentId ?? null,
    sceneId: input.sceneId ?? null,
    eventId: input.eventId ?? null,
    entityId: input.entityId ?? null,
    from: input.from ?? null,
    to: input.to ?? null,
  };
}

function uniqueLocations(locations: readonly StorySourceLocation[]): StorySourceLocation[] {
  const seen = new Set<string>();
  return locations.filter(location => {
    const key = stableSerialize(location);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function reviewStatus(status: NarrativeReviewStatus): StoryFindingStatus {
  switch (status) {
    case 'ACCEPTED': return 'ACCEPTED';
    case 'DISMISSED':
    case 'LATER': return 'IGNORED';
    case 'EDITED': return 'RESOLVED';
    case 'RESOLVED': return 'RESOLVED';
    case 'OPEN': return 'ACTIVE';
  }
}
