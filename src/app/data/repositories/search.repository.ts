import { GlobalSearchPage } from '../../domains/search/search.models';

export const DEFAULT_SEARCH_PAGE_SIZE = 20;
export const MAX_SEARCH_PAGE_SIZE = 50;

export interface GlobalSearchQuery {
  projectId: string;
  term: string;
  page?: number;
  pageSize?: number;
  /** Owned by the visible search interaction; cancelled terms must not keep fetching. */
  signal?: AbortSignal;
}

export interface SearchPagination {
  page: number;
  pageSize: number;
  from: number;
  scanEnd: number;
}

export function normalizeSearchPagination(requestedPage?: number, requestedPageSize?: number): SearchPagination {
  const page = Number.isSafeInteger(requestedPage) && requestedPage! >= 0 ? requestedPage! : 0;
  const pageSize = Number.isSafeInteger(requestedPageSize)
    ? Math.min(MAX_SEARCH_PAGE_SIZE, Math.max(1, requestedPageSize!))
    : DEFAULT_SEARCH_PAGE_SIZE;
  const from = page * pageSize;
  const scanEnd = from + pageSize;
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(scanEnd)) throw new RangeError('Search pagination exceeds the safe integer limit.');
  return { page, pageSize, from, scanEnd };
}

/** Makes a user term safe for a PostgREST `.or()` filter value. */
export function searchFilterValue(term: string): string {
  return term.trim().replaceAll('%', '\\%').replaceAll('_', '\\_').replace(/[,.()]/gu, ' ');
}

export abstract class SearchRepository {
  abstract search(query: GlobalSearchQuery): Promise<GlobalSearchPage>;
}
