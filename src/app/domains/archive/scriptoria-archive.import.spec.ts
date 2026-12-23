import { describe, expect, it } from 'vitest';

import { orderByDependency } from './scriptoria-archive.service';

interface TestDocument {
  readonly key: string;
  readonly parentKey: string | null;
  readonly title: string;
}

function doc(key: string, parentKey: string | null, title = key): TestDocument {
  return { key, parentKey, title };
}

/**
 * The importer creates documents one at a time against a live database, so
 * the ordering rule is the part worth testing in isolation: get it wrong and
 * a chapter is created before the act it belongs to, and the hierarchy the
 * author spent months building silently flattens.
 */
describe('import ordering', () => {
  it('emits every parent before its children', () => {
    const ordered = orderByDependency([
      doc('d3', 'd2', 'Escena'),
      doc('d1', null, 'Acto'),
      doc('d2', 'd1', 'Capítulo'),
    ]);

    expect(ordered.map(item => item.key)).toEqual(['d1', 'd2', 'd3']);
  });

  it('keeps sibling order stable within a parent', () => {
    const ordered = orderByDependency([
      doc('d1', null),
      doc('d2', 'd1'),
      doc('d3', 'd1'),
      doc('d4', 'd1'),
    ]);

    expect(ordered.map(item => item.key)).toEqual(['d1', 'd2', 'd3', 'd4']);
  });

  it('handles several independent roots', () => {
    const ordered = orderByDependency([
      doc('a1', null),
      doc('b1', null),
      doc('b2', 'b1'),
      doc('a2', 'a1'),
    ]);

    expect(ordered.map(item => item.key)).toEqual(['a1', 'a2', 'b1', 'b2']);
  });

  it('imports an orphan flat rather than dropping the chapter', () => {
    const ordered = orderByDependency([
      doc('d1', null, 'Acto'),
      doc('d9', 'missing', 'Capítulo huérfano'),
    ]);

    expect(ordered).toHaveLength(2);
    const orphan = ordered.find(item => item.key === 'd9');
    expect(orphan?.parentKey).toBeNull();
  });

  it('breaks a reference cycle instead of looping forever', () => {
    const ordered = orderByDependency([
      doc('d1', 'd2'),
      doc('d2', 'd1'),
    ]);

    expect(ordered).toHaveLength(2);
    // Neither can be reached from a root, so both are flattened.
    expect(ordered.every(item => item.parentKey === null)).toBe(true);
  });

  it('handles a self-parenting document', () => {
    const ordered = orderByDependency([doc('d1', 'd1')]);

    expect(ordered).toHaveLength(1);
    expect(ordered[0].parentKey).toBeNull();
  });

  it('returns nothing for an empty manuscript', () => {
    expect(orderByDependency([])).toEqual([]);
  });
});
