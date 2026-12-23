import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';

import { NarrativeEntity } from '../entities/entity.models';
import { DocumentEntityLink } from './document.models';

export interface EntityLinkRequest {
  readonly entityId: string;
  readonly role: string;
}

const PARTICIPATION_ROLES: readonly { value: string; label: string }[] = [
  { value: 'PRESENT', get label(){return uiText("Presente");} },
  { value: 'POV', get label(){return uiText("Punto de vista");} },
  { value: 'LOCATION', get label(){return uiText("Lugar");} },
  { value: 'MENTIONED', get label(){return uiText("Mencionado");} },
  { value: 'OWNER', get label(){return uiText("Propietario");} },
  { value: 'REVEALED', get label(){return uiText("Revelado");} },
  { value: 'ACQUIRED', get label(){return uiText("Adquirido");} },
  { value: 'LOST', get label(){return uiText("Perdido");} },
];

/**
 * "Personajes y mundo" — the entity links attached to the open document.
 *
 * Split out of `document-editor.page.ts` because this is the seam the
 * Project Context Engine plugs into: Narrative Backlinks (C7), Scene Memory
 * (C8) and Contextual Pins (C10) all belong in this rail, and adding three
 * more features inline to a 3.000-line editor would make it unmaintainable.
 *
 * The panel owns its own form but no data: linking and unlinking are emitted
 * upward so the editor keeps sole responsibility for persistence and for the
 * optimistic-locking rules around the open document.
 */
@Component({
  selector: 'app-writer-links-panel',
  standalone: true,
  imports: [ReactiveFormsModule],
  template: `
    <details class="connections">
      <summary>
        <span>
          <strong>{{ tr('Personajes y mundo') }}</strong>
          <small>{{ tr('{p0} elementos vinculados.', {p0: (links().length)}) }}</small>
        </span>
      </summary>

      @if (links().length) {
        <div class="link-list">
          @for (link of links(); track link.id) {
            <article>
              <span>
                <strong>{{ link.entityName }}</strong>
                <small>{{ link.entityType }} · {{ link.role }}</small>
              </span>
              <button type="button" (click)="unlink.emit(link)">{{ tr('Quitar') }}</button>
            </article>
          }
        </div>
      }

      <form [formGroup]="form" (ngSubmit)="submit()" class="link-form">
        <label>
          
          {{ tr('Elemento') }}
          <select formControlName="entityId">
            <option value="">{{ tr('Selecciona') }}</option>
            @for (entity of entityOptions(); track entity.id) {
              <option [value]="entity.id">{{ entity.name }} · {{ entity.typeKey }}</option>
            }
          </select>
        </label>

        <label>
          
          {{ tr('Participación') }}
          <select formControlName="role">
            @for (role of roles; track role.value) {
              <option [value]="role.value">{{ role.label }}</option>
            }
          </select>
        </label>

        <button class="secondary" [disabled]="form.invalid || linking()">{{ tr('Vincular') }}</button>
      </form>
    </details>
  `,
  styles: [`
    :host { display: contents; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WriterLinksPanelComponent {
  readonly tr = uiText;

  readonly links = input.required<readonly DocumentEntityLink[]>();
  readonly entityOptions = input.required<readonly NarrativeEntity[]>();
  readonly linking = input(false);

  readonly link = output<EntityLinkRequest>();
  readonly unlink = output<DocumentEntityLink>();

  readonly roles = PARTICIPATION_ROLES;

  private readonly builder = inject(FormBuilder);

  readonly form = this.builder.nonNullable.group({
    entityId: '',
    role: 'PRESENT',
  });

  submit(): void {
    const value = this.form.getRawValue();
    if (!value.entityId || this.linking()) return;
    this.link.emit(value);
    this.form.reset({ entityId: '', role: 'PRESENT' });
  }
}
