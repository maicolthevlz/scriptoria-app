import {uiText} from '../i18n/ui-locale';
import { AdvancedSectionComponent } from './advanced-section.component';
import { SIMPLE_CHARACTER_FIELDS } from '../../core/experience-presentation.policy';
import { ProjectExperienceService } from '../../core/project-experience.service';
import { inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { debounceTime, Subscription } from 'rxjs';
import { CharacterProfileSection } from '../../domains/characters/character-profile.catalog';

type SectionForm = FormGroup<Record<string, FormControl<string | boolean>>>;
type SectionState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

@Component({
  selector: 'app-collapsible-character-section',
  standalone: true,
  imports: [AdvancedSectionComponent, CommonModule, ReactiveFormsModule],
  template: `
    <details [open]="!experience.advanced() && simpleFields().length > 0">
      <summary>
        <span><strong>{{section.title}}</strong><small>{{section.description}}</small></span>
        <span class="save-state" [class.error-text]="state() === 'error'">{{stateLabel()}}</span>
      </summary>
      <form [formGroup]="form" (ngSubmit)="submit()" class="section-fields">
        <ng-template #profileField let-field>          <label *ngIf="field.kind === 'long'">{{field.label}}<textarea [formControlName]="field.key" rows="4" [placeholder]="field.placeholder || ''"></textarea></label>
          <label *ngIf="field.kind !== 'long' && field.kind !== 'boolean'">{{field.label}}<input [formControlName]="field.key" [type]="inputType(field.kind)" [placeholder]="field.placeholder || ''"></label>
          <label class="check" *ngIf="field.kind === 'boolean'"><input [formControlName]="field.key" type="checkbox"> {{field.label}}</label>
</ng-template>
        <ng-container *ngFor="let field of simpleFields()"><ng-container [ngTemplateOutlet]="profileField" [ngTemplateOutletContext]="{$implicit:field}" /></ng-container>
        <scr-advanced-section [label]="tr('Más detalles')"><ng-container *ngFor="let field of advancedFields()"><ng-container [ngTemplateOutlet]="profileField" [ngTemplateOutletContext]="{$implicit:field}" /></ng-container></scr-advanced-section>
        <button class="secondary" [disabled]="state() === 'saving'">{{state() === 'saving' ? tr('Guardando…') : tr('Guardar ahora')}}</button>
      </form>
    </details>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CollapsibleCharacterSectionComponent implements OnChanges, OnDestroy {
  readonly tr = uiText;

  @Input({ required: true }) section!: CharacterProfileSection;
  @Input() values: Record<string, unknown> = {};
  @Input() saveState: Exclude<SectionState, 'dirty'> = 'idle';
  @Output() readonly saveSection = new EventEmitter<Record<string, unknown>>();
  readonly experience = inject(ProjectExperienceService);
  simpleFields() { const keys=SIMPLE_CHARACTER_FIELDS[this.section.key]??[];return this.section.fields.filter(field=>keys.includes(field.key)); }
  advancedFields() { const keys=SIMPLE_CHARACTER_FIELDS[this.section.key]??[];return this.section.fields.filter(field=>!keys.includes(field.key)); }
  readonly state = signal<SectionState>('idle');
  form: SectionForm = new FormGroup({});
  private valueSubscription?: Subscription;
  private dirtySubscription?: Subscription;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['section'] || (changes['values'] && (!this.form.dirty || this.saveState === 'saved'))) this.buildForm();
    if (changes['saveState']) {
      this.state.set(this.saveState);
      if (this.saveState === 'saved') this.form.markAsPristine();
    }
  }

  ngOnDestroy(): void { this.valueSubscription?.unsubscribe(); this.dirtySubscription?.unsubscribe(); }
  submit(): void { this.emitNormalized(); }
  inputType(kind: string): string { return kind === 'number' ? 'number' : kind === 'date' ? 'date' : kind === 'color' ? 'color' : 'text'; }
  stateLabel(): string {
    return this.state() === 'dirty' ? 'Sin guardar' : this.state() === 'saving' ? 'Guardando' : this.state() === 'saved' ? 'Guardado' : this.state() === 'error' ? 'Error al guardar' : '';
  }

  private buildForm(): void {
    this.valueSubscription?.unsubscribe(); this.dirtySubscription?.unsubscribe();
    const controls: Record<string, FormControl<string | boolean>> = {};
    for (const field of this.section.fields) {
      const raw = this.values[field.key];
      const display = field.kind === 'boolean' ? raw === true : field.kind === 'tags' && Array.isArray(raw) ? raw.join(', ') : raw === null || raw === undefined ? '' : String(raw);
      controls[field.key] = new FormControl(display, { nonNullable: true });
    }
    this.form = new FormGroup(controls);
    this.valueSubscription = this.form.valueChanges.pipe(debounceTime(900)).subscribe(() => this.emitNormalized());
    this.dirtySubscription = this.form.valueChanges.subscribe(() => this.state.set('dirty'));
  }

  private emitNormalized(): void {
    if (this.state() === 'saving') return;
    const raw = this.form.getRawValue();
    const normalized: Record<string, unknown> = { ...this.values };
    for (const field of this.section.fields) {
      const value = raw[field.key];
      const previous = this.values[field.key];
      const originalDisplay = field.kind === 'boolean' ? previous === true
        : field.kind === 'tags' && Array.isArray(previous) ? previous.join(', ')
        : previous === null || previous === undefined ? '' : String(previous);
      // Do not round-trip hidden/unchanged arrays through a comma-separated
      // input, nor replace absent advanced fields with empty strings/nulls.
      if (value === originalDisplay) continue;
      if (field.kind === 'tags') normalized[field.key] = String(value).split(',').map(item => item.trim()).filter((item, index, all) => Boolean(item) && all.indexOf(item) === index);
      else if (field.kind === 'number') normalized[field.key] = String(value).trim() === '' ? null : Number(value);
      else normalized[field.key] = value;
    }
    this.saveSection.emit(normalized);
  }
}
