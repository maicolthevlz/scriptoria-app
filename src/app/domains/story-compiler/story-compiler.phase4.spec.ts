import { describe, expect, it } from "vitest";

import { ContinuityContext } from "../continuity/continuity.models";
import {
  StoryBeat,
  StoryBeatType,
  StoryThread,
  StoryThreadStatus,
} from "../plot/plot.models";
import { TimelineEvent } from "../timeline/timeline.models";
import { compileStoryFoundation } from "./story-compiler.engine";
import { StoryCompilerSnapshot } from "./story-compiler.snapshot";
import { StoryCanonContract } from "./story-intelligence.models";
import { STORY_INTELLIGENCE_RULE_IDS } from "./story-intelligence";

const NOW = "2026-09-09T12:00:00.000Z";
const documents = Array.from({ length: 10 }, (_, index) => ({
  id: `c${index + 1}`,
  title: `Capítulo ${index + 1}`,
  order: index + 1,
  wordCount: 500,
}));
const context: ContinuityContext = {
  documents,
  entities: [],
  mentions: [],
  events: [],
  threads: [],
};
const timelineEvents = [
  event("e1", 1, "c1"),
  event("e2", 2, "c2"),
  event("e3", 3, "c3"),
];

describe("Story Compiler Phase 4 Story Intelligence", () => {
  it("applies the canon version active at the event and preserves structured evidence", () => {
    const v1 = contract("gravity", 1, { from: "e1", until: "e2" });
    const v2 = contract("gravity", 2, {
      from: "e3",
      supersedesId: v1.id,
      severity: "ERROR",
    });
    const snapshot = makeSnapshot({
      contracts: [v1, v2],
      events: [
        ...timelineEvents.slice(0, 2),
        event("e3", 3, "c3", {
          canonObservations: [
            {
              contractKey: "gravity",
              expectedVersion: 2,
              outcome: "VIOLATED",
              reason: "El salto ocurre sin la condición registrada.",
              entityIds: ["hero"],
            },
          ],
        }),
      ],
    });
    const build = compile(snapshot);
    const finding = build.findings.find(
      (item) => item.ruleId === "CANON_CONTRACT_VIOLATION_001",
    );
    expect(finding).toMatchObject({
      severity: "ERROR",
      chapterId: "c3",
      entities: ["hero"],
    });
    expect(finding?.metadata).toMatchObject({
      contractKey: "gravity",
      contractVersion: 2,
    });
    expect(finding?.evidence[0]?.excerptHash).toBeNull();
  });

  it("reports stale canon versions but honors explicit and scoped exceptions", () => {
    const current = contract("magic-cost", 2, { exceptions: ["oracle"] });
    const snapshot = makeSnapshot({
      contracts: [current],
      events: [
        event("e1", 1, "c1", {
          canonObservations: [
            {
              contractKey: "magic-cost",
              expectedVersion: 1,
              outcome: "SATISFIED",
              reason: "",
              entityIds: [],
            },
          ],
        }),
        event("e2", 2, "c2", {
          canonObservations: [
            {
              contractKey: "magic-cost",
              expectedVersion: 2,
              outcome: "VIOLATED",
              reason: "Excepción del oráculo",
              entityIds: ["oracle"],
            },
          ],
        }),
        event("e3", 3, "c3", {
          canonObservations: [
            {
              contractKey: "magic-cost",
              expectedVersion: 2,
              outcome: "EXEMPT",
              reason: "Sueño no canónico",
              entityIds: [],
            },
          ],
        }),
      ],
    });
    const ids = compile(snapshot).findings.map((item) => item.ruleId);
    expect(ids).toContain("CANON_STALE_VERSION_REFERENCE_001");
    expect(ids).not.toContain("CANON_CONTRACT_VIOLATION_001");
  });

  it("detects broken, reversed and cyclic causal links", () => {
    const plotThreads = [thread("main", "PLANNED")];
    const plotBeats = [
      beat("late-cause", "main", "CAUSE", "c3"),
      beat("early-effect", "main", "EFFECT", "c1", {
        causedByBeatId: "late-cause",
      }),
      beat("broken", "main", "EFFECT", "c2", { causedByBeatId: "missing" }),
      beat("cycle-a", "main", "CAUSE", "c1", {
        causedByBeatId: "cycle-b",
        position: 4,
      }),
      beat("cycle-b", "main", "EFFECT", "c2", {
        causedByBeatId: "cycle-a",
        position: 5,
      }),
    ];
    const ids = compile(makeSnapshot({ plotThreads, plotBeats })).findings.map(
      (item) => item.ruleId,
    );
    expect(ids).toEqual(
      expect.arrayContaining([
        "CAUSAL_BROKEN_CHAIN_001",
        "CAUSAL_ORDER_CONFLICT_001",
        "CAUSAL_CYCLE_001",
      ]),
    );
  });

  it("does not invent a causal problem for a forward, explicit chain", () => {
    const snapshot = makeSnapshot({
      plotThreads: [thread("main", "PLANNED")],
      plotBeats: [
        beat("cause", "main", "CAUSE", "c1"),
        beat("effect", "main", "EFFECT", "c2", { causedByBeatId: "cause" }),
      ],
    });
    expect(
      compile(snapshot).findings.some((item) =>
        item.ruleId.startsWith("CAUSAL_"),
      ),
    ).toBe(false);
  });

  it("uses diegetic chronology for a cause narrated later as a flashback", () => {
    const snapshot = makeSnapshot({
      events: [
        event("effect-event", 2, "c1"),
        event("cause-event", 1, "c3", { narrativeMode: "FLASHBACK" }),
      ],
      plotThreads: [thread("main", "PLANNED")],
      plotBeats: [
        beat("cause", "main", "CAUSE", "c3", { timelineEventId: "cause-event" }),
        beat("effect", "main", "EFFECT", "c1", {
          causedByBeatId: "cause",
          timelineEventId: "effect-event",
        }),
      ],
    });

    expect(compile(snapshot).findings.some(
      finding => finding.ruleId === "CAUSAL_ORDER_CONFLICT_001",
    )).toBe(false);
  });

  it("tracks open setups, broken payoff references and unprepared payoffs", () => {
    const snapshot = makeSnapshot({
      plotThreads: [thread("main", "PLANNED")],
      plotBeats: [
        beat("open", "main", "SETUP", "c1", {
          metadata: { setupStatus: "OPEN", maxGapDocuments: 3 },
        }),
        beat("planned", "main", "SEED", "c1", {
          metadata: { setupStatus: "PLANNED", maxGapDocuments: 1 },
        }),
        beat("broken", "main", "CLUE", "c2", {
          metadata: { setupStatus: "RESOLVED", payoffBeatId: "gone" },
        }),
        beat("orphan-payoff", "main", "RESOLUTION", "c10"),
      ],
    });
    const ids = compile(snapshot).findings.map((item) => item.ruleId);
    expect(ids).toEqual(
      expect.arrayContaining([
        "SETUP_OPEN_TOO_LONG_001",
        "SETUP_PAYOFF_REFERENCE_BROKEN_001",
        "PAYOFF_WITHOUT_SETUP_001",
      ]),
    );
  });

  it("accepts a setup with an explicit linked payoff", () => {
    const snapshot = makeSnapshot({
      plotThreads: [thread("main", "RESOLVED")],
      plotBeats: [
        beat("setup", "main", "SETUP", "c1", {
          metadata: { setupStatus: "RESOLVED", payoffBeatId: "payoff" },
        }),
        beat("payoff", "main", "FULFILLMENT", "c3", {
          causedByBeatId: "setup",
        }),
      ],
    });
    const ids = compile(snapshot).findings.map((item) => item.ruleId);
    expect(
      ids.some(
        (id) => id.startsWith("SETUP_") || id === "PAYOFF_WITHOUT_SETUP_001",
      ),
    ).toBe(false);
    expect(ids).not.toContain("PLOT_RESOLVED_WITHOUT_CLOSURE_001");
  });

  it("reports empty active threads and resolved threads without closure", () => {
    const snapshot = makeSnapshot({
      plotThreads: [thread("empty", "ACTIVE"), thread("closed", "RESOLVED")],
      plotBeats: [beat("turn", "closed", "TURN", "c2")],
    });
    const ids = compile(snapshot).findings.map((item) => item.ruleId);
    expect(ids).toEqual(
      expect.arrayContaining([
        "PLOT_ACTIVE_WITHOUT_BEATS_001",
        "PLOT_RESOLVED_WITHOUT_CLOSURE_001",
      ]),
    );
  });

  it("reports overdue promises and invalid fulfillment order", () => {
    const snapshot = makeSnapshot({
      plotThreads: [thread("promise-thread", "PLANNED")],
      plotBeats: [
        beat("fulfilled-first", "promise-thread", "FULFILLMENT", "c1"),
        beat("promise", "promise-thread", "PROMISE", "c3", {
          metadata: {
            promise: {
              status: "OPEN",
              deadlineEventId: "e2",
              fulfilledByBeatId: "fulfilled-first",
            },
          },
        }),
        beat("overdue", "promise-thread", "PROMISE", "c1", {
          metadata: { promise: { status: "OPEN", deadlineEventId: "e2" } },
        }),
      ],
    });
    const ids = compile(snapshot).findings.map((item) => item.ruleId);
    expect(ids).toContain("NARRATIVE_PROMISE_ORDER_001");
    expect(ids).toContain("NARRATIVE_PROMISE_OVERDUE_001");
  });

  it("keeps Phase 4 rules unavailable without authoritative snapshot coverage", () => {
    const snapshot = makeSnapshot({
      phase4Coverage: false,
      contracts: [contract("gravity", 1)],
      plotThreads: [thread("empty", "ACTIVE")],
      events: [
        event("e1", 1, "c1", {
          canonObservations: [
            { contractKey: "gravity", expectedVersion: 1, outcome: "VIOLATED" },
          ],
        }),
      ],
    });
    const build = compile(snapshot);
    const phase4Rules = new Set(Object.values(STORY_INTELLIGENCE_RULE_IDS));
    expect(
      build.manifest.executedRuleIds.some((id) => phase4Rules.has(id)),
    ).toBe(false);
  });

  it("invalidates beat-dependent rules without re-running canon contracts", () => {
    const firstSnapshot = makeSnapshot({
      plotThreads: [thread("main", "PLANNED")],
      plotBeats: [beat("cause", "main", "CAUSE", "c1")],
    });
    const first = compileStoryFoundation({
      projectId: "p1",
      context,
      snapshot: firstSnapshot,
      now: NOW,
    });
    const changed = makeSnapshot({
      plotThreads: [thread("main", "PLANNED")],
      plotBeats: [beat("cause", "main", "CAUSE", "c2")],
    });
    const second = compileStoryFoundation({
      projectId: "p1",
      context,
      snapshot: changed,
      previousManifest: first.manifest,
      previousFindings: first.findings,
      now: "2026-09-09T12:01:00.000Z",
    });
    expect(second.plan.dirtyNodes.map((node) => node.kind)).toContain(
      "STORY_BEAT",
    );
    expect(second.manifest.executionMode).toBe("INCREMENTAL");
    expect(second.manifest.executedRuleIds).toContain(
      "CAUSAL_BROKEN_CHAIN_001",
    );
    expect(second.manifest.executedRuleIds).not.toContain(
      "CANON_CONTRACT_VIOLATION_001",
    );
  });
});

function compile(snapshot: StoryCompilerSnapshot) {
  return compileStoryFoundation({
    projectId: "p1",
    context,
    snapshot,
    now: NOW,
  });
}

function makeSnapshot(
  input: {
    events?: TimelineEvent[];
    contracts?: StoryCanonContract[];
    plotThreads?: StoryThread[];
    plotBeats?: StoryBeat[];
    phase4Coverage?: boolean;
  } = {},
): StoryCompilerSnapshot {
  const covered = input.phase4Coverage !== false;
  return {
    continuity: context,
    timelineEvents: input.events ?? timelineEvents,
    timelineStates: [],
    timelineParticipations: [],
    narrativeFindings: [],
    reviewedDocumentIds: [],
    coverage: {
      continuity: true,
      timeline: true,
      revision: false,
      knowledge: true,
      aliases: true,
      pov: true,
      canon: covered,
      causal: covered,
      plot: covered,
      promises: covered,
    },
    sourceWarning: null,
    plotThreads: input.plotThreads ?? [],
    plotBeats: input.plotBeats ?? [],
    canonContracts: input.contracts ?? [],
  };
}

function event(
  id: string,
  sortValue: number,
  documentId: string,
  metadata: Record<string, unknown> = {},
): TimelineEvent {
  return {
    id,
    projectId: "p1",
    title: id,
    description: null,
    displayDate: null,
    sortValue,
    durationValue: null,
    durationUnit: null,
    importance: "NORMAL",
    locationEntityId: null,
    documentId,
    metadata,
    createdAt: new Date(sortValue),
    updatedAt: new Date(sortValue),
  };
}

function thread(id: string, status: StoryThreadStatus): StoryThread {
  return {
    id,
    projectId: "p1",
    title: `Hilo ${id}`,
    threadType: "MAIN_PLOT",
    description: null,
    status,
    colorToken: null,
    position: 0,
    metadata: {},
    createdAt: new Date(0),
    updatedAt: new Date(0),
  };
}

function beat(
  id: string,
  storyThreadId: string,
  beatType: StoryBeatType,
  documentId: string,
  input: {
    causedByBeatId?: string;
    timelineEventId?: string;
    position?: number;
    metadata?: Record<string, unknown>;
  } = {},
): StoryBeat {
  return {
    id,
    projectId: "p1",
    storyThreadId,
    documentId,
    timelineEventId: input.timelineEventId ?? null,
    causedByBeatId: input.causedByBeatId ?? null,
    causalRelation: "CAUSES",
    beatType,
    description: `Beat ${id}`,
    position: input.position ?? 0,
    metadata: input.metadata ?? {},
    createdAt: new Date(0),
    updatedAt: new Date(0),
  };
}

function contract(
  contractKey: string,
  version: number,
  input: {
    from?: string;
    until?: string;
    supersedesId?: string;
    exceptions?: string[];
    severity?: StoryCanonContract["severity"];
  } = {},
): StoryCanonContract {
  return {
    id: `${contractKey}-v${version}`,
    projectId: "p1",
    contractKey,
    version,
    title: `Contrato ${contractKey}`,
    description: "Restricción verificable",
    condition: { when: "explicit" },
    constraint: { must: "hold" },
    severity: input.severity ?? "WARNING",
    scope: {},
    activeFromEventId: input.from ?? null,
    activeUntilEventId: input.until ?? null,
    exceptions: input.exceptions ?? [],
    enabled: true,
    supersedesId: input.supersedesId ?? null,
    createdAt: new Date(0),
    updatedAt: new Date(0),
  };
}
