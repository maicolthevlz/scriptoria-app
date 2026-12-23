import type {
  StoryEvidence,
  StoryException,
  StoryExceptionBoundary,
  StoryExceptionCondition,
  StoryFinding,
  StorySourceLocation,
} from "../../domains/story-compiler/story-compiler.models";
export interface FindingRow {
  id: string;
  project_id: string;
  rule_id: string;
  rule_version: string;
  engine_version: string;
  fingerprint: string;
  category: StoryFinding["category"];
  finding_type: string;
  severity: StoryFinding["severity"];
  confidence: number;
  title: string;
  message: string;
  chapter_id: string | null;
  scene_id: string | null;
  entities_json: unknown;
  evidence_json: unknown;
  source_locations_json: unknown;
  metadata_json: unknown;
  status: StoryFinding["status"];
  first_detected_at: string;
  last_detected_at: string;
}

export interface ExceptionRow {
  id: string;
  project_id: string;
  scope: StoryException["scope"];
  intent: StoryException["intent"];
  rule_id: string | null;
  fingerprint: string | null;
  entity_id: string | null;
  condition_json: unknown;
  valid_from_json: unknown;
  valid_until_json: unknown;
  active_from: string | null;
  active_until: string | null;
  reason: string;
  enabled: boolean;
  created_at: string;
  updated_at: string;
}

export function mapFinding(row: FindingRow): StoryFinding {
  return {
    id: row.id,
    projectId: row.project_id,
    ruleId: row.rule_id,
    ruleVersion: row.rule_version,
    engineVersion: row.engine_version,
    fingerprint: row.fingerprint,
    category: row.category,
    type: row.finding_type,
    severity: row.severity,
    confidence: Number(row.confidence),
    title: row.title,
    message: row.message,
    chapterId: row.chapter_id,
    sceneId: row.scene_id,
    entities: stringArray(row.entities_json),
    evidence: array(row.evidence_json).filter(isEvidence) as StoryEvidence[],
    sourceLocations: array(row.source_locations_json).filter(
      isLocation,
    ) as StorySourceLocation[],
    metadata: record(row.metadata_json),
    status: row.status,
    regression: "UNCHANGED",
    firstDetectedAt: row.first_detected_at,
    lastDetectedAt: row.last_detected_at,
  };
}

export function mapException(row: ExceptionRow): StoryException {
  return {
    id: row.id,
    projectId: row.project_id,
    scope: row.scope,
    intent: row.intent,
    ruleId: row.rule_id,
    fingerprint: row.fingerprint,
    entityId: row.entity_id,
    condition: nullableObject<StoryExceptionCondition>(row.condition_json),
    validFrom: nullableObject<StoryExceptionBoundary>(row.valid_from_json),
    validUntil: nullableObject<StoryExceptionBoundary>(row.valid_until_json),
    activeFrom: row.active_from,
    activeUntil: row.active_until,
    reason: row.reason,
    enabled: row.enabled,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}
function stringArray(value: unknown): string[] {
  return array(value).filter((item) => typeof item === "string") as string[];
}
function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}
function nullableObject<T>(value: unknown): T | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as T
    : null;
}
function isLocation(value: unknown): value is StorySourceLocation {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
function isEvidence(value: unknown): value is StoryEvidence {
  const item = record(value);
  return typeof item["id"] === "string" && typeof item["kind"] === "string" &&
    isLocation(item["location"]);
}
