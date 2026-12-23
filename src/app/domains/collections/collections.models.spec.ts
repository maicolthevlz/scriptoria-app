import { describe, expect, it } from 'vitest';
import {
  COLLECTION_COLORS,
  COLLECTION_ICONS,
  DEFAULT_COLLECTION_COLOR,
  DEFAULT_COLLECTION_ICON,
  applySingleCollection,
  defaultCollection,
  moveProjectInList,
  sanitizeCollection,
  sanitizeName,
} from './collections.models';

describe('collections models', () => {
  it('creates a safe default collection', () => {
    const collection = defaultCollection('Saga principal');
    expect(collection.name).toBe('Saga principal');
    expect(collection.color).toBe(DEFAULT_COLLECTION_COLOR);
    expect(collection.icon).toBe(DEFAULT_COLLECTION_ICON);
    expect(collection.projectIds).toEqual([]);
  });

  it('trims and caps names', () => {
    expect(sanitizeName('  Mi   saga  ')).toBe('Mi saga');
    expect(sanitizeName('x'.repeat(100)).length).toBe(60);
    expect(sanitizeName('   ')).toBe('');
  });

  it('rejects unrecoverable payloads', () => {
    expect(sanitizeCollection(null)).toBeNull();
    expect(sanitizeCollection([])).toBeNull();
    expect(sanitizeCollection({ id: 'a' })).toBeNull();
    expect(sanitizeCollection({ id: 'a', name: '   ' })).toBeNull();
  });

  it('repairs colors, icons and duplicate or invalid project ids', () => {
    const clean = sanitizeCollection({
      id: 'a',
      name: 'Saga',
      color: 'red',
      icon: 'rocket',
      projectIds: ['p1', 42, 'p1', '', 'p2'],
    });
    expect(clean).toMatchObject({
      id: 'a',
      name: 'Saga',
      color: DEFAULT_COLLECTION_COLOR,
      icon: DEFAULT_COLLECTION_ICON,
      projectIds: ['p1', 'p2'],
    });
  });

  it('keeps approved colors and icons untouched', () => {
    const color = COLLECTION_COLORS[2] ?? DEFAULT_COLLECTION_COLOR;
    const icon = COLLECTION_ICONS[1] ?? DEFAULT_COLLECTION_ICON;
    const clean = sanitizeCollection({ id: 'a', name: 'Saga', color, icon, projectIds: [] });
    expect(clean).toMatchObject({ color, icon });
  });

  it('moves projects one slot without duplicating', () => {
    expect(moveProjectInList(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c']);
    expect(moveProjectInList(['a', 'b', 'c'], 'b', 1)).toEqual(['a', 'c', 'b']);
    expect(moveProjectInList(['a', 'b', 'c'], 'a', -1)).toEqual(['a', 'b', 'c']);
    expect(moveProjectInList(['a', 'b', 'c'], 'c', 1)).toEqual(['a', 'b', 'c']);
    expect(moveProjectInList(['a', 'b'], 'zzz', 1)).toEqual(['a', 'b']);
  });

  it('keeps a project in at most one collection, moving it', () => {
    const a = { ...defaultCollection('A'), id: 'a', projectIds: ['p1', 'p2'] };
    const b = { ...defaultCollection('B'), id: 'b', projectIds: [] };
    const moved = applySingleCollection([a, b], 'b', 'p1');
    expect(moved.movedFromId).toBe('a');
    expect(moved.collections.find(c => c.id === 'a')?.projectIds).toEqual(['p2']);
    expect(moved.collections.find(c => c.id === 'b')?.projectIds).toEqual(['p1']);
  });

  it('adds fresh projects without reporting a move', () => {
    const a = { ...defaultCollection('A'), id: 'a', projectIds: [] };
    const added = applySingleCollection([a], 'a', 'p9');
    expect(added.movedFromId).toBeNull();
    expect(added.collections[0]?.projectIds).toEqual(['p9']);
  });

  it('never duplicates when re-adding to the same collection', () => {
    const a = { ...defaultCollection('A'), id: 'a', projectIds: ['p1'] };
    const again = applySingleCollection([a], 'a', 'p1');
    expect(again.movedFromId).toBeNull();
    expect(again.collections[0]?.projectIds).toEqual(['p1']);
  });
});
