import {uiText} from '../../shared/i18n/ui-locale';
import { Component, computed, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { IonContent } from '@ionic/angular/standalone';

import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { EmptyStateComponent } from '../../shared/design-system/empty-state.component';
import {
  FilterChipsComponent,
  PageHeaderComponent,
  SearchFieldComponent,
} from '../../shared/design-system/primitives';
import { StoryCardsService } from './story-cards.service';
import {
  STORY_CARD_TYPES,
  storyCardTypeLabel,
  type StoryCardType,
} from './story-cards.models';

/**
 * Tablero manual de Story Cards: el escritor crea y ordena, nada se
 * analiza. Reutiliza PageHeader, FilterChips, SearchField, EmptyState,
 * app-icon y clases globales; NO toca Plot ni Story Compiler.
 */
@Component({
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    IonContent,
    ScriptoriaIconComponent,
    EmptyStateComponent,
    FilterChipsComponent,
    PageHeaderComponent,
    SearchFieldComponent,
  ],
  template: `
    <ion-content [fullscreen]="true">
    <div class="scr-page story-cards">
      <a class="back-link" [routerLink]="['/projects', projectId]">{{ tr('← Proyecto') }}</a>
      <app-page-header
        [heading]="tr('Story Cards')"
        [eyebrow]="tr('Tablero manual')"
        icon="book-open"
        [subheading]="subheading()"
      >
        <button type="button" class="scr-button is-primary" (click)="toggleForm(null)">
          <app-icon name="plus" size="16" />
          
          {{ tr('Nueva card') }}
        </button>
      </app-page-header>

      @if (service.error(); as problem) {
        <p class="error" role="alert">{{ problem }}</p>
      }

      @if (formOpen()) {
        <section class="card-form" [attr.aria-label]="tr('Editor de Story Card')">
          <label class="field">
            <span>{{ tr('Tipo') }}</span>
            <select [ngModel]="draftType()" (ngModelChange)="draftType.set($event)">
              @for (entry of cardTypes; track entry.value) {
                <option [value]="entry.value">{{ entry.label }}</option>
              }
            </select>
          </label>
          <label class="field">
            <span>{{ tr('Desde idea del inbox (opcional)') }}</span>
            <select [ngModel]="draftIdeaId()" (ngModelChange)="pickIdea($event)">
              <option value="">{{ tr('Escritura libre') }}</option>
              @for (idea of service.inboxIdeas(); track idea.id) {
                <option [value]="idea.id">{{ idea.title || idea.content.slice(0, 60) }}</option>
              }
            </select>
          </label>
          <app-search-field
            [value]="draftTitle()"
            [placeholder]="tr('Título opcional…')"
            (valueChange)="draftTitle.set($event)"
          />
          <label class="field">
            <span>{{ tr('Contenido') }}</span>
            <textarea
              rows="3"
              maxlength="2000"
              [placeholder]="tr('El momento que no puede perderse…')"
              [ngModel]="draftContent()"
              (ngModelChange)="draftContent.set($event)"
            ></textarea>
          </label>
          <div class="form-actions">
            <button
              type="button"
              class="scr-button is-primary"
              [disabled]="!draftContent().trim() || service.busy()"
              (click)="save()"
            >
              {{ service.busy() ? tr('Guardando…') : editingId() ? tr('Guardar cambios') : draftIdeaId() ? tr('Convertir en card') : tr('Crear card') }}
            </button>
            <button type="button" class="scr-button is-ghost" (click)="closeForm()">{{ tr('Cancelar') }}</button>
          </div>
        </section>
      }

      <app-filter-chips
        [chips]="chips()"
        [active]="filter()"
        [ariaLabel]="tr('Tipo de card')"
        (select)="setFilter($event)"
      />
      <div class="tools">
        <app-search-field
          [value]="query()"
          [placeholder]="tr('Buscar en el tablero…')"
          (valueChange)="query.set($event)"
        />
      </div>

      @if (!visibleCards().length) {
        <app-empty-state
          [heading]="tr('Organiza visualmente los momentos importantes de tu proyecto.')"
          [message]="tr('Giros, revelaciones y finales en fichas que tú ordenas a mano.')"
          icon="book-open"
          [actionLabel]="tr('Crear primera Story Card')"
          (action)="toggleForm(null)"
        />
      } @else {
        <section class="story-grid" [attr.aria-label]="tr('{p0} story cards', {p0: (visibleCards().length)})">
          @for (card of visibleCards(); track card.id; let i = $index) {
            <article class="story-card" [attr.data-type]="card.type">
              <p class="card-type">{{ storyCardTypeLabel(card.type) }}</p>
              @if (card.title) {
                <h3>{{ card.title }}</h3>
              }
              <p class="card-content">{{ card.content }}</p>
              @for(connection of card.connections||[];track connection.targetId){<p class="card-source">→ {{connection.label}} · {{connectedCardName(connection.targetId)}}</p>}
              @if (card.sourceIdeaId) {
                <small class="card-source">{{ tr('Nació de una idea') }}</small>
              }
              <div class="card-actions">
                <span class="order-buttons">
                  <button type="button" class="scr-icon-button" [disabled]="i === 0" [attr.aria-label]="tr('Subir card')" (click)="service.move(projectId, card.id, -1)">
                    <app-icon name="chevron-up" size="16" />
                  </button>
                  <button type="button" class="scr-icon-button" [disabled]="i === visibleCards().length - 1" [attr.aria-label]="tr('Bajar card')" (click)="service.move(projectId, card.id, 1)">
                    <app-icon name="chevron-down" size="16" />
                  </button>
                </span>
                <span class="edit-buttons">
                  <button type="button" class="scr-icon-button" [attr.aria-label]="tr('Editar card')" (click)="toggleForm(card.id)">
                    <app-icon name="pen-line" size="16" />
                  </button>
                  <button type="button" class="scr-icon-button" [attr.aria-label]="tr('Duplicar card')" (click)="service.duplicate(projectId, card.id)">
                    <app-icon name="copy" size="16" />
                  </button>
                  <button type="button" class="scr-icon-button" [attr.aria-label]="tr('Eliminar card')" (click)="removeCard(card.id)">
                    <app-icon name="trash-2" size="16" />
                  </button>
                </span>
              </div>
            </article>
          }
        </section>
      }
    </div>
    </ion-content>
  `,
  styles: [`
    .back-link { color: var(--scr-text-secondary); font-size: var(--scr-type-small); text-decoration: none; }
    .error { margin: 0; padding: 10px 12px; border-radius: 12px; background: color-mix(in srgb, var(--scr-danger) 9%, transparent); color: var(--scr-danger); font-size: var(--scr-type-micro); }
    .card-form { display: grid; gap: var(--scr-space-3); max-width: 560px; margin-bottom: var(--scr-space-4); padding: var(--scr-space-4); border: 1px solid var(--scr-border-subtle); border-radius: var(--scr-radius-md); background: var(--scr-panel-bg); }
    .field { display: grid; gap: 6px; font-size: var(--scr-type-small); }
    .field > span { color: var(--scr-text-secondary); }
    .field select, .field textarea {
      width: 100%; padding: 10px 12px; border: 1px solid var(--scr-border);
      border-radius: var(--scr-radius-md); background: var(--scr-surface-soft);
      color: var(--ion-text-color); font: inherit;
    }
    .field select { min-height: 44px; }
    .field textarea { resize: vertical; min-height: 76px; }
    .form-actions { display: flex; flex-wrap: wrap; gap: var(--scr-space-2); }
    .tools { max-width: 420px; margin-bottom: var(--scr-space-3); }
    .story-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: var(--scr-space-3); }
    .story-card {
      display: grid; gap: 6px; align-content: start;
      padding: var(--scr-space-4);
      border: 1px solid var(--scr-border-subtle); border-radius: var(--scr-radius-md);
      background: var(--scr-panel-bg);
    }
    .card-type {
      margin: 0; color: var(--scr-accent-contrast);
      font-size: var(--scr-type-eyebrow); font-weight: var(--scr-weight-semibold);
      letter-spacing: var(--scr-tracking-eyebrow); text-transform: uppercase;
    }
    .story-card h3 { margin: 0; font-size: 1rem; }
    .card-content { margin: 0; color: var(--scr-text-secondary); font-size: var(--scr-type-small); white-space: pre-wrap; }
    .card-source { color: var(--scr-text-muted); font-size: var(--scr-type-micro); }
    .card-actions { display: flex; align-items: center; justify-content: space-between; gap: var(--scr-space-2); margin-top: 4px; }
    .order-buttons, .edit-buttons { display: flex; gap: 2px; }
    @media (max-width: 720px) {
      .story-grid { grid-template-columns: 1fr; }
    }
  `],
})
export class StoryCardsPage implements OnInit {
  readonly tr = uiText;

  connectedCardName(id:string):string{const card=this.service.cards().find(item=>item.id===id);return card?.title||card?.content.slice(0,60)||'Tarjeta no disponible';}
  readonly projectId: string;
  readonly cardTypes = STORY_CARD_TYPES;
  readonly storyCardTypeLabel = storyCardTypeLabel;

  readonly service = inject(StoryCardsService);
  private readonly route = inject(ActivatedRoute);

  readonly filter = signal<StoryCardType | 'all'>('all');
  readonly query = signal('');
  readonly formOpen = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly draftType = signal<StoryCardType>('MOMENTO_CLAVE');
  readonly draftTitle = signal('');
  readonly draftContent = signal('');
  readonly draftIdeaId = signal('');

  readonly subheading = computed(() => {
    const total = this.service.cards().length;
    if (!total) return uiText('Tus momentos importantes, ordenados a mano.');
    return total === 1 ? uiText('1 card en tu tablero.') : uiText('{p0} cards en tu tablero.', {p0: total});
  });

  readonly chips = computed(() => [
    { key: 'all', get label(){return uiText("Todos");}, count: this.service.cards().length },
    ...STORY_CARD_TYPES.map(entry => ({
      key: entry.value,
      label: entry.label,
      count: this.service.cards().filter(card => card.type === entry.value).length,
    })),
  ]);

  readonly visibleCards = computed(() => {
    const text = this.query().trim().toLowerCase();
    const type = this.filter();
    return this.service.cards().filter(card =>
      (type === 'all' || card.type === type) &&
      (!text || (card.title ?? '').toLowerCase().includes(text) || card.content.toLowerCase().includes(text)),
    );
  });

  constructor() {
    this.projectId = this.route.snapshot.paramMap.get('projectId') ?? '';
  }

  ngOnInit(): void {
    this.service.load(this.projectId);
    void this.service.loadInboxIdeas(this.projectId);
  }

  setFilter(value: string): void {
    this.filter.set(value === 'all' ? 'all' : (STORY_CARD_TYPES.some(entry => entry.value === value) ? value as StoryCardType : 'all'));
  }

  toggleForm(cardId: string | null): void {
    if (cardId === null) {
      this.editingId.set(null);
      this.draftType.set('MOMENTO_CLAVE');
      this.draftTitle.set('');
      this.draftContent.set('');
      this.draftIdeaId.set('');
      this.formOpen.set(true);
      return;
    }
    const card = this.service.cards().find(item => item.id === cardId);
    if (!card) return;
    this.editingId.set(cardId);
    this.draftType.set(card.type);
    this.draftTitle.set(card.title ?? '');
    this.draftContent.set(card.content);
    this.draftIdeaId.set('');
    this.formOpen.set(true);
  }

  closeForm(): void {
    this.formOpen.set(false);
    this.editingId.set(null);
    this.draftIdeaId.set('');
  }

  pickIdea(ideaId: string): void {
    this.draftIdeaId.set(ideaId);
    const idea = this.service.inboxIdeas().find(item => item.id === ideaId);
    if (!idea) return;
    if (!this.draftContent().trim()) this.draftContent.set(idea.content);
    if (!this.draftTitle().trim() && idea.title) this.draftTitle.set(idea.title);
  }

  async save(): Promise<void> {
    const draft = { type: this.draftType(), title: this.draftTitle(), content: this.draftContent() };
    const editing = this.editingId();
    if (editing) {
      this.service.updateCard(this.projectId, editing, draft);
      this.closeForm();
      return;
    }
    const fromIdea = this.draftIdeaId()
      ? this.service.inboxIdeas().find(item => item.id === this.draftIdeaId()) ?? null
      : null;
    if (fromIdea) {
      const created = await this.service.convertIdea(this.projectId, fromIdea, draft.type, {
        title: draft.title,
        content: draft.content,
      });
      if (created) this.closeForm();
      return;
    }
    if (this.service.create(this.projectId, draft)) this.closeForm();
  }

  removeCard(cardId: string): void {
    if (!confirm(uiText("¿Eliminar esta card?"))) return;
    this.service.remove(this.projectId, cardId);
  }
}
