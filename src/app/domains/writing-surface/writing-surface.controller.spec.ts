import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ReferenceSuggestionService } from './reference-suggestion.service';
import { SuggestionState, SuggestionTrigger } from './suggestion.plugin';
import { WritingSurfaceController, WritingSurfaceHost } from './writing-surface.controller';
import { ProjectTag, ReferenceCandidate } from './writing-surface.models';

const PROJECT = 'project-1';

const candidate = (name: string, entityId: string, typeKey = 'CHARACTER'): ReferenceCandidate => ({
  entityId,
  name,
  kind: typeKey === 'PLACE' ? 'LOCATION' : 'CHARACTER',
  typeKey,
  summary: '',
  thumbnailUrl: null,
});

const tagOf = (slug: string): ProjectTag => ({
  id: `tag-${slug}`, projectId: PROJECT, slug, label: slug, color: null,
});

function state(trigger: SuggestionTrigger, query: string): SuggestionState {
  return { trigger, query, from: 10, to: 10 + query.length + 1, rect: null };
}

/** Records what the editor was asked to do, without a real ProseMirror view. */
function makeHost() {
  const calls = {
    references: [] as { range: unknown; attrs: unknown }[],
    tags: [] as { range: unknown; attrs: unknown }[],
    commands: [] as string[],
    creates: [] as { kind: string; name: string }[],
    dividers: 0,
    dismissals: 0,
  };
  const host: WritingSurfaceHost = {
    projectId: PROJECT,
    insertReference: (range, attrs) => void calls.references.push({ range, attrs }),
    insertTag: (range, attrs) => void calls.tags.push({ range, attrs }),
    clearRange: () => {},
    insertDivider: () => void (calls.dividers += 1),
    dismiss: () => void (calls.dismissals += 1),
    runCommand: command => void calls.commands.push(command),
    createEntity: (kind, name) => void calls.creates.push({ kind, name }),
  };
  return { host, calls };
}

function makeSuggestions(overrides: Partial<ReferenceSuggestionService> = {}) {
  const service = {
    suggest: vi.fn<(projectId: string, query: string) => ReferenceCandidate[] | null>(() => []),
    suggestTags: vi.fn<(projectId: string, query: string) => ProjectTag[]>(() => []),
    searchRemote: vi.fn(),
    cancelRemote: vi.fn(),
    ...overrides,
  };
  return service as unknown as ReferenceSuggestionService & typeof service;
}

describe('WritingSurfaceController — @ references', () => {
  let host: WritingSurfaceHost;
  let calls: ReturnType<typeof makeHost>['calls'];

  beforeEach(() => {
    ({ host, calls } = makeHost());
  });

  it('offers matching entities and inserts the one that is picked', () => {
    const suggestions = makeSuggestions({
      suggest: vi.fn(() => [candidate('María', 'entity-1')]),
    });
    const controller = new WritingSurfaceController(suggestions, host);

    controller.onSuggestion(state('@', 'mar'));
    expect(controller.items()[0].label).toBe('María');

    controller.pick(0);
    expect(calls.references).toEqual([{
      range: { from: 10, to: 14 },
      attrs: { entityId: 'entity-1', typeKey: 'CHARACTER', label: 'María' },
    }]);
  });

  it('inserts a place reference with the PLACE type key, not LOCATION', () => {
    const suggestions = makeSuggestions({
      suggest: vi.fn(() => [candidate('Castillo de Eryndor', 'place-1', 'PLACE')]),
    });
    const controller = new WritingSurfaceController(suggestions, host);

    controller.onSuggestion(state('@', 'cas'));
    controller.pick(0);
    expect(calls.references[0].attrs).toMatchObject({ typeKey: 'PLACE' });
  });

  it('offers to create an entity the project does not have', () => {
    const controller = new WritingSurfaceController(makeSuggestions(), host);
    controller.onSuggestion(state('@', 'Nuevo'));

    const items = controller.items();
    expect(items.at(-1)?.isCreate).toBe(true);

    controller.pick(items.length - 1);
    expect(calls.creates).toEqual([{ kind: 'CHARACTER', name: 'Nuevo' }]);
  });

  it('does not offer to create a name that already exists exactly', () => {
    const suggestions = makeSuggestions({
      suggest: vi.fn(() => [candidate('María', 'entity-1')]),
    });
    const controller = new WritingSurfaceController(suggestions, host);
    controller.onSuggestion(state('@', 'María'));
    expect(controller.items().some(item => item.isCreate)).toBe(false);
  });

  it('never queries the server while the local catalogue answers', () => {
    // The rule from the brief: no Supabase call per keystroke.
    const suggestions = makeSuggestions({
      suggest: vi.fn(() => [candidate('María', 'entity-1')]),
    });
    const controller = new WritingSurfaceController(suggestions, host);

    for (const query of ['m', 'ma', 'mar', 'mari', 'marí', 'maría']) {
      controller.onSuggestion(state('@', query));
      controller.items();
    }
    expect(suggestions.searchRemote).not.toHaveBeenCalled();
  });
});

describe('WritingSurfaceController — keyboard', () => {
  function openWithThree() {
    const { host, calls } = makeHost();
    const suggestions = makeSuggestions({
      suggest: vi.fn(() => [
        candidate('Ana', 'e1'), candidate('Ane', 'e2'), candidate('Ani', 'e3'),
      ]),
    });
    const controller = new WritingSurfaceController(suggestions, host);
    // An exact match suppresses the "create" row, so the list is the three
    // candidates and nothing else.
    controller.onSuggestion(state('@', 'Ana'));
    expect(controller.items()).toHaveLength(3);
    return { controller, calls };
  }

  // The suite runs in Node with no DOM. The controller reads nothing but
  // `key`, so a literal is a truthful stand-in for a real KeyboardEvent.
  const press = (key: string) => ({ key }) as KeyboardEvent;

  it('moves down and wraps around the end of the list', () => {
    const { controller } = openWithThree();
    expect(controller.onKeyDown(press('ArrowDown'))).toBe(true);
    expect(controller.activeIndex()).toBe(1);

    controller.onKeyDown(press('ArrowDown'));
    controller.onKeyDown(press('ArrowDown'));
    expect(controller.activeIndex()).toBe(0);
  });

  it('wraps backwards from the first row', () => {
    const { controller } = openWithThree();
    controller.onKeyDown(press('ArrowUp'));
    expect(controller.activeIndex()).toBe(2);
  });

  it('Enter picks the highlighted row', () => {
    const { controller, calls } = openWithThree();
    controller.onKeyDown(press('ArrowDown'));
    expect(controller.onKeyDown(press('Enter'))).toBe(true);
    expect(calls.references[0].attrs).toMatchObject({ entityId: 'e2' });
  });

  it('Escape closes the menu and consumes the key', () => {
    // Consuming matters: Escape also exits Writer Mode, and closing a menu
    // must not throw the writer out of the editor.
    const { controller, calls } = openWithThree();
    expect(controller.onKeyDown(press('Escape'))).toBe(true);
    expect(calls.dismissals).toBe(1);
    expect(controller.open()).toBe(false);
  });

  it('ignores keys it does not own, so typing still reaches the document', () => {
    const { controller } = openWithThree();
    expect(controller.onKeyDown(press('a'))).toBe(false);
  });

  it('claims no key at all when the menu is closed', () => {
    const { controller } = openWithThree();
    controller.onSuggestion(null);
    expect(controller.onKeyDown(press('ArrowDown'))).toBe(false);
    expect(controller.onKeyDown(press('Enter'))).toBe(false);
  });

  it('resets the highlight when the query changes', () => {
    const { controller } = openWithThree();
    controller.onKeyDown(press('ArrowDown'));
    controller.onSuggestion(state('@', 'Anas'));
    expect(controller.activeIndex()).toBe(0);
  });
});

describe('WritingSurfaceController — # tags', () => {
  it('inserts an existing tag', () => {
    const { host, calls } = makeHost();
    const suggestions = makeSuggestions({ suggestTags: vi.fn(() => [tagOf('batalla')]) });
    const controller = new WritingSurfaceController(suggestions, host);

    controller.onSuggestion(state('#', 'batalla'));
    const index = controller.items().findIndex(item => !item.isCreate);
    controller.pick(index);
    expect(calls.tags[0].attrs).toEqual({ slug: 'batalla', label: 'batalla' });
  });

  it('creates a normalised slug from what the writer typed', () => {
    const { host, calls } = makeHost();
    const controller = new WritingSurfaceController(makeSuggestions(), host);

    controller.onSuggestion(state('#', 'Plot Twist'));
    controller.pick(0);
    expect(calls.tags[0].attrs).toEqual({ slug: 'plot-twist', label: 'Plot Twist' });
  });

  it('inserts nothing when the text cannot become a slug', () => {
    const { host, calls } = makeHost();
    const controller = new WritingSurfaceController(makeSuggestions(), host);

    controller.onSuggestion(state('#', '!!!'));
    if (controller.items().length) controller.pick(0);
    expect(calls.tags).toEqual([]);
  });
});

describe('WritingSurfaceController — / commands', () => {
  it('hands /imagen to the page', () => {
    const { host, calls } = makeHost();
    const controller = new WritingSurfaceController(makeSuggestions(), host);

    controller.onSuggestion(state('/', 'imagen'));
    controller.pick(0);
    expect(calls.commands).toEqual(['IMAGE']);
  });

  it('inserts a divider directly rather than routing it through the page', () => {
    const { host, calls } = makeHost();
    const controller = new WritingSurfaceController(makeSuggestions(), host);

    controller.onSuggestion(state('/', 'separador'));
    controller.pick(0);
    expect(calls.dividers).toBe(1);
    expect(calls.commands).toEqual([]);
  });

  it('routes each entity command to the page', () => {
    for (const [query, expected] of [['personaje', 'CHARACTER'], ['lugar', 'LOCATION'], ['objeto', 'OBJECT']]) {
      const { host, calls } = makeHost();
      const controller = new WritingSurfaceController(makeSuggestions(), host);
      controller.onSuggestion(state('/', query));
      controller.pick(0);
      expect(calls.commands).toEqual([expected]);
    }
  });

  it('never asks the reference service for command suggestions', () => {
    const suggestions = makeSuggestions();
    const { host } = makeHost();
    const controller = new WritingSurfaceController(suggestions, host);

    controller.onSuggestion(state('/', 'ima'));
    controller.items();
    expect(suggestions.suggest).not.toHaveBeenCalled();
    expect(suggestions.searchRemote).not.toHaveBeenCalled();
  });
});
