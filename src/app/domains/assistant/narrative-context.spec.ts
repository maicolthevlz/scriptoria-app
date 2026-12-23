import { describe, expect, it } from 'vitest';

import { applyContextBudget } from './narrative-context-budget';
import { buildNarrativeContext } from './narrative-context.models';
import { profileForAction, selectProfileContext } from './narrative-context-profiles';
import { parseWritingAssistantResponse } from './writing-assistant.contract';
import { normalizeAssistantMemory } from './assistant-memory.models';
import { stableHash } from '../story-compiler/story-fingerprint';
import type { StoryCompilerExecution } from '../story-compiler/story-compiler.service';

function context() {
  return buildNarrativeContext({
    profile: 'CONTINUATION', projectId: 'p', projectTitle: 'P', documentId: 'd', documentTitle: 'D', locale: 'es-CO',
    documentText: 'x'.repeat(40_000), selectedText: null,
  });
}

describe('Narrative context runtime contracts', () => {
  it('maps actions to focused profiles', () => {
    expect(profileForAction('REVIEW')).toBe('REVISION');
    expect(profileForAction('NAMES')).toBe('NAMING');
    expect(profileForAction('CONTINUE')).toBe('CONTINUATION');
  });

  it('does not route scene dialogue or improvement through unrestricted ideation', () => {
    expect(profileForAction('DIALOGUE')).toBe('CONTINUATION');
    expect(profileForAction('IMPROVE')).toBe('REVISION');
  });

  it.each(['IDEATION', 'NAMING'] as const)('keeps future chapters unavailable in %s as well', profile => {
    const original = context();
    const selected = selectProfileContext({ ...original, profile,
      document: { ...original.document, order: 4 },
      story: { ...original.story, chapters: [{ id: 'future', title: 'SECRETO FUTURO', order: 10, sourceVersion: 1, sourceUpdatedAt: null }] },
    });
    expect(JSON.stringify(selected.story)).not.toContain('SECRETO FUTURO');
  });

  it('keeps the active excerpt bounded and deterministic', () => {
    const first = context();
    const second = context();
    expect(first.focus.excerpt.length).toBe(12_000);
    expect(first.fingerprint).toBe(second.fingerprint);
  });

  it('keeps document and narrative revisions separate and fingerprints the current prose', () => {
    const first = buildNarrativeContext({
      profile: 'CONTINUATION', projectId: 'p', projectTitle: 'P', documentId: 'd', documentTitle: 'D', locale: 'es-CO',
      documentText: 'Versión uno', selectedText: 'uno', selectionRange: { from: 0, to: 4 }, documentVersion: 2,
    });
    const changed = buildNarrativeContext({
      profile: 'CONTINUATION', projectId: 'p', projectTitle: 'P', documentId: 'd', documentTitle: 'D', locale: 'es-CO',
      documentText: 'Versión dos', selectedText: 'dos', selectionRange: { from: 8, to: 11 }, documentVersion: 2,
    });
    expect(first.document.sourceVersion).toBe(changed.document.sourceVersion);
    expect(first.document.sourceFingerprint).not.toBe(changed.document.sourceFingerprint);
    expect(first.freshness.sourceFingerprint).not.toBe(changed.freshness.sourceFingerprint);
    expect(changed.focus.selectionRange).toEqual({ from: 8, to: 11 });
  });

  it('drops non-required context by profile without deleting P0 prose', () => {
    const selected = selectProfileContext({ ...context(), profile: 'NAMING' });
    expect(selected.focus.excerpt).toBeTruthy();
    expect(selected.story.timeline).toEqual([]);
    expect(selected.story.entities).toEqual([]);
  });

  it('applies a hard serialized budget', () => {
    const bounded = applyContextBudget(context(), { maxChars: 5_000, maxEntities: 60, maxTimeline: 60, maxFindings: 20 });
    expect(JSON.stringify(bounded).length).toBeLessThanOrEqual(5_000);
    expect(bounded.fingerprint).not.toBe(context().fingerprint);
  });

  it('never trims an explicit P0 selection to satisfy an impossible caller budget', () => {
    const original = buildNarrativeContext({
      profile: 'CONTINUATION', projectId: 'p', projectTitle: 'P', documentId: 'd', documentTitle: 'D', locale: 'es-CO',
      documentText: 'contexto', selectedText: 's'.repeat(4_000),
    });
    const bounded = applyContextBudget(original, { maxChars: 2_000, maxEntities: 0, maxTimeline: 0, maxFindings: 0 });
    expect(bounded.focus.selectedText).toBe(original.focus.selectedText);
    expect(JSON.stringify(bounded).length).toBeGreaterThan(2_000);
  });

  it('rejects malformed assistant responses and accepts valid ones', () => {
    expect(parseWritingAssistantResponse({ requestId: 'r', action: 'CONTINUE' }, 'CONTINUE')).toBeNull();
    expect(parseWritingAssistantResponse({ requestId: 'r', action: 'CONTINUE', title: 'T', content: 'C', notes: [], model: 'gemini', remainingRequests: 2 }, 'CONTINUE')?.content).toBe('C');
  });

  it('uses the World State checkpoint of the edited chapter instead of the latest project state', () => {
    const event = (id: string, documentId: string, sortValue: number) => ({
      id, projectId: 'p', title: id, description: null, displayDate: null, sortValue,
      durationValue: null, durationUnit: null, importance: 'NORMAL' as const,
      locationEntityId: null, documentId, metadata: {}, createdAt: new Date(`2026-01-${String(sortValue).padStart(2, '0')}T00:00:00Z`), updatedAt: new Date(),
    });
    const execution = {
      snapshot: {
        continuity: {
          documents: [{ id: 'c4', title: 'C4', order: 4, wordCount: 10 }, { id: 'c30', title: 'C30', order: 30, wordCount: 10 }],
          entities: [
            { id: 'carlos', name: 'Carlos', typeKey: 'CHARACTER', aliases: [], enumeratedFields: [] },
            { id: 'future-person', name: 'La Heredera', typeKey: 'CHARACTER', aliases: [], enumeratedFields: [] },
          ],
          mentions: [{ documentId: 'c4', entityId: 'carlos' }, { documentId: 'c30', entityId: 'future-person' }], events: [], threads: [],
        },
        timelineEvents: [event('event-c4', 'c4', 4), event('event-c30', 'c30', 30)],
        timelineStates: [
          { id: 'state-medellin', projectId: 'p', subjectEntityId: 'carlos', subjectName: 'Carlos', propertyKey: 'LOCATION' as const, valueEntityId: 'medellin', valueEntityName: 'Medellín', valueData: null, startsAtEventId: 'event-c4', endsAtEventId: 'event-c30', notes: null, createdAt: new Date(), updatedAt: new Date() },
          { id: 'state-bogota', projectId: 'p', subjectEntityId: 'carlos', subjectName: 'Carlos', propertyKey: 'LOCATION' as const, valueEntityId: 'bogota', valueEntityName: 'Bogotá', valueData: null, startsAtEventId: 'event-c30', endsAtEventId: null, notes: null, createdAt: new Date(), updatedAt: new Date() },
        ],
        timelineParticipations: [], narrativeFindings: [], reviewedDocumentIds: [],
        coverage: { continuity: true, timeline: true, revision: true }, sourceWarning: null,
        plotThreads: [], plotBeats: [], canonContracts: [{
          id: 'future-rule', projectId: 'p', contractKey: 'future-rule', version: 1, title: 'Regla futura', description: 'No antes del capítulo treinta.',
          condition: {}, constraint: {}, severity: 'ERROR' as const, scope: {}, activeFromEventId: 'event-c30', activeUntilEventId: null,
          exceptions: [], enabled: true, supersedesId: null, createdAt: new Date(), updatedAt: new Date(),
        }],
      },
      build: { findings: [] }, snapshotSource: 'LIVE',
    } as unknown as StoryCompilerExecution;
    const result = buildNarrativeContext({
      profile: 'CONTINUATION', projectId: 'p', projectTitle: 'P', documentId: 'c4', documentTitle: 'C4', locale: 'es-CO',
      documentText: '@Carlos mira por la ventana.', selectedText: null, execution,
    });
    expect(result.narrative.currentEventId).toBe('event-c4');
    expect(result.story.worldState).toHaveLength(1);
    expect(result.story.worldState[0]?.states.map(state => state.id)).toEqual(['state-medellin']);
    expect(result.story.timeline[0]?.id).toBe('event-c4');
    const continuation = selectProfileContext(result);
    expect(continuation.story.timeline.map(item => item.id)).toEqual(['event-c4']);
    expect(continuation.story.canon).toEqual([]);
    expect(continuation.story.entities.map(entity => entity.id)).toEqual(['carlos']);
  });

  it('does not guess a story point when the active document has multiple unlinked events', () => {
    const event = (id: string) => ({ id, projectId: 'p', title: id, description: null, displayDate: null, sortValue: null,
      durationValue: null, durationUnit: null, importance: 'NORMAL' as const, locationEntityId: null, documentId: 'd', metadata: {}, createdAt: new Date(), updatedAt: new Date() });
    const execution = { snapshot: { continuity: { documents: [], entities: [], mentions: [], events: [], threads: [] }, timelineEvents: [event('scene-a'), event('scene-b')],
      timelineStates: [], timelineParticipations: [], narrativeFindings: [], reviewedDocumentIds: [], coverage: { continuity: true, timeline: true, revision: true },
      sourceWarning: null, plotThreads: [], plotBeats: [], canonContracts: [] }, build: { findings: [] }, snapshotSource: 'LIVE' } as unknown as StoryCompilerExecution;
    const unknown = buildNarrativeContext({ profile: 'CONTINUATION', projectId: 'p', projectTitle: 'P', documentId: 'd', documentTitle: 'D', locale: 'es-CO', documentText: 'Texto', selectedText: null, execution });
    const linked = buildNarrativeContext({ profile: 'CONTINUATION', projectId: 'p', projectTitle: 'P', documentId: 'd', documentTitle: 'D', locale: 'es-CO', documentText: 'Texto', selectedText: null, linkedEventId: 'scene-a', execution });
    expect(unknown.narrative.currentEventId).toBeNull();
    expect(linked.narrative.currentEventId).toBe('scene-a');
  });

  it('passes only the active cross-format source unit and its direct page panels to Musa', () => {
    const unit = (id: string, kind: string, sourceDocumentId: string, parentDocumentId: string | null, text: string) => ({
      id, projectId: 'p', sourceDocumentId, sourceUnitId: null, documentType: kind, kind,
      parentDocumentId, presentationOrder: [1], temporalReferences: [], participants: [], declaredVoice: null,
      content: text ? [{ field: 'dialogue', text, provenance: 'metadata.manga.dialogue' }] : [],
      sourceVersion: 1, sourceUpdatedAt: null, sourceLocations: [],
    });
    const execution = {
      snapshot: {
        continuity: { documents: [], entities: [], mentions: [], events: [], threads: [] },
        timelineStates: [], timelineParticipations: [], narrativeFindings: [], reviewedDocumentIds: [],
        narrativeUnits: [
          unit('document:page', 'PAGE', 'page', null, ''),
          unit('document:panel-1', 'PANEL', 'panel-1', 'page', 'Diálogo del panel'),
          unit('document:other-page', 'PAGE', 'other-page', null, 'No incluir'),
          { ...unit('document:panel-later', 'PANEL', 'panel-later', 'page', 'Todavía no revelarlo'), temporalReferences: [{ eventId: 'later', displayDate: null, sortValue: 9, narrativeMode: 'CANONICAL' }] },
        ],
        timelineEvents: [
          { id: 'now', projectId: 'p', title: 'Ahora', description: null, displayDate: null, sortValue: 2, durationValue: null, durationUnit: null, importance: 'NORMAL' as const, locationEntityId: null, documentId: 'page', metadata: {}, createdAt: new Date(), updatedAt: new Date() },
          { id: 'later', projectId: 'p', title: 'Después', description: null, displayDate: null, sortValue: 9, durationValue: null, durationUnit: null, importance: 'NORMAL' as const, locationEntityId: null, documentId: 'panel-later', metadata: {}, createdAt: new Date(), updatedAt: new Date() },
        ],
        narrativeUnitCoverage: { available: true, complete: true, totalDocuments: 4, projectedDocuments: 4, projectedUnits: 4, truncated: false, limitations: [] },
        coverage: { continuity: true, timeline: true, revision: true, narrativeUnits: true }, sourceWarning: null,
      },
      build: { findings: [] }, snapshotSource: 'LIVE',
    } as unknown as StoryCompilerExecution;
    const result = buildNarrativeContext({
      profile: 'CONTINUATION', projectId: 'p', projectTitle: 'P', documentId: 'page', documentTitle: 'Página',
      locale: 'es-CO', documentText: '', selectedText: null, linkedEventId: 'now', execution,
    });
    expect(result.story.sourceUnits.map(item => item.sourceDocumentId)).toEqual(['page', 'panel-1']);
    expect(selectProfileContext(result).story.sourceUnits).toHaveLength(2);
    expect(result.unknowns.join(' ')).toContain('Se omitieron unidades asociadas a eventos posteriores');
  });

  it('includes explicit child scenes for an active act without importing unrelated units', () => {
    const unit = (id: string, kind: string, sourceDocumentId: string, parentDocumentId: string | null, text: string) => ({
      id, projectId: 'p', sourceDocumentId, sourceUnitId: null, documentType: kind, kind,
      parentDocumentId, presentationOrder: [1], temporalReferences: [], participants: [], declaredVoice: null,
      content: text ? [{ field: 'detail', text, provenance: 'metadata.specializedEditor.sequenceItems' }] : [],
      sourceVersion: 1, sourceUpdatedAt: null, sourceLocations: [],
    });
    const execution = {
      snapshot: {
        continuity: { documents: [], entities: [], mentions: [], events: [], threads: [] },
        timelineEvents: [], timelineStates: [], timelineParticipations: [], narrativeFindings: [], reviewedDocumentIds: [],
        narrativeUnits: [
          unit('document:act', 'ACT', 'act', null, ''),
          unit('document:scene-1', 'SCENE', 'scene-1', 'act', 'Parlamento enlazado'),
          unit('document:scene-other', 'SCENE', 'scene-other', 'other-act', 'No incluir'),
        ],
        narrativeUnitCoverage: { available: true, complete: true, totalDocuments: 3, projectedDocuments: 3, projectedUnits: 3, truncated: false, limitations: [] },
        coverage: { continuity: true, timeline: true, revision: true, narrativeUnits: true }, sourceWarning: null,
      },
      build: { findings: [] }, snapshotSource: 'LIVE',
    } as unknown as StoryCompilerExecution;
    const result = buildNarrativeContext({
      profile: 'CONTINUATION', projectId: 'p', projectTitle: 'P', documentId: 'act', documentTitle: 'Acto I',
      locale: 'es-CO', documentText: '', selectedText: null, execution,
    });
    expect(result.story.sourceUnits.map(item => item.sourceDocumentId)).toEqual(['act', 'scene-1']);
    expect(result.story.sourceUnits[1]?.content[0]?.text).toBe('Parlamento enlazado');
  });

  it('keeps a writer-accepted chapter memory hidden before its linked reveal and identifies provenance after it', () => {
    const event = (id: string, documentId: string, sortValue: number) => ({
      id, projectId: 'p', title: id, description: null, displayDate: null, sortValue,
      durationValue: null, durationUnit: null, importance: 'NORMAL' as const, locationEntityId: null,
      documentId, metadata: {}, createdAt: new Date(), updatedAt: new Date(),
    });
    const execution = {
      snapshot: {
        continuity: {
          documents: [
            { id: 'c3', title: 'Cap 3', order: 3, wordCount: 10, version: 1, updatedAt: '2026-09-19T10:00:00.000Z' },
            { id: 'c8', title: 'Cap 8', order: 8, wordCount: 10, version: 2, updatedAt: '2026-09-20T10:00:00.000Z' },
          ],
          entities: [], mentions: [], events: [], threads: [],
        },
        timelineEvents: [event('event-3', 'c3', 3), event('reveal-8', 'c8', 8)],
        timelineStates: [], timelineParticipations: [], narrativeFindings: [], reviewedDocumentIds: [],
        coverage: { continuity: true, timeline: true, revision: true, narrativeUnits: true },
        narrativeUnits: [], narrativeUnitCoverage: { available: true, complete: true, totalDocuments: 2, projectedDocuments: 2, projectedUnits: 2, truncated: false, limitations: [] },
        sourceWarning: null, plotThreads: [], plotBeats: [], canonContracts: [],
      },
      build: { findings: [] }, snapshotSource: 'LIVE',
    } as unknown as StoryCompilerExecution;
    const structuredData = {
      acceptedByWriter: true, sourceFingerprint: stableHash('Elena descubre.'), sourceVersion: 2,
      sourceUpdatedAt: '2026-09-20T10:00:00.000Z', sourceEventId: 'reveal-8',
    };
    const normalized = normalizeAssistantMemory({
      projectId: 'p', kind: 'CHAPTER_SUMMARY', memoryKey: 'chapter:c8', summary: 'Elena descubre el secreto.',
      structuredData, sourceDocumentId: 'c8', confidence: 1,
    });
    const memory = { id: 'memory-c8', ...normalized, status: 'ACTIVE' as const, createdAt: '', updatedAt: '' };
    const before = buildNarrativeContext({
      profile: 'CONTINUATION', projectId: 'p', projectTitle: 'P', documentId: 'c3', documentTitle: 'Cap 3',
      locale: 'es-CO', documentText: 'Elena entra.', selectedText: null, linkedEventId: 'event-3', execution, memories: [memory],
    });
    const after = buildNarrativeContext({
      profile: 'CONTINUATION', projectId: 'p', projectTitle: 'P', documentId: 'c8', documentTitle: 'Cap 8',
      locale: 'es-CO', documentText: 'Elena descubre.', selectedText: null, linkedEventId: 'reveal-8', execution, memories: [memory],
    });
    expect(selectProfileContext(before).story.memories).toEqual([]);
    expect(selectProfileContext(after).story.memories[0]?.provenance).toMatchObject({
      authority: 'WRITER_ACCEPTED', sourceStatus: 'CURRENT', temporalScope: 'CURRENT_EVENT', sourceEventId: 'reveal-8',
    });
  });

  it('compares document pins by reading order, not against a later story-time index', () => {
    const documents = Array.from({ length: 10 }, (_, index) => ({
      id: `chapter-${index + 1}`, title: `Chapter ${index + 1}`, order: index + 1,
      wordCount: 10, version: 1, updatedAt: '2026-09-20T10:00:00.000Z',
    }));
    const events = documents.map((document, index) => ({
      id: `event-${index + 1}`, projectId: 'p', title: document.title, description: null, displayDate: null,
      sortValue: index === 2 ? 1000 : index + 1, durationValue: null, durationUnit: null,
      importance: 'NORMAL' as const, locationEntityId: null, documentId: document.id, metadata: {},
      createdAt: new Date(), updatedAt: new Date(),
    }));
    const execution = {
      snapshot: {
        continuity: { documents, entities: [], mentions: [], events: [], threads: [] },
        timelineEvents: events, timelineStates: [], timelineParticipations: [], narrativeFindings: [], reviewedDocumentIds: [],
        coverage: { continuity: true, timeline: true, revision: true, narrativeUnits: true },
        narrativeUnits: [], narrativeUnitCoverage: { available: true, complete: true, totalDocuments: 10, projectedDocuments: 10, projectedUnits: 10, truncated: false, limitations: [] },
        sourceWarning: null, plotThreads: [], plotBeats: [], canonContracts: [],
      },
      build: { findings: [] }, snapshotSource: 'LIVE',
    } as unknown as StoryCompilerExecution;
    const result = buildNarrativeContext({
      profile: 'CONTINUATION', projectId: 'p', projectTitle: 'P', documentId: 'chapter-3', documentTitle: 'Chapter 3',
      locale: 'es-CO', documentText: '', selectedText: null, linkedEventId: 'event-3', execution,
      contextualPins: [{ id: 'pin-later-chapter', scope: 'SCENE', ownerId: 'chapter-3',
        ref: { kind: 'DOCUMENT', id: 'chapter-8', label: 'Chapter 8', route: null }, note: '', pinnedAt: '' }],
    });
    expect(result.editorContext.omittedFuturePins).toBe(1);
    expect(result.editorContext.pins).toEqual([]);
  });

  it('includes scene memory and pins as author context, but labels offline references partial/unavailable', () => {
    const result = buildNarrativeContext({
      profile: 'CONTINUATION', projectId: 'p', projectTitle: 'P', documentId: 'scene-1', documentTitle: 'Escena 1',
      locale: 'es-CO', documentText: 'Texto local', selectedText: null,
      sceneMemory: {
        document: { kind: 'DOCUMENT', id: 'scene-1', label: 'Escena 1', route: null },
        povEntity: null, place: null, characters: [], objective: 'Encontrar la carta.', previousScene: null,
        previousSceneSummary: '', notes: ['No conoce todavía la identidad.'], openRevisionMarks: 0, lastEditedAt: null,
      },
      contextualPins: [
        { id: 'pin-1', scope: 'SCENE', ownerId: 'scene-1', ref: { kind: 'ENTITY', id: 'secret', label: 'Identidad secreta', route: null }, note: 'Todavía no revelarla.', pinnedAt: '' },
        { id: 'pin-2', scope: 'SCENE', ownerId: 'scene-1', ref: { kind: 'ENTITY', id: 'secret', label: 'Identidad secreta', route: null }, note: 'Carlos no lo sabe.', pinnedAt: '' },
      ],
    });
    expect(result.editorContext.sceneMemory?.provenance).toBe('WRITER_AUTHORED_SCENE_MEMORY');
    expect(result.editorContext.pins[0]).toMatchObject({ provenance: 'WRITER_PIN', sourceStatus: 'UNAVAILABLE' });
    expect(result.editorContext.pins).toHaveLength(1);
    expect(result.editorContext.pins[0]?.note).toContain('Carlos no lo sabe.');
    expect(result.editorContext.coverage).toBe('PARTIAL');
    expect(result.provenance).toContain('CONTEXTUAL_PINS_WRITER_SELECTED');
  });
});
