import { Injectable } from '@angular/core';
import { ClientReadCacheService } from '../core/client-read-cache.service';

/**
 * Single invalidation boundary for cached read surfaces.
 *
 * Repositories call this only after the server accepts a mutation. This keeps
 * stale project summaries out of Home/Hub/Search without treating navigation
 * as a reason to reload everything.
 */
@Injectable({ providedIn: 'root' })
export class ProjectReadInvalidationService {
  private readonly projectChangeListeners = new Set<(projectId: string) => void>();

  constructor(private readonly cache: ClientReadCacheService) {}

  projectChanged(projectId: string): void {
    this.cache.invalidatePrefix(`project:${projectId}:`);
    this.cache.invalidatePrefix(`search:${projectId}:`);
    this.cache.invalidatePrefix('home:');
    for (const listener of this.projectChangeListeners) listener(projectId);
  }

  /** Allows small project-scoped derived caches to join the same mutation boundary. */
  onProjectChanged(listener: (projectId: string) => void): () => void {
    this.projectChangeListeners.add(listener);
    return () => this.projectChangeListeners.delete(listener);
  }

  projectLibraryChanged(projectId?: string): void {
    this.cache.invalidatePrefix('projects:');
    this.cache.invalidatePrefix('home:');
    if (projectId) this.projectChanged(projectId);
  }

  progressChanged(userId?: string): void {
    if (userId) this.cache.invalidatePrefix(`gamification:${userId}:`);
    else this.cache.invalidatePrefix('gamification:');
    this.cache.invalidatePrefix('home:');
  }
}
