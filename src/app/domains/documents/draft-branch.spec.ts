import { describe, expect, it } from 'vitest';

import {
  BranchState,
  DEFAULT_MAIN_NAME,
  MAX_BRANCHES,
  canCreateBranch,
  compareBranches,
  createBranch,
  deleteBranch,
  emptyBranchState,
  promoteBranch,
  readBranchState,
  renameBranch,
  writeBranchState,
} from './draft-branch.models';

const NOW = new Date('2026-08-09T12:00:00.000Z');

function stateWith(...names: string[]): BranchState {
  return names.reduce<BranchState>(
    (state, name, index) => createBranch(
      state,
      { name, text: `Texto ${index}`, wordCount: 2 },
      NOW,
    ),
    emptyBranchState(),
  );
}

describe('branch storage', () => {
  it('reads an empty state from a document with no branches', () => {
    expect(readBranchState(null)).toEqual({ mainName: DEFAULT_MAIN_NAME, branches: [] });
    expect(readBranchState({})).toEqual({ mainName: DEFAULT_MAIN_NAME, branches: [] });
  });

  it('round-trips through document metadata without disturbing siblings', () => {
    const state = stateWith('Final oscuro');
    const metadata = writeBranchState({ importedFromArchive: true }, state);

    expect(metadata['importedFromArchive']).toBe(true);
    expect(readBranchState(metadata).branches[0].name).toBe('Final oscuro');
  });

  it('discards malformed branch entries rather than failing the document', () => {
    const state = readBranchState({
      branches: { mainName: 'Principal', list: ['nope', {}, { id: 'b1', name: 'Buena', text: 'Hola' }] },
    });

    expect(state.branches).toHaveLength(1);
    expect(state.branches[0].name).toBe('Buena');
  });

  it('derives a word count when the stored one is missing', () => {
    const state = readBranchState({
      branches: { list: [{ id: 'b1', text: 'una dos tres' }] },
    });

    expect(state.branches[0].wordCount).toBe(3);
  });
});

describe('creating variants', () => {
  it('captures the current text under a name', () => {
    const state = createBranch(emptyBranchState(), { name: 'Elena sobrevive', text: 'Vive.', wordCount: 1 }, NOW);

    expect(state.branches).toHaveLength(1);
    expect(state.branches[0]).toMatchObject({ name: 'Elena sobrevive', text: 'Vive.', wordCount: 1 });
  });

  it('names an unnamed variant rather than creating a blank row', () => {
    const state = createBranch(emptyBranchState(), { name: '   ', text: 'x', wordCount: 1 }, NOW);
    expect(state.branches[0].name).toBe('Variante 1');
  });

  it('stops offering new variants at the cap', () => {
    const full = stateWith(...Array.from({ length: MAX_BRANCHES }, (_, i) => `V${i}`));

    expect(canCreateBranch(full)).toBe(false);
    expect(canCreateBranch(stateWith('sola'))).toBe(true);
  });
});

describe('promotion safety', () => {
  it('makes the chosen variant live', () => {
    const state = stateWith('Final oscuro');
    const target = state.branches[0];

    const result = promoteBranch(state, target.id, { text: 'Final original', wordCount: 2 }, NOW);

    expect(result).not.toBeNull();
    expect(result?.nextMainText).toBe(target.text);
    expect(result?.nextMainName).toBe('Final oscuro');
    expect(result?.state.mainName).toBe('Final oscuro');
  });

  it('always preserves the previous main as a variant', () => {
    const state = stateWith('Final oscuro');
    const result = promoteBranch(state, state.branches[0].id, { text: 'Final original', wordCount: 2 }, NOW);

    const preserved = result?.state.branches.find(branch => branch.wasMain);
    expect(preserved).toBeDefined();
    expect(preserved?.text).toBe('Final original');
    expect(preserved?.name).toBe(DEFAULT_MAIN_NAME);
  });

  it('removes the promoted variant from the list so it is not duplicated', () => {
    const state = stateWith('Final oscuro');
    const promotedId = state.branches[0].id;
    const result = promoteBranch(state, promotedId, { text: 'Original', wordCount: 1 }, NOW);

    expect(result?.state.branches.some(branch => branch.id === promotedId)).toBe(false);
    expect(result?.state.branches).toHaveLength(1);
  });

  it('returns null for a branch that no longer exists', () => {
    expect(promoteBranch(stateWith('A'), 'missing', { text: 'x', wordCount: 1 }, NOW)).toBeNull();
  });
});

describe('explicit removal and renaming', () => {
  it('deletes only when asked, by id', () => {
    const state = stateWith('A', 'B');
    const next = deleteBranch(state, state.branches[0].id);

    expect(next.branches).toHaveLength(1);
    expect(next.branches[0].name).toBe('B');
  });

  it('ignores a rename to blank rather than erasing the label', () => {
    const state = stateWith('Final oscuro');
    const next = renameBranch(state, state.branches[0].id, '   ');

    expect(next.branches[0].name).toBe('Final oscuro');
  });
});

describe('comparison', () => {
  it('aligns paragraphs and marks what changed', () => {
    const comparison = compareBranches(
      { name: 'Principal', text: 'Uno\n\nDos\n\nTres' },
      { name: 'Final oscuro', text: 'Uno\n\nDos cambiado' },
    );

    expect(comparison.rows.map(row => row.status)).toEqual(['SAME', 'CHANGED', 'ONLY_LEFT']);
  });

  it('reports the word difference between versions', () => {
    const comparison = compareBranches(
      { name: 'A', text: 'una dos' },
      { name: 'B', text: 'una dos tres cuatro' },
    );

    expect(comparison.leftWords).toBe(2);
    expect(comparison.rightWords).toBe(4);
    expect(comparison.wordDelta).toBe(2);
  });

  it('handles an empty variant without crashing', () => {
    const comparison = compareBranches({ name: 'A', text: '' }, { name: 'B', text: 'algo' });

    expect(comparison.leftWords).toBe(0);
    expect(comparison.rows[0].status).toBe('ONLY_RIGHT');
  });
});
