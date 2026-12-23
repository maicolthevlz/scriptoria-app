import {uiText} from '../i18n/ui-locale';
import {AccessibleDialogDirective} from '../accessibility/dialog.directive';
import { NgTemplateOutlet } from '@angular/common';
import { AdvancedSectionComponent } from '../components/advanced-section.component';
import { ProjectExperienceService } from '../../core/project-experience.service';
import { ChangeDetectionStrategy, Component, HostListener, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ScriptoriaBrandComponent } from '../components/scriptoria-brand.component';
import { ThemeAwareIconComponent } from '../components/theme-aware-icon.component';
import { ProfileAvatarComponent } from '../components/profile-avatar.component';
import { GamificationService } from '../../domains/gamification/gamification.service';
import { Project } from '../models';
import {
  GLOBAL_DESTINATIONS,
  workspaceNavigation,
  ShellDestination,
  ShellGroup,
  projectRoute,
} from './shell-navigation';
import { ShellStateService } from './shell-state.service';

@Component({
  selector: 'app-desktop-sidebar',
  standalone: true,
  imports: [AccessibleDialogDirective, NgTemplateOutlet, AdvancedSectionComponent, RouterLink, ScriptoriaBrandComponent, ThemeAwareIconComponent, ProfileAvatarComponent],
  template: `
    <aside
      id="scriptoria-sidebar"
      class="sidebar"
      data-scr-view="sidebar"
      data-scr-motion="drawer"
      [class.is-open]="shell.drawerOpen()"
      scrDialog [scrDialogEnabled]="compact() && shell.drawerOpen()"
      (scrDialogDismiss)="shell.drawerOpen.set(false)"
      [attr.inert]="compact() && !shell.drawerOpen() ? '' : null"
      [attr.aria-hidden]="compact() && !shell.drawerOpen() ? 'true' : null"
      [attr.role]="compact() && shell.drawerOpen() ? 'dialog' : null"
      [attr.aria-modal]="compact() && shell.drawerOpen() ? 'true' : null"
      [attr.aria-label]="tr('Navegación principal')"
    >
      @if (compact()) {
        <button type="button" class="drawer-close" (click)="shell.drawerOpen.set(false)" [attr.aria-label]="tr('Cerrar navegación')">×</button>
      }
      <a class="sidebar-brand" routerLink="/home" [attr.aria-label]="tr('Scriptoria, ir al inicio')">
        <app-scriptoria-brand variant="horizontal" [size]="30" />
      </a>

      <nav class="sidebar-scroll" [attr.aria-label]="tr('Navegación principal')">
        @for (group of globalGroups; track group.key) {
          <div class="nav-group">
            @if (group.label) {
              <p class="nav-group-label">{{ group.label }}</p>
            }

            @for (item of group.items; track item.key) {
              <a
                class="nav-link"
                [class.is-active]="shell.activeKey() === item.key"
                [routerLink]="item.route"
                [queryParams]="item.queryParams ?? null"
                [attr.aria-current]="shell.activeKey() === item.key ? 'page' : null"
              >
                <app-theme-icon [name]="item.icon" size="20" />
                <span>{{ item.label }}</span>
              </a>
            }
          </div>
        }

        @if (projectDestinations().length) {
          <div class="nav-group is-project">
            <p class="nav-group-label">
              <app-theme-icon name="book-open" size="13" />
              {{ projectTitle() || tr('Proyecto actual') }}
            </p>

            <ng-template #projectLink let-item>              <a
                class="nav-link"
                [class.is-active]="shell.activeKey() === item.key"
                [routerLink]="route(item)"
                [queryParams]="item.queryParams ?? null"
                [attr.aria-current]="shell.activeKey() === item.key ? 'page' : null"
              >
                <app-theme-icon [name]="item.icon" size="20" />
                <span>{{ item.label }}</span>
              </a></ng-template>
            @for(item of essentialDestinations();track item.key){<ng-container [ngTemplateOutlet]="projectLink" [ngTemplateOutletContext]="{$implicit:item}" />}
            @if(advancedDestinations().length){<scr-advanced-section [label]="tr('Más herramientas')">@for(item of advancedDestinations();track item.key){<ng-container [ngTemplateOutlet]="projectLink" [ngTemplateOutletContext]="{$implicit:item}" />}</scr-advanced-section>}
          </div>
        }

        <div class="nav-group is-library">
          <p class="nav-group-label">{{ tr('Mi biblioteca') }}</p>

          @for (project of libraryProjects(); track project.id) {
            <a
              class="library-item"
              [class.is-active]="project.id === shell.projectId()"
              [routerLink]="['/projects', project.id]"
            >
              <span
                class="library-cover" data-private-image
                [style.background-image]="coverImage(project)"
                [style.background-color]="project.primaryColor"
                aria-hidden="true"
              ></span>
              <span class="library-copy" data-private>
                <strong>{{ project.title }}</strong>
                <small>{{ projectMeta(project) }}</small>
              </span>
            </a>
          } @empty {
            @if (shell.recentProjectsLoaded()) {
              <p class="library-empty">{{ tr('Aún no tienes proyectos.') }}</p>
            }
          }

          <a class="library-new" routerLink="/projects/new/type">
            <app-theme-icon name="plus" size="16" />
            
            {{ tr('Nuevo proyecto') }}
          </a>
        </div>
      </nav>

      <a class="sidebar-identity" routerLink="/profile" [attr.aria-label]="tr('Abrir mi perfil')">
        <app-profile-avatar
          class="identity-avatar"
          [url]="avatarUrl()"
          [initials]="shell.initials()"
          [size]="38"
        />

        <span class="identity-copy">
          <strong>{{ shell.displayName() }}</strong>
          @if (rankLabel(); as rank) {
            <small>{{ rank }}</small>
          }
        </span>

        @if (levelProgress() !== null) {
          <span
            class="identity-ring"
            role="progressbar"
            [attr.aria-valuenow]="levelProgress()"
            aria-valuemin="0"
            aria-valuemax="100"
            [attr.aria-label]="tr('Progreso de nivel {p0}', {p0: ((level() ?? 1))})"
            [style.--ring]="levelProgress() + '%'"
          >{{ level() }}</span>
        }
      </a>
    </aside>

    <button
      type="button"
      class="sidebar-scrim"
      data-scr-motion="overlay"
      [class.is-visible]="shell.drawerOpen()"
      (click)="shell.drawerOpen.set(false)"
      tabindex="-1"
      [attr.aria-label]="tr('Cerrar navegación')"
    ></button>
  `,
  styles: [`
    :host { display: contents; }

    .sidebar {
      position: sticky;
      top: 0;
      z-index: 30;
      display: flex;
      flex: 0 0 var(--scr-sidebar-width);
      flex-direction: column;
      width: var(--scr-sidebar-width);
      height: 100dvh;
      padding-top: var(--scr-safe-top);
      border-right: 1px solid var(--scr-border-subtle);
      background: color-mix(in srgb, var(--scr-sidebar-bg) var(--scr-background-chrome-alpha, 100%), transparent);
      backdrop-filter: var(--scr-glass-blur-soft);
      box-shadow: inset -1px 0 var(--scr-edge-light);
    }

    .sidebar-brand {
      display: flex;
      align-items: center;
      height: 76px;
      padding-inline: var(--scr-space-5);
      border-bottom: 1px solid var(--scr-divider);
      color: var(--scr-text-primary);
    }

    .sidebar-scroll {
      flex: 1 1 auto;
      display: grid;
      align-content: start;
      gap: var(--scr-space-6);
      padding: var(--scr-space-5) var(--scr-space-3);
      overflow-y: auto;
      overscroll-behavior: contain;
    }

    .nav-group { display: grid; gap: 2px; }

    .nav-group-label {
      display: flex;
      align-items: center;
      gap: 6px;
      margin: 0 0 6px;
      padding-inline: var(--scr-space-3);
      overflow: hidden;
      color: var(--scr-text-muted);
      font-size: var(--scr-type-eyebrow);
      font-weight: var(--scr-weight-semibold);
      letter-spacing: var(--scr-tracking-eyebrow);
      text-overflow: ellipsis;
      text-transform: none;
      white-space: nowrap;
    }

    .nav-group.is-project { padding-top: var(--scr-space-2); border-top: 1px solid var(--scr-divider); }

    .nav-link {
      display: flex;
      align-items: center;
      gap: var(--scr-space-3);
      min-height: var(--scr-touch-target);
      padding: 8px var(--scr-space-3);
      border: 1px solid transparent;
      border-radius: var(--scr-radius-sm);
      color: var(--scr-text-secondary);
      font-size: var(--scr-type-small);
      font-weight: var(--scr-weight-medium);
      transition:
        background var(--scr-duration-fast) var(--scr-ease),
        color var(--scr-duration-fast) var(--scr-ease);
    }

    .nav-link app-theme-icon { flex: none; color: var(--scr-text-muted); }

    .nav-link span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .nav-link:hover { background: var(--scr-panel-hover); color: var(--scr-text-primary); }
    .nav-link:hover app-theme-icon { color: var(--scr-text-secondary); }

    /* Active destination: dark violet elevated selection + lavender icon. */
    /* Destino activo: una pastilla de cobre con luz propia, no un filo fino. */
    .nav-link.is-active {
      border-color: color-mix(in srgb, var(--scr-accent) 30%, transparent);
      background:
        linear-gradient(90deg, color-mix(in srgb, var(--scr-accent) 26%, transparent), color-mix(in srgb, var(--scr-accent) 6%, transparent) 70%),
        var(--scr-surface-selected);
      box-shadow:
        inset 0 1px 0 color-mix(in srgb, var(--scr-text-primary) 8%, transparent),
        0 8px 20px -14px color-mix(in srgb, var(--scr-accent) 80%, transparent);
      color: var(--scr-text-primary);
      font-weight: var(--scr-weight-semibold);
    }

    .nav-link.is-active app-theme-icon {
      color: var(--scr-accent-contrast);
      filter: drop-shadow(0 0 6px color-mix(in srgb, var(--scr-accent) 70%, transparent));
    }

    .nav-group.is-library { padding-top: var(--scr-space-2); border-top: 1px solid var(--scr-divider); }

    .library-item {
      display: flex;
      align-items: center;
      gap: var(--scr-space-3);
      padding: 6px var(--scr-space-3);
      border: 1px solid transparent;
      border-radius: var(--scr-radius-sm);
      color: var(--scr-text-secondary);
    }

    .library-item:hover { background: var(--scr-panel-hover); }
    .library-item.is-active { border-color: var(--scr-border-subtle); background: var(--scr-panel-hover); }

    .library-cover {
      flex: none;
      width: 30px;
      height: 40px;
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-xs);
      background-position: center;
      background-size: cover;
    }

    .library-copy { display: grid; gap: 1px; min-width: 0; }

    .library-copy strong {
      overflow: hidden;
      color: var(--scr-text-primary);
      font-size: var(--scr-type-small);
      font-weight: var(--scr-weight-medium);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .library-copy small {
      overflow: hidden;
      color: var(--scr-text-muted);
      font-size: var(--scr-type-micro);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .library-empty {
      padding: var(--scr-space-2) var(--scr-space-3);
      color: var(--scr-text-muted);
      font-size: var(--scr-type-micro);
    }

    .library-new {
      display: flex;
      align-items: center;
      gap: var(--scr-space-2);
      min-height: var(--scr-touch-target);
      margin-top: 4px;
      padding: 8px var(--scr-space-3);
      border: 1px dashed var(--scr-border-strong);
      border-radius: var(--scr-radius-sm);
      color: var(--scr-accent-quiet);
      font-size: var(--scr-type-small);
      font-weight: var(--scr-weight-semibold);
    }

    .library-new:hover { border-color: var(--scr-accent); background: var(--scr-violet-soft); }

    .sidebar-identity {
      display: flex;
      align-items: center;
      gap: var(--scr-space-3);
      padding: var(--scr-space-3) var(--scr-space-4) calc(var(--scr-space-3) + var(--scr-safe-bottom));
      border-top: 1px solid var(--scr-divider);
      color: var(--scr-text-primary);
    }

    .sidebar-identity:hover { background: var(--scr-panel-hover); }

    /* El marco equipado va aquí porque la barra lateral está a la vista todo
       el rato: un premio que solo se ve entrando a mirarlo no se lleva puesto. */
    .identity-avatar { flex: none; }

    .identity-copy { display: grid; gap: 1px; min-width: 0; flex: 1 1 auto; }

    .identity-copy strong {
      overflow: hidden;
      font-size: var(--scr-type-small);
      font-weight: var(--scr-weight-semibold);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .identity-copy small {
      overflow: hidden;
      color: var(--scr-text-muted);
      font-size: var(--scr-type-micro);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    /* Level ring — the one place gold-adjacent prestige meets progression. */
    .identity-ring {
      display: grid;
      flex: none;
      place-items: center;
      width: 30px;
      height: 30px;
      border-radius: 50%;
      background:
        conic-gradient(var(--scr-accent) var(--ring, 0%), var(--scr-border-subtle) 0),
        var(--scr-panel-bg);
      box-shadow: inset 0 0 0 3px var(--scr-sidebar-bg);
      color: var(--scr-text-secondary);
      font-size: var(--scr-type-micro);
      font-weight: var(--scr-weight-bold);
      font-variant-numeric: tabular-nums;
    }

    .sidebar-scrim { display: none; }
    .drawer-close { position:absolute;right:8px;top:calc(var(--scr-safe-top) + 8px);min-width:48px;min-height:48px;background:var(--scr-panel-bg);color:var(--scr-text-primary);border:1px solid var(--scr-border-strong);border-radius:8px;font-size:1.5rem;z-index:1; }

    /* Tablet: sidebar becomes an overlay drawer. */
    @media (max-width: 1180px) {
      .sidebar {
        position: fixed;
        inset: 0 auto 0 0;
        width: min(86vw, 340px);
        flex-basis: min(86vw, 340px);
        transform: translate3d(-100%, 0, 0);
        transition: transform var(--scr-duration-drawer) var(--scr-ease-enter);
        box-shadow: var(--scr-shadow-lg);
        will-change: transform;
        visibility: hidden;
      }

      .sidebar.is-open { transform: none; visibility: visible; }

      .sidebar-scrim {
        position: fixed;
        inset: 0;
        z-index: 29;
        display: block;
        border: 0;
        background: var(--scr-scrim);
        opacity: 0;
        pointer-events: none;
        transition:
          opacity var(--scr-duration-overlay) var(--scr-ease-standard),
          visibility 0s linear var(--scr-duration-overlay);
        visibility: hidden;
      }

      .sidebar-scrim.is-visible {
        opacity: 1;
        pointer-events: auto;
        transition-delay: 0s;
        visibility: visible;
      }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DesktopSidebarComponent {
  readonly compact=signal(typeof window!=='undefined' && window.innerWidth<=1180);
  @HostListener('window:resize') onViewportResize():void { this.compact.set(window.innerWidth<=1180); }
  readonly tr = uiText;

  readonly experience = inject(ProjectExperienceService);
  readonly essentialDestinations = computed(() => this.projectDestinations().filter(item => this.essential(item)));
  readonly advancedDestinations = computed(() => this.projectDestinations().filter(item => !this.essential(item)));
  private essential(item: ShellDestination): boolean { return ['project','documents','characters','worldbuilding','ideas','search'].includes(item.key) || this.shell.activeKey() === item.key; }
  readonly shell = inject(ShellStateService);
  private readonly gamification = inject(GamificationService);

  readonly globalGroups: readonly ShellGroup[] = GLOBAL_DESTINATIONS;

  readonly libraryProjects = computed(() => this.shell.recentProjects().slice(0, 5));

  readonly projectTitle = computed(() => this.shell.activeProject()?.title ?? '');

  /**
   * Project navigation is built from the project's own enabled modules, so a
   * project without a worldbuilding module never shows a "Mundo" destination.
   */
  readonly projectDestinations = computed<ShellDestination[]>(() => {
    const projectId = this.shell.projectId();
    if (!projectId) return [];

    return workspaceNavigation(this.shell.projectModules());
  });

  readonly level = computed(() => this.gamification.userGamification()?.level ?? null);
  readonly levelProgress = computed(() => {
    const info = this.gamification.levelInfo();
    return info ? Math.round(info.progressPercent) : null;
  });
  readonly rankLabel = computed(() => this.gamification.rankInfo()?.name ?? null);
  readonly avatarUrl = computed(() => this.gamification.profileIdentity()?.avatarUrl ?? null);

  route(destination: ShellDestination): string[] {
    return projectRoute(this.shell.projectId(), destination);
  }

  projectMeta(project: Project): string {
    return [project.primaryGenre, `${project.progress}%`].filter(Boolean).join(' · ');
  }

  coverImage(project: Project): string | null {
    return project.coverUrl ? `url("${project.coverUrl.replaceAll('"', '%22')}")` : null;
  }
}
