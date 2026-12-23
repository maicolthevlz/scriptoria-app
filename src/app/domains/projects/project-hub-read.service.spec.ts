import { describe, expect, it, vi } from 'vitest';

import { ClientReadCacheService } from '../../core/client-read-cache.service';
import { ProjectRepository, SessionService } from '../../core/services';
import { ProjectInsightsRepository } from '../../data/repositories/project-insights.repository';
import { ProjectModuleService } from './project-module.service';
import { ProjectHubReadService } from './project-hub-read.service';

describe('ProjectHubReadService', () => {
  it('opens the manuscript workspace even when legacy module repair fails',async()=>{
    const project={id:'p'},modules=[{id:'m',key:'CHAPTERS'}];
    const service=new ProjectHubReadService({get:async()=>({project,modules})} as unknown as ProjectRepository,{getDashboard:async()=>{throw new Error('compiler unavailable');}} as unknown as ProjectInsightsRepository,{ensureRuntimeModules:async()=>{throw new Error('HTTP 500 repair');}} as unknown as ProjectModuleService,new ClientReadCacheService(),{user:()=>({id:'u'})} as unknown as SessionService);
    await expect(service.load('p')).resolves.toMatchObject({project,modules,dashboard:null});
  });
  it('deduplicates the same user/project workspace and serves the next load from cache', async () => {
    const projects = {
      get: vi.fn(async () => ({ project: { id: 'project-a' }, modules: [] })),
    } as unknown as ProjectRepository;
    const insights = {
      getDashboard: vi.fn(async () => ({ modules: [], resume: {}, activity: { items: [] }, isProjectEmpty: true })),
    } as unknown as ProjectInsightsRepository;
    const moduleService = {
      ensureRuntimeModules: vi.fn(async (_projectId: string, modules: unknown[]) => modules),
    } as unknown as ProjectModuleService;
    const session = { user: () => ({ id: 'user-a' }) } as unknown as SessionService;
    const cache = new ClientReadCacheService();
    const service = new ProjectHubReadService(projects, insights, moduleService, cache, session);

    const first = service.load('project-a');
    const second = service.load('project-a');
    await Promise.all([first, second]);
    await service.load('project-a');

    expect(projects.get).toHaveBeenCalledOnce();
    expect(insights.getDashboard).toHaveBeenCalledOnce();
    expect(cache.metrics().project).toMatchObject({ requests: 1, deduplicated: 1, cacheHits: 1 });
  });
});
