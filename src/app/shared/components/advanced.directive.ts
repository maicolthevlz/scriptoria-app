import { Directive, TemplateRef, ViewContainerRef, effect, inject, input } from '@angular/core';
import { ProjectExperienceService } from '../../core/project-experience.service';

/** Structural disclosure for read-only/expensive UI. Never remove a form model. */
@Directive({ selector: '[scrAdvanced]', standalone: true })
export class AdvancedDirective {
  readonly scrAdvanced = input(false);
  private readonly experience = inject(ProjectExperienceService);
  private readonly template = inject(TemplateRef<unknown>);
  private readonly container = inject(ViewContainerRef);
  private visible = false;
  constructor() {
    effect(() => {
      const visible = this.experience.advanced() || this.scrAdvanced();
      if (visible === this.visible) return;
      this.visible = visible;
      if (visible) this.container.createEmbeddedView(this.template);
      else this.container.clear();
    });
  }
}
