import type { NarrativeReviewFinding } from '../revision/narrative-review.models';
import type { NarrativeReviewRunSummary } from '../revision/narrative-review.models';
import { narrativeRuleIdForFinding } from '../story-compiler/story-compiler.adapters';
import type {
  StoryEvidence,
  StoryFinding,
  StoryFindingStatus,
  StorySourceLocation,
} from '../story-compiler/story-compiler.models';
import type { StoryNarrativeUnit } from '../story-compiler/story-narrative-units';
import type {
  FindingCoverageReport,
  UnifiedFinding,
  UnifiedFindingEvidence,
  UnifiedFindingOrigin,
  UnifiedFindingStatus,
} from './unified-findings.models';

export interface UnifiedFindingProjectionOptions {
  readonly currentDocumentVersions?: ReadonlyMap<string, number>;
  readonly removedDocumentIds?: ReadonlySet<string>;
  readonly unavailableDocumentIds?: ReadonlySet<string>;
  readonly documentValidatedAt?: ReadonlyMap<string, string>;
  readonly narrativeUnits?: readonly StoryNarrativeUnit[];
  readonly validatedAt?: string | null;
}

export function deriveStoryCompilerCoverage(input: {
  readonly projectId: string;
  readonly state: 'ANALYZED' | 'PARTIAL' | 'NOT_ANALYZED';
  readonly findingCount: number;
  readonly analyzedAt: string | null;
  readonly snapshotFingerprint: string | null;
  readonly coveredRuleIds: readonly string[];
  readonly partiallyCoveredRuleIds: readonly string[];
  readonly sourceWarning?: string | null;
  readonly failed?: boolean;
}): import('./unified-findings.models').FindingCoverageReport {
  const state = input.failed
    ? 'FAILED'
    : input.state === 'PARTIAL'
      ? 'PARTIAL'
      : input.state === 'NOT_ANALYZED'
        ? 'NOT_ANALYZED'
        : input.findingCount > 0 ? 'ANALYZED_WITH_FINDINGS' : 'ANALYZED_EMPTY';
  return {
    projectId: input.projectId,
    documentId: null,
    engine: 'STORY_COMPILER',
    state,
    analyzedAt: input.analyzedAt,
    sourceRevision: input.snapshotFingerprint,
    coveredUnits: [...input.coveredRuleIds],
    uncoveredUnits: [...input.partiallyCoveredRuleIds],
    limitations: [
      'Story Compiler comprueba reglas registradas sobre datos estructurados; no certifica comprensión exhaustiva del manuscrito.',
      ...(input.partiallyCoveredRuleIds.length ? [`Reglas con cobertura parcial: ${input.partiallyCoveredRuleIds.join(', ')}.`] : []),
      ...(input.sourceWarning ? [input.sourceWarning] : []),
      ...(input.failed ? ['La compilación no pudo completarse.'] : []),
    ],
  };
}

export function deriveNarrativeReviewCoverage(input: {
  readonly projectId: string;
  readonly documents: readonly { readonly id: string; readonly version: number; readonly plainText: string }[];
  readonly runs: readonly NarrativeReviewRunSummary[];
  readonly hasMoreDocuments?: boolean;
  readonly runsTruncated?: boolean;
  readonly failed?: boolean;
}): FindingCoverageReport {
  const sourceDocuments = input.documents.filter(document => document.plainText.trim().length > 0);
  const runsByDocument = new Map<string, NarrativeReviewRunSummary[]>();
  for (const run of input.runs) {
    const list = runsByDocument.get(run.documentId) ?? [];
    list.push(run);
    runsByDocument.set(run.documentId, list);
  }
  const covered: string[] = [];
  const uncovered: string[] = [];
  let stale = false;
  let neverAnalyzed = false;
  let findingCount = 0;
  let latest: Date | null = null;
  for (const document of sourceDocuments) {
    const available = runsByDocument.get(document.id) ?? [];
    const current = available.find(run => run.documentVersion === document.version);
    const unit = `document:${document.id}:v${document.version}`;
    if (current) {
      covered.push(unit);
      findingCount += current.findingCount;
      if (!latest || current.analyzedAt > latest) latest = current.analyzedAt;
    } else {
      uncovered.push(unit);
      if (available.length > 0) stale = true;
      else neverAnalyzed = true;
    }
  }
  const failed = input.failed === true;
  const partial = input.hasMoreDocuments === true || input.runsTruncated === true;
  const state = failed
    ? 'FAILED'
    : stale && neverAnalyzed
      ? 'PARTIAL'
      : partial
        ? covered.length ? 'PARTIAL' : 'NOT_ANALYZED'
      : stale
        ? 'STALE'
        : neverAnalyzed
          ? covered.length ? 'PARTIAL' : 'NOT_ANALYZED'
        : uncovered.length > 0
          ? covered.length ? 'PARTIAL' : 'NOT_ANALYZED'
          : sourceDocuments.length > 0
            ? findingCount > 0 ? 'ANALYZED_WITH_FINDINGS' : 'ANALYZED_EMPTY'
            : 'NOT_ANALYZED';
  const limitations = [
    'La cobertura indica documentos/versiones procesados; no implica comprensión semántica exhaustiva.',
    ...(input.hasMoreDocuments ? ['Hay más documentos que los cargados en esta vista.'] : []),
    ...(input.runsTruncated ? ['El historial de ejecuciones está limitado a las más recientes.'] : []),
    ...(stale ? ['Hay documentos modificados desde su última revisión registrada.'] : []),
    ...(failed ? ['No se pudo consultar el registro de ejecuciones.'] : []),
  ];
  return {
    projectId: input.projectId,
    documentId: null,
    engine: 'NARRATIVE_REVIEW',
    state,
    analyzedAt: latest?.toISOString() ?? null,
    sourceRevision: null,
    coveredUnits: covered,
    uncoveredUnits: uncovered,
    limitations,
  };
}

export function projectNarrativeReviewFinding(
  finding: NarrativeReviewFinding,
  options: UnifiedFindingProjectionOptions = {},
): UnifiedFinding {
  const version = finding.documentVersion;
  const selected = finding.selection;
  const method = finding.source === 'PYTHON' ? 'EXTERNAL_REVIEW' : 'HEURISTIC';
  const ruleId = narrativeRuleIdForFinding(finding);
  const freshness = documentFreshness(
    finding.documentId,
    version,
    options.currentDocumentVersions,
    options.removedDocumentIds,
    options.unavailableDocumentIds,
  );
  const evidence: UnifiedFindingEvidence = {
    id: `review:${finding.id}`,
    kind: selected ? 'TEXT_RANGE' : 'DOCUMENT',
    label: selected ? 'Rango revisado' : 'Documento revisado',
    documentId: finding.documentId,
    unitId: null,
    eventId: null,
    entityId: null,
    from: selected?.from ?? null,
    to: selected?.to ?? null,
    excerptHash: selected?.quotedText ? hashText(selected.quotedText) : null,
  };
  const sourceStatus = finding.status;
  return {
    id: `NARRATIVE_REVIEW:${finding.id}`,
    projectId: finding.projectId,
    origins: ['NARRATIVE_REVIEW'],
    ruleId,
    ruleVersion: null,
    category: finding.findingType,
    type: finding.findingType,
    severity: { value: finding.severity, scale: 'REVIEW' },
    status: reviewStatus(sourceStatus),
    sourceStatuses: [{ origin: 'NARRATIVE_REVIEW', value: sourceStatus }],
    documentId: finding.documentId,
    sourceUnitId: null,
    unitKind: 'DOCUMENT',
    sourceVersion: version,
    sceneId: null,
    eventId: null,
    entityIds: [],
    evidence: [evidence],
    uncertainty: { method, dataBasis: 'MANUSCRIPT_HEURISTIC', confidence: null },
    authorDecision: ['ACCEPTED', 'DISMISSED', 'EDITED', 'LATER'].includes(sourceStatus)
      ? sourceStatus
      : null,
    freshness,
    lastValidatedAt: options.documentValidatedAt?.get(finding.documentId) ?? options.validatedAt ?? null,
    equivalenceKey: `review:${finding.projectId}:${finding.id}`,
  };
}

export function projectStoryFinding(
  finding: StoryFinding,
  options: UnifiedFindingProjectionOptions = {},
): UnifiedFinding {
  const sourceSystem = stringMetadata(finding.metadata, 'sourceSystem');
  const origin = sourceOrigin(sourceSystem);
  const documentId = finding.chapterId ?? finding.sourceLocations.find(location => location.documentId)?.documentId ?? null;
  const sourceVersion = numberMetadata(finding.metadata, 'documentVersion');
  const freshness = documentFreshness(
    documentId,
    sourceVersion,
    options.currentDocumentVersions,
    options.removedDocumentIds,
    options.unavailableDocumentIds,
  );
  const unit = resolveUnit(finding, documentId, options.narrativeUnits ?? []);
  const legacyFindingId = stringMetadata(finding.metadata, 'legacyFindingId');
  return {
    id: `STORY_COMPILER:${finding.projectId}:${finding.fingerprint}`,
    projectId: finding.projectId,
    origins: [origin],
    ruleId: finding.ruleId,
    ruleVersion: finding.ruleVersion,
    category: finding.category,
    type: finding.type,
    severity: { value: finding.severity, scale: 'COMPILER' },
    status: compilerStatus(finding.status),
    sourceStatuses: [{ origin, value: finding.status }],
    documentId,
    sourceUnitId: unit?.sourceUnitId ?? null,
    unitKind: unit?.kind ?? (finding.sceneId ? 'SCENE' : documentId ? 'DOCUMENT' : null),
    sourceVersion,
    sceneId: finding.sceneId,
    eventId: finding.sourceLocations.find(location => location.eventId)?.eventId ?? null,
    entityIds: [...finding.entities],
    evidence: finding.evidence.map(toEvidence),
    uncertainty: {
      ...uncertaintyBasis(origin, finding.metadata, finding.ruleId),
      confidence: Number.isFinite(finding.confidence)
        ? Math.max(0, Math.min(1, finding.confidence))
        : null,
    },
    authorDecision: ['ACCEPTED', 'IGNORED', 'SUPPRESSED'].includes(finding.status)
      ? finding.status
      : null,
    freshness,
    lastValidatedAt: options.validatedAt ?? validDate(finding.lastDetectedAt),
    equivalenceKey: origin === 'NARRATIVE_REVIEW' && legacyFindingId
      ? `review:${finding.projectId}:${legacyFindingId}`
      : null,
  };
}

/** Merge only records linked by an adapter's persisted source ID. No text/name similarity. */
export function mergeEquivalentFindings(findings: readonly UnifiedFinding[]): UnifiedFinding[] {
  const output = new Map<string, UnifiedFinding>();
  for (const finding of findings) {
    const key = finding.equivalenceKey ?? finding.id;
    const existing = output.get(key);
    if (!existing) {
      output.set(key, finding);
      continue;
    }
    const review = finding.origins.includes('NARRATIVE_REVIEW') ? finding : existing;
    const current = review.origins.includes('NARRATIVE_REVIEW') ? review : existing;
    const other = current === finding ? existing : finding;
    output.set(key, {
      ...current,
      origins: unique([...existing.origins, ...finding.origins]),
      sourceStatuses: uniqueBy([...existing.sourceStatuses, ...finding.sourceStatuses], value => `${value.origin}:${value.value}`),
      evidence: uniqueBy([...existing.evidence, ...finding.evidence], value => value.id),
      entityIds: unique([...existing.entityIds, ...finding.entityIds]),
      freshness: mergeFreshness(existing.freshness, finding.freshness),
      lastValidatedAt: latestDate(existing.lastValidatedAt, finding.lastValidatedAt),
      // `current` intentionally prefers the original review lifecycle where an exact adapter link exists.
      status: review.status ?? other.status,
      authorDecision: review.authorDecision ?? other.authorDecision,
    });
  }
  return [...output.values()];
}

function toEvidence(evidence: StoryEvidence): UnifiedFindingEvidence {
  return {
    id: evidence.id,
    kind: evidence.kind,
    label: evidence.label,
    documentId: evidence.location.documentId,
    unitId: evidence.location.sceneId,
    eventId: evidence.location.eventId,
    entityId: evidence.location.entityId,
    from: evidence.location.from,
    to: evidence.location.to,
    excerptHash: evidence.excerptHash,
  };
}

function resolveUnit(
  finding: StoryFinding,
  documentId: string | null,
  units: readonly StoryNarrativeUnit[],
): StoryNarrativeUnit | null {
  const unitId = finding.sceneId ?? finding.sourceLocations.find(location => location.sceneId)?.sceneId ?? null;
  return units.find(unit => unit.sourceDocumentId === documentId && (
    unit.sourceUnitId === unitId || unit.id === unitId
  )) ?? null;
}

function sourceOrigin(source: string | null): UnifiedFindingOrigin {
  switch (source) {
    case 'REVISION': return 'NARRATIVE_REVIEW';
    case 'CONTINUITY': return 'CONTINUITY';
    case 'TIMELINE': return 'TIMELINE';
    default: return 'STORY_COMPILER';
  }
}

function uncertaintyBasis(
  origin: UnifiedFindingOrigin,
  metadata: Readonly<Record<string, unknown>>,
  ruleId: string,
) {
  if (origin === 'NARRATIVE_REVIEW') {
    return {
      method: metadata['source'] === 'PYTHON' ? 'EXTERNAL_REVIEW' as const : 'HEURISTIC' as const,
      dataBasis: 'MANUSCRIPT_HEURISTIC' as const,
    };
  }
  if (metadata['sourceSystem'] === 'AUTHOR_DECLARED' || ruleId.startsWith('CANON_')) {
    return { method: 'DETERMINISTIC' as const, dataBasis: 'AUTHOR_DECLARED' as const };
  }
  if (origin === 'CONTINUITY' || origin === 'TIMELINE') {
    return { method: 'DETERMINISTIC' as const, dataBasis: 'ANNOTATION_DEPENDENT' as const };
  }
  if (metadata['execution'] === 'AI_ASSISTED') {
    return { method: 'AI_ASSISTED' as const, dataBasis: 'UNKNOWN' as const };
  }
  return { method: 'DETERMINISTIC' as const, dataBasis: 'STRUCTURED_DATA' as const };
}

function reviewStatus(status: string): UnifiedFindingStatus {
  switch (status) {
    case 'ACCEPTED': return 'ACCEPTED';
    case 'DISMISSED': return 'IGNORED';
    case 'EDITED':
    case 'RESOLVED': return 'RESOLVED';
    case 'OPEN':
    case 'LATER': return 'ACTIVE';
    default: return 'ACTIVE';
  }
}

function compilerStatus(status: StoryFindingStatus): UnifiedFindingStatus {
  return status;
}

function documentFreshness(
  documentId: string | null,
  version: number | null,
  currentVersions?: ReadonlyMap<string, number>,
  removedDocumentIds?: ReadonlySet<string>,
  unavailableDocumentIds?: ReadonlySet<string>,
): UnifiedFinding['freshness'] {
  if (!documentId) return 'UNKNOWN';
  if (removedDocumentIds?.has(documentId)) return 'DELETED';
  if (unavailableDocumentIds?.has(documentId)) return 'UNAVAILABLE';
  if (!currentVersions) return 'UNAVAILABLE';
  if (!currentVersions.has(documentId)) return 'UNKNOWN';
  if (version === null) return 'UNKNOWN';
  return currentVersions.get(documentId) === version ? 'CURRENT' : 'MODIFIED';
}

function stringMetadata(metadata: Readonly<Record<string, unknown>>, key: string): string | null {
  return typeof metadata[key] === 'string' ? metadata[key] as string : null;
}
function numberMetadata(metadata: Readonly<Record<string, unknown>>, key: string): number | null {
  return typeof metadata[key] === 'number' && Number.isFinite(metadata[key]) ? metadata[key] as number : null;
}
function validDate(value: string | Date | null | undefined): string | null {
  const parsed = value instanceof Date ? value.getTime() : typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}
function latestDate(left: string | null, right: string | null): string | null {
  if (!left) return right;
  if (!right) return left;
  return Date.parse(left) >= Date.parse(right) ? left : right;
}
function mergeFreshness(left: UnifiedFinding['freshness'], right: UnifiedFinding['freshness']): UnifiedFinding['freshness'] {
  const priority: Record<UnifiedFinding['freshness'], number> = {
    CURRENT: 0, UNAVAILABLE: 1, UNKNOWN: 2, MODIFIED: 3, DELETED: 4,
  };
  return priority[left] >= priority[right] ? left : right;
}
function unique<T>(items: readonly T[]): T[] { return [...new Set(items)]; }
function uniqueBy<T>(items: readonly T[], key: (value: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter(item => { const id = key(item); if (seen.has(id)) return false; seen.add(id); return true; });
}
function hashText(value: string): string {
  // FNV-1a provides a stable local evidence reference without retaining prose.
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index++) hash = Math.imul(hash ^ value.charCodeAt(index), 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, '0');
}
