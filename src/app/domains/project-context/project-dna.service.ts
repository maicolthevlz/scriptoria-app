import { Injectable, inject, signal } from '@angular/core';

import { ProjectRepository } from '../../core/services';
import { ClientReadCacheService } from '../../core/client-read-cache.service';
import { EMPTY_PROJECT_DNA, ProjectDna, normalizeProjectDna } from './project-context.models';

const DNA_KEY = 'projectDna';
const CACHE_TTL_MS = 5 * 60_000;

/**
 * Reads and writes Project DNA, cached per project.
 *
 * DNA is read by Scene Memory, Project Health and the Writer context rail —
 * three surfaces that can be open within seconds of each other. Without the
 * shared read cache each one would issue its own `projects.config` read on
 * every navigation, which is exactly the repeated cost the brief rules out.
 *
 * Writes go through `ProjectRepository.mergeConfig` so the creation wizard's
 * keys and the archive's backup bookkeeping survive untouched.
 */
@Injectable({ providedIn: 'root' })
export class ProjectDnaService {
  private readonly projects = inject(ProjectRepository);
  private readonly cache = inject(ClientReadCacheService);

  /** DNA of the project currently open, for surfaces that read it reactively. */
  readonly current = signal<ProjectDna>(EMPTY_PROJECT_DNA);
  readonly currentProjectId = signal('');

  async get(projectId: string, force = false): Promise<ProjectDna> {
    return this.cache.getOrLoad<ProjectDna>(
      this.key(projectId),
      async () => normalizeProjectDna((await this.projects.readConfig(projectId))[DNA_KEY]),
      { ttlMs: CACHE_TTL_MS, scope: 'project-dna', force },
    );
  }

  async load(projectId: string): Promise<ProjectDna> {
    const dna = await this.get(projectId);
    this.currentProjectId.set(projectId);
    this.current.set(dna);
    return dna;
  }

  async save(projectId: string, dna: ProjectDna): Promise<ProjectDna> {
    const next = normalizeProjectDna({ ...dna, updatedAt: new Date().toISOString() });
    await this.projects.mergeConfig(projectId, { [DNA_KEY]: next });

    // Drop the stale entry, then publish immediately: the Writer rail should
    // reflect a saved rule without waiting for a round trip.
    this.cache.invalidate(this.key(projectId));
    // Project DNA now participates in Story Compiler POV rules. Its bounded
    // snapshot must not survive a saved POV change.
    this.cache.invalidatePrefix(`project:${projectId}:story-compiler:`);
    if (this.currentProjectId() === projectId) this.current.set(next);
    return next;
  }

  invalidate(projectId: string): void {
    this.cache.invalidate(this.key(projectId));
  }

  private key(projectId: string): string {
    return `project-dna:${projectId}`;
  }
}
