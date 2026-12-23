import { describe, expect, it } from 'vitest';

import {
  LibraryEntry,
  describeAge,
  describeSize,
  estimateBytes,
  libraryKey,
  summarize,
  usable,
} from './offline-library';

/**
 * La copia local para leer sin red. Lo que se fija aquí es el aislamiento
 * entre cuentas —el disco es del dispositivo, no de la sesión— y que la
 * antigüedad se pueda leer de un vistazo: una copia de hace tres semanas puede
 * que ya no sea la obra.
 */

const entry = (overrides: Partial<LibraryEntry> = {}): LibraryEntry => ({
  key: libraryKey('user-1', 'DOCUMENT', 'doc-1'),
  userId: 'user-1',
  projectId: 'proj-1',
  kind: 'DOCUMENT',
  id: 'doc-1',
  payload: { title: 'Capítulo 7', content: 'x'.repeat(500) },
  cachedAt: '2026-08-26T10:00:00.000Z',
  ...overrides,
});

describe('el aislamiento entre cuentas', () => {
  it('la cuenta forma parte de la clave, no de un campo al lado', () => {
    // Dos sesiones en el mismo navegador no pueden pisarse la entrada ni por
    // un descuido de quien escriba la consulta.
    expect(libraryKey('user-1', 'DOCUMENT', 'doc-1')).not.toBe(libraryKey('user-2', 'DOCUMENT', 'doc-1'));
    expect(libraryKey('user-1', 'DOCUMENT', 'doc-1')).toBe('user-1:DOCUMENT:doc-1');
  });

  it('una entrada ajena no es utilizable', () => {
    expect(usable(entry(), 'user-2')).toBe(false);
    expect(usable(entry(), 'user-1')).toBe(true);
  });

  it('sin sesión no se lee nada', () => {
    // Deniega ante la duda: es la misma regla del almacén de borradores.
    expect(usable(entry(), null)).toBe(false);
    expect(usable(null, 'user-1')).toBe(false);
  });
});

describe('el tamaño', () => {
  it('se mide sobre lo que de verdad se guarda', () => {
    expect(estimateBytes(entry())).toBeGreaterThan(500);
  });

  it('no se rompe con un payload imposible de serializar', () => {
    const cyclic: Record<string, unknown> = {};
    cyclic['self'] = cyclic;
    expect(estimateBytes(entry({ payload: cyclic }))).toBe(0);
  });

  it('se enseña redondo, que es como se lee un tamaño', () => {
    expect(describeSize(512)).toBe('512 B');
    expect(describeSize(860_000)).toBe('840 kB');
    expect(describeSize(3_500_000)).toBe('3.3 MB');
  });
});

describe('la antigüedad', () => {
  const now = new Date('2026-08-26T12:00:00.000Z');

  it('distingue el momento, las horas y los días', () => {
    expect(describeAge('2026-08-26T11:59:30.000Z', now)).toBe('hace un momento');
    expect(describeAge('2026-08-26T11:20:00.000Z', now)).toBe('hace 40 min');
    expect(describeAge('2026-08-26T09:00:00.000Z', now)).toBe('hace 3 h');
    expect(describeAge('2026-08-25T12:00:00.000Z', now)).toBe('hace 1 día');
    expect(describeAge('2026-08-20T12:00:00.000Z', now)).toBe('hace 6 días');
  });

  it('con una fecha rota no inventa una cifra', () => {
    expect(describeAge('no es una fecha', now)).toBe('hace un tiempo');
  });
});

describe('el resumen de una obra', () => {
  it('marks old complete copies as partial when custom field definitions are missing',()=>{
    const entries=[entry({kind:'DOWNLOAD_STATUS',payload:{complete:true}}),entry({kind:'ENTITY_TYPES',payload:[{id:'t'}]})];
    expect(summarize(entries,'proj-1','Novel').complete).toBe(false);
    entries.push(entry({kind:'FIELD_DEFINITIONS',id:'t',payload:[]}));
    expect(summarize(entries,'proj-1','Novel').complete).toBe(true);
  });
  it('cuenta capítulos, no andamiaje', () => {
    // El proyecto y la lista se guardan también, pero decir «3 elementos»
    // donde hay 2 capítulos sería contar mal a propósito.
    const entries = [
      entry({ kind: 'PROJECT', id: 'proj-1' }),
      entry({ kind: 'DOCUMENT_LIST', id: 'proj-1' }),
      entry({ kind: 'DOCUMENT', id: 'doc-1' }),
      entry({ kind: 'DOCUMENT', id: 'doc-2' }),
    ];
    expect(summarize(entries, 'proj-1', 'El jardín').documents).toBe(2);
  });

  it('se queda con la fecha de lo más reciente', () => {
    const entries = [
      entry({ id: 'doc-1', cachedAt: '2026-08-20T10:00:00.000Z' }),
      entry({ id: 'doc-2', cachedAt: '2026-08-26T10:00:00.000Z' }),
    ];
    expect(summarize(entries, 'proj-1', 'El jardín').cachedAt).toBe('2026-08-26T10:00:00.000Z');
  });

  it('ignora lo de otras obras', () => {
    const entries = [entry(), entry({ id: 'otro', projectId: 'proj-2' })];
    expect(summarize(entries, 'proj-1', 'El jardín').documents).toBe(1);
  });
});
