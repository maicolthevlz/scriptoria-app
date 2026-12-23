import { describe, expect, it } from "vitest";

import { ContinuityContext } from "../continuity/continuity.models";
import { compileStoryFoundation } from "./story-compiler.engine";
import { StoryCompilerSnapshot } from "./story-compiler.snapshot";
import { storyKnowledgeFactId } from "./story-knowledge";
import { StoryBeat, StoryThread } from "../plot/plot.models";
import { StoryCanonContract } from "./story-intelligence.models";
import {
  StoryCompilerBuild,
  StoryDirtyNode,
} from "./story-compiler.models";

const RUN_SCALE_BENCHMARK =
  process.env["npm_lifecycle_event"] === "test:story-compiler:scale" ||
  process.argv.some((argument) =>
    argument.endsWith("story-compiler.performance.spec.ts"),
  );

describe.skipIf(!RUN_SCALE_BENCHMARK)("Story Compiler synthetic scale benchmark", () => {
  it("records real-change full and trusted-incremental p50/p95 for 10–2,000 chapters", () => {
    const rows: Array<{
      chapters: number;
      entities: number;
      fullP50: number;
      fullP95: number;
      incrementalP50: number;
      incrementalP95: number;
      speedupP50: number;
      heapDeltaMb: number;
      snapshotMb: number;
      indexKb: number;
      serializeMs: number;
      cloneMs: number;
    }> = [];
    for (const chapters of [10, 50, 100, 250, 500, 1_000, 2_000]) {
      const context = scaleContext(chapters);
      const snapshot = scaleSnapshot(context);
      const changed = mutateEntityAlias(context, snapshot);
      const projectId = `scale-${chapters}`;
      const previous = compileStoryFoundation({
        projectId,
        context,
        snapshot,
        now: "2026-09-08T00:00:00Z",
      });
      const dirtyNodes = [{
        kind: "ENTITY" as const,
        id: "entity-0",
        entityId: "entity-0",
        projectId,
      }];

      // Warmups are deliberately excluded from percentile data.
      compileStoryFoundation({
        projectId,
        context: changed.context,
        snapshot: changed.snapshot,
        now: "2026-09-08T00:00:00Z",
      });
      compileStoryFoundation({
        projectId,
        context: changed.context,
        snapshot: changed.snapshot,
        previousFindings: previous.findings,
        previousManifest: previous.manifest,
        dirtyNodes,
        dirtyNodesComplete: true,
        now: "2026-09-08T00:00:00Z",
      });

      const fullSamples: number[] = [];
      for (let run = 0; run < 5; run += 1) {
        const start = performance.now();
        compileStoryFoundation({
          projectId,
          context: changed.context,
          snapshot: changed.snapshot,
          now: "2026-09-08T00:00:00Z",
        });
        fullSamples.push(performance.now() - start);
      }
      fullSamples.sort((left, right) => left - right);

      const incrementalSamples: number[] = [];
      let incrementalBuild = previous;
      const heapBefore = process.memoryUsage().heapUsed;
      for (let run = 0; run < 5; run += 1) {
        const start = performance.now();
        incrementalBuild = compileStoryFoundation({
          projectId,
          context: changed.context,
          snapshot: changed.snapshot,
          now: "2026-09-08T00:00:00Z",
          previousFindings: previous.findings,
          previousManifest: previous.manifest,
          dirtyNodes,
          dirtyNodesComplete: true,
        });
        incrementalSamples.push(performance.now() - start);
      }
      const heapDeltaMb = Math.max(
        0,
        Math.round((process.memoryUsage().heapUsed - heapBefore) / 1024 / 1024),
      );
      incrementalSamples.sort((left, right) => left - right);
      const fullBuild = compileStoryFoundation({
        projectId,
        context: changed.context,
        snapshot: changed.snapshot,
        now: "2026-09-08T00:00:00Z",
      });
      expect(semanticFindings(incrementalBuild)).toEqual(semanticFindings(fullBuild));

      const serializationStartedAt = performance.now();
      const serialized = JSON.stringify(changed.snapshot);
      const serializeMs = performance.now() - serializationStartedAt;
      const cloneStartedAt = performance.now();
      structuredClone(changed.snapshot);
      const cloneMs = performance.now() - cloneStartedAt;
      const fullP50 = percentile(fullSamples, 0.5);
      const incrementalP50 = percentile(incrementalSamples, 0.5);
      rows.push({
        chapters,
        entities: context.entities.length,
        fullP50,
        fullP95: percentile(fullSamples, 0.95),
        incrementalP50,
        incrementalP95: percentile(incrementalSamples, 0.95),
        speedupP50: Math.round((fullP50 / Math.max(incrementalP50, 0.01)) * 10) / 10,
        heapDeltaMb,
        snapshotMb: Math.round((Buffer.byteLength(serialized) / 1024 / 1024) * 100) / 100,
        indexKb: Math.round(Buffer.byteLength(JSON.stringify(
          previous.manifest.dependencyIndex ?? {},
        )) / 1024),
        serializeMs: Math.round(serializeMs * 100) / 100,
        cloneMs: Math.round(cloneMs * 100) / 100,
      });
    }
    console.table(rows);
    expect(rows.at(-1)!.fullP95).toBeLessThan(10_000);
    expect(rows.at(-1)!.incrementalP95).toBeLessThan(rows.at(-1)!.fullP95);
    expect(rows.at(-1)!.speedupP50).toBeGreaterThan(2);
    expect(rows.every((row) => Number.isFinite(row.heapDeltaMb))).toBe(true);
  }, 90_000);

  it("preserves full-build semantics across representative change types", () => {
    const context = scaleContext(500);
    const snapshot = scaleSnapshot(context);
    const projectId = "scale-change-types";
    const previous = compileStoryFoundation({
      projectId,
      context,
      snapshot,
      now: "2026-09-08T00:00:00Z",
    });
    const rows: Array<{ change: string; fullMs: number; incrementalMs: number }> = [];
    for (const entry of benchmarkChanges(context, snapshot, projectId)) {
      const fullStartedAt = performance.now();
      const full = compileStoryFoundation({
        projectId,
        context: entry.context,
        snapshot: entry.snapshot,
        now: "2026-09-08T00:00:00Z",
      });
      const fullMs = performance.now() - fullStartedAt;
      const incrementalStartedAt = performance.now();
      const incremental = compileStoryFoundation({
        projectId,
        context: entry.context,
        snapshot: entry.snapshot,
        previousFindings: previous.findings,
        previousManifest: previous.manifest,
        dirtyNodes: entry.dirtyNodes,
        dirtyNodesComplete: true,
        now: "2026-09-08T00:00:00Z",
      });
      const incrementalMs = performance.now() - incrementalStartedAt;
      expect(semanticFindings(incremental), entry.name).toEqual(semanticFindings(full));
      rows.push({
        change: entry.name,
        fullMs: Math.round(fullMs * 100) / 100,
        incrementalMs: Math.round(incrementalMs * 100) / 100,
      });
    }
    console.table(rows);
  }, 30_000);
});

function scaleContext(chapterCount: number): ContinuityContext {
  const documents = Array.from({ length: chapterCount }, (_, index) => ({
    id: `chapter-${index}`,
    title: `Capítulo ${index + 1}`,
    order: index + 1,
    wordCount: 1200,
  }));
  const entities = Array.from({ length: chapterCount * 3 }, (_, index) => ({
    id: `entity-${index}`,
    name: `Entidad ${index}`,
    aliases: [`Identidad ${index}`],
    typeKey: index % 7 === 0 ? "OBJECT" : "CHARACTER",
    enumeratedFields:
      index % 31 === 0
        ? [
            {
              fieldKey: "state",
              label: "Estado",
              value: "íntegro",
              vocabulary: ["íntegro", "roto"],
            },
          ]
        : [],
  }));
  const mentions = entities.flatMap((entity, index) => {
    const first = documents[index % chapterCount]!;
    const second = documents[(index * 7 + 3) % chapterCount]!;
    return [
      {
        documentId: first.id,
        entityId: entity.id,
        excerpts: [`${entity.name} mantiene su Estado íntegro.`],
      },
      { documentId: second.id, entityId: entity.id },
    ];
  });
  const events = Array.from({ length: chapterCount }, (_, index) => ({
    id: `event-${index}`,
    title: `Evento ${index}`,
    sortValue: index,
    documentId: documents[index]!.id,
    roles: { [entities[index]!.id]: "PARTICIPA" },
  }));
  const threads = Array.from(
    { length: Math.ceil(chapterCount / 10) },
    (_, index) => ({
      id: `thread-${index}`,
      name: `Hilo ${index}`,
      entityIds: entities
        .slice(index * 3, index * 3 + 3)
        .map((entity) => entity.id),
    }),
  );
  return { documents, entities, mentions, events, threads };
}

function scaleSnapshot(context: ContinuityContext): StoryCompilerSnapshot {
  const timelineEvents = context.events.map((item, index) => ({
    id: item.id,
    projectId: "scale",
    title: item.title,
    description: null,
    displayDate: null,
    sortValue: item.sortValue,
    durationValue: null,
    durationUnit: null,
    importance: "NORMAL" as const,
    locationEntityId: null,
    documentId: item.documentId,
    metadata: {
      canonObservations: [
        {
          contractKey: "world-law",
          expectedVersion: 1,
          outcome: "SATISFIED",
          reason: "",
          entityIds: [],
        },
      ],
    },
    createdAt: new Date(index),
    updatedAt: new Date(index),
  }));
  const characterIds = context.entities
    .filter((entity) => entity.typeKey === "CHARACTER")
    .map((entity) => entity.id);
  const timelineStates = timelineEvents.map((item, index) => {
    const characterId = characterIds[index % characterIds.length]!;
    const fact = `Hecho estructurado ${index}`;
    return {
      id: `knowledge-${index}`,
      projectId: "scale",
      subjectEntityId: characterId,
      subjectName: characterId,
      propertyKey: "KNOWLEDGE" as const,
      valueEntityId: null,
      valueEntityName: null,
      valueData: {
        fact,
        factId: storyKnowledgeFactId(fact),
        epistemicStatus: "KNOWS",
      },
      startsAtEventId: item.id,
      endsAtEventId: null,
      notes: null,
      createdAt: new Date(index),
      updatedAt: new Date(index),
    };
  });
  const timelineParticipations = timelineEvents.map((item, index) => ({
    eventId: item.id,
    entityId: characterIds[index % characterIds.length]!,
    entityName: `Entidad ${index}`,
    entityType: "CHARACTER",
    role: "USES_KNOWLEDGE",
    metadata: {
      knowledgeFactId: storyKnowledgeFactId(`Hecho estructurado ${index}`),
    },
  }));
  const plotThreads: StoryThread[] = context.threads.map((item, index) => ({
    id: item.id,
    projectId: "scale",
    title: item.name,
    threadType: "SUBPLOT",
    description: null,
    status: "PLANNED",
    colorToken: null,
    position: index,
    metadata: {},
    createdAt: new Date(index),
    updatedAt: new Date(index),
  }));
  const plotBeats: StoryBeat[] = context.documents.map((document, index) => ({
    id: `beat-${index}`,
    projectId: "scale",
    storyThreadId: plotThreads[index % plotThreads.length]!.id,
    documentId: document.id,
    timelineEventId: timelineEvents[index]!.id,
    causedByBeatId: index > 0 ? `beat-${index - 1}` : null,
    causalRelation: "CAUSES",
    beatType:
      index === context.documents.length - 1
        ? "PROMISE"
        : index % 2 === 0
          ? "CAUSE"
          : "EFFECT",
    description: `Beat estructurado ${index}`,
    position: index,
    metadata:
      index === context.documents.length - 1
        ? { promise: { status: "PLANNED", deadlineEventId: null } }
        : {},
    createdAt: new Date(index),
    updatedAt: new Date(index),
  }));
  const canonContracts: StoryCanonContract[] = [
    {
      id: "contract-world-law-v1",
      projectId: "scale",
      contractKey: "world-law",
      version: 1,
      title: "Ley del mundo",
      description: "Contrato sintético para el benchmark.",
      condition: {},
      constraint: {},
      severity: "WARNING",
      scope: {},
      activeFromEventId: null,
      activeUntilEventId: null,
      exceptions: [],
      enabled: true,
      supersedesId: null,
      createdAt: new Date(0),
      updatedAt: new Date(0),
    },
  ];
  return {
    continuity: context,
    timelineEvents,
    timelineStates,
    timelineParticipations,
    narrativeFindings: [],
    reviewedDocumentIds: [],
    coverage: {
      continuity: true,
      timeline: true,
      revision: false,
      knowledge: true,
      aliases: true,
      pov: true,
      canon: true,
      causal: true,
      plot: true,
      promises: true,
    },
    sourceWarning: null,
    plotThreads,
    plotBeats,
    canonContracts,
  };
}

function mutateEntityAlias(
  context: ContinuityContext,
  snapshot: StoryCompilerSnapshot,
): { context: ContinuityContext; snapshot: StoryCompilerSnapshot } {
  const entities = context.entities.map((entity, index) =>
    index === 0
      ? { ...entity, aliases: [...entity.aliases, "Alias incremental"] }
      : entity);
  const changedContext = { ...context, entities };
  return {
    context: changedContext,
    snapshot: { ...snapshot, continuity: changedContext },
  };
}

function benchmarkChanges(
  context: ContinuityContext,
  snapshot: StoryCompilerSnapshot,
  projectId: string,
): readonly {
  name: string;
  context: ContinuityContext;
  snapshot: StoryCompilerSnapshot;
  dirtyNodes: readonly StoryDirtyNode[];
}[] {
  const alias = mutateEntityAlias(context, snapshot);
  const mentionContext: ContinuityContext = {
    ...context,
    mentions: context.mentions.map((mention, index) =>
      index === 0
        ? { ...mention, excerpts: ["Entidad 0 mantiene su Estado roto."] }
        : mention),
  };
  const timelineStates = snapshot.timelineStates.map((state, index) => {
    if (index !== 0) return state;
    const fact = "Hecho estructurado modificado";
    return {
      ...state,
      valueData: {
        ...state.valueData,
        fact,
        factId: storyKnowledgeFactId(fact),
      },
    };
  });
  const eventContext: ContinuityContext = {
    ...context,
    events: context.events.map((event, index) =>
      index === 0 ? { ...event, title: "Evento modificado" } : event),
  };
  const timelineEvents = snapshot.timelineEvents.map((event, index) =>
    index === 0 ? { ...event, title: "Evento modificado" } : event);
  const plotBeats = (snapshot.plotBeats ?? []).map((beat, index) =>
    index === 10 ? { ...beat, causedByBeatId: "beat-inexistente" } : beat);
  const canonContracts = (snapshot.canonContracts ?? []).map((contract, index) =>
    index === 0 ? { ...contract, severity: "ERROR" as const } : contract);
  return [
    {
      name: "entity-alias",
      ...alias,
      dirtyNodes: [{ kind: "ENTITY", id: "entity-0", entityId: "entity-0", projectId }],
    },
    {
      name: "mention-excerpt",
      context: mentionContext,
      snapshot: { ...snapshot, continuity: mentionContext },
      dirtyNodes: [{
        kind: "MENTION",
        id: `${context.mentions[0]!.documentId}:${context.mentions[0]!.entityId}`,
        documentId: context.mentions[0]!.documentId,
        entityId: context.mentions[0]!.entityId,
        projectId,
      }],
    },
    {
      name: "knowledge-state",
      context,
      snapshot: { ...snapshot, timelineStates },
      dirtyNodes: [{
        kind: "KNOWLEDGE",
        id: timelineStates[0]!.id,
        entityId: timelineStates[0]!.subjectEntityId,
        projectId,
      }],
    },
    {
      name: "timeline-event",
      context: eventContext,
      snapshot: { ...snapshot, continuity: eventContext, timelineEvents },
      dirtyNodes: [{
        kind: "EVENT",
        id: context.events[0]!.id,
        documentId: context.events[0]!.documentId,
        projectId,
      }],
    },
    {
      name: "causal-beat",
      context,
      snapshot: { ...snapshot, plotBeats },
      dirtyNodes: [{
        kind: "STORY_BEAT",
        id: plotBeats[10]!.id,
        documentId: plotBeats[10]!.documentId,
        projectId,
      }],
    },
    {
      name: "canon-contract",
      context,
      snapshot: { ...snapshot, canonContracts },
      dirtyNodes: [{ kind: "CANON", id: "world-law:1", projectId }],
    },
  ];
}

function semanticFindings(build: StoryCompilerBuild): readonly unknown[] {
  return build.findings
    .map((finding) => ({
      fingerprint: finding.fingerprint,
      ruleId: finding.ruleId,
      severity: finding.severity,
      status: finding.status,
      chapterId: finding.chapterId,
      entities: [...finding.entities].sort(),
      evidence: finding.evidence,
    }))
    .sort((left, right) => left.fingerprint.localeCompare(right.fingerprint));
}

function percentile(values: readonly number[], quantile: number): number {
  const index = Math.min(
    values.length - 1,
    Math.ceil(values.length * quantile) - 1,
  );
  return Math.round(values[Math.max(0, index)]! * 100) / 100;
}
