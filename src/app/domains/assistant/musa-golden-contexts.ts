import type { NarrativeContext } from './narrative-context.models';

/** Stable synthetic fixture. It contains no user manuscript and represents
 * the exact context La Musa must receive when rewriting an earlier scene. */
export const GOLDEN_AI_CONTEXT_001: NarrativeContext = {
  version: '1.1',
  profile: 'CONTINUATION',
  project: { id: 'golden-project', title: 'El Archivo Nocturno' },
  document: { id: 'chapter-4', title: 'Capítulo 4', locale: 'es-CO', sourceFingerprint: 'golden-source', sourceVersion: 4, sourceUpdatedAt: null, order: 4 },
  focus: { selectedText: null, excerpt: 'Elena sostuvo la puerta mientras Carlos ocultaba la llave.', selectionRange: null },
  freshness: { sourceFingerprint: 'golden-revision', compilerVersion: '1.0.0', compilerSnapshotFingerprint: 'golden-snapshot' },
  narrative: {
    currentEventId: 'event-c4', narrativeMode: 'FLASHBACK', narrativeDate: null, sortValue: 4, storyOrder: 4,
    locationEntityId: 'north-library', presentEntityIds: ['elena', 'carlos'], pov: 'THIRD_LIMITED',
    povEntityId: 'elena', tense: 'PAST', genre: 'Misterio', tone: ['contenido'], styleNotes: [],
  },
  editorContext: {
    temporalAnchor: 'LINKED_EVENT', sceneMemory: null, pins: [], omittedFuturePins: 0,
    memorySources: { modified: 0, deleted: 0, unavailable: 0, later: 0, unverified: 0 }, coverage: 'COMPLETE',
  },
  story: {
    entities: [
      { id: 'elena', name: 'Elena', type: 'PERSON', aliases: ['E'], firstMentionOrder: 1, mentionedInCurrentExcerpt: true },
      { id: 'carlos', name: 'Carlos', type: 'PERSON', aliases: [], firstMentionOrder: 1, mentionedInCurrentExcerpt: true },
      { id: 'black-key', name: 'Llave Negra', type: 'OBJECT', aliases: ['la llave'], firstMentionOrder: 2, mentionedInCurrentExcerpt: true },
      { id: 'north-library', name: 'Biblioteca norte', type: 'LOCATION', aliases: [], firstMentionOrder: 1, mentionedInCurrentExcerpt: false },
    ],
    chapters: [{ id: 'chapter-4', title: 'Capítulo 4', order: 4, sourceVersion: 4, sourceUpdatedAt: null }],
    timeline: [{ id: 'event-c4', title: 'Carlos toma la llave', documentId: 'chapter-4', sortValue: 4, storyOrder: 4, mode: 'FLASHBACK' }],
    worldState: [{
      eventId: 'event-c4', order: 4,
      activeStateIds: {
        carlos: { location: ['north-library'], inventory: ['black-key'] },
        'black-key': { owner: ['carlos'], state: ['intact'] },
      },
      states: [],
    }],
    knowledge: {
      facts: [{ id: 'carlos-stole-key', label: 'Carlos robó la Llave Negra', kind: 'SECRET', truthStatus: 'TRUE' }],
      assertions: [
        { characterId: 'elena', factId: 'carlos-stole-key', status: 'DOES_NOT_KNOW', sourceEventId: null },
        { characterId: 'carlos', factId: 'carlos-stole-key', status: 'KNOWS', sourceEventId: 'event-c4' },
      ],
      aliases: [{ entityId: 'elena', canonicalName: 'Elena', aliases: ['E'] }],
    },
    canon: [{ id: 'portal-night', title: 'Portales nocturnos', description: 'Los portales solo abren de noche.', severity: 'ERROR', contractKey: 'portal-night', version: 1, activeFromEventId: null, activeUntilEventId: null, activeFromOrder: null, activeUntilOrder: null, enabled: true }],
    plotThreads: [{ id: 'missing-key', title: 'La llave desaparecida', status: 'ACTIVE', type: 'MYSTERY' }],
    findings: [{
      id: 'owner-warning', category: 'OBJECT', severity: 'WARNING', title: 'Custodia no confirmada',
      message: 'Elena no figura como propietaria de la llave.', chapterId: 'chapter-4', entities: ['elena', 'black-key'],
    }],
    memories: [{
      id: 'style', kind: 'STYLE_PREFERENCE', key: 'prose', summary: 'Evitar prosa demasiado florida.',
      data: {}, confidence: 1,
      provenance: {
        authority: 'UNVERIFIED', sourceStatus: 'UNKNOWN', sourceDocumentId: null, sourceEventId: null,
        sourceFingerprint: null, sourceVersion: null, sourceUpdatedAt: null, storyOrder: null, temporalScope: 'UNKNOWN',
      },
    }],
    relationships: [],
    intelligence: { causalEdges: [], setups: [], promises: [] },
    sourceUnits: [],
    sourceUnitCoverage: null,
  },
  unknowns: ['La hora exacta de la escena no está confirmada.'],
  provenance: ['EDITOR_EXCERPT', 'STORY_COMPILER_SNAPSHOT'],
  fingerprint: 'golden-ai-context-001',
};
