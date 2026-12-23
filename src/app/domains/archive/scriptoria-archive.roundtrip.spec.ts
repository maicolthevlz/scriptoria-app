import { describe, expect, it } from 'vitest';

import { ProjectExportBundle } from '../export/project-export.models';
import { normalizeProjectDna } from '../project-context/project-context.models';
import { Project } from '../../shared/models';
import { parseCanonicalProject } from './scriptoria-archive.parser';
import { readArchiveEnvelope } from './scriptoria-archive.models';
import { buildArchive, toCanonicalProject } from './scriptoria-archive.serializer';

/**
 * The round-trip contract from the C3 brief:
 *
 *   project → export → import → semantic equivalence
 *
 * "Semantic" is the operative word. UUIDs, positions and storage paths are
 * deliberately *not* preserved — that is the whole point of the canonical
 * model. What must survive is the work: the text, the names, the structure
 * and every cross-reference between them.
 */

const project = {
  id: 'uuid-project',
  userId: 'uuid-user',
  title: 'La Corona de Ceniza',
  description: 'Una novela sobre el precio del poder.',
  projectType: 'BOOK',
  writingLocale: 'es-CO',
  primaryGenre: 'Fantasía oscura',
  secondaryGenres: ['Política', 'Tragedia'],
  customGenre: null,
  templateMode: 'RECOMMENDED_TEMPLATE',
  templateId: 'BOOK_DEFAULT',
  coverConfig: null,
  coverMediaId: 'uuid-media',
  representativeMediaId: null,
  coverUrl: 'https://example.test/signed-cover',
  representativeImageUrl: null,
  primaryColor: '#7c5cff',
  icon: 'book-open',
  tagline: 'El trono recuerda.',
  status: 'ACTIVE',
  progress: 42,
  isFavorite: true,
  lastOpenedAt: null,
  createdAt: new Date('2026-01-01'),
  updatedAt: new Date('2026-08-01'),
} as unknown as Project;

function bundle(overrides: Partial<ProjectExportBundle> = {}): ProjectExportBundle {
  return {
    format: 'scriptoria-project',
    version: 3,
    exportedAt: '2026-08-09T00:00:00.000Z',
    project,
    modules: [],
    definitions: {
      entityTypes: [],
      fields: [
        {
          id: 'f1', entity_type_id: 'type-character', section_key: 'core', field_key: 'origen',
          label: 'Origen', description: null, field_type: 'TEXT', placeholder: null,
          is_required: false, is_system: false, is_visible: true, position: 0,
          options: null, validation: {}, created_at: '', updated_at: '',
        },
      ],
    },
    entities: [
      {
        id: 'uuid-elena', entity_type_id: 'type-character', type_key: 'CHARACTER',
        name: 'Elena', slug: null, subtitle: 'Heredera', summary: 'Quiere el archivo real.',
        status: 'ACTIVE', cover_media_id: 'uuid-portrait',
        data: { origen: 'Arthen', retrato: { mediaId: 'uuid-portrait' } },
        is_favorite: true, is_archived: false, sort_order: 0,
        created_at: '', updated_at: '',
      },
      {
        id: 'uuid-marcus', entity_type_id: 'type-character', type_key: 'CHARACTER',
        name: 'Marcus', slug: null, subtitle: 'Guardia', summary: '', status: 'ACTIVE',
        cover_media_id: null, data: {}, is_favorite: false, is_archived: false,
        sort_order: 1, created_at: '', updated_at: '',
      },
    ],
    documents: [
      {
        id: 'uuid-act', parent_id: null, document_type: 'ACT', title: 'Primera parte',
        summary: null, content_json: {}, plain_text: null, status: 'DRAFT',
        writing_status: 'DRAFT', position: 0, word_count: 0,
        estimated_reading_minutes: 0, metadata: {}, version: 1,
        created_at: '', updated_at: '',
      },
      {
        id: 'uuid-ch1', parent_id: 'uuid-act', document_type: 'CHAPTER',
        title: 'La llave', summary: 'Elena encuentra la llave.', content_json: {},
        plain_text: 'El pasillo olía a ceniza fría.', status: 'DRAFT',
        writing_status: 'COMPLETE', position: 0, word_count: 6,
        estimated_reading_minutes: 1, metadata: {}, version: 3,
        created_at: '', updated_at: '',
      },
    ],
    documentVersions: [],
    writing: { sessions: [], revisionMarks: [] },
    media: { binaryFilesIncluded: false, restoreNote: '', assets: [] },
    ideas: [
      {
        id: 'uuid-idea', title: 'Traición', content: 'Marcus todavía no lo sabe.',
        idea_type: 'NOTE', status: 'OPEN', media_asset_id: null,
        converted_entity_id: null, converted_document_id: null,
        converted_event_id: null, created_at: '', updated_at: '',
      },
    ],
    timeline: {
      events: [
        {
          id: 'uuid-event', title: 'La coronación', description: 'Todo cambia.',
          display_date: 'Año 312, luna alta', sort_value: 1, duration_value: null,
          duration_unit: null, importance: 'HIGH', location_entity_id: 'uuid-elena',
          document_id: 'uuid-ch1', metadata: {}, created_at: '', updated_at: '',
        },
      ],
      participations: [{ timeline_event_id: 'uuid-event', entity_id: 'uuid-marcus' }],
      continuityStates: [],
    },
    plot: {
      threads: [
        {
          id: 'uuid-thread', title: 'La conspiración', thread_type: 'MAIN',
          description: 'Quién quiere el trono.', status: 'ACTIVE', color_token: null,
          position: 0, metadata: {}, created_at: '', updated_at: '',
        },
      ],
      beats: [
        {
          id: 'uuid-beat', story_thread_id: 'uuid-thread', document_id: 'uuid-ch1',
          timeline_event_id: null, caused_by_beat_id: null, beat_type: 'SETUP',
          description: 'Se planta la duda.', position: 0, created_at: '', updated_at: '',
        },
      ],
      entityLinks: [],
    },
    relations: {
      entities: [
        {
          id: 'uuid-rel', source_entity_id: 'uuid-elena', target_entity_id: 'uuid-marcus',
          relation_type: 'ALLY', source_label: 'Confía en', target_label: 'Protege a',
          description: 'Por ahora.', status: null, strength: null, metadata: {},
          created_at: '', updated_at: '',
        },
      ],
      documents: [],
    },
    ...overrides,
  } as ProjectExportBundle;
}

/** export → serialise → JSON → read envelope → parse. The real pipeline. */
function roundTrip(source: ProjectExportBundle, dna = normalizeProjectDna({ pov: 'THIRD_LIMITED' })) {
  const archive = buildArchive({ bundle: source, dna, appVersion: '0.1.0' });
  const serialized = JSON.stringify(archive);

  const envelope = readArchiveEnvelope(serialized);
  expect(envelope.ok).toBe(true);
  if (!envelope.ok) throw new Error('envelope rejected');

  return { archive, ...parseCanonicalProject(envelope.body) };
}

describe('.scriptoria round trip', () => {
  it('keeps actual event_id participants, their roles/metadata and unknown flashback time',()=>{
    const source=bundle(),event=source.timeline.events[0],entity=source.entities[0];
    const metadata={sceneType:'FLASHBACK',recorded:{keep:'終'}};
    const result=roundTrip({...source,timeline:{...source.timeline,
      events:[{...event,sort_value:null,duration_value:2,duration_unit:'DAYS',metadata}],
      participations:[{event_id:event.id,entity_id:entity.id,role:'REVEALS_SECRET',metadata:{readerOnly:true}}],
    }}).project;
    expect(result.timeline[0]).toMatchObject({sortValue:null,durationValue:2,durationUnit:'DAYS',metadata});
    const key=result.encyclopedia.find(e=>e.name===entity.name)!.key;
    expect(result.timeline[0].participantKeys).toEqual([key]);
    expect(result.timeline[0].participations).toEqual([{entityKey:key,role:'REVEALS_SECRET',metadata:{readerOnly:true}}]);
  });
  it('preserves the work through export and import', () => {
    const { project: restored, dropped } = roundTrip(bundle());

    expect(restored.identity.title).toBe('La Corona de Ceniza');
    expect(restored.identity.primaryGenre).toBe('Fantasía oscura');
    expect(restored.identity.secondaryGenres).toEqual(['Política', 'Tragedia']);
    expect(restored.manuscript).toHaveLength(2);
    expect(restored.encyclopedia).toHaveLength(2);
    expect(restored.relationships).toHaveLength(1);
    expect(restored.timeline).toHaveLength(1);
    expect(restored.plot).toHaveLength(1);
    expect(restored.notes).toHaveLength(1);
    expect(dropped.documents + dropped.entities + dropped.relationships).toBe(0);
  });

  it('keeps the manuscript text verbatim — the irreplaceable part', () => {
    const { project: restored } = roundTrip(bundle());
    const chapter = restored.manuscript.find(item => item.title === 'La llave');

    expect(chapter?.text).toBe('El pasillo olía a ceniza fría.');
    expect(chapter?.synopsis).toBe('Elena encuentra la llave.');
    expect(chapter?.writingStatus).toBe('COMPLETE');
  });

  it('preserves the manuscript hierarchy through positional keys', () => {
    const { project: restored } = roundTrip(bundle());
    const act = restored.manuscript.find(item => item.title === 'Primera parte');
    const chapter = restored.manuscript.find(item => item.title === 'La llave');

    expect(act?.parentKey).toBeNull();
    expect(chapter?.parentKey).toBe(act?.key);
  });

  it('preserves the timeline with its place, participants and document', () => {
    const { project: restored } = roundTrip(bundle());

    expect(restored.timeline).toHaveLength(1);
    const event = restored.timeline[0];

    expect(event.title).toBe('La coronación');
    expect(event.description).toBe('Todo cambia.');
    // The in-world date is text the author wrote, not a parsed timestamp.
    expect(event.displayDate).toBe('Año 312, luna alta');
    expect(event.importance).toBe('HIGH');
    expect(event.placeKey).not.toBeNull();
    expect(event.participantKeys).toHaveLength(1);
    expect(event.documentKey).not.toBeNull();
  });

  it('preserves plot threads, their status and their beats', () => {
    const { project: restored } = roundTrip(bundle());

    expect(restored.plot).toHaveLength(1);
    const thread = restored.plot[0];

    expect(thread.title).toBe('La conspiración');
    expect(thread.kind).toBe('MAIN');
    expect(thread.status).toBe('ACTIVE');
    expect(thread.description).toBe('Quién quiere el trono.');
    expect(thread.beats).toHaveLength(1);
    expect(thread.beats[0]).toMatchObject({ kind: 'SETUP', description: 'Se planta la duda.' });
  });

  it('carries a beat’s timeline link across the round trip', () => {
    const source = bundle();
    const linked = {
      ...source,
      plot: {
        ...source.plot,
        beats: [{ ...source.plot.beats[0], timeline_event_id: 'uuid-event' }],
      },
    } as ProjectExportBundle;

    const { project: restored } = roundTrip(linked);

    expect(restored.plot[0].beats[0].eventKey).toBe(restored.timeline[0].key);
  });

  it('rewrites every cross-reference onto archive keys', () => {
    const { project: restored } = roundTrip(bundle());

    const elena = restored.encyclopedia.find(item => item.name === 'Elena');
    const marcus = restored.encyclopedia.find(item => item.name === 'Marcus');
    const chapter = restored.manuscript.find(item => item.title === 'La llave');

    expect(restored.relationships[0].sourceKey).toBe(elena?.key);
    expect(restored.relationships[0].targetKey).toBe(marcus?.key);
    expect(restored.timeline[0].placeKey).toBe(elena?.key);
    expect(restored.timeline[0].participantKeys).toEqual([marcus?.key]);
    expect(restored.timeline[0].documentKey).toBe(chapter?.key);
    expect(restored.plot[0].beats[0].documentKey).toBe(chapter?.key);
  });

  it('resolves entity fields to their human labels', () => {
    const { project: restored } = roundTrip(bundle());
    const elena = restored.encyclopedia.find(item => item.name === 'Elena');

    expect(elena?.fields['Origen']).toBe('Arthen');
    // The nested media reference is not text and must not survive.
    expect(elena?.fields['retrato']).toBeUndefined();
  });

  it('carries Project DNA across the round trip', () => {
    const { project: restored } = roundTrip(bundle());
    expect(restored.dna?.pov).toBe('THIRD_LIMITED');
  });

  it('is stable: exporting the same project twice yields the same work', () => {
    const first = roundTrip(bundle()).project;
    const second = roundTrip(bundle()).project;

    expect(second.manuscript).toEqual(first.manuscript);
    expect(second.encyclopedia).toEqual(first.encyclopedia);
    expect(second.relationships).toEqual(first.relationships);
  });
});

describe('.scriptoria document integrity', () => {
  it.each([25_000, 100_000])('preserves %i manuscript characters exactly', length => {
    const exact = `  ${'palabra\n'.repeat(Math.ceil(length / 8))}`.slice(0, length - 2) + '  ';
    const source = bundle();
    const documents = source.documents.map(document => document.id === 'uuid-ch1'
      ? { ...document, plain_text: exact }
      : document);

    const { project: restored } = roundTrip({ ...source, documents });
    const text = restored.manuscript.find(item => item.title === 'La llave')?.text;

    expect(text).toBe(exact);
    expect(text).toHaveLength(length);
  });

  it('preserves rich and specialized editor state plus narrative metadata', () => {
    const source = bundle();
    const contentJson = {
      type: 'doc',
      content: [{ type: 'panel', attrs: { panelId: 'panel-7', duration: 3.5 } }],
    };
    const metadata = {
      specializedEditor: {
        kind: 'MANGA',
        pages: [{ id: 'page-1', panels: [{ id: 'panel-7', dialogue: 'No mires atrás.' }] }],
      },
      role: 'PROTAGONIST',
      secret: 'La clave narrativa debe sobrevivir.',
      storySecret: { revealedIn: 'chapter-12', value: 'La heredera vive.' },
    };
    const documents = source.documents.map(document => document.id === 'uuid-ch1'
      ? { ...document, content_json: contentJson, metadata }
      : document);

    const { project: restored } = roundTrip({ ...source, documents });
    const chapter = restored.manuscript.find(item => item.title === 'La llave');

    expect(chapter?.contentJson).toEqual(contentJson);
    expect(chapter?.metadata).toEqual(metadata);
  });

  it.each([
    ['NOVEL', { pointOfView: 'THIRD_LIMITED', scene: 5 }],
    ['MANGA', { pages: [{ id: 'p1', panels: [{ id: 'v1' }] }] }],
    ['COMIC', { issue: 2, balloons: [{ speaker: 'Elena' }] }],
    ['WEBTOON', { episode: 4, panelDurations: [2.5, 3.2] }],
    ['SCREENPLAY', { act: 2, slugline: 'INT. ARCHIVO - NOCHE' }],
    ['THEATRE', { act: 1, stageDirections: ['Se sienta.'] }],
    ['PODCAST', { season: 1, cues: [{ at: 12, kind: 'MUSIC' }] }],
    ['NONFICTION', { citations: [{ id: 'c1', page: 18 }] }],
    ['MEMOIR', { lifeStage: '2015', people: ['Lucía'] }],
    ['POETRY', { form: 'SONNET', meter: 'hendecasyllable' }],
  ])('preserves %s specialized metadata', (kind, specializedState) => {
    const source = bundle();
    const metadata = { specializedEditor: { kind, state: specializedState } };
    const documents = source.documents.map(document => document.id === 'uuid-ch1'
      ? { ...document, metadata }
      : document);

    const { project: restored } = roundTrip({ ...source, documents });

    expect(restored.manuscript.find(item => item.title === 'La llave')?.metadata).toEqual(metadata);
  });

  it('migrates a v1 plain-text document into v2 without changing its text', () => {
    const archive = buildArchive({ bundle: bundle(), dna: null, appVersion: '0.1.0' });
    const legacy = JSON.parse(JSON.stringify(archive)) as Record<string, unknown>;
    const manifest = legacy['manifest'] as Record<string, unknown>;
    manifest['formatVersion'] = 1;
    const projectBody = legacy['project'] as Record<string, unknown>;
    const manuscript = projectBody['manuscript'] as Record<string, unknown>[];
    for (const document of manuscript) {
      delete document['contentJson'];
      delete document['metadata'];
      delete document['estimatedReadingMinutes'];
    }

    const envelope = readArchiveEnvelope(JSON.stringify(legacy));
    expect(envelope.ok).toBe(true);
    if (!envelope.ok) return;
    expect(envelope.migrated).toBe(true);
    const restored = parseCanonicalProject(envelope.body).project.manuscript;
    const chapter = restored.find(item => item.title === 'La llave');
    expect(chapter?.text).toBe('El pasillo olía a ceniza fría.');
    expect(chapter?.contentJson['type']).toBe('doc');
    expect(chapter?.metadata).toEqual({});
  });
});

describe('.scriptoria carries no binaries or authority', () => {
  it('contains no storage paths, media ids, UUIDs or ownership', () => {
    const archive = buildArchive({ bundle: bundle(), dna: null, appVersion: '0.1.0' });
    const serialized = JSON.stringify(archive);

    for (const forbidden of [
      'uuid-user', 'uuid-project', 'uuid-media', 'uuid-portrait',
      'signed-cover', 'coverMediaId', 'storage_path', 'userId',
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it('drops a relationship whose endpoint is missing rather than importing a dangling edge', () => {
    const source = bundle();
    const orphaned = {
      ...source,
      relations: {
        ...source.relations,
        entities: [
          ...source.relations.entities,
          {
            ...source.relations.entities[0],
            id: 'uuid-orphan',
            target_entity_id: 'uuid-deleted',
          },
        ],
      },
    } as ProjectExportBundle;

    const canonical = toCanonicalProject(orphaned, null);
    expect(canonical.relationships).toHaveLength(1);
  });
  it('preserves format, editor, profile and selected system modules', () => {
    const source = bundle({
      project: {
        ...project,
        projectType: 'MANGA',
        formatKey: 'MANGA',
        writingProfile: 'COMIC_MANGA',
        editorExperience: 'MANGA',
      } as Project,
      modules: [
        { key: 'MANGA' },
        { key: 'CHARACTERS' },
        { key: 'LOCATIONS' },
      ] as ProjectExportBundle['modules'],
    });

    const { project: restored } = roundTrip(source);
    expect(restored.identity.formatKey).toBe('MANGA');
    expect(restored.identity.editorExperience).toBe('MANGA');
    expect(restored.identity.writingProfile).toBe('COMIC_MANGA');
    expect(restored.identity.moduleKeys).toEqual(['MANGA', 'CHARACTERS', 'LOCATIONS']);
  });
});

describe('.scriptoria import validation', () => {
  it('salvages the manuscript when one record is malformed', () => {
    const parsed = parseCanonicalProject({
      project: {
        identity: { title: 'Parcial' },
        manuscript: [
          { key: 'd1', title: 'Buena', text: 'Sobrevive' },
          'no soy un documento',
          { title: 'Sin clave' },
        ],
      },
    });

    expect(parsed.project.manuscript).toHaveLength(1);
    expect(parsed.project.manuscript[0].text).toBe('Sobrevive');
    expect(parsed.dropped.documents).toBe(2);
  });

  it('drops duplicate keys that would collide when references resolve', () => {
    const parsed = parseCanonicalProject({
      project: {
        identity: { title: 'Duplicados' },
        manuscript: [
          { key: 'd1', title: 'Primera' },
          { key: 'd1', title: 'Impostora' },
        ],
      },
    });

    expect(parsed.project.manuscript).toHaveLength(1);
    expect(parsed.project.manuscript[0].title).toBe('Primera');
    expect(parsed.dropped.documents).toBe(1);
  });

  it('flattens a parent that does not exist instead of orphaning the chapter', () => {
    const parsed = parseCanonicalProject({
      project: {
        identity: { title: 'Huérfano' },
        manuscript: [{ key: 'd1', parentKey: 'd99', title: 'Capítulo' }],
      },
    });

    expect(parsed.project.manuscript[0].parentKey).toBeNull();
  });

  it('falls back to a safe project type for an unknown value', () => {
    const parsed = parseCanonicalProject({
      project: { identity: { title: 'X', projectType: 'NOT_A_TYPE' } },
    });

    expect(parsed.project.identity.projectType).toBe('CUSTOM');
  });

  it('survives a completely empty body', () => {
    const parsed = parseCanonicalProject({});

    expect(parsed.project.identity.title).toBe('Proyecto importado');
    expect(parsed.project.manuscript).toEqual([]);
  });
});
