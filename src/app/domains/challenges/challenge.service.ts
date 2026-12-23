import { Injectable, computed, inject, signal } from '@angular/core';

import {
  ChallengeContextRepository,
  ChallengeProjectSnapshot,
  EMPTY_CHALLENGE_PROJECT_SNAPSHOT,
} from '../../data/repositories/challenge-context.repository';
import { GamificationService } from '../gamification/gamification.service';
import {
  ChallengeGamificationSnapshot,
  EMPTY_CHALLENGE_GAMIFICATION_SNAPSHOT,
  composeChallengeContext,
} from './challenge-context';
import { generateDailyChallenges } from './challenge-engine';
import { Challenge, ChallengeContext } from './challenge.models';

@Injectable({ providedIn: 'root' })
export class ChallengeService {
  private readonly repository = inject(ChallengeContextRepository);
  private readonly gamification = inject(GamificationService);

  readonly loading = signal(false);
  readonly challenges = signal<readonly Challenge[]>([]);
  readonly context = signal<ChallengeContext | null>(null);

  readonly completedCount = computed(
    () => this.challenges().filter(challenge => challenge.status === 'COMPLETED').length,
  );

  /**
   * Retos del día para un proyecto. Sin proyecto abierto sigue devolviendo
   * algo: el motor tiene un reto de primer paso precisamente para eso.
   */
  async loadDailyChallenges(
    projectId: string | null,
    projectTitle: string | null = null,
  ): Promise<readonly Challenge[]> {
    this.loading.set(true);
    try {
      const context = await this.buildContext(projectId, projectTitle);
      const challenges = generateDailyChallenges(context);
      this.context.set(context);
      this.challenges.set(challenges);
      return challenges;
    } finally {
      this.loading.set(false);
    }
  }

  async buildContext(
    projectId: string | null,
    projectTitle: string | null = null,
  ): Promise<ChallengeContext> {
    // Las dos fuentes se piden a la vez y ninguna puede tumbar a la otra: un
    // fallo de red en los conteos del proyecto no debe dejar al escritor sin
    // retos, solo con retos que ignoran el mundo.
    const [project, gamification] = await Promise.all([
      this.projectSnapshot(projectId),
      this.gamificationSnapshot(),
    ]);

    return composeChallengeContext({ projectId, projectTitle, project, gamification });
  }

  private async projectSnapshot(projectId: string | null): Promise<ChallengeProjectSnapshot> {
    if (!projectId) return EMPTY_CHALLENGE_PROJECT_SNAPSHOT;
    try {
      return await this.repository.getProjectSnapshot(projectId);
    } catch {
      return EMPTY_CHALLENGE_PROJECT_SNAPSHOT;
    }
  }

  private async gamificationSnapshot(): Promise<ChallengeGamificationSnapshot> {
    try {
      // Se reutiliza el panel ya cargado si lo hay: Home lo pide al entrar y
      // volver a pedirlo aquí sería una segunda ida al servidor por nada.
      if (!this.gamification.dashboard()) {
        await this.gamification.loadDashboard();
      }

      const dashboard = this.gamification.dashboard();
      if (!dashboard) return EMPTY_CHALLENGE_GAMIFICATION_SNAPSHOT;

      return {
        currentStreak: dashboard.streakInfo.daily,
        lastActiveDate: dashboard.streakInfo.lastActiveDate,
        goals: dashboard.progression.goals,
        activityDays: dashboard.progression.activityDays,
        todayActiveSeconds: dashboard.progression.weekly.todayActiveSeconds,
      };
    } catch {
      return EMPTY_CHALLENGE_GAMIFICATION_SNAPSHOT;
    }
  }
}
