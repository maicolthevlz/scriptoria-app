import { describe, expect, it } from "vitest";

import { ContinuityContext } from "../continuity/continuity.models";
import { StoryCompilerRunRecord } from "./story-compiler.models";
import { compileStoryFoundation } from "./story-compiler.engine";
import {
  analyzeStoryChangeImpact,
  compareStoryBuilds,
  findStoryUsages,
} from "./story-change-intelligence";
import { StoryCompilerSnapshot } from "./story-compiler.snapshot";

const context: ContinuityContext = {
  documents: [
    { id: "c1", title: "La llamada", order: 1, wordCount: 600, version: 1 },
    { id: "c2", title: "La puerta", order: 2, wordCount: 800, version: 1 },
    { id: "c3", title: "El regreso", order: 3, wordCount: 700, version: 1 },
  ],
  entities: [
    { id: "hero", name: "Mara", typeKey: "CHARACTER", enumeratedFields: [] },
    { id: "key", name: "Llave de tinta", typeKey: "OBJECT", enumeratedFields: [] },
  ],
  mentions: [
    { documentId: "c1", entityId: "hero", roles: ["POV"], excerpts: ["Mara despertó."] },
    { documentId: "c2", entityId: "hero", roles: ["MENTIONED"], excerpts: ["Mara abrió la puerta."] },
    { documentId: "c2", entityId: "key", roles: ["MENTIONED"] },
  ],
  events: [
    { id: "e1", title: "Despertar", sortValue: 1, documentId: "c1", roles: { hero: "ACTS" } },
  ],
  threads: [{ id: "thread-1", name: "La puerta", entityIds: ["hero", "key"] }],
};

describe("Story Compiler Phase 5 Change Intelligence", () => {
  it("finds explicit entity usages across manuscript, events, states and threads", () => {
    const usages = findStoryUsages(snapshot(context), {
      kind: "ENTITY",
      id: "hero",
      label: "Mara",
    });

    expect(usages.map((item) => item.kind)).toEqual(expect.arrayContaining([
      "MANUSCRIPT_MENTION",
      "EVENT_ROLE",
      "EVENT_PARTICIPATION",
      "TIMELINE_STATE",
      "THREAD_MEMBER",
    ]));
    expect(usages.filter((item) => item.documentId === "c2").length).toBeGreaterThan(0);
    expect(usages.every((item) => !item.detail.includes("Mara despertó"))).toBe(true);
  });

  it("propagates an entity change to linked and downstream documents with affected rules", () => {
    const report = analyzeStoryChangeImpact(snapshot(context), {
      kind: "ENTITY",
      id: "hero",
      label: "Mara",
    });

    expect(report.affectedDocumentIds).toEqual(["c1", "c2"]);
    expect(report.downstreamDocumentIds).toEqual(["c1", "c2", "c3"]);
    expect(report.propagation).toContainEqual(expect.objectContaining({
      id: "DOCUMENT:c3",
      level: "DOWNSTREAM",
    }));
    expect(report.affectedRuleIds).toContain("ALIAS_AMBIGUOUS_COLLISION_001");
    expect(report.fingerprint).toHaveLength(16);
  });

  it("compares build manifests without requiring historical manuscript text", () => {
    const firstSnapshot = snapshot(context);
    const first = compileStoryFoundation({
      projectId: "p1",
      context,
      snapshot: firstSnapshot,
      now: "2026-09-09T10:00:00.000Z",
    });
    const changedContext: ContinuityContext = {
      ...context,
      documents: context.documents.map((item) =>
        item.id === "c2" ? { ...item, version: 2, wordCount: 920 } : item,
      ),
      mentions: context.mentions.filter((item) => item.entityId !== "key"),
    };
    const second = compileStoryFoundation({
      projectId: "p1",
      context: changedContext,
      snapshot: snapshot(changedContext),
      previousManifest: first.manifest,
      previousFindings: first.findings,
      now: "2026-09-09T11:00:00.000Z",
    });
    const baseline: StoryCompilerRunRecord = {
      id: "run-1",
      projectId: "p1",
      createdAt: first.manifest.builtAt,
      manifest: first.manifest,
      summary: first.summary,
      metrics: first.metrics,
    };

    const comparison = compareStoryBuilds(second, baseline);

    expect(comparison?.baselineRunId).toBe("run-1");
    expect(comparison?.nodeChanges).toContainEqual(expect.objectContaining({
      key: "DOCUMENT:c2",
      change: "MODIFIED",
    }));
    expect(comparison?.nodeChanges).toContainEqual(expect.objectContaining({
      key: "MENTION:c2:key",
      change: "REMOVED",
    }));
    expect(JSON.stringify(comparison)).not.toContain("Mara despertó");
  });

  it("keeps impact analysis bounded and pure for a 500-chapter project", () => {
    const documents = Array.from({ length: 500 }, (_, index) => ({
      id: `large-${index}`,
      title: `Capítulo ${index + 1}`,
      order: index + 1,
      wordCount: 1_000,
      version: 1,
    }));
    const largeContext: ContinuityContext = {
      documents,
      entities: [{ id: "hero", name: "Mara", typeKey: "CHARACTER", enumeratedFields: [] }],
      mentions: documents.map((document) => ({ documentId: document.id, entityId: "hero" })),
      events: [],
      threads: [],
    };
    const largeSnapshot = snapshot(largeContext);
    const before = JSON.stringify(largeSnapshot);
    const startedAt = performance.now();

    const report = analyzeStoryChangeImpact(largeSnapshot, {
      kind: "ENTITY",
      id: "hero",
      label: "Mara",
    });

    expect(report.usages.length).toBeGreaterThanOrEqual(500);
    expect(report.affectedDocumentIds).toHaveLength(500);
    expect(performance.now() - startedAt).toBeLessThan(2_000);
    expect(JSON.stringify(largeSnapshot)).toBe(before);
  });
});

function snapshot(value: ContinuityContext): StoryCompilerSnapshot {
  return {
    continuity: value,
    timelineEvents: [
      {
        id: "e1",
        projectId: "p1",
        title: "Despertar",
        description: null,
        displayDate: null,
        sortValue: 1,
        durationValue: null,
        durationUnit: null,
        importance: "NORMAL",
        locationEntityId: null,
        documentId: "c1",
        metadata: {},
        createdAt: new Date(0),
        updatedAt: new Date(0),
      },
    ],
    timelineStates: [
      {
        id: "state-1",
        projectId: "p1",
        subjectEntityId: "hero",
        subjectName: "Mara",
        propertyKey: "LOCATION",
        valueEntityId: null,
        valueEntityName: "Archivo",
        valueData: null,
        startsAtEventId: "e1",
        endsAtEventId: null,
        notes: null,
        createdAt: new Date(0),
        updatedAt: new Date(0),
      },
    ],
    timelineParticipations: [
      {
        eventId: "e1",
        entityId: "hero",
        entityName: "Mara",
        entityType: "CHARACTER",
        role: "ACTS",
        metadata: {},
      },
    ],
    narrativeFindings: [],
    reviewedDocumentIds: [],
    coverage: {
      continuity: true,
      timeline: true,
      revision: true,
      knowledge: true,
      aliases: true,
      pov: true,
      canon: true,
      causal: true,
      plot: true,
      promises: true,
    },
    sourceWarning: null,
    plotThreads: [],
    plotBeats: [],
    canonContracts: [],
  };
}
