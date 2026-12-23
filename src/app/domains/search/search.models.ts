import { EntityNavigation, entityNavigationRoute } from '../../data/repositories/entity-navigation';

export type GlobalSearchResultType = 'ENTITY' | 'DOCUMENT' | 'QUICK_IDEA' | 'TIMELINE_EVENT' | 'STORY_THREAD';

export interface GlobalSearchResult {
  id: string;
  targetId: string;
  resultType: GlobalSearchResultType;
  sourceType: string;
  title: string;
  snippet: string;
  updatedAt: Date;
  imageUrl: string | null;
  imagePlaceholder: string;
  entityNavigation: EntityNavigation | null;
  navigationQueryParams: Readonly<Record<string, string>> | null;
}

export interface GlobalSearchPage {
  items: GlobalSearchResult[];
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export function searchResultRoute(
  projectId: string,
  result: Pick<GlobalSearchResult, 'resultType' | 'targetId' | 'entityNavigation'>,
): readonly string[] | null {
  switch (result.resultType) {
    case 'ENTITY':
      return result.entityNavigation
        ? entityNavigationRoute(projectId, result.targetId, result.entityNavigation)
        : null;
    case 'DOCUMENT': return ['/projects', projectId, 'documents', result.targetId];
    case 'QUICK_IDEA': return ['/projects', projectId, 'ideas'];
    case 'TIMELINE_EVENT': return ['/projects', projectId, 'timeline', result.targetId];
    case 'STORY_THREAD': return ['/projects', projectId, 'plot', result.targetId];
  }
}

export function searchResultQueryParams(
  result: Pick<GlobalSearchResult, 'navigationQueryParams'>,
): Readonly<Record<string, string>> | null {
  return result.navigationQueryParams;
}

export function buildSearchSnippet(values: readonly (string | null | undefined)[], term: string, maxLength = 180): string {
  const text = values.find(value => value?.trim().toLocaleLowerCase().includes(term.trim().toLocaleLowerCase()))
    ?? values.find(value => value?.trim())
    ?? '';
  const compact = text.replace(/\s+/gu, ' ').trim();
  if (compact.length <= maxLength) return compact;
  const needle = term.trim().toLocaleLowerCase();
  const match = compact.toLocaleLowerCase().indexOf(needle);
  const start = match > Math.floor(maxLength / 2) ? Math.max(0, match - Math.floor(maxLength / 3)) : 0;
  const prefix = start > 0 ? '...' : '';
  const end = Math.min(compact.length, start + maxLength);
  return `${prefix}${compact.slice(start, end).trim()}${end < compact.length ? '...' : ''}`;
}

export function searchImagePlaceholder(resultType: GlobalSearchResultType, sourceType: string): string {
  if (resultType === 'ENTITY') return sourceType.slice(0, 2).toLocaleUpperCase();
  return ({ DOCUMENT: 'DOC', QUICK_IDEA: 'IDEA', TIMELINE_EVENT: 'EV', STORY_THREAD: 'TR' } as const)[resultType];
}
