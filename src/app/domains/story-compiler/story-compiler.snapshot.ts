import { normalizeContinuitySnapshot } from "../continuity/continuity.snapshot";
import { ContinuityContext } from "../continuity/continuity.models";
import {
  NarrativeReviewFinding,
  NarrativeReviewFindingType,
  NarrativeReviewSeverity,
  NarrativeReviewSource,
  NarrativeReviewStatus,
} from "../revision/narrative-review.models";
import {
  ContinuityProperty,
  ContinuityState,
  TimelineEvent,
  TimelineImportance,
  TimelineParticipation,
} from "../timeline/timeline.models";
import {
  EMPTY_PROJECT_DNA,
  ProjectDna,
  normalizeProjectDna,
} from "../project-context/project-context.models";
import {
  StoryBeat,
  StoryBeatType,
  StoryCausalRelation,
  StoryThread,
  StoryThreadStatus,
  StoryThreadType,
} from "../plot/plot.models";
import {
  StoryCanonContract,
  StoryCanonSeverity,
} from "./story-intelligence.models";
import {
  StoryNarrativeUnit,
  StoryNarrativeUnitCoverage,
} from "./story-narrative-units";

export interface StoryCompilerCoverage {
  readonly continuity: boolean;
  readonly timeline: boolean;
  /** Revision is document-scoped until every current document has a recorded run. */
  readonly revision: boolean;
  /** Phase 3 sources are optional during rolling database deployment. */
  readonly knowledge?: boolean;
  readonly aliases?: boolean;
  readonly pov?: boolean;
  /** Phase 4 sources remain optional while its migration rolls out. */
  readonly canon?: boolean;
  readonly causal?: boolean;
  readonly plot?: boolean;
  readonly promises?: boolean;
  /** Cross-format source adapters roll out independently of the compiler RPC. */
  readonly narrativeUnits?: boolean;
}

/** One bounded server read consumed by every deterministic compiler package. */
export interface StoryCompilerSnapshot {
  readonly continuity: ContinuityContext;
  readonly timelineEvents: readonly TimelineEvent[];
  readonly timelineStates: readonly ContinuityState[];
  readonly timelineParticipations: readonly TimelineParticipation[];
  readonly narrativeFindings: readonly NarrativeReviewFinding[];
  readonly reviewedDocumentIds: readonly string[];
  readonly coverage: StoryCompilerCoverage;
  readonly sourceWarning: string | null;
  readonly narrativeUnits?: readonly StoryNarrativeUnit[];
  readonly narrativeUnitCoverage?: StoryNarrativeUnitCoverage;
  readonly projectDna?: ProjectDna;
  readonly plotThreads?: readonly StoryThread[];
  readonly plotBeats?: readonly StoryBeat[];
  readonly canonContracts?: readonly StoryCanonContract[];
}

export function legacyStoryCompilerSnapshot(
  continuity: ContinuityContext,
): StoryCompilerSnapshot {
  return {
    continuity,
    timelineEvents: [],
    timelineStates: [],
    timelineParticipations: [],
    narrativeFindings: [],
    reviewedDocumentIds: [],
    coverage: { continuity: true, timeline: false, revision: false },
    sourceWarning:
      "La migración de Story Compiler Fase 2 aún no está aplicada; cronología y revisión no se evaluaron.",
    projectDna: EMPTY_PROJECT_DNA,
    plotThreads: [],
    plotBeats: [],
    canonContracts: [],
    narrativeUnits: [],
    narrativeUnitCoverage: unavailableNarrativeUnitCoverage(),
  };
}

export function normalizeStoryCompilerSnapshot(
  value: unknown,
): StoryCompilerSnapshot {
  const raw = record(value);
  const continuity = normalizeContinuitySnapshot(raw["continuity"] ?? value);
  const timelineEvents = array(raw["timelineEvents"])
    .map(readEvent)
    .filter(present);
  const timelineStates = array(raw["timelineStates"])
    .map(readState)
    .filter(present);
  const timelineParticipations = array(raw["timelineParticipations"])
    .map(readParticipation)
    .filter(present);
  const narrativeFindings = array(raw["narrativeFindings"])
    .map(readFinding)
    .filter(present);
  const plotThreads = array(raw["plotThreads"])
    .map(readPlotThread)
    .filter(present);
  const plotBeats = array(raw["plotBeats"]).map(readPlotBeat).filter(present);
  const canonContracts = array(raw["canonContracts"])
    .map(readCanonContract)
    .filter(present);
  const reviewedDocumentIds = [
    ...new Set(array(raw["reviewedDocumentIds"]).map(string).filter(Boolean)),
  ];
  const suppliedCoverage = record(raw["coverage"]);
  const coverage: StoryCompilerCoverage = {
    continuity: suppliedCoverage["continuity"] !== false,
    timeline: suppliedCoverage["timeline"] === true,
    revision: suppliedCoverage["revision"] === true,
    knowledge: suppliedCoverage["knowledge"] === true,
    aliases: suppliedCoverage["aliases"] === true,
    pov: suppliedCoverage["pov"] === true,
    canon: suppliedCoverage["canon"] === true,
    causal: suppliedCoverage["causal"] === true,
    plot: suppliedCoverage["plot"] === true,
    promises: suppliedCoverage["promises"] === true,
    ...(typeof suppliedCoverage["narrativeUnits"] === "boolean"
      ? { narrativeUnits: suppliedCoverage["narrativeUnits"] === true }
      : {}),
  };
  return {
    continuity,
    timelineEvents,
    timelineStates,
    timelineParticipations,
    narrativeFindings,
    reviewedDocumentIds,
    coverage,
    sourceWarning:
      typeof raw["sourceWarning"] === "string" ? raw["sourceWarning"] : null,
    projectDna: normalizeProjectDna(raw["projectDna"]),
    plotThreads,
    plotBeats,
    canonContracts,
    narrativeUnits: Array.isArray(raw["narrativeUnits"])
      ? raw["narrativeUnits"] as StoryNarrativeUnit[]
      : [],
    narrativeUnitCoverage: normalizeNarrativeUnitCoverage(raw["narrativeUnitCoverage"]),
  };
}

function normalizeNarrativeUnitCoverage(value: unknown): StoryNarrativeUnitCoverage {
  const raw = record(value);
  if (raw["available"] !== true) return unavailableNarrativeUnitCoverage();
  return {
    available: true,
    complete: raw["complete"] === true,
    totalDocuments: Math.max(0, Math.floor(number(raw["totalDocuments"]) ?? 0)),
    projectedDocuments: Math.max(0, Math.floor(number(raw["projectedDocuments"]) ?? 0)),
    projectedUnits: Math.max(0, Math.floor(number(raw["projectedUnits"]) ?? 0)),
    truncated: raw["truncated"] === true,
    limitations: array(raw["limitations"]).map(string).filter(Boolean).slice(0, 20),
  };
}

function unavailableNarrativeUnitCoverage(): StoryNarrativeUnitCoverage {
  return {
    available: false,
    complete: false,
    totalDocuments: 0,
    projectedDocuments: 0,
    projectedUnits: 0,
    truncated: false,
    limitations: ['La proyección cross-format aún no está disponible.'],
  };
}

function readPlotThread(value: unknown): StoryThread | null {
  const raw = record(value);
  const id = string(raw["id"]);
  const projectId = string(raw["projectId"]);
  if (!id || !projectId) return null;
  return {
    id,
    projectId,
    title: string(raw["title"]) || "Trama sin título",
    threadType: enumValue<StoryThreadType>(
      raw["threadType"],
      [
        "MAIN_PLOT",
        "SUBPLOT",
        "CHARACTER_ARC",
        "MYSTERY",
        "ROMANCE",
        "CONFLICT",
        "QUESTION",
      ],
      "SUBPLOT",
    ),
    description: nullableString(raw["description"]),
    status: enumValue<StoryThreadStatus>(
      raw["status"],
      ["PLANNED", "ACTIVE", "PAUSED", "RESOLVED", "DROPPED", "ARCHIVED"],
      "PLANNED",
    ),
    colorToken: nullableString(raw["colorToken"]),
    position: number(raw["position"]) ?? 0,
    metadata: record(raw["metadata"]),
    createdAt: date(raw["createdAt"]),
    updatedAt: date(raw["updatedAt"]),
  };
}

function readPlotBeat(value: unknown): StoryBeat | null {
  const raw = record(value);
  const id = string(raw["id"]);
  const projectId = string(raw["projectId"]);
  const storyThreadId = string(raw["storyThreadId"]);
  if (!id || !projectId || !storyThreadId) return null;
  return {
    id,
    projectId,
    storyThreadId,
    documentId: nullableString(raw["documentId"]),
    timelineEventId: nullableString(raw["timelineEventId"]),
    causedByBeatId: nullableString(raw["causedByBeatId"]),
    causalRelation: enumValue<StoryCausalRelation>(
      raw["causalRelation"],
      ["CAUSES", "ENABLES", "REQUIRES", "RESULTS_IN"],
      "CAUSES",
    ),
    beatType: enumValue<StoryBeatType>(
      raw["beatType"],
      [
        "SETUP",
        "SEED",
        "QUESTION",
        "CLUE",
        "CAUSE",
        "TURN",
        "REVELATION",
        "EFFECT",
        "CONSEQUENCE",
        "RESOLUTION",
        "PROMISE",
        "FULFILLMENT",
      ],
      "SEED",
    ),
    description: string(raw["description"]),
    position: number(raw["position"]) ?? 0,
    metadata: record(raw["metadata"]),
    createdAt: date(raw["createdAt"]),
    updatedAt: date(raw["updatedAt"]),
  };
}

function readCanonContract(value: unknown): StoryCanonContract | null {
  const raw = record(value);
  const id = string(raw["id"]);
  const projectId = string(raw["projectId"]);
  const contractKey = string(raw["contractKey"]).trim();
  const version = number(raw["version"]);
  if (!id || !projectId || !contractKey || version === null || version < 1)
    return null;
  return {
    id,
    projectId,
    contractKey,
    version: Math.floor(version),
    title: string(raw["title"]) || contractKey,
    description: string(raw["description"]),
    condition: record(raw["condition"]),
    constraint: record(raw["constraint"]),
    severity: enumValue<StoryCanonSeverity>(
      raw["severity"],
      ["ERROR", "WARNING", "RISK", "INFO"],
      "WARNING",
    ),
    scope: record(raw["scope"]),
    activeFromEventId: nullableString(raw["activeFromEventId"]),
    activeUntilEventId: nullableString(raw["activeUntilEventId"]),
    exceptions: [
      ...new Set(
        array(raw["exceptions"])
          .map(string)
          .map((item) => item.trim())
          .filter(Boolean),
      ),
    ],
    enabled: raw["enabled"] !== false,
    supersedesId: nullableString(raw["supersedesId"]),
    createdAt: date(raw["createdAt"]),
    updatedAt: date(raw["updatedAt"]),
  };
}

function readEvent(value: unknown): TimelineEvent | null {
  const raw = record(value);
  const id = string(raw["id"]);
  const projectId = string(raw["projectId"]);
  if (!id || !projectId) return null;
  return {
    id,
    projectId,
    title: string(raw["title"]) || "Evento sin título",
    description: nullableString(raw["description"]),
    displayDate: nullableString(raw["displayDate"]),
    sortValue: nullableNumber(raw["sortValue"]),
    durationValue: nullableNumber(raw["durationValue"]),
    durationUnit: nullableString(raw["durationUnit"]),
    importance: enumValue(
      raw["importance"],
      ["LOW", "NORMAL", "HIGH", "CRITICAL"],
      "NORMAL",
    ),
    locationEntityId: nullableString(raw["locationEntityId"]),
    documentId: nullableString(raw["documentId"]),
    metadata: record(raw["metadata"]),
    createdAt: date(raw["createdAt"]),
    updatedAt: date(raw["updatedAt"]),
  };
}

function readState(value: unknown): ContinuityState | null {
  const raw = record(value);
  const id = string(raw["id"]);
  const projectId = string(raw["projectId"]);
  const subjectEntityId = string(raw["subjectEntityId"]);
  const propertyKey = enumValue<ContinuityProperty | null>(
    raw["propertyKey"],
    [
      "LOCATION",
      "OWNER",
      "LIFE_STATUS",
      "TRANSFORMATION",
      "POWER_ACQUIRED",
      "KNOWLEDGE",
      "RELATIONSHIP",
    ],
    null,
  );
  if (!id || !projectId || !subjectEntityId || !propertyKey) return null;
  return {
    id,
    projectId,
    subjectEntityId,
    subjectName: string(raw["subjectName"]) || "Entidad",
    propertyKey,
    valueEntityId: nullableString(raw["valueEntityId"]),
    valueEntityName: nullableString(raw["valueEntityName"]),
    valueData: isRecord(raw["valueData"]) ? raw["valueData"] : null,
    startsAtEventId: nullableString(raw["startsAtEventId"]),
    endsAtEventId: nullableString(raw["endsAtEventId"]),
    notes: nullableString(raw["notes"]),
    createdAt: date(raw["createdAt"]),
    updatedAt: date(raw["updatedAt"]),
  };
}

function readParticipation(value: unknown): TimelineParticipation | null {
  const raw = record(value);
  const eventId = string(raw["eventId"]);
  const entityId = string(raw["entityId"]);
  if (!eventId || !entityId) return null;
  return {
    eventId,
    entityId,
    entityName: string(raw["entityName"]) || "Entidad",
    entityType: string(raw["entityType"]),
    role: string(raw["role"]),
    metadata: record(raw["metadata"]),
  };
}

function readFinding(value: unknown): NarrativeReviewFinding | null {
  const raw = record(value);
  const id = string(raw["id"]);
  const projectId = string(raw["projectId"]);
  const documentId = string(raw["documentId"]);
  if (!id || !projectId || !documentId) return null;
  const selection = record(raw["selection"]);
  const from = number(selection["from"]);
  const to = number(selection["to"]);
  const quotedText = string(selection["quotedText"]);
  return {
    id,
    projectId,
    documentId,
    documentVersion: number(raw["documentVersion"]) ?? 0,
    createdBy: string(raw["createdBy"]),
    findingKey: string(raw["findingKey"]) || id,
    source: enumValue<NarrativeReviewSource>(
      raw["source"],
      ["LOCAL", "PYTHON"],
      "LOCAL",
    ),
    findingType: enumValue<NarrativeReviewFindingType>(
      raw["findingType"],
      [
        "SPELLING",
        "GRAMMAR",
        "REPETITION",
        "CLARITY",
        "STYLE",
        "CONTINUITY",
        "POV",
        "CHARACTER",
        "LOCATION",
        "DATE",
        "OBJECT",
        "WORLDBUILDING",
        "MARKED_FRAGMENT",
      ],
      "STYLE",
    ),
    severity: enumValue<NarrativeReviewSeverity>(
      raw["severity"],
      ["LOW", "MEDIUM", "HIGH"],
      "LOW",
    ),
    title: string(raw["title"]) || "Hallazgo narrativo",
    explanation: string(raw["explanation"]),
    fragment: string(raw["fragment"]),
    suggestion: string(raw["suggestion"]),
    beforeText: string(raw["beforeText"]),
    afterText: string(raw["afterText"]),
    selection:
      from !== null && to !== null && quotedText
        ? { from, to, quotedText }
        : null,
    analysis: record(raw["analysis"]),
    status: enumValue<NarrativeReviewStatus>(
      raw["status"],
      ["OPEN", "LATER", "ACCEPTED", "DISMISSED", "EDITED", "RESOLVED"],
      "OPEN",
    ),
    createdAt: date(raw["createdAt"]),
    updatedAt: date(raw["updatedAt"]),
    resolvedAt: raw["resolvedAt"] ? date(raw["resolvedAt"]) : null,
  };
}

function enumValue<T>(
  value: unknown,
  values: readonly unknown[],
  fallback: T,
): T {
  return values.includes(value) ? (value as T) : fallback;
}
function record(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}
function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}
function string(value: unknown): string {
  return typeof value === "string" ? value : "";
}
function nullableString(value: unknown): string | null {
  return string(value) || null;
}
function number(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : Number.NaN;
  return Number.isFinite(parsed) ? parsed : null;
}
function nullableNumber(value: unknown): number | null {
  return value === null ? null : number(value);
}
function date(value: unknown): Date {
  const parsed =
    typeof value === "string" || value instanceof Date
      ? new Date(value)
      : new Date(0);
  return Number.isFinite(parsed.getTime()) ? parsed : new Date(0);
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
function present<T>(value: T | null): value is T {
  return value !== null;
}
