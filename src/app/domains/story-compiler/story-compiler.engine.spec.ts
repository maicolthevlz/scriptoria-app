import { describe, expect, it } from "vitest";

import { ContinuityContext } from "../continuity/continuity.models";
import { NarrativeReviewFinding } from "../revision/narrative-review.models";
import { ContinuityIssue, TimelineEvent } from "../timeline/timeline.models";
import { compileStoryFoundation } from "./story-compiler.engine";
import { StoryException } from "./story-compiler.models";
import { legacyStoryCompilerSnapshot } from "./story-compiler.snapshot";
import { StoryNarrativeUnit } from "./story-narrative-units";

const NOW = "2026-09-08T12:00:00.000Z";

const consistentStory: ContinuityContext = {
  documents: [
    { id: "c1", title: "Llegada", order: 1, wordCount: 500 },
    { id: "c2", title: "Decisión", order: 2, wordCount: 600 },
    { id: "c3", title: "Regreso", order: 3, wordCount: 700 },
  ],
  entities: [
    { id: "elena", name: "Elena", typeKey: "CHARACTER", enumeratedFields: [] },
  ],
  mentions: [
    { documentId: "c1", entityId: "elena" },
    { documentId: "c2", entityId: "elena" },
    { documentId: "c3", entityId: "elena" },
  ],
  events: [],
  threads: [],
};

const brokenStory: ContinuityContext = {
  documents: consistentStory.documents,
  entities: [
    {
      id: "elena",
      name: "Elena",
      typeKey: "CHARACTER",
      enumeratedFields: [
        {
          fieldKey: "eyes",
          label: "Ojos",
          value: "verdes",
          vocabulary: ["verdes", "azules"],
        },
      ],
    },
    { id: "key", name: "Llave negra", typeKey: "OBJECT", enumeratedFields: [] },
  ],
  mentions: [
    { documentId: "c1", entityId: "elena" },
    { documentId: "c1", entityId: "key" },
    { documentId: "c2", entityId: "elena" },
    {
      documentId: "c3",
      entityId: "elena",
      excerpts: ["Elena abrió los ojos azules."],
    },
  ],
  events: [
    {
      id: "death",
      title: "La caída de Elena",
      sortValue: 2,
      documentId: "c2",
      roles: { elena: "MUERE" },
    },
  ],
  threads: [],
};

describe("Scriptoria Story Compiler foundation", () => {
  it("compiles a consistent golden story with no structural conflict", () => {
    const build = compileStoryFoundation({
      projectId: "p1",
      context: consistentStory,
      now: NOW,
    });
    expect(build.summary.state).toBe("WARNING");
    expect(build.summary.coverage).toBe("PARTIAL");
    expect(build.findings).toEqual([]);
    expect(build.metrics.rulesExecuted).toBe(6);
    expect(
      build.sections.find((section) => section.category === "KNOWLEDGE")?.state,
    ).toBe("NOT_RUN");
    expect(
      build.sections.find((section) => section.category === "REFERENCE")?.state,
    ).toBe("PASS");
    expect(build.manifest.storyCompilerVersion).toBe("6.0.1");
    expect(build.manifest.executionMode).toBe("FULL");
  });

  it("reports exact, explained findings for a broken golden story", () => {
    const build = compileStoryFoundation({
      projectId: "p1",
      context: brokenStory,
      now: NOW,
    });
    expect(build.findings.map((finding) => finding.ruleId)).toEqual([
      "CANON_ENTITY_FIELD_CONTRADICTION_001",
      "CHARACTER_EXIT_APPEARANCE_001",
      "OBJECT_MENTIONED_ONCE_001",
    ]);
    expect(build.summary).toMatchObject({
      state: "FAIL",
      errors: 1,
      warnings: 1,
      risks: 1,
    });
    expect(build.findings.every((finding) => finding.evidence.length > 0)).toBe(
      true,
    );
    expect(
      build.findings.every((finding) => finding.sourceLocations.length > 0),
    ).toBe(true);
    expect(JSON.stringify(build.findings)).not.toContain(
      "Elena abrió los ojos azules",
    );
  });

  it("keeps fingerprints stable when snapshot arrays arrive in another order", () => {
    const first = compileStoryFoundation({
      projectId: "p1",
      context: brokenStory,
      now: NOW,
    });
    const permuted: ContinuityContext = {
      documents: [...brokenStory.documents].reverse(),
      entities: [...brokenStory.entities].reverse(),
      mentions: [...brokenStory.mentions].reverse(),
      events: [...brokenStory.events].reverse(),
      threads: [...brokenStory.threads].reverse(),
    };
    const second = compileStoryFoundation({
      projectId: "p1",
      context: permuted,
      now: NOW,
    });
    expect(second.manifest.snapshotFingerprint).toBe(
      first.manifest.snapshotFingerprint,
    );
    expect(
      second.findings.map((finding) => finding.fingerprint).sort(),
    ).toEqual(first.findings.map((finding) => finding.fingerprint).sort());
  });

  it("produces NEW, UNCHANGED and RESOLVED regression states", () => {
    const first = compileStoryFoundation({
      projectId: "p1",
      context: brokenStory,
      now: NOW,
    });
    const same = compileStoryFoundation({
      projectId: "p1",
      context: brokenStory,
      previousFindings: first.findings,
      previousManifest: first.manifest,
      dirtyNodes: [{ kind: "DOCUMENT", id: "c3", projectId: "p1" }],
      now: "2026-09-08T12:05:00Z",
    });
    expect(same.newFindings).toHaveLength(0);
    expect(same.unchangedFindings).toHaveLength(3);
    expect(same.manifest.requestedMode).toBe("INCREMENTAL");

    const repaired = compileStoryFoundation({
      projectId: "p1",
      context: consistentStory,
      previousFindings: same.findings,
      previousManifest: same.manifest,
      dirtyNodes: [{ kind: "DOCUMENT", id: "c3", projectId: "p1" }],
      now: "2026-09-08T12:10:00Z",
    });
    expect(repaired.findings).toHaveLength(0);
    expect(repaired.resolvedFindings).toHaveLength(3);
    expect(
      repaired.resolvedFindings.every(
        (finding) => finding.regression === "RESOLVED",
      ),
    ).toBe(true);
  });

  it("suppresses a semantic exception without deleting the finding", () => {
    const initial = compileStoryFoundation({
      projectId: "p1",
      context: brokenStory,
      now: NOW,
    });
    const appearance = initial.findings.find(
      (finding) => finding.ruleId === "CHARACTER_EXIT_APPEARANCE_001",
    )!;
    const exception: StoryException = {
      id: "exception-ghost",
      projectId: "p1",
      scope: "ENTITY",
      intent: "MARK_INTENTIONAL",
      ruleId: appearance.ruleId,
      fingerprint: null,
      entityId: "elena",
      condition: null,
      validFrom: { chapterId: "c3", chapterOrder: 3, narrativeSortValue: null },
      validUntil: null,
      activeFrom: null,
      activeUntil: null,
      reason: "Elena aparece como fantasma.",
      enabled: true,
      createdAt: NOW,
      updatedAt: NOW,
    };
    const build = compileStoryFoundation({
      projectId: "p1",
      context: brokenStory,
      exceptions: [exception],
      now: NOW,
    });
    const suppressed = build.findings.find(
      (finding) => finding.fingerprint === appearance.fingerprint,
    )!;
    expect(suppressed.status).toBe("SUPPRESSED");
    expect(suppressed.metadata["exceptionReason"]).toBe(
      "Elena aparece como fantasma.",
    );
    expect(build.summary.warnings).toBe(0);
    expect(build.summary.suppressed).toBe(1);
  });

  it("adapts timeline and narrative findings without making remote analysis a dependency", () => {
    const timelineIssue: ContinuityIssue = {
      id: "DOUBLE_LOCATION:ana:a:b",
      kind: "DOUBLE_LOCATION",
      title: "Ana: ubicaciones simultáneas",
      description: "Dos ubicaciones incompatibles están activas.",
      eventId: "e1",
      entityId: "ana",
      severity: "ERROR",
    };
    const review = reviewFinding();
    const build = compileStoryFoundation({
      projectId: "p1",
      context: consistentStory,
      timelineIssues: [timelineIssue],
      narrativeFindings: [review],
      now: NOW,
    });
    expect(build.findings.map((finding) => finding.ruleId)).toContain(
      "TIMELINE_CHARACTER_LOCATION_001",
    );
    expect(build.findings.map((finding) => finding.ruleId)).toContain(
      "REVISION_EXTERNAL_ASSISTED_001",
    );
    expect(build.manifest.ruleVersions["REVISION_EXTERNAL_ASSISTED_001"]).toBe(
      "1.0.0",
    );
  });

  it("uses explicit canonical PRESENT links from a cross-format panel in continuity", () => {
    const context: ContinuityContext = {
      documents: [
        { id: "c1", title: "La despedida", order: 1, wordCount: 300 },
        { id: "c2", title: "La señal", order: 2, wordCount: 300 },
      ],
      entities: [{ id: "elena", name: "Elena", typeKey: "CHARACTER", enumeratedFields: [] }],
      mentions: [{ documentId: "c1", entityId: "elena", roles: ["PRESENT"] }],
      events: [{ id: "death", title: "La caída", sortValue: 1, documentId: "c1", roles: { elena: "MUERE" } }],
      threads: [],
    };
    const sceneEvent = {
      id: "event-panel", projectId: "p1", title: "Encuentro", description: null,
      displayDate: "2", sortValue: 2, durationValue: null, durationUnit: null,
      importance: "NORMAL", locationEntityId: null, documentId: "panel-2",
      metadata: { narrativeMode: "CANONICAL" }, createdAt: new Date(NOW), updatedAt: new Date(NOW),
    } as TimelineEvent;
    const unit = (
      sourceDocumentId: string,
      kind: StoryNarrativeUnit["kind"],
      parentDocumentId: string | null,
      participants: StoryNarrativeUnit["participants"] = [],
      temporalReferences: StoryNarrativeUnit["temporalReferences"] = [],
    ): StoryNarrativeUnit => ({
      id: `document:${sourceDocumentId}`, projectId: "p1", sourceDocumentId,
      sourceUnitId: null, documentType: kind, kind, parentDocumentId,
      presentationOrder: [1], temporalReferences, participants, declaredVoice: null,
      content: [], sourceVersion: 1, sourceUpdatedAt: null, sourceLocations: [],
    });
    const snapshot = {
      ...legacyStoryCompilerSnapshot(context),
      timelineEvents: [sceneEvent],
      narrativeUnits: [
        unit("c2", "CHAPTER", null),
        unit("page-2", "PAGE", "c2"),
        unit("panel-2", "PANEL", "page-2", [
          { entityId: "elena", roles: ["PRESENT"], provenance: "DOCUMENT_ENTITY_LINK" },
        ], [{ eventId: "event-panel", displayDate: "2", sortValue: 2, narrativeMode: "CANONICAL" }]),
      ],
      coverage: { ...legacyStoryCompilerSnapshot(context).coverage, narrativeUnits: true },
    };

    const build = compileStoryFoundation({ projectId: "p1", context, snapshot, now: NOW });

    expect(build.findings.some(finding => finding.ruleId === "CHARACTER_EXIT_APPEARANCE_001")).toBe(true);
  });

  it("keeps continuity findings available but marks coverage partial when cross-format sources are unavailable", () => {
    const snapshot = {
      ...legacyStoryCompilerSnapshot(consistentStory),
      coverage: { ...legacyStoryCompilerSnapshot(consistentStory).coverage, narrativeUnits: false },
    };
    const build = compileStoryFoundation({ projectId: "p1", context: consistentStory, snapshot, now: NOW });
    expect(build.summary.coverage).toBe("PARTIAL");
  });
});

function reviewFinding(): NarrativeReviewFinding {
  return {
    id: "review-1",
    projectId: "p1",
    documentId: "c1",
    documentVersion: 3,
    createdBy: "u1",
    findingKey: "remote-1",
    source: "PYTHON",
    findingType: "CLARITY",
    severity: "LOW",
    title: "Sugerencia externa",
    explanation: "Revisa este pasaje.",
    fragment: "Texto privado",
    suggestion: "",
    beforeText: "",
    afterText: "",
    selection: { from: 4, to: 17, quotedText: "Texto privado" },
    analysis: {},
    status: "OPEN",
    createdAt: new Date(NOW),
    updatedAt: new Date(NOW),
    resolvedAt: null,
  };
}
