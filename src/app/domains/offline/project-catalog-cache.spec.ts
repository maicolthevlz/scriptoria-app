import { describe, expect, it } from 'vitest';

import type { LibraryEntry } from './offline-library';
import {
  MAX_PROJECT_CARDS,
  projectCardsToWrite,
  rememberProjectCatalog,
  type ProjectCard,
  type ProjectCardStore,
} from './project-catalog-cache';

/**
 * El fallo que estas pruebas fijan se observó en un Samsung Galaxy A14 el 29 de
 * octubre de 2026: la aplicación abría en modo avión, la sesión sobrevivía y la
 * biblioteca salía **vacía** aunque la cuenta tuviera cinco obras.
 *
 * No era pérdida de datos: era ausencia de escritura. Nada recordaba la
 * estantería salvo una descarga manual. Para quien lo mira, las dos cosas son
 * la misma pantalla.
 */
const USER = 'user-1';

function project(id: string, overrides: Partial<ProjectCard> = {}): ProjectCard {
  return {
    id,
    title: `Obra ${id}`,
    projectType: 'NOVEL',
    status: 'ACTIVE',
    createdAt: new Date('2026-10-01T00:00:00.000Z'),
    updatedAt: new Date('2026-10-20T00:00:00.000Z'),
    ...overrides,
  } as ProjectCard;
}

function entry(kind: LibraryEntry['kind'], projectId: string, payload: unknown): LibraryEntry {
  return {
    key: `${USER}:${kind}:${projectId}`,
    userId: USER,
    projectId,
    kind,
    id: projectId,
    payload,
    cachedAt: '2026-10-20T00:00:00.000Z',
  };
}

function store(existing: LibraryEntry[] = []): ProjectCardStore & { written: LibraryEntry[] } {
  const written: LibraryEntry[] = [];
  return {
    written,
    listByUser: async () => existing,
    put: async entries => {
      written.push(...entries);
    },
  };
}

describe('catálogo de obras para la estantería sin conexión', () => {
  it('recuerda una tarjeta por obra cuando no había ninguna', () => {
    const cards = projectCardsToWrite(USER, [project('a'), project('b')], []);
    expect(cards).toHaveLength(2);
    expect(cards.map(card => card.kind)).toEqual(['PROJECT_CARD', 'PROJECT_CARD']);
    expect(cards.map(card => card.key)).toEqual([`${USER}:PROJECT_CARD:a`, `${USER}:PROJECT_CARD:b`]);
  });

  it('NO escribe entradas PROJECT: una tarjeta no puede disfrazarse de descarga', () => {
    // `PROJECT` significa «descargada» y lo consultan `has()` y la lista de
    // descargas. Si esta prueba falla, la aplicación le estará diciendo al
    // escritor que lleva encima obras que no tiene.
    const cards = projectCardsToWrite(USER, [project('a')], []);
    expect(cards.every(card => card.kind !== 'PROJECT')).toBe(true);
  });

  it('no reescribe una tarjeta que no ha cambiado', () => {
    const first = projectCardsToWrite(USER, [project('a')], []);
    const second = projectCardsToWrite(USER, [project('a')], first);
    expect(second).toHaveLength(0);
  });

  it('reescribe cuando cambia algo visible del lomo', () => {
    const first = projectCardsToWrite(USER, [project('a')], []);
    const renamed = projectCardsToWrite(USER, [project('a', { title: 'Otro título' })], first);
    expect(renamed).toHaveLength(1);
  });

  it('no resucita una obra con borrado confirmado', () => {
    // Un `PROJECT_DELETION` es una tumba. Una respuesta antigua del servidor no
    // puede devolver la obra a la estantería.
    const graves = [entry('PROJECT_DELETION', 'a', { deleted: true })];
    expect(projectCardsToWrite(USER, [project('a'), project('b')], graves).map(card => card.projectId))
      .toEqual(['b']);
  });

  it('descarta obras sin identidad utilizable en lugar de guardarlas a medias', () => {
    const malformed = [
      { id: '', title: 'sin id' } as ProjectCard,
      { id: 'c', title: 42 } as unknown as ProjectCard,
      project('d'),
    ];
    expect(projectCardsToWrite(USER, malformed, []).map(card => card.projectId)).toEqual(['d']);
  });

  it('acota el número de tarjetas: es una estantería, no un respaldo', () => {
    const many = Array.from({ length: MAX_PROJECT_CARDS + 25 }, (_, index) => project(`p${index}`));
    expect(projectCardsToWrite(USER, many, [])).toHaveLength(MAX_PROJECT_CARDS);
  });

  it('no guarda texto narrativo en la tarjeta', () => {
    const withProse = project('a', {
      description: 'Elena cerró la puerta del faro y supo que nadie volvería a encenderlo.',
    } as Partial<ProjectCard>);
    const [card] = projectCardsToWrite(USER, [withProse], []);
    expect(JSON.stringify(card)).not.toContain('faro');
  });

  it('normaliza las fechas a ISO para que sobrevivan al viaje por SQLite', () => {
    const [card] = projectCardsToWrite(USER, [project('a')], []);
    const payload = (card.payload as { project: Record<string, unknown> }).project;
    expect(payload['updatedAt']).toBe('2026-10-20T00:00:00.000Z');
    expect(payload['createdAt']).toBe('2026-10-01T00:00:00.000Z');
  });

  it('sobrevive a una fecha inválida sin lanzar', () => {
    const broken = project('a', { updatedAt: 'no soy una fecha' as unknown as Date });
    expect(() => projectCardsToWrite(USER, [broken], [])).not.toThrow();
  });
});

describe('rememberProjectCatalog: nunca puede romper una lectura con red', () => {
  it('escribe las tarjetas que faltan', async () => {
    const target = store();
    await expect(rememberProjectCatalog(target, USER, [project('a'), project('b')])).resolves.toBe(2);
    expect(target.written).toHaveLength(2);
  });

  it('no escribe nada sin sesión', async () => {
    const target = store();
    await expect(rememberProjectCatalog(target, null, [project('a')])).resolves.toBe(0);
    expect(target.written).toHaveLength(0);
  });

  it('no escribe nada con una lista vacía', async () => {
    const target = store();
    await expect(rememberProjectCatalog(target, USER, [])).resolves.toBe(0);
  });

  it('se traga un fallo de lectura de la biblioteca', async () => {
    const broken: ProjectCardStore = {
      listByUser: async () => {
        throw new Error('IndexedDB no responde');
      },
      put: async () => undefined,
    };
    await expect(rememberProjectCatalog(broken, USER, [project('a')])).resolves.toBe(0);
  });

  it('se traga un fallo de escritura: la biblioteca con red debe seguir pintándose', async () => {
    // Es el contrato que permite llamarla con `void` desde el camino de lectura.
    const broken: ProjectCardStore = {
      listByUser: async () => [],
      put: async () => {
        throw new Error('disco lleno');
      },
    };
    await expect(rememberProjectCatalog(broken, USER, [project('a')])).resolves.toBe(0);
  });

  it('preserva la descarga existente: la tarjeta va en otra clave', async () => {
    // Si esta prueba falla, listar obras online borraría el contenido
    // descargado de una obra, que es pérdida de datos real.
    const downloaded = entry('PROJECT', 'a', { project: project('a'), modules: [{ id: 'm1' }] });
    const target = store([downloaded]);
    await rememberProjectCatalog(target, USER, [project('a')]);
    expect(target.written.every(row => row.key !== downloaded.key)).toBe(true);
    expect(target.written[0]?.key).toBe(`${USER}:PROJECT_CARD:a`);
  });
});
