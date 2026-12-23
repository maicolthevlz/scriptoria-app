import {uiText} from '../shared/i18n/ui-locale';
import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { ProjectRepository, SessionService, humanError } from './services';
import { ProjectExperienceMode, projectExperienceMode } from './project-experience.models';
import { ProjectWorkspaceStateService } from '../shared/layout/project-workspace-state.service';

@Injectable({ providedIn: 'root' })
export class ProjectExperienceService {
  private readonly router = inject(Router);
  private readonly projects = inject(ProjectRepository);
  private readonly sessions = inject(SessionService);
  private readonly workspace = inject(ProjectWorkspaceStateService);
  private readonly destroy = inject(DestroyRef);
  readonly projectId = signal<string | null>(null);
  readonly mode = signal<ProjectExperienceMode>('ADVANCED');
  readonly advanced = computed(() => this.mode() === 'ADVANCED');
  readonly loading = signal(false);
  readonly ready = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly canChange = signal(false);
  private generation = 0;
  private owner: string | undefined;

  constructor() {
    this.router.events.pipe(filter(event => event instanceof NavigationStart || event instanceof NavigationEnd), takeUntilDestroyed(this.destroy))
      .subscribe(event => {
        if (event instanceof NavigationStart) {
          const id = event.url.match(/^\/projects\/([^/?#]+)/)?.[1];
          if (id && id !== 'new' && id !== this.projectId()) {
            this.projectId.set(id);
            this.mode.set('ADVANCED');
            this.ready.set(false);
            this.loading.set(true);
            this.canChange.set(false);
          }
        } else void this.refresh();
      });
    effect(() => {
      this.sessions.user();
      this.workspace.workspaceRevision();
      untracked(() => void this.refresh());
    });
  }

  async refresh(): Promise<void> {
    const generation = ++this.generation;
    const userId = this.sessions.user()?.id;
    if (this.owner !== userId) {
      this.owner = userId;
      this.mode.set('ADVANCED');
      this.ready.set(false);
    }
    const match = this.router.url.match(/^\/projects\/([^/?#]+)/);
    const id = match && match[1] !== 'new' ? match[1] : null;
    if (id && id !== this.projectId()) { this.mode.set('ADVANCED'); this.ready.set(false); }
    this.projectId.set(id);
    this.canChange.set(false);
    this.error.set('');
    this.loading.set(Boolean(id && userId));
    // Outside a project, retain this account's last active presentation in memory.
    // The global default remains exclusively a new-project preference.
    if (!id || !userId) { this.ready.set(!id); return; }
    try {
      const { project } = await this.projects.get(id);
      if (generation !== this.generation || userId !== this.sessions.user()?.id) return;
      this.mode.set(projectExperienceMode(project.experienceMode));
      this.canChange.set(project.userId === userId);
    } catch {
      if (generation === this.generation) this.error.set(uiText("No se pudo actualizar la experiencia del proyecto. Se conserva la última elección disponible."));
    } finally {
      if (generation === this.generation) { this.loading.set(false); this.ready.set(true); }
    }
  }

  async change(mode: ProjectExperienceMode): Promise<void> {
    const id = this.projectId(), owner = this.sessions.user()?.id;
    if (!id || !owner || !this.canChange() || this.loading() || this.saving() || mode === this.mode()) return;
    this.saving.set(true);
    this.error.set('');
    try {
      const project = await this.projects.update(id, { experienceMode: mode });
      if (this.projectId() === id && this.sessions.user()?.id === owner) {
        this.mode.set(projectExperienceMode(project.experienceMode));
        this.workspace.notifyWorkspaceChanged();
      }
    } catch (error) {
      if (this.projectId() === id && this.sessions.user()?.id === owner) this.error.set(humanError(error));
    } finally { this.saving.set(false); }
  }
}
