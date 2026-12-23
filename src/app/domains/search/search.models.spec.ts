import { describe, expect, it } from 'vitest';
import { buildSearchSnippet, searchImagePlaceholder, searchResultRoute } from './search.models';

describe('global search helpers', () => {
  it('routes every result to its real workspace', () => {
    expect(searchResultRoute('p', { resultType: 'ENTITY', targetId: 'c', entityNavigation: { workspace: 'CHARACTERS', moduleId: null } })).toEqual(['/projects', 'p', 'characters', 'c']);
    expect(searchResultRoute('p', { resultType: 'ENTITY', targetId: 'x', entityNavigation: { workspace: 'WORLDBUILDING', moduleId: null } })).toEqual(['/projects', 'p', 'worldbuilding', 'x']);
    expect(searchResultRoute('p', { resultType: 'ENTITY', targetId: 'n', entityNavigation: { workspace: 'MODULE', moduleId: 'm' } })).toEqual(['/projects', 'p', 'modules', 'm', 'entities', 'n']);
    expect(searchResultRoute('p', { resultType: 'DOCUMENT', targetId: 'd', entityNavigation: null })).toEqual(['/projects', 'p', 'documents', 'd']);
    expect(searchResultRoute('p', { resultType: 'TIMELINE_EVENT', targetId: 'e', entityNavigation: null })).toEqual(['/projects', 'p', 'timeline', 'e']);
  });

  it('centers long snippets around the matching text', () => {
    const snippet = buildSearchSnippet([`Una introducción muy larga ${'antes '.repeat(20)}dragón ${'después '.repeat(20)}`], 'dragón', 80);
    expect(snippet).toContain('dragón');
    expect(snippet.startsWith('...')).toBe(true);
    expect(snippet.length).toBeLessThanOrEqual(86);
  });

  it('provides textual image placeholders', () => {
    expect(searchImagePlaceholder('ENTITY', 'CHARACTER')).toBe('CH');
    expect(searchImagePlaceholder('QUICK_IDEA', 'GENERAL')).toBe('IDEA');
  });
});
