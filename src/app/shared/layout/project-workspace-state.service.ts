import { Injectable, signal } from '@angular/core';

/**
 * Invalidates project navigation after persisted workspace changes.
 *
 * The sidebar lives above every project route, so route changes alone are not
 * enough to keep it synchronized after reordering, hiding or creating modules.
 */
@Injectable({ providedIn: 'root' })
export class ProjectWorkspaceStateService {
  readonly workspaceRevision = signal(0);
  readonly modulesRevision = this.workspaceRevision;

  notifyModulesChanged(): void {
    this.notifyWorkspaceChanged();
  }

  notifyWorkspaceChanged(): void {
    this.workspaceRevision.update(revision => revision + 1);
  }
}
