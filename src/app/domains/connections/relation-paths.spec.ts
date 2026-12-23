import { describe, expect, it } from 'vitest';

import {
  PathEdge,
  PathNode,
  describePath,
  findRelationPath,
  neighboursOf,
} from './relation-paths';

/**
 * Un camino se lee; una madeja no. Estos tests vigilan las dos cosas que hacen
 * que se lea: que sea **el más corto** —uno largo es cierto y no informa— y que
 * la etiqueta esté orientada según por dónde se pasa, porque «hermana de» leído
 * al revés dice otra cosa.
 */

const nodes: PathNode[] = [
  { entityId: 'elena', name: 'Elena' },
  { entityId: 'marcus', name: 'Marcus' },
  { entityId: 'vega', name: 'Comandante Vega' },
  { entityId: 'aldo', name: 'Aldo' },
  { entityId: 'sola', name: 'Nahia' },
];

const edges: PathEdge[] = [
  {
    sourceEntityId: 'elena', targetEntityId: 'marcus',
    relationType: 'HERMANA_DE', sourceLabel: 'hermana de', targetLabel: 'hermano de',
  },
  {
    sourceEntityId: 'marcus', targetEntityId: 'vega',
    relationType: 'SIRVIO_BAJO', sourceLabel: 'sirvió bajo', targetLabel: 'comandó a',
  },
  { sourceEntityId: 'vega', targetEntityId: 'aldo', relationType: 'DESCONFIA_DE' },
];

describe('encontrar el camino', () => {
  it('lo encuentra a un salto', () => {
    const path = findRelationPath('elena', 'marcus', nodes, edges)!;
    expect(path.length).toBe(1);
    expect(describePath(path)).toBe('Elena → hermana de → Marcus');
  });

  it('lo encuentra atravesando a un tercero', () => {
    const path = findRelationPath('elena', 'vega', nodes, edges)!;
    expect(path.length).toBe(2);
    expect(describePath(path)).toBe('Elena → hermana de → Marcus → sirvió bajo → Comandante Vega');
  });

  it('recorre la relación también al revés', () => {
    // Las relaciones no tienen un sentido «bueno»: quien comandó a Marcus está
    // tan conectada con él como él con ella.
    const path = findRelationPath('vega', 'elena', nodes, edges)!;
    expect(describePath(path)).toBe('Comandante Vega → comandó a → Marcus → hermano de → Elena');
  });

  it('devuelve nada cuando no hay camino', () => {
    expect(findRelationPath('elena', 'sola', nodes, edges)).toBeNull();
  });

  it('devuelve nada si se pregunta por una entidad consigo misma', () => {
    expect(findRelationPath('elena', 'elena', nodes, edges)).toBeNull();
  });

  it('devuelve nada si alguno de los dos no existe', () => {
    expect(findRelationPath('elena', 'fantasma', nodes, edges)).toBeNull();
    expect(findRelationPath('fantasma', 'elena', nodes, edges)).toBeNull();
  });
});

describe('el más corto, no cualquiera', () => {
  it('prefiere el atajo cuando existe', () => {
    // Con el rodeo declarado ANTES que el atajo: si se explorase en
    // profundidad en vez de en anchura, saldría el largo.
    const conAtajo: PathEdge[] = [
      ...edges,
      { sourceEntityId: 'elena', targetEntityId: 'vega', relationType: 'CONOCE_A' },
    ];
    const path = findRelationPath('elena', 'vega', nodes, conAtajo)!;
    expect(path.length).toBe(1);
    expect(describePath(path)).toBe('Elena → conoce a → Comandante Vega');
  });

  it('se rinde más allá del límite en vez de decir una obviedad', () => {
    // «Conoce a alguien que conoce a alguien que…» es cierto y no informa.
    const cadena: PathNode[] = Array.from({ length: 8 }, (_, i) => ({ entityId: `n${i}`, name: `N${i}` }));
    const enlaces: PathEdge[] = cadena.slice(0, -1).map((node, i) => ({
      sourceEntityId: node.entityId, targetEntityId: `n${i + 1}`, relationType: 'CONOCE_A',
    }));
    expect(findRelationPath('n0', 'n3', cadena, enlaces)!.length).toBe(3);
    expect(findRelationPath('n0', 'n7', cadena, enlaces)).toBeNull();
  });

  it('no se queda dando vueltas en un ciclo', () => {
    const ciclo: PathEdge[] = [
      { sourceEntityId: 'elena', targetEntityId: 'marcus', relationType: 'CONOCE_A' },
      { sourceEntityId: 'marcus', targetEntityId: 'elena', relationType: 'CONOCE_A' },
      { sourceEntityId: 'marcus', targetEntityId: 'vega', relationType: 'CONOCE_A' },
    ];
    expect(findRelationPath('elena', 'vega', nodes, ciclo)!.length).toBe(2);
  });
});

describe('cómo se lee', () => {
  it('cae al tipo de relación cuando el escritor no puso etiqueta', () => {
    const path = findRelationPath('vega', 'aldo', nodes, edges)!;
    expect(describePath(path)).toBe('Comandante Vega → desconfia de → Aldo');
  });

  it('no inventa una lectura para una relación sin nombre', () => {
    const anonima: PathEdge[] = [{ sourceEntityId: 'elena', targetEntityId: 'marcus', relationType: '' }];
    const path = findRelationPath('elena', 'marcus', nodes, anonima)!;
    expect(describePath(path)).toBe('Elena → se relaciona con → Marcus');
  });

  it('no describe nada cuando no hay pasos', () => {
    expect(describePath({ steps: [], length: 0 })).toBe('');
  });
});

describe('con quién está conectada', () => {
  it('ordena por cercanía', () => {
    const found = neighboursOf('elena', nodes, edges);
    expect(found.map(entry => entry.node.name)).toEqual(['Marcus', 'Comandante Vega', 'Aldo']);
    expect(found.map(entry => entry.path.length)).toEqual([1, 2, 3]);
  });

  it('deja fuera a quien no está conectado', () => {
    expect(neighboursOf('elena', nodes, edges).map(e => e.node.name)).not.toContain('Nahia');
  });

  it('no se incluye a sí misma', () => {
    expect(neighboursOf('elena', nodes, edges).map(e => e.node.entityId)).not.toContain('elena');
  });

  it('ignora una arista que apunta a alguien que ya no está', () => {
    // Una entidad archivada sale del reparto pero su arista puede quedar.
    const huerfana: PathEdge[] = [
      ...edges,
      { sourceEntityId: 'elena', targetEntityId: 'borrada', relationType: 'CONOCE_A' },
    ];
    const found = neighboursOf('elena', nodes, huerfana);
    expect(found.map(entry => entry.node.entityId)).not.toContain('borrada');
  });
});
