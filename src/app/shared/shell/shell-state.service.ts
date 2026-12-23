import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';
import { filter } from 'rxjs/operators';

import { ProjectRepository, SessionService } from '../../core/services';
import { ProjectWorkspaceStateService } from '../layout/project-workspace-state.service';
import { Project, ProjectModule } from '../models';
import { activeKeyForUrl } from './shell-navigation';

/**
 * How much application chrome the current route wants.
 *
 * - `full`      sidebar + bottom navigation (every product route)
 * - `immersive` no global chrome at all — Writer Mode owns the viewport and
 *               supplies its own toolbar and writer-specific bottom bar
 * - `bare`      splash, welcome and auth: brand only, no navigation
 */
export type ShellChrome = 'full' | 'immersive' | 'bare';

const BARE_ROOTS = new Set(['', 'welcome', 'auth', 'legal', '__visual']);

@Injectable({ providedIn: 'root' })
export class ShellStateService {
  private readonly router = inject(Router);
  private readonly session = inject(SessionService);
  private readonly projects = inject(ProjectRepository);
  private readonly workspace = inject(ProjectWorkspaceStateService);

  readonly url = signal(this.router.url);
  readonly projectId = signal('');
  readonly activeKey = signal('home');
  readonly chrome = signal<ShellChrome>('bare');

  /** Sidebar drawer state on tablet, where the sidebar is not persistent. */
  readonly drawerOpen = signal(false);

  /** Recent projects for the sidebar's "Mi biblioteca" strip. */
  readonly recentProjects = signal<Project[]>([]);
  readonly recentProjectsLoaded = signal(false);

  /** Modules of the currently open project, for project-scoped navigation. */
  readonly projectModules = signal<ProjectModule[]>([]);
  readonly activeProject = computed(
    () => this.recentProjects().find(project => project.id === this.projectId()) ?? null,
  );

  readonly displayName = computed(() => {
    const user = this.session.user();
    const metadata = user?.user_metadata as Record<string, unknown> | undefined;
    const name = typeof metadata?.['display_name'] === 'string' ? metadata['display_name'].trim() : '';
    return name || user?.email?.split('@')[0] || 'escritor';
  });

  readonly initials = computed(() => {
    const words = this.displayName().split(/\s+/u).filter(Boolean);
    if (!words.length) return 'S';
    const first = words[0]?.[0] ?? '';
    const second = words.length > 1 ? words.at(-1)?.[0] ?? '' : '';
    return (first + second).toUpperCase();
  });

  private modulesForProject = '';
  private workspaceRevision = -1;

  constructor() {
    this.applyUrl(this.router.url);
    // Flagged before the view transition captures the old page, so crossing
    // into or out of the manuscript fades instead of sliding. NavigationEnd
    // would be too late — the transition has already started by then.
    this.router.events
      .pipe(filter((event): event is NavigationStart => event instanceof NavigationStart))
      .subscribe(event => this.markWriterCrossing(event.url));

    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe(event => {
        this.drawerOpen.set(false);
        this.applyUrl(event.urlAfterRedirects);
      });

    // The tint depends on both the open project and the library strip that
    // resolves it, so it follows the signals rather than the route event.
    effect(() => {
      this.projectId();
      this.activeProject();
      this.applyProjectTint();
    });

    // Module reorder/hide/create happens below the shell; route changes alone
    // would leave project navigation stale.
    effect(() => {
      const revision = this.workspace.workspaceRevision();
      if (revision === this.workspaceRevision) return;
      this.workspaceRevision = revision;
      const projectId = this.projectId();
      if (!projectId) return;
      this.modulesForProject = '';
      void this.ensureProjectModules(projectId);
    });
  }

  toggleDrawer(): void {
    this.drawerOpen.update(open => !open);
  }

  /**
   * Loads the sidebar's project strip once per session. Failures are silent:
   * a missing library strip must never block navigation.
   */
  async ensureRecentProjects(force = false): Promise<void> {
    if (this.recentProjectsLoaded() && !force) return;
    this.recentProjectsLoaded.set(true);
    try {
      const projects = await this.projects.list({ status: 'ACTIVE', sort: 'UPDATED' });
      this.recentProjects.set(projects);
    } catch {
      this.recentProjects.set([]);
    }
  }

  /** Invalidates the strip after a create/rename/delete so it stays truthful. */
  invalidateProjects(): void {
    this.recentProjectsLoaded.set(false);
    void this.ensureRecentProjects(true);
  }

  /**
   * Each work tints the studio while it is open.
   *
   * Only the ambient wash and the focus ring pick this up — never navigation,
   * buttons or text — so a project colours the room it is in without turning
   * the product into a different app. Cleared the moment the project closes.
   */
  private applyProjectTint(): void {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const tint = this.projectId() ? this.activeProject()?.primaryColor?.trim() : '';

    if (tint && /^#[\da-f]{6}$/iu.test(tint)) {
      root.style.setProperty('--scr-project-tint', tint);
      root.dataset['projectTinted'] = 'true';
    } else {
      root.style.removeProperty('--scr-project-tint');
      delete root.dataset['projectTinted'];
    }
  }

  /**
   * Sets `data-writer-entry` while a navigation crosses the immersive
   * boundary in either direction. Reuses `resolveChrome` so the rule for what
   * counts as Writer Mode lives in exactly one place.
   */
  private markWriterCrossing(targetUrl: string): void {
    if (typeof document === 'undefined') return;

    const tree = this.router.parseUrl(targetUrl);
    const segments = tree.root.children['primary']?.segments.map(segment => segment.path) ?? [];
    const target = this.resolveChrome(segments, tree.queryParams as Record<string, unknown>);
    const crossing = (target === 'immersive') !== (this.chrome() === 'immersive');

    if (crossing) document.documentElement.dataset['writerEntry'] = 'true';
    else delete document.documentElement.dataset['writerEntry'];
  }

  private applyUrl(url: string): void {
    this.url.set(url);
    const tree = this.router.parseUrl(url);
    const segments = tree.root.children['primary']?.segments.map(segment => segment.path) ?? [];
    const queryParams = tree.queryParams as Record<string, unknown>;

    this.activeKey.set(activeKeyForUrl(segments, queryParams));
    this.chrome.set(this.resolveChrome(segments, queryParams));

    const projectId = segments[0] === 'projects' && segments[1] && segments[1] !== 'new' ? segments[1] : '';
    this.projectId.set(projectId);

    if (projectId) void this.ensureProjectModules(projectId);
    else this.projectModules.set([]);
  }

  private resolveChrome(segments: readonly string[], queryParams: Record<string, unknown>): ShellChrome {
    const root = segments[0] ?? '';
    if (BARE_ROOTS.has(root)) return 'bare';

    // Writer Mode: the document editor and the standalone sketch canvas both
    // take the whole viewport. `?chrome=full` is an escape hatch for tests.
    const isEditor = segments[0] === 'projects' && segments[2] === 'documents' && Boolean(segments[3]);
    const isReader = segments[2] === 'leer';
    const isSketch = segments[2] === 'bocetos';
    const isMangaDetail = segments[2] === 'manga' && Boolean(segments[3]);
    if ((isEditor || isReader || isSketch || isMangaDetail) && queryParams['chrome'] !== 'full') return 'immersive';

    return 'full';
  }

  private async ensureProjectModules(projectId: string): Promise<void> {
    if (this.modulesForProject === projectId) return;
    this.modulesForProject = projectId;
    try {
      const { modules } = await this.projects.get(projectId);
      if (this.modulesForProject !== projectId) return;
      this.projectModules.set(modules.filter(module => module.isEnabled && !module.isHidden));
    } catch {
      if (this.modulesForProject === projectId) this.projectModules.set([]);
    }
  }
}
