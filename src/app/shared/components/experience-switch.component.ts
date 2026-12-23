import {uiText} from '../i18n/ui-locale';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ProjectExperienceService } from '../../core/project-experience.service';
import { projectExperienceMode } from '../../core/project-experience.models';

@Component({
  selector: 'scr-experience-switch', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (experience.projectId()) {
      <div class="experience-switch" [attr.aria-label]="tr('Experiencia del proyecto')">
        <label>{{ tr('Experiencia') }}
          <select [attr.aria-label]="tr('Experiencia del proyecto')" [value]="experience.mode()"
            [disabled]="!experience.canChange() || experience.loading() || experience.saving()"
            (change)="change($event)">
            <option value="SIMPLE">{{ tr('Simple') }}</option><option value="ADVANCED">{{ tr('Avanzado') }}</option>
          </select>
        </label>
        <small>{{ experience.saving() ? tr('Guardando…') : tr('Puedes cambiar sin perder contenido.') }}</small>
        @if (experience.error()) { <span role="alert">{{ tr(experience.error()) }}</span> }
      </div>
    }
  `,
  styles: [`:host{display:block;flex:none}.experience-switch{display:flex;align-items:center;flex-wrap:wrap;gap:8px 14px;padding:4px 16px;border-bottom:1px solid var(--scr-border);background:var(--scr-panel-bg);color:var(--scr-text-secondary);font-size:.8rem}.experience-switch label{display:flex;gap:8px;align-items:center;min-width:0}.experience-switch select{min-height:44px;max-width:100%;background:var(--scr-input-bg);color:var(--ion-text-color);border:1px solid var(--scr-border);border-radius:8px;padding:4px 8px;font:inherit}.experience-switch small{overflow-wrap:anywhere}@media(max-width:430px){.experience-switch{padding:3px 10px;gap:2px 8px}.experience-switch small{font-size:.7rem}}`],
})
export class ExperienceSwitchComponent {
  readonly tr = uiText;

  readonly experience = inject(ProjectExperienceService);
  async change(event: Event): Promise<void> {
    const select = event.target as HTMLSelectElement;
    await this.experience.change(projectExperienceMode(select.value));
    // Native selects change before the request resolves. Restore the confirmed
    // value even when the signal itself did not change after a failed save.
    if (select.isConnected) select.value = this.experience.mode();
  }
}
