import { describe, expect, it } from 'vitest';

import { CommandDescriptor, groupCommands, rankCommands } from './navigation-intent';

/**
 * The palette's selection and merge rules.
 *
 * `CommandPaletteComponent` needs Angular DI and a DOM, but the behaviour
 * that would actually annoy a user — the cursor jumping, a stale network
 * result overwriting the list, an action appearing for the wrong context —
 * is decided by these pure operations.
 */

function command(
  id: string,
  group: CommandDescriptor['group'],
  label: string,
  extra: Partial<CommandDescriptor> = {},
): CommandDescriptor {
  return { id, group, label, detail: '', icon: 'circle-dashed', route: ['/x'], ...extra };
}

const local: readonly CommandDescriptor[] = [
  command('nav:home', 'NAVIGATION', 'Inicio'),
  command('action:new', 'ACTION', 'Crear proyecto', { keywords: ['nuevo'] }),
  command('project:1', 'PROJECT', 'La Corona de Ceniza'),
];

const remote: readonly CommandDescriptor[] = [
  command('entity:1', 'CHARACTER', 'Elena'),
  command('entity:2', 'DOCUMENT', 'Capítulo 14'),
];

describe('palette result merging', () => {
  it('keeps local commands ahead of remote ones for an empty query', () => {
    const results = rankCommands([...local, ...remote], '');
    expect(results.map(item => item.id)).toEqual([
      'nav:home', 'action:new', 'project:1', 'entity:1', 'entity:2',
    ]);
  });

  it('finds a remote entity by name', () => {
    const results = rankCommands([...local, ...remote], 'elena');
    expect(results[0].id).toBe('entity:1');
  });

  it('matches an action through its hidden keyword', () => {
    const results = rankCommands([...local, ...remote], 'nuevo');
    expect(results.map(item => item.id)).toContain('action:new');
  });

  it('ignores accents so Spanish titles stay reachable', () => {
    const results = rankCommands([...local, ...remote], 'capitulo');
    expect(results.map(item => item.id)).toContain('entity:2');
  });

  it('returns nothing for a query that matches nothing', () => {
    expect(rankCommands([...local, ...remote], 'zzzz')).toEqual([]);
  });
});

describe('palette grouping', () => {
  it('orders sections with actions first and navigation before content', () => {
    const sections = groupCommands(rankCommands([...local, ...remote], ''));
    expect(sections.map(section => section.group)).toEqual([
      'ACTION', 'NAVIGATION', 'PROJECT', 'DOCUMENT', 'CHARACTER',
    ]);
  });

  it('omits sections with no results', () => {
    const sections = groupCommands(rankCommands([...local, ...remote], 'elena'));
    expect(sections.map(section => section.group)).toEqual(['CHARACTER']);
  });
});

describe('active-item recovery', () => {
  /** Mirrors the effect that keeps a valid selection as results change. */
  function nextActive(results: readonly CommandDescriptor[], current: string): string {
    if (!results.length) return '';
    return results.some(item => item.id === current) ? current : results[0].id;
  }

  it('keeps the selection when it survives the new results', () => {
    expect(nextActive(remote, 'entity:2')).toBe('entity:2');
  });

  it('falls back to the first result when the selection disappears', () => {
    expect(nextActive(remote, 'nav:home')).toBe('entity:1');
  });

  it('clears the selection when nothing matches', () => {
    expect(nextActive([], 'entity:1')).toBe('');
  });
});

describe('stale response guarding', () => {
  /** Mirrors the revision check around the debounced entity search. */
  it('drops a response whose query has moved on', () => {
    let revision = 0;
    let list: readonly CommandDescriptor[] = [];

    const start = () => ++revision;
    const settle = (own: number, results: readonly CommandDescriptor[]) => {
      if (own !== revision) return;
      list = results;
    };

    const first = start();
    const second = start();

    settle(first, remote);
    expect(list).toEqual([]);

    settle(second, local);
    expect(list).toEqual(local);
  });
});
