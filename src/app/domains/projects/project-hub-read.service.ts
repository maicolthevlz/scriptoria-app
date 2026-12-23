import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { knownOffline } from '../../data/supabase/offline-save-policy';
import { ClientReadCacheService } from '../../core/client-read-cache.service';
import { ProjectRepository, SessionService } from '../../core/services';
import { ProjectInsightsRepository } from '../../data/repositories/project-insights.repository';
import { ProjectModule } from '../../shared/models';
import { ProjectDashboard } from './project-insights.models';
import { ProjectModuleService } from './project-module.service';

export interface ProjectHubReadState {
  readonly localOnly?: boolean;
  readonly project: Awaited<ReturnType<ProjectRepository['get']>>['project'];
  readonly modules: ProjectModule[];
  readonly dashboard: ProjectDashboard | null;
  readonly dashboardError: unknown | null;
}

/**
 * The Project Hub's single client-side read boundary. It deliberately keeps
 * presentation state in the page and gives it one coherent workspace result.
 * Module statistics already come from `project_module_stats` through the
 * insights repository, while activity keeps its existing cursor contract.
 */
@Injectable()
export class ProjectHubReadService {
  constructor(
    private readonly projects: ProjectRepository,
    private readonly insights: ProjectInsightsRepository,
    private readonly moduleService: ProjectModuleService,
    private readonly cache: ClientReadCacheService,
    private readonly session: SessionService,
  ) {}

  async load(projectId: string): Promise<ProjectHubReadState> {
    const userId = this.session.user()?.id ?? 'anonymous';
    return this.cache.getOrLoad(
      `project:${projectId}:hub:${userId}`,
      () => this.loadNetwork(projectId),
      { scope: 'project', ttlMs: 15_000 },
    );
  }

  refresh(projectId: string): Promise<ProjectHubReadState> { return this.loadNetwork(projectId,false); }

  private async loadNetwork(projectId: string, allowLocal = true): Promise<ProjectHubReadState> {
    const workspace = await this.projects.get(projectId, allowLocal ? {} : {fresh:true});
    if (allowLocal && (Capacitor.getPlatform() === 'android' || knownOffline())) return {
      project:workspace.project,modules:workspace.modules,dashboard:null,dashboardError:null,localOnly:true,
    };
    let modules=workspace.modules;
    let repairError:unknown=(workspace as {workspaceError?:unknown}).workspaceError??null;
    try{modules=await this.moduleService.ensureRuntimeModules(projectId,workspace.modules);}catch(error){repairError=error;}

    try {
      const dashboard = await this.insights.getDashboard(projectId);
      return { project: workspace.project, modules, dashboard, dashboardError: repairError };
    } catch (dashboardError) {
      // A dashboard failure must not turn an otherwise valid project into a
      // blank screen. The page keeps its existing partial-error treatment.
      return { project: workspace.project, modules, dashboard: null, dashboardError };
    }
  }

  loadDashboard(projectId: string): Promise<ProjectDashboard> {
    return this.insights.getDashboard(projectId);
  }
}
