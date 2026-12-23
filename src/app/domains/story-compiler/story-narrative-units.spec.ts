import { describe, expect, it } from 'vitest';
import type { ContinuityContext } from '../continuity/continuity.models';
import { normalizeStoryCompilerSnapshot } from './story-compiler.snapshot';
import { fingerprintStorySnapshot } from './story-incremental';
import { adaptStoryNarrativeSources, addCanonicalNarrativePresence, type StoryNarrativeUnit } from './story-narrative-units';

const entities = new Set(['hero', 'inn', 'other-project-character']);

function document(overrides: Record<string, unknown> = {}) {
  return {
    projectId: 'project-a', status: 'DRAFT', version: 1, updatedAt: '2026-09-24T12:00:00Z',
    position: 1, metadata: {}, participants: [],
    id: 'doc-a', documentType: 'CHAPTER', title: 'Chapter', parentId: null,
    ...overrides,
  };
}

function event(id: string, documentId: string, sortValue: number, mode = 'CANONICAL') {
  return {
    id, projectId: 'project-a', title: id, documentId, displayDate: String(sortValue), sortValue,
    durationValue: null, durationUnit: null, importance: 'NORMAL', locationEntityId: null,
    metadata: { narrativeMode: mode }, createdAt: new Date(0), updatedAt: new Date(0),
  } as const;
}

function adapt(documents: readonly Record<string, unknown>[], events: readonly ReturnType<typeof event>[] = [], projectId = 'project-a') {
  return adaptStoryNarrativeSources({
    projectId,
    documents: documents.map(row => ({ ...row, projectId: row['projectId'] ?? projectId })),
    totalDocuments: documents.length,
  }, projectId, events, entities);
}

describe('cross-format narrative source adapter', () => {
  it('keeps chapter and scene as separate source units while linking the same explicit event semantics', () => {
    const result = adapt([
      document({ id: 'chapter-1', documentType: 'CHAPTER' }),
      document({ id: 'scene-1', documentType: 'SCENE', parentId: 'chapter-1', position: 2 }),
    ], [event('event-1', 'chapter-1', 8), event('event-2', 'scene-1', 8)]);
    expect(result.units.map(unit => unit.kind)).toEqual(['CHAPTER', 'SCENE']);
    expect(result.units.map(unit => unit.temporalReferences[0]?.sortValue)).toEqual([8, 8]);
    expect(result.units[1]?.presentationOrder).toEqual([1, 2]);
  });

  it('projects declared screenplay/theatre context and preserves author roles without parsing script text', () => {
    const result = adapt([document({
      id: 'script-scene', documentType: 'SCENE',
      metadata: { specializedEditor: {
        pov: 'Elena', act: 'Acto II', location: 'Observatorio', moment: 'Después del eclipse',
        dateContext: 'Noche del día 4', arbitraryPrivateNote: 'No proyectar',
      } },
      participants: [{ entityId: 'hero', roles: ['POV', 'PRESENT'] }],
    })]);
    const scene = result.units[0]!;
    expect(scene.declaredVoice).toBe('Elena');
    expect(scene.content.map(part => part.field)).toEqual(['act', 'location', 'moment', 'dateContext']);
    expect(scene.participants[0]?.roles).toEqual(['POV', 'PRESENT']);
    expect(JSON.stringify(scene)).not.toContain('No proyectar');
  });

  it('projects manga page/panel metadata and linked cast without asserting physical presence', () => {
    const result = adapt([
      document({ id: 'page-1', documentType: 'PAGE', metadata: { manga: { layout: 'GRID', pacing: 'SLOW' } } }),
      document({
        id: 'panel-1', documentType: 'PANEL', parentId: 'page-1', position: 1,
        metadata: { manga: { dialogue: 'Nos vamos.', characterIds: ['hero', 'foreign'], placeId: 'inn' } },
      }),
    ]);
    const panel = result.units.find(unit => unit.sourceDocumentId === 'panel-1');
    expect(panel?.content).toContainEqual(expect.objectContaining({ field: 'dialogue', text: 'Nos vamos.' }));
    expect(panel?.participants).toEqual([
      { entityId: 'hero', roles: ['CAST_LINK'], provenance: 'MANGA_CAST_LINK' },
      { entityId: 'inn', roles: ['PLACE_LINK'], provenance: 'MANGA_CAST_LINK' },
    ]);
    expect(result.coverage.limitations.join(' ')).toContain('no presencia física');
  });

  it('marks explicit presence without a canonical event or chapter anchor as partial', () => {
    const result = adapt([document({
      id: 'panel-unanchored', documentType: 'PANEL',
      participants: [{ entityId: 'hero', roles: ['PRESENT'] }],
    })]);
    expect(result.units[0]?.participants[0]?.roles).toEqual(['PRESENT']);
    expect(result.coverage.complete).toBe(false);
    expect(result.coverage.limitations.join(' ')).toContain('PRESENT no tienen un evento canónico');
  });

  it('contributes only author-linked PRESENT under a canonical event, never cast or POV', () => {
    const context: ContinuityContext = {
      documents: [{ id: 'chapter-1', title: 'Capítulo', order: 1, wordCount: 100 }],
      entities: [{ id: 'hero', name: 'Hero', typeKey: 'CHARACTER', enumeratedFields: [] }],
      mentions: [], events: [], threads: [],
    };
    const source = (provenance: StoryNarrativeUnit['participants'][number]['provenance'], role: string) => ({
      id: `document:${role}`, projectId: 'project-a', sourceDocumentId: 'chapter-1', sourceUnitId: null,
      documentType: 'CHAPTER', kind: 'CHAPTER' as const, parentDocumentId: null, presentationOrder: [1],
      temporalReferences: [{ eventId: 'event-1', displayDate: '1', sortValue: 1, narrativeMode: 'CANONICAL' }],
      participants: [{ entityId: 'hero', roles: [role], provenance }], declaredVoice: null, content: [],
      sourceVersion: 1, sourceUpdatedAt: null, sourceLocations: [],
    } satisfies StoryNarrativeUnit);
    const canonical = [event('event-1', 'chapter-1', 1)];
    const castOnly = addCanonicalNarrativePresence(context, [source('MANGA_CAST_LINK', 'CAST_LINK')], canonical, 'project-a');
    const povOnly = addCanonicalNarrativePresence(context, [source('DOCUMENT_ENTITY_LINK', 'POV')], canonical, 'project-a');
    const flashback = addCanonicalNarrativePresence(context, [source('DOCUMENT_ENTITY_LINK', 'PRESENT')], [event('event-1', 'chapter-1', 1, 'FLASHBACK')], 'project-a');
    const explicit = addCanonicalNarrativePresence(context, [source('DOCUMENT_ENTITY_LINK', 'PRESENT')], canonical, 'project-a');
    expect(castOnly.mentions).toEqual([]);
    expect(povOnly.mentions).toEqual([]);
    expect(flashback.mentions).toEqual([]);
    expect(explicit.mentions).toEqual([{ documentId: 'chapter-1', entityId: 'hero', roles: ['PRESENT'] }]);
  });

  it('preserves webtoon source IDs across reorder while changing only presentation ordering', () => {
    const sequence = (items: readonly unknown[]) => document({
      id: 'webtoon-1', documentType: 'SEQUENCE',
      metadata: { specializedEditor: { sequenceItems: items } },
    });
    const items = [
      { id: 'panel-a', kind: 'PANEL', title: 'A', detail: 'Inicio' },
      { id: 'panel-b', kind: 'PANEL', title: 'B', detail: 'Después' },
    ];
    const before = adapt([sequence(items)]).units;
    const after = adapt([sequence([...items].reverse())]).units;
    expect(before.map(unit => unit.id).sort()).toEqual(after.map(unit => unit.id).sort());
    const beforePanelA = before.find(unit => unit.sourceUnitId === 'panel-a');
    const afterPanelA = after.find(unit => unit.sourceUnitId === 'panel-a');
    expect(beforePanelA?.presentationOrder).not.toEqual(afterPanelA?.presentationOrder);
  });

  it('excludes podcast production/audio cues instead of inventing story events', () => {
    const result = adapt([document({
      id: 'podcast-1', documentType: 'SEQUENCE',
      metadata: { specializedEditor: { sequenceItems: [
        { id: 'sfx-1', kind: 'SFX', title: 'Puerta', detail: 'Golpe seco' },
        { id: 'music-1', kind: 'MUSIC', title: 'Suspenso', detail: 'Sube' },
      ] } },
    })]);
    expect(result.units.map(unit => unit.sourceUnitId)).toEqual([null]);
    expect(result.units.flatMap(unit => unit.content)).toEqual([]);
    expect(result.coverage.complete).toBe(false);
    expect(result.coverage.limitations.join(' ')).toContain('no se infieren eventos');
  });

  it('keeps flashback reading order separate from explicit world chronology', () => {
    const result = adapt([
      document({ id: 'chapter-2', position: 2, metadata: { narrativeMode: 'FLASHBACK' } }),
    ], [event('flashback-event', 'chapter-2', 1, 'FLASHBACK')]);
    expect(result.units[0]?.presentationOrder).toEqual([2]);
    expect(result.units[0]?.temporalReferences[0]?.sortValue).toBe(1);
  });

  it('omits trashed documents and updates hash-only fingerprints when a source unit changes', () => {
    const source = document({ id: 'scene-1', documentType: 'SCENE', metadata: { specializedEditor: { sequenceItems: [
      { id: 'beat-1', kind: 'PANEL', title: 'Beat', detail: 'Antes' },
    ] } } });
    const before = adapt([source, document({ id: 'deleted', status: 'TRASHED' })]);
    const after = adapt([{ ...source, version: 2, metadata: { specializedEditor: { sequenceItems: [
      { id: 'beat-1', kind: 'PANEL', title: 'Beat', detail: 'Después' },
    ] } } }]);
    const beforeSnapshot = normalizeStoryCompilerSnapshot({ continuity: {}, narrativeUnits: before.units });
    const afterSnapshot = normalizeStoryCompilerSnapshot({ continuity: {}, narrativeUnits: after.units });
    const fingerprint = (nodes: ReturnType<typeof fingerprintStorySnapshot>) => nodes.find(node => node.id === 'narrative-unit:structure:scene-1:beat-1')?.fingerprint;
    expect(before.units.some(unit => unit.sourceDocumentId === 'deleted')).toBe(false);
    expect(fingerprint(fingerprintStorySnapshot(beforeSnapshot))).not.toBe(fingerprint(fingerprintStorySnapshot(afterSnapshot)));
  });

  it('reports empty, unsupported, oversized, and foreign-project snapshots as partial', () => {
    expect(adapt([]).coverage.complete).toBe(false);
    expect(adapt([document({ id: 'notes', documentType: 'NOTE' })]).coverage.complete).toBe(false);
    const longField = adapt([document({ id: 'panel-long', documentType: 'PANEL', metadata: { manga: { dialogue: 'x'.repeat(2_001) } } })]);
    expect(longField.units[0]?.content).toEqual([]);
    expect(longField.coverage.complete).toBe(false);
    expect(adapt([document({ projectId: 'project-b' })]).units).toEqual([]);
  });

  it('reconstructs identical stable source identities after reload and isolates projects', () => {
    const stored = [document({ id: 'scene-a', documentType: 'SCENE' })];
    const first = adapt(stored);
    const reloaded = adapt(JSON.parse(JSON.stringify(stored)) as Record<string, unknown>[]);
    const otherProject = adapt(stored, [], 'project-b');
    expect(reloaded.units).toEqual(first.units);
    expect(otherProject.units).toEqual([]);
  });
});
