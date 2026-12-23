// Pure shared entrypoint. Build to Edge with tools/validation/build-musa-story-runtime.mjs.
// No repository, provider, writer mutation or Angular runtime enters this module.
import { normalizeStoryCompilerSnapshot } from "../story-compiler/story-compiler.snapshot";
import { compileStoryFoundation } from "../story-compiler/story-compiler.engine";
import { adaptStoryNarrativeSources } from "../story-compiler/story-narrative-units";
import {
  type ExceptionRow,
  type FindingRow,
  mapException,
  mapFinding,
} from "../../data/supabase/story-compiler.rows";
import {
  buildNarrativeContext,
  type NarrativeContextInput,
} from "./narrative-context.models";
import { applyContextBudget } from "./narrative-context-budget";
import { executeAssistantTools, toolsForAction } from "./assistant-tools";
import { profileForAction } from "./narrative-context-profiles";
import type { StoryCompilerExecution } from "../story-compiler/story-compiler.service";
import type { AssistantMemory } from "./assistant-memory.models";
import { STORY_NARRATIVE_MODES, normalizeNarrativeMode, isNonPhysicalNarrativeMode } from '../continuity/continuity.models';

/** Reuse the compiler vocabulary; an explicit unrecognized mode is not evidence of a physical event. */
export function isPhysicalNarrativeSource(value: unknown): boolean {
  if (value !== null && value !== undefined && (typeof value !== 'string' ||
    !(STORY_NARRATIVE_MODES as readonly string[]).includes(value.trim().toUpperCase()))) return false;
  return !isNonPhysicalNarrativeMode(normalizeNarrativeMode(value));
}
type Row = Record<string, any>;
const array = (v: unknown): Row[] =>
  Array.isArray(v)
    ? v.filter((x) => x && typeof x === "object" && !Array.isArray(x))
    : [];
export function compileAuthoritativeStory(
  envelope: Row,
  input: {
    projectId: string;
    documentId: string;
    action: string;
    documentText: string;
    selectedText: string | null;
    writingLocale: string;
  },
) {
  if (
    envelope["projectId"] !== input.projectId ||
    envelope["documentId"] !== input.documentId ||
    envelope["sources"]?.projectId !== input.projectId
  ) throw Error("STORY_SCOPE_MISMATCH");
  const base = normalizeStoryCompilerSnapshot(envelope["snapshot"]);
  const adapted = adaptStoryNarrativeSources(
    envelope["sources"],
    input.projectId,
    base.timelineEvents,
    new Set(base.continuity.entities.map((e) => e.id)),
    envelope['sources']?.fullManifest === true,
  );
  // Include scenes/pages/acts in the same reading hierarchy, not a CHAPTER-only
  // fallback. The existing adapter resolves explicit parent paths and voice.
  const docs = array(envelope["sources"]?.documents).map((d) => ({
    id: String(d["id"]),
    title: String(d["title"] ?? ""),
    order: 0,
    wordCount: Number(d["wordCount"] ?? 0),
    version: Number(d["version"] ?? 0),
    updatedAt: d["updatedAt"] ?? null,
    path: adapted.units.find((u) => u.sourceDocumentId === d["id"])
      ?.presentationOrder ?? [Number(d["position"] ?? 0)],
  }));
  docs.sort((a, b) => {
    for (let i = 0; i < Math.max(a.path.length, b.path.length); i++) {
      if (i >= a.path.length) return -1;
      if (i >= b.path.length) return 1;
      if (a.path[i] !== b.path[i]) return a.path[i] - b.path[i];
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  const documentIds = new Set(docs.map((d) => d["id"])),
    entityIds = new Set(base.continuity.entities.map((e) => e.id));
  const mentions = new Map(
    base.continuity.mentions.filter((m) =>
      documentIds.has(m.documentId) && entityIds.has(m.entityId)
    ).map((m) => [m.documentId + ":" + m.entityId, m]),
  );
  for (const unit of adapted.units) {
    for (const participant of unit.participants) {
      const key = unit.sourceDocumentId + ":" + participant.entityId,
        old = mentions.get(key);
      mentions.set(key, {
        documentId: unit.sourceDocumentId,
        entityId: participant.entityId,
        roles: [...new Set([...(old?.roles ?? []), ...participant.roles])],
        ...(old?.excerpts ? { excerpts: old.excerpts } : {}),
      });
    }
  }
  const continuity = {
    ...base.continuity,
    documents: docs.map(({ path, ...d }, order) => ({ ...d, order })),
    mentions: [...mentions.values()],
  };
  const snapshot = {
    ...base,
    continuity,
    narrativeUnits: adapted.units,
    narrativeUnitCoverage: adapted.coverage,
    coverage: { ...base.coverage, narrativeUnits: adapted.coverage.complete },
  };
  const previous = array(envelope["previousFindings"]).filter((r) =>
    r["project_id"] === input.projectId
  ).map((r) => mapFinding(r as FindingRow));
  const exceptions = array(envelope["exceptions"]).filter((r) =>
    r["project_id"] === input.projectId
  ).map((r) => mapException(r as ExceptionRow));
  const build = compileStoryFoundation({
    projectId: input.projectId,
    context: continuity,
    snapshot,
    previousFindings: previous,
    exceptions,
    now: new Date().toISOString(),
  });
  const execution: StoryCompilerExecution = {
    context: continuity,
    snapshot,
    build,
    runId: null,
    runKind: "STANDARD",
    history: [],
    comparison: null,
    persistence: "EPHEMERAL",
    persistenceWarning: snapshot.sourceWarning,
    snapshotSource: "LIVE",
    executionTarget: "MAIN_THREAD",
    workerFallback: false,
    workUnits: 0,
    timings: {
      snapshotMs: 0,
      supportMs: 0,
      engineMs: 0,
      persistenceMs: 0,
      totalMs: 0,
      workerPostMessageMs: null,
      workerRoundTripMs: null,
      workerCompileMs: null,
      workerTransportAndStartupMs: null,
    },
  };
  const memories = array(envelope["memories"]).filter((r) =>
    r["project_id"] === input.projectId
  ).map((r) => ({
    id: r["id"],
    projectId: r["project_id"],
    kind: r["kind"],
    memoryKey: r["memory_key"],
    summary: r["summary"],
    structuredData: r["structured_data"] ?? {},
    sourceDocumentId: r["source_document_id"],
    sourceEntityId: r["source_entity_id"],
    confidence: Number(r["confidence"]),
    fingerprint: r["fingerprint"],
    status: r["status"],
    createdAt: r["created_at"],
    updatedAt: r["updated_at"],
  })) as AssistantMemory[];
  const contextInput: NarrativeContextInput = {
    profile: profileForAction(input.action),
    projectId: input.projectId,
    projectTitle: String(envelope["project"]?.title ?? ""),
    documentId: input.documentId,
    documentTitle: String(envelope["document"]?.title ?? ""),
    locale: input.writingLocale,
    documentText: input.documentText,
    selectedText: input.selectedText,
    documentVersion: Number(envelope["document"]?.version ?? 0),
    documentUpdatedAt: envelope["document"]?.updatedAt ?? null,
    execution,
    memories,
    linkedEventId:
      typeof envelope["document"]?.metadata?.linkedEventId === "string"
        ? envelope["document"].metadata.linkedEventId
        : null,
  };
  const context = applyContextBudget(buildNarrativeContext(contextInput), {
    maxChars: 14000,
    maxEntities: 40,
    maxTimeline: 30,
    maxFindings: 12,
  });
  return {
    context,
    tools: executeAssistantTools(context, toolsForAction(input.action)),
    coverage: "PARTIAL" as const,
    access: envelope["access"],
    diagnostics: {
      engineVersion: build.manifest.storyCompilerVersion,
      rules: build.manifest.coveredRuleIds.length,
      findings: build.findings.length,
      findingRuleIds: [...new Set(build.findings.map((f) => f.ruleId))].sort()
        .slice(0, 100),
      sourceDocuments: docs.length,
    },
  };
}
