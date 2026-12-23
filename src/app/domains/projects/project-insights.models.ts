export type ProjectActivitySource =
  | 'ENTITY'
  | 'DOCUMENT'
  | 'MEDIA'
  | 'RELATION'
  | 'IDEA'
  | 'TIMELINE'
  | 'PLOT';

export type ProjectActivityAction = 'CREATED' | 'UPDATED' | 'ADDED';

export interface ProjectDashboardLink {
  route: readonly string[];
  queryParams?: Readonly<Record<string, string>>;
}

export interface ProjectDashboardItem {
  id: string;
  source: ProjectActivitySource;
  sourceType: string;
  title: string;
  subtitle: string | null;
  updatedAt: Date;
  link: ProjectDashboardLink;
}

export interface ProjectActivity {
  id: string;
  projectId: string;
  action: ProjectActivityAction;
  source: ProjectActivitySource;
  sourceType: string;
  title: string;
  description: string;
  occurredAt: Date;
  moduleKey: string;
  link: ProjectDashboardLink;
}

export interface ProjectActivityPage {
  items: ProjectActivity[];
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export interface ProjectModuleInsight {
  moduleId: string;
  moduleKey: string;
  name: string;
  icon: string;
  color: string | null;
  position: number;
  isHidden: boolean;
  isFavorite: boolean;
  itemCount: number;
  favoriteCount: number;
  draftCount: number;
  alertCount: number;
  isEmpty: boolean;
  lastItem: ProjectDashboardItem | null;
}

export interface ProjectResume {
  lastChapter: ProjectDashboardItem | null;
  lastScene: ProjectDashboardItem | null;
  lastCharacter: ProjectDashboardItem | null;
  lastModule: ProjectModuleInsight | null;
  continueWith: ProjectDashboardItem | null;
}

export interface ProjectDashboard {
  modules: ProjectModuleInsight[];
  resume: ProjectResume;
  activity: ProjectActivityPage;
  isProjectEmpty: boolean;
}
