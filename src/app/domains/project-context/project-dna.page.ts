import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { IonContent, IonSpinner } from '@ionic/angular/standalone';

import { humanError } from '../../core/services';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import {
  PageHeaderComponent,
  SectionHeaderComponent,
  StatusBadgeComponent,
} from '../../shared/design-system/primitives';
import { EntityRepository } from '../../data/repositories/entity.repository';
import { NarrativeEntity } from '../entities/entity.models';
import {
  AudienceRating,
  DialogueConvention,
  EMPTY_PROJECT_DNA,
  NarrativePov,
  NarrativeTense,
  ProjectDna,
  dialogueLabel,
  povLabel,
  projectDnaIsEmpty,
  tenseLabel,
} from './project-context.models';
import { ProjectDnaService } from './project-dna.service';

const POV_OPTIONS: readonly NarrativePov[] = [
  'UNSET', 'FIRST', 'SECOND', 'THIRD_LIMITED', 'THIRD_OMNISCIENT', 'MIXED',
];
const TENSE_OPTIONS: readonly NarrativeTense[] = ['UNSET', 'PAST', 'PRESENT', 'MIXED'];
const DIALOGUE_OPTIONS: readonly DialogueConvention[] = [
  'UNSET', 'EM_DASH', 'QUOTES', 'ANGLE_QUOTES', 'CORNER_BRACKETS',
];
const AUDIENCE_OPTIONS: readonly { value: AudienceRating; label: string }[] = [
  { value: 'UNSET', get label(){return uiText("Sin definir");} },
  { value: 'ALL_AGES', get label(){return uiText("Todo público");} },
  { value: 'YOUNG_ADULT', get label(){return uiText("Juvenil");} },
  { value: 'ADULT', get label(){return uiText("Adulto");} },
];

/**
 * Project DNA — the author-declared rules of the work.
 *
 * Progressive disclosure (§13.1): identity is always visible, the narrative
 * voice and style sections are collapsed until wanted. Nothing here is
 * required, and an untouched DNA must leave every consuming feature silent —
 * a rule the author never set is a rule this product will not enforce.
 */
@Component({
  selector: 'app-project-dna',
  standalone: true,
  imports: [
    RouterLink,
    IonContent,
    IonSpinner,
    ScriptoriaIconComponent,
    PageHeaderComponent,
    SectionHeaderComponent,
    StatusBadgeComponent,
  ],
  template: `
    <ion-content [fullscreen]="true">
      <div class="scr-page is-narrow dna-page">
        <app-page-header
          [heading]="tr('ADN del proyecto')"
          [eyebrow]="tr('Identidad narrativa')"
          icon="dna"
          [subheading]="tr('Las reglas de esta obra. Se usan para darte contexto, nunca para corregirte sin permiso.')"
        >
          <a class="scr-button is-ghost" [routerLink]="['/projects', projectId]">
            <app-icon name="arrow-left" size="15" />
            
            {{ tr('Proyecto') }}
          </a>
        </app-page-header>

        @if (loading()) {
          <div class="state-block"><ion-spinner [attr.aria-label]="tr('Cargando ADN')" /></div>
        } @else {
          @if (isEmpty()) {
            <p class="dna-hint">
              <app-icon name="lightbulb" size="15" />
              
              {{ tr('Todavía no has declarado nada. Cada campo que rellenes aparecerá como contexto en el editor; los que dejes vacíos se quedan callados.') }}
            </p>
          } @else {
            <div class="dna-summary">
              @if (draft().genre) { <app-status-badge [label]="draft().genre" tone="accent" /> }
              @if (draft().pov !== 'UNSET') { <app-status-badge [label]="povLabel(draft().pov)" /> }
              @if (draft().tense !== 'UNSET') { <app-status-badge [label]="tenseLabel(draft().tense)" /> }
              @if (draft().audience !== 'UNSET') { <app-status-badge [label]="audienceLabel(draft().audience)" /> }
            </div>
          }

          @if (error(); as message) { <p class="error" role="alert">{{ message }}</p> }
          @if (notice(); as message) { <p class="success" role="status">{{ message }}</p> }

          <!-- ── Identity: always open ─────────────────────────── -->
          <app-section-header [label]="tr('Identidad')" icon="book-open" />

          <section class="scr-panel field-group">
            <label>
              
              {{ tr('Género principal') }}
              <input
                type="text"
                maxlength="160"
                [placeholder]="tr('Fantasía oscura, romance histórico…')"
                [value]="draft().genre"
                (input)="patch({ genre: value($event) })"
              />
            </label>

            <label>
              
              {{ tr('Subgénero') }}
              <input
                type="text"
                maxlength="160"
                [placeholder]="tr('Grimdark, cozy, space opera…')"
                [value]="draft().subgenre"
                (input)="patch({ subgenre: value($event) })"
              />
            </label>

            <label>
              
              {{ tr('Tono') }}
              <input
                type="text"
                maxlength="300"
                [placeholder]="tr('Melancólico, épico… (separa con comas)')"
                [value]="draft().tone.join(', ')"
                (input)="patch({ tone: list($event) })"
              />
            </label>

            <label>
              
              {{ tr('Público') }}
              <select [value]="draft().audience" (change)="setAudience($event)">
                @for (option of audienceOptions; track option.value) {
                  <option [value]="option.value">{{ option.label }}</option>
                }
              </select>
            </label>
          </section>

          <!-- ── Voice ─────────────────────────────────────────── -->
          <details class="scr-panel dna-section">
            <summary>
              <span>
                <strong>{{ tr('Voz narrativa') }}</strong>
                <small>{{ tr('Punto de vista, tiempo verbal y quién narra.') }}</small>
              </span>
              <app-icon name="chevron-down" size="16" />
            </summary>

            <div class="field-group">
              <label>
                
                {{ tr('Punto de vista') }}
                <select [value]="draft().pov" (change)="setPov($event)">
                  @for (option of povOptions; track option) {
                    <option [value]="option">{{ povLabel(option) }}</option>
                  }
                </select>
              </label>

              <label>
                
                {{ tr('Personaje POV principal') }}
                <select [value]="draft().povEntityId ?? ''" (change)="patch({ povEntityId: value($event) || null })">
                  <option value="">{{ tr('Sin definir') }}</option>
                  @for (character of characters(); track character.id) {
                    <option [value]="character.id">{{ character.name }}</option>
                  }
                </select>
              </label>

              <label>
                
                {{ tr('Tiempo verbal') }}
                <select [value]="draft().tense" (change)="setTense($event)">
                  @for (option of tenseOptions; track option) {
                    <option [value]="option">{{ tenseLabel(option) }}</option>
                  }
                </select>
              </label>
            </div>
          </details>

          <!-- ── Style ─────────────────────────────────────────── -->
          <details class="scr-panel dna-section">
            <summary>
              <span>
                <strong>{{ tr('Estilo y convenciones') }}</strong>
                <small>{{ tr('Cómo se escribe esta obra en concreto.') }}</small>
              </span>
              <app-icon name="chevron-down" size="16" />
            </summary>

            <div class="field-group">
              <label>
                
                {{ tr('Diálogo') }}
                <select
                  [value]="draft().dialogueConvention"
                  (change)="setDialogue($event)"
                >
                  @for (option of dialogueOptions; track option) {
                    <option [value]="option">{{ dialogueLabel(option) }}</option>
                  }
                </select>
              </label>

              <label>
                
                {{ tr('Temas') }}
                <input
                  type="text"
                  maxlength="300"
                  [placeholder]="tr('Pérdida, poder, redención… (separa con comas)')"
                  [value]="draft().themes.join(', ')"
                  (input)="patch({ themes: list($event) })"
                />
              </label>

              <label>
                
                {{ tr('Reglas de estilo') }}
                <textarea
                  rows="4"
                  maxlength="2000"
                  [placeholder]="tr('Una por línea. Ej.: sin aperturas expositivas.')"
                  [value]="draft().styleNotes.join('\\n')"
                  (input)="patch({ styleNotes: lines($event) })"
                ></textarea>
              </label>

              <label>
                
                {{ tr('Terminología propia') }}
                <textarea
                  rows="3"
                  maxlength="2000"
                  [placeholder]="tr('Palabras inventadas que la revisión no debe «corregir». Una por línea.')"
                  [value]="draft().terminology.join('\\n')"
                  (input)="patch({ terminology: lines($event) })"
                ></textarea>
              </label>
            </div>
          </details>

          <div class="dna-actions">
            <button
              type="button"
              class="scr-button is-primary"
              [disabled]="saving() || !dirty()"
              (click)="save()"
            >
              {{ saving() ? tr('Guardando…') : tr('Guardar ADN') }}
            </button>

            @if (dirty()) {
              <button type="button" class="scr-button is-ghost" [disabled]="saving()" (click)="reset()">
                
                {{ tr('Descartar cambios') }}
              </button>
            }
          </div>
        }
      </div>
    </ion-content>
  `,
  styles: [`
    .dna-page { display: grid; align-content: start; gap: var(--scr-space-4); }

    .state-block { display: grid; place-items: center; min-height: 240px; }

    .dna-hint {
      display: flex;
      align-items: center;
      gap: var(--scr-space-2);
      padding: var(--scr-space-3) var(--scr-space-4);
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-md);
      background: var(--scr-panel-inset);
      color: var(--scr-text-secondary);
      font-size: var(--scr-type-micro);
    }

    .dna-hint app-icon { flex: none; color: var(--scr-accent-quiet); }

    .dna-summary { display: flex; flex-wrap: wrap; gap: var(--scr-space-2); }

    .field-group { display: grid; gap: var(--scr-space-4); padding: var(--scr-space-4); }

    .dna-section { padding: 0; }
    .dna-section > summary { padding: var(--scr-space-4); }
    .dna-section[open] > summary { border-bottom: 1px solid var(--scr-divider); }
    .dna-section[open] > summary app-icon { transform: rotate(180deg); }
    .dna-section > summary app-icon { color: var(--scr-text-muted); transition: transform var(--scr-duration) var(--scr-ease); }
    .dna-section .field-group { padding-top: var(--scr-space-4); }

    .dna-actions { display: flex; flex-wrap: wrap; gap: var(--scr-space-2); }

    .success {
      padding: 10px 13px;
      border-radius: var(--scr-radius-md);
      background: var(--scr-success-soft);
      color: var(--scr-success);
      font-size: var(--scr-type-small);
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectDnaPage implements OnInit {
  readonly tr = uiText;

  private readonly service = inject(ProjectDnaService);
  private readonly entities = inject(EntityRepository);

  readonly projectId: string;
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly characters = signal<NarrativeEntity[]>([]);

  readonly draft = signal<ProjectDna>(EMPTY_PROJECT_DNA);
  private saved: ProjectDna = EMPTY_PROJECT_DNA;

  readonly isEmpty = computed(() => projectDnaIsEmpty(this.draft()));
  readonly dirty = computed(() => JSON.stringify(this.draft()) !== JSON.stringify(this.saved));

  readonly povOptions = POV_OPTIONS;
  readonly tenseOptions = TENSE_OPTIONS;
  readonly dialogueOptions = DIALOGUE_OPTIONS;
  readonly audienceOptions = AUDIENCE_OPTIONS;

  readonly povLabel = povLabel;
  readonly tenseLabel = tenseLabel;
  readonly dialogueLabel = dialogueLabel;

  constructor(route: ActivatedRoute) {
    this.projectId = route.snapshot.paramMap.get('projectId') ?? '';
  }

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set('');

    try {
      const dna = await this.service.load(this.projectId);
      this.saved = dna;
      this.draft.set(dna);
      void this.loadCharacters();
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.loading.set(false);
    }
  }

  patch(changes: Partial<ProjectDna>): void {
    this.draft.update(current => ({ ...current, ...changes }));
    this.notice.set('');
  }

  async save(): Promise<void> {
    if (this.saving()) return;
    this.saving.set(true);
    this.error.set('');

    try {
      const saved = await this.service.save(this.projectId, this.draft());
      this.saved = saved;
      this.draft.set(saved);
      this.notice.set(uiText("ADN guardado."));
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.saving.set(false);
    }
  }

  reset(): void {
    this.draft.set(this.saved);
    this.notice.set('');
  }

  /* Angular templates have no cast syntax, so each enum select gets a typed
     setter rather than widening the model to `string`. */
  setPov(event: Event): void { this.patch({ pov: this.value(event) as NarrativePov }); }
  setTense(event: Event): void { this.patch({ tense: this.value(event) as NarrativeTense }); }
  setAudience(event: Event): void { this.patch({ audience: this.value(event) as AudienceRating }); }
  setDialogue(event: Event): void {
    this.patch({ dialogueConvention: this.value(event) as DialogueConvention });
  }

  audienceLabel(value: AudienceRating): string {
    return AUDIENCE_OPTIONS.find(option => option.value === value)?.label ?? 'Sin definir';
  }

  value(event: Event): string {
    return (event.target as HTMLInputElement | HTMLSelectElement).value;
  }

  /** Comma-separated input → deduplicated list. */
  list(event: Event): string[] {
    return dedupe(this.value(event).split(',').map(item => item.trim()).filter(Boolean));
  }

  /** One rule per line, so a rule may contain commas. */
  lines(event: Event): string[] {
    return dedupe(this.value(event).split('\n').map(item => item.trim()).filter(Boolean));
  }

  /**
   * The POV picker only lists characters. Loading them must never block the
   * DNA form — a project with no cast should still be able to declare tense.
   */
  private async loadCharacters(): Promise<void> {
    try {
      const page = await this.entities.list({
        projectId: this.projectId,
        typeKey: 'CHARACTER',
        pageSize: 100,
      });
      this.characters.set(page.items);
    } catch {
      this.characters.set([]);
    }
  }
}

function dedupe(values: readonly string[]): string[] {
  return [...new Set(values)];
}
