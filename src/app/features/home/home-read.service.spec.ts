import { describe, expect, it, vi } from 'vitest';

import { HomeReadRepository } from '../../data/repositories/home-read.repository';
import { ProjectInsightsRepository } from '../../data/repositories/project-insights.repository';
import { WritingRepository } from '../../data/repositories/writing.repository';
import { GamificationService } from '../../domains/gamification/gamification.service';
import { Project } from '../../shared/models';
import { HomeReadService } from './home-read.service';

const project = {
  id: 'project-a',
  title: 'La ciudad sumergida',
  updatedAt: new Date('2026-07-31T10:00:00.000Z'),
  lastOpenedAt: null,
} as Project;

describe('HomeReadService', () => {
  it('renders partial local Home without awaiting any online secondary panel', async () => {
    const home = { load: vi.fn(async () => ({ source: 'LOCAL', projects: [project], recentChapters: [], continueTarget: null })) };
    const insights = { listActivity: vi.fn(() => new Promise(() => {})) };
    const writing = { recentSessions: vi.fn(() => new Promise(() => {})) };
    const gamification = { loadDashboard: vi.fn(() => new Promise(() => {})), loadProfileIdentity: vi.fn() };
    const service = new HomeReadService(home as unknown as HomeReadRepository, insights as unknown as ProjectInsightsRepository,
      writing as unknown as WritingRepository, gamification as unknown as GamificationService);
    const state = await service.load();
    expect(state.localOnly).toBe(true);
    expect(state.projects).toEqual([project]);
    expect(insights.listActivity).not.toHaveBeenCalled();
    expect(writing.recentSessions).not.toHaveBeenCalled();
    expect(gamification.loadDashboard).not.toHaveBeenCalled();
  });
  it('uses one aggregate for its core panels and skips an invisible older session', async () => {
    const home = {
      load: vi.fn().mockResolvedValue({
        projects: [project],
        recentChapters: [{
          id: 'chapter-a', projectId: project.id, title: 'Capítulo 1', wordCount: 240,
          updatedAt: new Date('2026-07-31T09:00:00.000Z'), writingStatus: 'DRAFT',
        }],
        continueTarget: {
          id: 'chapter-a', projectId: project.id, title: 'Capítulo 1', wordCount: 240,
          updatedAt: new Date('2026-07-31T09:00:00.000Z'), writingStatus: null,
        },
        activeSession: {
          id: 'session-a', projectId: project.id, documentId: 'chapter-a',
          startedAt: new Date('2026-07-31T09:30:00.000Z'), wordsWritten: 42, activeSeconds: 180,
        },
        openFindingCount: 3,
        generatedAt: new Date('2026-07-31T10:00:00.000Z'),
      }),
    } as unknown as HomeReadRepository;
    const insights = {
      listActivity: vi.fn().mockResolvedValue({ items: [], page: 0, pageSize: 6, hasMore: false }),
    } as unknown as ProjectInsightsRepository;
    const writing = {
      recentSessions: vi.fn(),
    } as unknown as WritingRepository;
    const gamification = {
      loadDashboard: vi.fn().mockResolvedValue(undefined),
      loadProfileIdentity: vi.fn().mockResolvedValue(undefined),
      error: () => null,
      dashboard: () => ({}),
    } as unknown as GamificationService;
    const service = new HomeReadService(home, insights, writing, gamification);

    const state = await service.load();

    expect(home.load).toHaveBeenCalledWith(12);
    expect(state.continueDocument?.id).toBe('chapter-a');
    expect(state.recentChapters).toEqual([{ document: expect.objectContaining({ id: 'chapter-a' }), project }]);
    expect(state.reviewOpenCount).toBe(3);
    expect(writing.recentSessions).not.toHaveBeenCalled();
    expect(insights.listActivity).toHaveBeenCalledWith({ projectId: project.id, page: 0, pageSize: 6 });
  });
});
