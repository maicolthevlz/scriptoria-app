import { describe, expect, it } from "vitest";

import { normalizeStoryCompilerSnapshot } from "./story-compiler.snapshot";

describe("Story Compiler unified snapshot boundary", () => {
  it("normalizes added timeline and review arrays defensively", () => {
    const snapshot = normalizeStoryCompilerSnapshot({
      continuity: {
        documents: [
          { id: "c1", title: "Uno", order: 1, wordCount: 10, version: 4 },
        ],
        entities: [
          {
            id: "hero",
            name: "Lina",
            aliases: ["La Vigía", "La Vigía"],
            typeKey: "CHARACTER",
            enumeratedFields: [],
          },
        ],
        mentions: [],
        events: [],
        threads: [],
      },
      timelineEvents: [
        {
          id: "e1",
          projectId: "p1",
          title: "Sueño",
          sortValue: 2,
          importance: "NORMAL",
          metadata: { narrativeMode: "DREAM" },
          createdAt: "2026-09-09T00:00:00Z",
          updatedAt: "2026-09-09T00:00:00Z",
        },
      ],
      timelineStates: [],
      timelineParticipations: [],
      narrativeFindings: [],
      reviewedDocumentIds: ["c1", "c1"],
      projectDna: { pov: "THIRD_LIMITED", povEntityId: "hero" },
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
    });
    expect(snapshot.continuity.documents[0]?.version).toBe(4);
    expect(snapshot.timelineEvents[0]?.metadata["narrativeMode"]).toBe("DREAM");
    expect(snapshot.reviewedDocumentIds).toEqual(["c1"]);
    expect(snapshot.continuity.entities[0]?.aliases).toEqual(["La Vigía"]);
    expect(snapshot.coverage).toEqual({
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
    });
    expect(snapshot.projectDna?.pov).toBe("THIRD_LIMITED");
  });

  it("drops malformed rows instead of manufacturing compiler nodes", () => {
    const snapshot = normalizeStoryCompilerSnapshot({
      continuity: {},
      timelineEvents: [{ title: "sin id" }],
    });
    expect(snapshot.continuity.documents).toEqual([]);
    expect(snapshot.timelineEvents).toEqual([]);
    expect(snapshot.coverage.timeline).toBe(false);
  });

  it("decodes Phase 4 sources and applies safe defaults to rolling rows", () => {
    const snapshot = normalizeStoryCompilerSnapshot({
      continuity: {},
      plotThreads: [
        {
          id: "thread-1",
          projectId: "p1",
          title: "Misterio",
          threadType: "MYSTERY",
          status: "PAUSED",
          position: 1,
          metadata: { dormantGapDocuments: 5 },
        },
      ],
      plotBeats: [
        {
          id: "beat-1",
          projectId: "p1",
          storyThreadId: "thread-1",
          beatType: "PROMISE",
          description: "La llave regresará",
          metadata: { promise: { status: "OPEN" } },
        },
      ],
      canonContracts: [
        {
          id: "canon-1",
          projectId: "p1",
          contractKey: "magic-cost",
          version: 2,
          title: "Toda magia cuesta",
          condition: {},
          constraint: {},
          severity: "ERROR",
          scope: {},
          exceptions: ["oracle", "oracle"],
          enabled: true,
        },
      ],
      coverage: { canon: true, causal: true, plot: true, promises: true },
    });
    expect(snapshot.plotThreads?.[0]).toMatchObject({
      status: "PAUSED",
      threadType: "MYSTERY",
    });
    expect(snapshot.plotBeats?.[0]).toMatchObject({
      beatType: "PROMISE",
      causalRelation: "CAUSES",
    });
    expect(snapshot.canonContracts?.[0]).toMatchObject({
      contractKey: "magic-cost",
      version: 2,
      severity: "ERROR",
      exceptions: ["oracle"],
    });
  });
});
