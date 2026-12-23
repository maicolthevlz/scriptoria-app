import { Injectable } from '@angular/core';

import { HomeActiveSession, HomeDocumentPreview, HomeReadRepository } from '../../data/repositories/home-read.repository';
import { ProjectInsightsRepository } from '../../data/repositories/project-insights.repository';
import { WritingRepository } from '../../data/repositories/writing.repository';
import { WritingSession } from '../../domains/documents/writing.models';
import { GamificationService } from '../../domains/gamification/gamification.service';
import { ProjectActivity } from '../../domains/projects/project-insights.models';
import { Project } from '../../shared/models';

export interface HomeReadState {
  readonly localOnly?: boolean;
  readonly projects: Project[];
  readonly continueDocument: HomeDocumentPreview | null;
  readonly recentChapters: readonly { document: HomeDocumentPreview; project: Project }[];
  readonly recentActivity: readonly { activity: ProjectActivity; project: Project }[];
  readonly activeSession: HomeActiveSession | null;
  readonly recentSession: WritingSession | null;
  readonly reviewOpenCount: number;
  readonly failedPanels: number;
}

/**
 * Single read boundary for Home. Its core panels come from the database's
 * `home_read_model`; only activity, the optional latest finished session and
 * gamification remain separate because that contract intentionally omits them.
 */
@Injectable()
export class HomeReadService {
  constructor(
    private readonly home: HomeReadRepository,
    private readonly insights: ProjectInsightsRepository,
    private readonly writing: WritingRepository,
    private readonly gamification: GamificationService,
  ) {}

  async load(): Promise<HomeReadState> {
    const model = await this.home.load(12);
    const projects = [...model.projects];
    if (model.source === 'LOCAL') {
      const projectsById = new Map(projects.map(project => [project.id, project]));
      return {
        localOnly: true, projects, continueDocument: model.continueTarget,
        recentChapters: model.recentChapters.flatMap(document => {
          const project = projectsById.get(document.projectId);
          return project ? [{ document, project }] : [];
        }),
        recentActivity: [], activeSession: null, recentSession: null,
        reviewOpenCount: 0, failedPanels: 3,
      };
    }
    const primary = mostRecentProject(projects);
    const results = await Promise.allSettled([
      this.loadGamification(),
      this.loadRecentActivity(primary),
      this.loadRecentSession(primary, model.activeSession),
    ]);

    const [gamification, activity, recentSession] = results;
    const projectsById = new Map(projects.map(project => [project.id, project]));
    return {
      projects,
      continueDocument: model.continueTarget,
      recentChapters: model.recentChapters.flatMap(document => {
        const project = projectsById.get(document.projectId);
        return project ? [{ document, project }] : [];
      }),
      recentActivity: fulfilled(activity) ?? [],
      activeSession: model.activeSession,
      recentSession: fulfilled(recentSession) ?? null,
      reviewOpenCount: model.openFindingCount,
      failedPanels: [gamification, activity, recentSession]
        .filter(result => result.status === 'rejected').length,
    };
  }

  private async loadGamification(): Promise<void> {
    await Promise.all([
      this.gamification.loadDashboard(),
      this.gamification.loadProfileIdentity(),
    ]);
    const error = this.gamification.error();
    if (error || !this.gamification.dashboard()) {
      throw new Error(error ?? 'No se pudo cargar el progreso del escritor.');
    }
  }

  private async loadRecentActivity(
    project: Project | null,
  ): Promise<readonly { activity: ProjectActivity; project: Project }[]> {
    if (!project) return [];
    const page = await this.insights.listActivity({ projectId: project.id, page: 0, pageSize: 6 });
    return page.items.map(activity => ({ activity, project }));
  }

  private async loadRecentSession(
    project: Project | null,
    activeSession: HomeActiveSession | null,
  ): Promise<WritingSession | null> {
    // An active session owns the only visible strip, so an older session would
    // be an unobservable duplicate request.
    if (!project || activeSession) return null;
    const recentSessions = await this.writing.recentSessions(project.id, 1);
    return recentSessions[0] ?? null;
  }
}

function fulfilled<T>(result: PromiseSettledResult<T>): T | null {
  return result.status === 'fulfilled' ? result.value : null;
}

function mostRecentProject(projects: readonly Project[]): Project | null {
  return projects.reduce<Project | null>((current, project) => {
    if (!current) return project;
    const currentDate = Math.max(toTimestamp(current.lastOpenedAt), toTimestamp(current.updatedAt));
    const projectDate = Math.max(toTimestamp(project.lastOpenedAt), toTimestamp(project.updatedAt));
    return projectDate > currentDate ? project : current;
  }, null);
}

function toTimestamp(value: string | Date | null | undefined): number {
  if (!value) return 0;
  const timestamp = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : 0;
}
