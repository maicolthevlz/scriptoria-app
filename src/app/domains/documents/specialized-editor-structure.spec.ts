import { describe, expect, it } from 'vitest';

import {
  createSpecializedStructureItem,
  moveSpecializedStructureItem,
  normalizeSpecializedStructureItems,
  removeSpecializedStructureItem,
  updateSpecializedStructureItem,
} from './specialized-editor-structure';

describe('specialized editor structure', () => {
  it('creates stable items and advances the persisted sequence', () => {
    const first = createSpecializedStructureItem([], undefined, 'PANEL', { title: 'Panel 1' });
    const second = createSpecializedStructureItem([first.item], first.nextSequence, 'PANEL', { title: 'Panel 2' });

    expect(first.item.id).toBe('panel-1');
    expect(second.item.id).toBe('panel-2');
    expect(second.nextSequence).toBe(3);
  });

  it('updates, reorders and removes without mutating the source list', () => {
    const source = [
      createSpecializedStructureItem([], 1, 'AUDIO_CUE', { title: 'Entrada' }).item,
      createSpecializedStructureItem([], 2, 'MUSIC', { title: 'Cortina' }).item,
    ];
    const updated = updateSpecializedStructureItem(source, 0, { timing: '04:32', detail: 'Voz en off' });
    const moved = moveSpecializedStructureItem(updated, 0, 1);
    const removed = removeSpecializedStructureItem(moved, 1);

    expect(source[0].timing).toBe('');
    expect(moved.map(item => item.title)).toEqual(['Cortina', 'Entrada']);
    expect(removed.map(item => item.title)).toEqual(['Cortina']);
  });

  it('discards malformed or duplicate persisted items', () => {
    expect(normalizeSpecializedStructureItems([
      { id: 'panel-1', kind: 'PANEL', title: 'Uno', detail: '', timing: '' },
      { id: 'panel-1', kind: 'PANEL', title: 'Duplicado' },
      { id: 'bad', kind: 'UNKNOWN', title: 'No valido' },
    ])).toEqual([
      { id: 'panel-1', kind: 'PANEL', title: 'Uno', detail: '', timing: '' },
    ]);
  });
});
