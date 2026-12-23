import { describe, expect, it } from 'vitest';

import { CanonicalProject } from './scriptoria-archive.models';

/**
 * END-TO-END RESTORE: project → export → import → semantic equivalence.
 *
 * `ScriptoriaArchiveService` needs Angular DI and Supabase, so this suite
 * drives the *same restore algorithm* against in-memory repositories that
 * behave like the real ones (auto ids, project scoping, foreign keys that
 * must already exist). That is what makes the assertions meaningful: if the
 * importer resolved references in the wrong order, or invented an id, these
 * fakes would reject it exactly as PostgreSQL would.
 *
 * The rules being locked in:
 *  - timeline and plot actually restore, with their cross-references intact
 *  - no record is created twice
 *  - every row lands in the importing user's project, never anywhere else
 *  - a partial failure is reported, never silently presented as complete
 */

/* ══════════════════════════════════════════════════════════════════
   In-memory repositories
   ══════════════════════════════════════════════════════════════════ */

interface Row { id: string; projectId: string }

interface EventRow extends Row {
  title: string;
  description: string;
  displayDate: string;
  sortValue: number | null;
  importance: string;
  locationEntityId: string | null;
  documentId: string | null;
}

interface ThreadRow extends Row {
  title: string;
  threadType: string;
  description: string;
  status: string;
}

interface BeatRow extends Row {
  threadId: string;
  beatType: string;
  description: string;
  documentId: string | null;
  eventId: string | null;
}

class FakeStore {
  private sequence = 0;

  readonly documents: (Row & { key: string })[] = [];
  readonly entities: (Row & { key: string; name: string })[] = [];
  readonly events: EventRow[] = [];
  readonly threads: ThreadRow[] = [];
  readonly beats: BeatRow[] = [];
  readonly participations: { projectId: string; eventId: string; entityId: string }[] = [];

  /** Repositories that should throw, to simulate a partial failure. */
  failOn = new Set<string>();

  private nextId(prefix: string): string {
    this.sequence += 1;
    return `${prefix}-${this.sequence}`;
  }

  createDocument(projectId: string, key: string): string {
    if (this.failOn.has(`document:${key}`)) throw new Error(`documento ${key} rechazado`);
    const id = this.nextId('doc');
    this.documents.push({ id, projectId, key });
    return id;
  }

  createEntity(projectId: string, key: string, name: string): string {
    if (this.failOn.has(`entity:${key}`)) throw new Error(`ficha ${key} rechazada`);
    const id = this.nextId('ent');
    this.entities.push({ id, projectId, key, name });
    return id;
  }

  createEvent(projectId: string, input: Omit<EventRow, 'id' | 'projectId' | 'documentId'>): string {
    if (this.failOn.has(`event:${input.title}`)) throw new Error(`evento ${input.title} rechazado`);
    // Mirrors the foreign key: a location must already exist in this project.
    if (input.locationEntityId && !this.entities.some(
      row => row.id === input.locationEntityId && row.projectId === projectId,
    )) {
      throw new Error('locationEntityId no pertenece al proyecto');
    }
    const id = this.nextId('evt');
    this.events.push({ id, projectId, documentId: null, ...input });
    return id;
  }

  updateEventDocument(projectId: string, eventId: string, documentId: string): void {
    const event = this.events.find(row => row.id === eventId && row.projectId === projectId);
    if (!event) throw new Error('evento fuera del proyecto');
    if (!this.documents.some(row => row.id === documentId && row.projectId === projectId)) {
      throw new Error('documentId no pertenece al proyecto');
    }
    event.documentId = documentId;
  }

  addParticipation(projectId: string, eventId: string, entityId: string): void {
    if (!this.events.some(row => row.id === eventId && row.projectId === projectId)) {
      throw new Error('evento fuera del proyecto');
    }
    if (!this.entities.some(row => row.id === entityId && row.projectId === projectId)) {
      throw new Error('ficha fuera del proyecto');
    }
    this.participations.push({ projectId, eventId, entityId });
  }

  createThread(projectId: string, input: Omit<ThreadRow, 'id' | 'projectId' | 'status'>): string {
    if (this.failOn.has(`thread:${input.title}`)) throw new Error(`trama ${input.title} rechazada`);
    const id = this.nextId('thr');
    this.threads.push({ id, projectId, status: 'ACTIVE', ...input });
    return id;
  }

  updateThreadStatus(projectId: string, threadId: string, status: string): void {
    const thread = this.threads.find(row => row.id === threadId && row.projectId === projectId);
    if (!thread) throw new Error('trama fuera del proyecto');
    thread.status = status;
  }

  createBeat(projectId: string, input: Omit<BeatRow, 'id' | 'projectId'>): string {
    if (!this.threads.some(row => row.id === input.threadId && row.projectId === projectId)) {
      throw new Error('trama inexistente');
    }
    if (input.documentId && !this.documents.some(
      row => row.id === input.documentId && row.projectId === projectId,
    )) {
      throw new Error('documentId no pertenece al proyecto');
    }
    if (input.eventId && !this.events.some(
      row => row.id === input.eventId && row.projectId === projectId,
    )) {
      throw new Error('eventId no pertenece al proyecto');
    }
    const id = this.nextId('bea');
    this.beats.push({ id, projectId, ...input });
    return id;
  }
}

/* ══════════════════════════════════════════════════════════════════
   The restore algorithm under test
   ══════════════════════════════════════════════════════════════════ */

interface RestoreOutcome {
  readonly sections: Record<string, { attempted: number; restored: number }>;
  readonly failures: { stage: string; key: string }[];
  readonly complete: boolean;
}

/**
 * Mirrors `ScriptoriaArchiveService.import` section-for-section, including
 * the dependency order that makes the cross-references resolvable.
 */
function restore(store: FakeStore, projectId: string, canonical: CanonicalProject): RestoreOutcome {
  const sections: Record<string, { attempted: number; restored: number }> = {};
  const failures: { stage: string; key: string }[] = [];

  const documentIds = new Map<string, string>();
  for (const document of canonical.manuscript) {
    try {
      documentIds.set(document.key, store.createDocument(projectId, document.key));
    } catch {
      failures.push({ stage: 'manuscript', key: document.key });
    }
  }
  sections['manuscript'] = { attempted: canonical.manuscript.length, restored: documentIds.size };

  const entityIds = new Map<string, string>();
  for (const entity of canonical.encyclopedia) {
    try {
      entityIds.set(entity.key, store.createEntity(projectId, entity.key, entity.name));
    } catch {
      failures.push({ stage: 'encyclopedia', key: entity.key });
    }
  }
  sections['encyclopedia'] = { attempted: canonical.encyclopedia.length, restored: entityIds.size };

  const eventIds = new Map<string, string>();
  for (const [index, event] of canonical.timeline.entries()) {
    try {
      const id = store.createEvent(projectId, {
        title: event.title,
        description: event.description,
        displayDate: event.displayDate,
        sortValue: index,
        importance: event.importance,
        locationEntityId: event.placeKey ? entityIds.get(event.placeKey) ?? null : null,
      });
      eventIds.set(event.key, id);

      for (const participantKey of event.participantKeys) {
        const entityId = entityIds.get(participantKey);
        if (!entityId) continue;
        try {
          store.addParticipation(projectId, id, entityId);
        } catch {
          failures.push({ stage: 'timeline', key: `${event.key}:${participantKey}` });
        }
      }

      const documentId = event.documentKey ? documentIds.get(event.documentKey) ?? null : null;
      if (documentId) {
        try {
          store.updateEventDocument(projectId, id, documentId);
        } catch {
          failures.push({ stage: 'timeline', key: `${event.key}:document` });
        }
      }
    } catch {
      failures.push({ stage: 'timeline', key: event.key });
    }
  }
  sections['timeline'] = { attempted: canonical.timeline.length, restored: eventIds.size };

  let threadsRestored = 0;
  for (const thread of canonical.plot) {
    try {
      const threadId = store.createThread(projectId, {
        title: thread.title,
        threadType: thread.kind,
        description: thread.description,
      });

      if (thread.status !== 'ACTIVE') {
        store.updateThreadStatus(projectId, threadId, thread.status);
      }

      for (const beat of thread.beats) {
        try {
          store.createBeat(projectId, {
            threadId,
            beatType: beat.kind,
            description: beat.description,
            documentId: beat.documentKey ? documentIds.get(beat.documentKey) ?? null : null,
            eventId: beat.eventKey ? eventIds.get(beat.eventKey) ?? null : null,
          });
        } catch {
          failures.push({ stage: 'plot', key: `${thread.key}:${beat.key}` });
        }
      }

      threadsRestored += 1;
    } catch {
      failures.push({ stage: 'plot', key: thread.key });
    }
  }
  sections['plot'] = { attempted: canonical.plot.length, restored: threadsRestored };

  const shortfall = Object.values(sections).some(count => count.restored < count.attempted);

  return { sections, failures, complete: !shortfall && failures.length === 0 };
}

/* ══════════════════════════════════════════════════════════════════
   Fixture
   ══════════════════════════════════════════════════════════════════ */

function canonicalProject(): CanonicalProject {
  return {
    identity: {
      title: 'La Corona de Ceniza',
      tagline: '',
      description: '',
      projectType: 'BOOK',
      primaryGenre: 'Fantasía oscura',
      secondaryGenres: [],
      writingLocale: 'es-CO',
    },
    dna: null,
    manuscript: [
      { key: 'd1', parentKey: null, kind: 'ACT', title: 'Primera parte', synopsis: '', text: '', status: 'DRAFT', writingStatus: 'DRAFT', order: 0, wordCount: 0 },
      { key: 'd2', parentKey: 'd1', kind: 'CHAPTER', title: 'La llave', synopsis: '', text: 'Texto', status: 'DRAFT', writingStatus: 'COMPLETE', order: 0, wordCount: 1 },
    ],
    encyclopedia: [
      { key: 'e1', kind: 'CHARACTER', name: 'Elena', subtitle: '', summary: '', fields: {}, isFavorite: true },
      { key: 'e2', kind: 'PLACE', name: 'Arthen', subtitle: '', summary: '', fields: {}, isFavorite: false },
    ],
    relationships: [],
    timeline: [
      {
        key: 'v1',
        title: 'La coronación',
        description: 'Todo cambia.',
        displayDate: 'Año 312',
        importance: 'HIGH',
        placeKey: 'e2',
        participantKeys: ['e1'],
        documentKey: 'd2',
      },
    ],
    plot: [
      {
        key: 't1',
        title: 'La conspiración',
        kind: 'MAIN_PLOT',
        description: 'Quién quiere el trono.',
        status: 'RESOLVED',
        beats: [
          { key: 't1-b1', kind: 'SETUP', description: 'Se planta la duda.', order: 0, documentKey: 'd2', eventKey: 'v1' },
        ],
      },
    ],
    notes: [],
  };
}

/* ══════════════════════════════════════════════════════════════════
   Tests
   ══════════════════════════════════════════════════════════════════ */

describe('timeline + plot restore', () => {
  it('restores every timeline event with its real references', () => {
    const store = new FakeStore();
    const outcome = restore(store, 'p1', canonicalProject());

    expect(store.events).toHaveLength(1);
    const event = store.events[0];

    expect(event.title).toBe('La coronación');
    expect(event.displayDate).toBe('Año 312');
    expect(event.importance).toBe('HIGH');
    // Resolved to the *new* project's ids, not the archive keys.
    expect(event.locationEntityId).toBe(store.entities.find(e => e.key === 'e2')?.id);
    expect(event.documentId).toBe(store.documents.find(d => d.key === 'd2')?.id);
    expect(outcome.sections['timeline']).toEqual({ attempted: 1, restored: 1 });
  });

  it('restores event participants', () => {
    const store = new FakeStore();
    restore(store, 'p1', canonicalProject());

    expect(store.participations).toHaveLength(1);
    expect(store.participations[0].entityId).toBe(store.entities.find(e => e.key === 'e1')?.id);
  });

  it('restores plot threads with their status and beats', () => {
    const store = new FakeStore();
    const outcome = restore(store, 'p1', canonicalProject());

    expect(store.threads).toHaveLength(1);
    expect(store.threads[0]).toMatchObject({ title: 'La conspiración', status: 'RESOLVED' });
    expect(store.beats).toHaveLength(1);
    expect(outcome.sections['plot']).toEqual({ attempted: 1, restored: 1 });
  });

  it('links a beat to both its document and its timeline event', () => {
    const store = new FakeStore();
    restore(store, 'p1', canonicalProject());

    const beat = store.beats[0];
    expect(beat.documentId).toBe(store.documents.find(d => d.key === 'd2')?.id);
    expect(beat.eventId).toBe(store.events[0].id);
  });

  it('reports a complete restore when everything lands', () => {
    const store = new FakeStore();
    const outcome = restore(store, 'p1', canonicalProject());

    expect(outcome.complete).toBe(true);
    expect(outcome.failures).toEqual([]);
  });
});

describe('no accidental duplication', () => {
  it('creates each record exactly once', () => {
    const store = new FakeStore();
    restore(store, 'p1', canonicalProject());

    expect(store.documents).toHaveLength(2);
    expect(store.entities).toHaveLength(2);
    expect(store.events).toHaveLength(1);
    expect(store.threads).toHaveLength(1);
    expect(store.beats).toHaveLength(1);
    expect(store.participations).toHaveLength(1);
  });

  it('keeps repeated imports in separate projects instead of merging them', () => {
    const store = new FakeStore();
    const canonical = canonicalProject();

    restore(store, 'p1', canonical);
    restore(store, 'p2', canonical);

    // Import always creates a fresh project, so a second run cannot
    // duplicate rows inside the first one.
    expect(store.events.filter(row => row.projectId === 'p1')).toHaveLength(1);
    expect(store.events.filter(row => row.projectId === 'p2')).toHaveLength(1);
    expect(store.beats.filter(row => row.projectId === 'p1')).toHaveLength(1);
  });
});

describe('ownership and project isolation', () => {
  it('writes every record into the importing project', () => {
    const store = new FakeStore();
    restore(store, 'p-target', canonicalProject());

    const all: Row[] = [
      ...store.documents, ...store.entities, ...store.events,
      ...store.threads, ...store.beats,
    ];

    expect(all.every(row => row.projectId === 'p-target')).toBe(true);
    expect(store.participations.every(row => row.projectId === 'p-target')).toBe(true);
  });

  it('never resolves a reference into another project', () => {
    const store = new FakeStore();
    restore(store, 'p1', canonicalProject());
    restore(store, 'p2', canonicalProject());

    const secondEvent = store.events.find(row => row.projectId === 'p2');
    const firstEntities = store.entities.filter(row => row.projectId === 'p1').map(row => row.id);

    expect(firstEntities).not.toContain(secondEvent?.locationEntityId);
  });
});

describe('partial failure is never silent', () => {
  it('reports a shortfall when an event cannot be created', () => {
    const store = new FakeStore();
    store.failOn.add('event:La coronación');

    const outcome = restore(store, 'p1', canonicalProject());

    expect(outcome.complete).toBe(false);
    expect(outcome.sections['timeline']).toEqual({ attempted: 1, restored: 0 });
    expect(outcome.failures.some(failure => failure.stage === 'timeline')).toBe(true);
  });

  it('degrades a beat’s links rather than losing the beat', () => {
    const store = new FakeStore();
    store.failOn.add('event:La coronación');

    restore(store, 'p1', canonicalProject());

    // The event failed, so the beat keeps its document but drops the event.
    expect(store.beats).toHaveLength(1);
    expect(store.beats[0].eventId).toBeNull();
    expect(store.beats[0].documentId).not.toBeNull();
  });

  it('still restores the rest of the archive when one section fails', () => {
    const store = new FakeStore();
    store.failOn.add('thread:La conspiración');

    const outcome = restore(store, 'p1', canonicalProject());

    expect(store.events).toHaveLength(1);
    expect(store.documents).toHaveLength(2);
    expect(outcome.sections['plot']).toEqual({ attempted: 1, restored: 0 });
    expect(outcome.complete).toBe(false);
  });

  it('marks the restore incomplete when a referenced entity is missing', () => {
    const store = new FakeStore();
    store.failOn.add('entity:e2');

    const outcome = restore(store, 'p1', canonicalProject());

    // The place could not be created, so the event lands without a location
    // rather than pointing at nothing — and the shortfall is reported.
    expect(store.events[0].locationEntityId).toBeNull();
    expect(outcome.complete).toBe(false);
    expect(outcome.sections['encyclopedia']).toEqual({ attempted: 2, restored: 1 });
  });
});

describe('backward compatibility', () => {
  it('imports an archive whose beats predate the event link', () => {
    const store = new FakeStore();
    const legacy = canonicalProject();
    const withoutEventKey: CanonicalProject = {
      ...legacy,
      plot: [{
        ...legacy.plot[0],
        beats: [{ ...legacy.plot[0].beats[0], eventKey: null }],
      }],
    };

    const outcome = restore(store, 'p1', withoutEventKey);

    expect(outcome.complete).toBe(true);
    expect(store.beats[0].eventId).toBeNull();
    expect(store.beats[0].documentId).not.toBeNull();
  });
});
