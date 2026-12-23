import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ProjectContextRepository } from '../../data/repositories/project-context.repository';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { SectionHeaderComponent, StatusBadgeComponent, StatusTone } from '../../shared/design-system/primitives';
import {
  HealthCategory,
  HealthSeverity,
  ProjectHealthReport,
  healthCategoryLabel,
} from './project-context.models';

const CATEGORY_ICONS: Readonly<Record<HealthCategory, string>> = {
  STRUCTURE: 'layers',
  CONTINUITY: 'git-branch',
  ORGANIZATION: 'tags',
  RECOVERY: 'shield',
  REFERENCES: 'link-2',
  REVIEW: 'check-square',
};

/**
 * Project Health — verifiable gaps, never a verdict on the story.
 *
 * There is deliberately no score. "Tu novela está 62 % bien" is unmeasurable
 * and demoralising; "3 personajes sin descripción → Revisar" is a fact the
 * author can act on or dismiss. Every row carries its own destination.
 */
@Component({
  selector: 'app-project-health',
  standalone: true,
  imports: [RouterLink, ScriptoriaIconComponent, SectionHeaderComponent, StatusBadgeComponent],
  template: `
    <section class="health">
      <app-section-header [label]="tr('Estado del proyecto')" icon="activity" [count]="report()?.signals?.length ?? null">
        <button
          type="button"
          class="scr-icon-button"
          [disabled]="loading()"
          [attr.aria-label]="tr('Recalcular estado')"
          (click)="refresh()"
        >
          <app-icon name="refresh-cw" size="15" />
        </button>
      </app-section-header>

      @if (loading()) {
        <p class="health-state">{{ tr('Revisando el proyecto…') }}</p>
      } @else if (error()) {
        <p class="health-state">{{ tr('No pudimos revisar el proyecto ahora mismo.') }}</p>
      } @else if (report(); as data) {
        @if (!data.signals.length) {
          <p class="health-state is-clear">
            <app-icon name="check-circle" size="15" />
            
            {{ tr('No encontramos huecos estructurales. Sigue escribiendo.') }}
          </p>
        } @else {
          <div class="signal-list">
            @for (item of data.signals; track item.id) {
              <article class="signal" [attr.data-severity]="item.severity">
                <span class="signal-icon">
                  <app-icon [name]="iconFor(item.category)" size="15" />
                </span>

                <span class="signal-copy">
                  <strong>{{ tr(item.summary) }}</strong>
                  <small>{{ categoryLabel(item.category) }}</small>
                </span>

                @if (item.action?.route; as route) {
                  <a class="scr-button is-ghost" [routerLink]="route">{{ item.action?.label }}</a>
                }
              </article>
            }
          </div>
        }

        @if (data.partial) {
          <p class="health-partial">
            <app-icon name="alert-circle" size="14" />
            
            {{ tr('Algunas comprobaciones no se pudieron completar, así que esta lista puede estar incompleta.') }}
          </p>
        }
      }
    </section>
  `,
  styles: [`
    :host { display: block; }

    .health { display: grid; gap: var(--scr-space-2); }

    .health-state {
      display: flex;
      align-items: center;
      gap: var(--scr-space-2);
      padding: var(--scr-space-3);
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-md);
      background: var(--scr-panel-inset);
      color: var(--scr-text-muted);
      font-size: var(--scr-type-micro);
    }

    .health-state.is-clear { color: var(--scr-success); }

    .signal-list { display: grid; gap: var(--scr-space-2); }

    .signal {
      display: flex;
      align-items: center;
      gap: var(--scr-space-3);
      padding: var(--scr-space-3);
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-md);
      background: var(--scr-panel-bg);
    }

    .signal-icon {
      display: grid;
      flex: none;
      place-items: center;
      width: 30px;
      height: 30px;
      border-radius: var(--scr-radius-sm);
      background: var(--scr-panel-inset);
      color: var(--scr-text-muted);
    }

    .signal[data-severity='URGENT'] .signal-icon { background: var(--scr-danger-soft); color: var(--scr-danger); }
    .signal[data-severity='ATTENTION'] .signal-icon { background: var(--scr-warning-soft); color: var(--scr-warning); }

    .signal-copy { display: grid; gap: 1px; min-width: 0; flex: 1 1 auto; }
    .signal-copy strong { font-size: var(--scr-type-small); font-weight: var(--scr-weight-medium); }
    .signal-copy small { color: var(--scr-text-muted); font-size: var(--scr-type-micro); }

    .signal .scr-button { flex: none; min-height: 34px; padding-inline: 12px; }

    .health-partial {
      display: flex;
      align-items: center;
      gap: 6px;
      color: var(--scr-text-muted);
      font-size: var(--scr-type-micro);
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectHealthComponent {
  readonly tr = uiText;

  readonly projectId = input.required<string>();

  private readonly repository = inject(ProjectContextRepository);

  readonly loading = signal(false);
  readonly error = signal(false);
  readonly report = signal<ProjectHealthReport | null>(null);

  readonly urgentCount = computed(
    () => this.report()?.signals.filter(item => item.severity === 'URGENT').length ?? 0,
  );

  constructor() {
    // Runs on project change only — never on a keystroke, never on a save.
    effect(() => {
      const projectId = this.projectId();
      if (projectId) void this.load(projectId);
    });
  }

  refresh(): void {
    const projectId = this.projectId();
    if (projectId) void this.load(projectId);
  }

  iconFor(category: HealthCategory): string {
    return CATEGORY_ICONS[category];
  }

  categoryLabel(category: HealthCategory): string {
    return uiText(healthCategoryLabel(category));
  }

  toneFor(severity: HealthSeverity): StatusTone {
    if (severity === 'URGENT') return 'danger';
    if (severity === 'ATTENTION') return 'warning';
    return 'neutral';
  }

  private async load(projectId: string): Promise<void> {
    this.loading.set(true);
    this.error.set(false);

    try {
      this.report.set(await this.repository.getProjectHealth(projectId));
    } catch {
      this.error.set(true);
      this.report.set(null);
    } finally {
      this.loading.set(false);
    }
  }
}
