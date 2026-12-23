import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { ProjectExperienceService } from '../../core/project-experience.service';
import { ProjectExperienceMode } from '../../core/project-experience.models';

/** Keeps projected form controls alive, including unsaved edits and validators.
 * Use an ng-template with scrAdvanced for expensive, read-only lazy panels. */
@Component({
  selector: 'scr-advanced-section',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <details [open]="expanded()" (toggle)="toggled($event)">
      <summary>{{ label() }}</summary>
      <div class="advanced-content"><ng-content /></div>
    </details>
  `,
  styles: [`
    :host{display:block;min-width:0;margin-block:12px}
    details{min-width:0;border:1px solid var(--scr-border-subtle,var(--scr-border));border-radius:var(--scr-radius-lg,14px);background:color-mix(in srgb,var(--scr-surface) 70%,transparent);transition:border-color var(--scr-duration-fast,160ms) var(--scr-ease,ease-out)}
    details[open]{border-color:var(--scr-border)}
    summary{list-style:none;display:flex;align-items:center;justify-content:space-between;gap:12px;cursor:pointer;min-height:48px;box-sizing:border-box;padding:10px 16px;border-radius:inherit;color:var(--scr-text-secondary);font:inherit;font-size:.82rem;font-weight:650;letter-spacing:.01em;overflow-wrap:anywhere;transition:color var(--scr-duration-fast,160ms) var(--scr-ease,ease-out)}
    summary::-webkit-details-marker{display:none}
    /* Chevrón dibujado en CSS: deja claro que la sección se pliega. */
    summary::after{content:'';flex:none;width:7px;height:7px;margin-right:4px;border-right:1.5px solid currentColor;border-bottom:1.5px solid currentColor;transform:translateY(-2px) rotate(45deg);transition:transform var(--scr-duration-fast,160ms) var(--scr-ease,ease-out)}
    details[open]>summary::after{transform:translateY(2px) rotate(225deg)}
    summary:hover{color:var(--scr-text-primary)}
    summary:focus-visible{outline:2px solid var(--scr-primary);outline-offset:2px}
    .advanced-content{padding:2px 16px 16px;min-width:0}
  `],
})
export class AdvancedSectionComponent {
  readonly experience = inject(ProjectExperienceService);
  readonly label = input('Opciones avanzadas');
  /** Creation drafts have a mode before a project route exists. */
  readonly mode = input<ProjectExperienceMode>();
  /** Keep secondary editor controls quiet without changing project experience. */
  readonly initiallyCollapsed = input(false);
  private context(): string { return `${this.experience.projectId()}:${this.mode() ?? this.experience.mode()}`; }
  private readonly manual = signal<{ mode: string; open: boolean } | null>(null);
  readonly expanded = computed(() => {
    // Do not instantiate deferred explorers on the initial Advanced fallback
    // while this project's actual preference is still being resolved.
    if (!this.mode() && this.experience.projectId() && !this.experience.ready()) return false;
    const context = this.context();
    return this.manual()?.mode === context ? this.manual()!.open : !this.initiallyCollapsed() && (this.mode() ?? this.experience.mode()) === 'ADVANCED';
  });
  toggled(event: Event): void {
    const open = (event.target as HTMLDetailsElement).open;
    if (open !== this.expanded()) this.manual.set({ mode: this.context(), open });
  }
}
