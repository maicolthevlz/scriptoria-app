import { describe, expect, it } from 'vitest';

import { NarrativeDocument } from '../documents/document.models';
import { OfflineRecord } from './offline.models';
import { applyPending, isPending, mergePending } from './pending-document';

/**
 * La regla que hace cierto el «local-first»: mientras haya algo sin subir, lo
 * que se lee es la copia de este dispositivo.
 *
 * Lo que se fija aquí es sobre todo lo que **no** se hace: no se inventa un
 * número de versión. Un número mayor del que el servidor conoce engañaría al
 * bloqueo optimista del siguiente guardado y produciría conflictos falsos.
 */

const base: NarrativeDocument = {
  id: 'doc-1',
  projectId: 'proj-1',
  parentId: null,
  documentType: 'CHAPTER',
  title: 'Capítulo 7',
  summary: null,
  contentJson: { type: 'doc', content: [] },
  plainText: 'Lo que hay en el servidor.',
  status: 'DRAFT',
  writingStatus: 'DRAFT',
  position: 3,
  wordCount: 5,
  estimatedReadingMinutes: 1,
  metadata: {},
  version: 9,
  createdAt: new Date('2026-08-01T10:00:00Z'),
  updatedAt: new Date('2026-08-01T10:00:00Z'),
};

const record = (overrides: Partial<OfflineRecord> = {}): OfflineRecord => ({
  localId: 'local-1',
  userId: 'user-1',
  projectId: 'proj-1',
  remoteId: 'doc-1',
  kind: 'CHAPTER',
  title: 'Capítulo 7',
  payload: {
    content: 'Lo que escribí en el avión.',
    contentJson: { type: 'doc', content: [{ type: 'paragraph' }] },
  },
  baseVersion: 9,
  serverUpdatedAt: null,
  syncState: 'PENDING',
  lastError: null,
  updatedAt: '2026-08-26T12:00:00.000Z',
  ...overrides,
});

describe('cuándo manda la copia local', () => {
  it('mientras esté sin subir', () => {
    expect(isPending(record({ syncState: 'LOCAL' }))).toBe(true);
    expect(isPending(record({ syncState: 'PENDING' }))).toBe(true);
    expect(isPending(record({ syncState: 'CONFLICT' }))).toBe(true);
  });

  it('y deja de mandar cuando ya subió', () => {
    // La copia local no es una segunda verdad permanente.
    expect(isPending(record({ syncState: 'SYNCED' }))).toBe(false);
    expect(isPending(null)).toBe(false);
  });
});

describe('lo que se lee de un capítulo con cambios sin subir', () => {
  it('es el texto de este dispositivo, no el del servidor', () => {
    const shown = applyPending(record(), base);
    expect(shown.plainText).toBe('Lo que escribí en el avión.');
  });

  it('conserva la revisión base conocida por este borrador', () => {
    // Inventar una mayor produciría conflictos contra un número que el
    // servidor nunca vio.
    expect(applyPending(record(), base).version).toBe(9);
  });
  it('does not silently rebase pending prose onto a newer remote revision on reopen',()=>{
    const shown=applyPending(record({baseVersion:9,syncState:'CONFLICT'}),{...base,version:12,plainText:'Other collaborator revision'});
    expect(shown.version).toBe(9);expect(shown.plainText).toBe('Lo que escribí en el avión.');
  });
  it('retains the known origin even if the cached base is unavailable',()=>{
    expect(applyPending(record({baseVersion:9}),null).version).toBe(9);
    expect(applyPending(record({baseVersion:null}),{...base,version:12}).version).toBe(0);
  });

  it('recalcula las palabras, que es lo que ve el escritor', () => {
    expect(applyPending(record(), base).wordCount).toBe(6);
  });

  it('conserva lo que el registro no toca', () => {
    const shown = applyPending(record(), base);
    expect(shown.position).toBe(3);
    expect(shown.projectId).toBe('proj-1');
  });

  it('aplica metadata, resumen y estados editados sin conexión', () => {
    const shown = applyPending(record({
      payload: {
        content: 'Versión completa.',
        contentJson: { type: 'doc', content: [] },
        summary: 'Resumen local',
        status: 'REVISION',
        writingStatus: 'IN_REVIEW',
        metadata: { specializedEditor: { kind: 'SCREENPLAY', act: 2 } },
      },
    }), base);

    expect(shown.summary).toBe('Resumen local');
    expect(shown.status).toBe('REVISION');
    expect(shown.writingStatus).toBe('IN_REVIEW');
    expect(shown.metadata).toEqual({ specializedEditor: { kind: 'SCREENPLAY', act: 2 } });
  });
});

describe('un capítulo nacido sin conexión', () => {
  const nuevo = record({ remoteId: 'doc-nuevo', baseVersion: null, title: 'Capítulo nuevo' });

  it('se construye entero desde el registro', () => {
    const shown = applyPending(nuevo, null);
    expect(shown.id).toBe('doc-nuevo');
    expect(shown.title).toBe('Capítulo nuevo');
    expect(shown.plainText).toBe('Lo que escribí en el avión.');
  });

  it('nace en versión cero: el servidor no lo ha visto', () => {
    // Es lo que le dice a la sincronización que hay que crearlo, no actualizarlo.
    expect(applyPending(nuevo, null).version).toBe(0);
  });

  it('conserva el tipo y la estructura de un editor especializado', () => {
    const shown = applyPending(record({
      remoteId: 'page-new',
      baseVersion: null,
      payload: {
        documentType: 'PAGE',
        parentId: 'volume-1',
        position: 12,
        content: '',
        contentJson: { type: 'doc', content: [] },
        summary: 'Página de apertura',
        status: 'PLANNED',
        writingStatus: 'NOT_STARTED',
        metadata: { manga: { layout: 'splash' } },
      },
    }), null);

    expect(shown).toMatchObject({
      documentType: 'PAGE',
      parentId: 'volume-1',
      position: 12,
      summary: 'Página de apertura',
      status: 'PLANNED',
      writingStatus: 'NOT_STARTED',
      metadata: { manga: { layout: 'splash' } },
    });
  });
});

describe('el índice de la obra', () => {
  it('enseña los capítulos creados sin conexión', () => {
    const nuevo = record({ localId: 'local-2', remoteId: 'doc-2', baseVersion: null, title: 'Nacido en el avión' });
    const merged = mergePending([base], [nuevo]);
    expect(merged.map(d => d.title)).toContain('Nacido en el avión');
    expect(merged).toHaveLength(2);
  });

  it('actualiza en su sitio los que ya existían', () => {
    const merged = mergePending([base], [record({ title: 'Capítulo 7 retocado' })]);
    expect(merged).toHaveLength(1);
    expect(merged[0]!.title).toBe('Capítulo 7 retocado');
  });

  it('ignora lo que ya subió y lo que no es un capítulo', () => {
    const synced = record({ syncState: 'SYNCED', title: 'No debería verse' });
    const idea = record({ localId: 'local-3', remoteId: 'idea-1', kind: 'IDEA', title: 'Una idea' });
    const merged = mergePending([base], [synced, idea]);
    expect(merged).toHaveLength(1);
    expect(merged[0]!.title).toBe('Capítulo 7');
  });

  it('los ordena por posición', () => {
    const otro = { ...base, id: 'doc-0', position: 0, title: 'Primero' };
    expect(mergePending([base, otro], []).map(d => d.title)).toEqual(['Primero', 'Capítulo 7']);
  });
});
