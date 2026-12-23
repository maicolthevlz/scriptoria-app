import {
  ProjectActivity,
  ProjectActivityPage,
  ProjectDashboard,
  ProjectModuleInsight,
  ProjectResume,
} from '../../domains/projects/project-insights.models';

export const DEFAULT_ACTIVITY_PAGE_SIZE = 20;
export const MAX_ACTIVITY_PAGE_SIZE = 50;

export interface ProjectActivityQuery {
  projectId: string;
  page?: number;
  pageSize?: number;
}

export interface ActivityPagination {
  page: number;
  pageSize: number;
  from: number;
  /** Inclusive range end used to read one look-ahead record per activity source. */
  scanEnd: number;
}

export function normalizeActivityPagination(page?: number, pageSize?: number): ActivityPagination {
  const normalizedPage = Number.isSafeInteger(page) && page! >= 0 ? page! : 0;
  const normalizedSize = Number.isSafeInteger(pageSize)
    ? Math.min(MAX_ACTIVITY_PAGE_SIZE, Math.max(1, pageSize!))
    : DEFAULT_ACTIVITY_PAGE_SIZE;
  const from = normalizedPage * normalizedSize;
  const scanEnd = from + normalizedSize;
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(scanEnd)) {
    throw new RangeError('Activity pagination exceeds the safe integer limit.');
  }
  return { page: normalizedPage, pageSize: normalizedSize, from, scanEnd };
}

export function paginateActivity(
  streams: readonly (readonly ProjectActivity[])[],
  pagination: ActivityPagination,
): ProjectActivityPage {
  const items = streams
    .flat()
    .sort((left, right) => right.occurredAt.getTime() - left.occurredAt.getTime() || left.id.localeCompare(right.id));
  return {
    items: items.slice(pagination.from, pagination.from + pagination.pageSize),
    page: pagination.page,
    pageSize: pagination.pageSize,
    hasMore: items.length > pagination.from + pagination.pageSize,
  };
}

export abstract class ProjectInsightsRepository {
  abstract getDashboard(projectId: string): Promise<ProjectDashboard>;
  abstract getModuleInsights(projectId: string): Promise<ProjectModuleInsight[]>;
  abstract getResume(projectId: string, modules?: readonly ProjectModuleInsight[]): Promise<ProjectResume>;
  abstract listActivity(query: ProjectActivityQuery): Promise<ProjectActivityPage>;
}
