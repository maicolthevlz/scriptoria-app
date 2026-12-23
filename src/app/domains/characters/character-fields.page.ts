import {uiText} from '../../shared/i18n/ui-locale';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { IonContent, IonSpinner } from '@ionic/angular/standalone';
import { ProjectRepository, humanError } from '../../core/services';
import { EntityRepository } from '../../data/repositories/entity.repository';
import { NarrativeEntity } from '../entities/entity.models';
import { CharacterFieldManagerComponent, CharacterFieldSaveState } from './character-field-manager.component';
import { CHARACTER_PROFILE_SECTIONS } from './character-profile.catalog';
import { HIDDEN_SECTIONS_KEY, hiddenSections, toggleSection } from './character-sections';

@Component({
  standalone: true,
  imports: [CommonModule, RouterLink, IonContent, IonSpinner, CharacterFieldManagerComponent],
  template: `
    <ion-content [fullscreen]="true">
      <div class="page">
        <header><a [routerLink]="['/projects', projectId, 'characters', entityId]">{{ tr('← Perfil') }}</a></header>
        <div class="center" *ngIf="loading()"><ion-spinner [attr.aria-label]="tr('Cargando campos')" /></div>
        <p class="error" role="alert" *ngIf="error()">{{tr(error())}}</p>
        <ng-container *ngIf="entity() as character">
          <p class="eyebrow">{{ tr('Perfil de {p0}', {p0: (character.name)}) }}</p><h1>{{ tr('Campos a tu medida') }}</h1>
          <p class="muted">{{ tr('Crea, ordena u oculta información específica para este proyecto.') }}</p>

          <!-- Las secciones de serie, apagables. La ficha trae siete y más de
               cien campos: para una novela coral son los justos y para un
               cancionero son un muro que hay que bajar entero cada vez. -->
          <section class="sections-panel">
            <h2>{{ tr('Secciones de la ficha') }}</h2>
            <p class="muted">{{ tr('Apaga las que no uses en esta obra. Afecta a todos sus personajes y no borra nada de lo escrito.') }}</p>
            <ul class="section-list">
              <li *ngFor="let section of allSections">
                <button
                  type="button"
                  class="section-toggle"
                  [class.is-off]="isHidden(section.key)"
                  [attr.aria-pressed]="!isHidden(section.key)"
                  [disabled]="savingSections()"
                  (click)="toggle(section.key)"
                >
                  <span>
                    <strong>{{ section.title }}</strong>
                    <small>{{ section.description }}</small>
                  </span>
                  <span class="section-state">{{ isHidden(section.key) ? tr('Apagada') : tr('Encendida') }}</span>
                </button>
              </li>
            </ul>
          </section>
          <app-character-field-manager [entityTypeId]="character.entityTypeId" [values]="customValues()" [saveState]="saveState()" (saveValues)="save($event)" />
        </ng-container>
      </div>
    </ion-content>
  `,
  styles: [`
    .sections-panel { display: grid; gap: 8px; margin: 18px 0 24px; }
    .sections-panel h2 { margin: 0; font-size: var(--scr-type-body); }
    .section-list { display: grid; gap: 8px; padding: 0; margin: 0; list-style: none; }

    .section-toggle {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      width: 100%;
      min-height: var(--scr-touch-target, 44px);
      padding: 10px 14px;
      text-align: left;
      border: 1px solid var(--scr-border);
      border-radius: var(--scr-radius-lg, 14px);
      background: color-mix(in srgb, var(--scr-primary) 9%, transparent);
      color: inherit;
      cursor: pointer;
    }

    .section-toggle > span:first-child { display: grid; gap: 2px; min-width: 0; }
    .section-toggle small { color: var(--scr-muted); }

    /* Apagada se lee de un vistazo pero no desaparece: hay que poder volver. */
    .section-toggle.is-off { background: transparent; opacity: .62; }

    .section-state {
      flex: none;
      padding: 3px 10px;
      border-radius: var(--scr-radius-pill, 999px);
      background: var(--scr-surface-soft);
      font-size: var(--scr-type-micro);
    }

    .section-toggle[disabled] { cursor: progress; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CharacterFieldsPage implements OnInit {
  readonly tr = uiText;

  readonly projectId: string;
  readonly entityId: string;
  readonly entity = signal<NarrativeEntity | null>(null);
  readonly loading = signal(true);
  readonly saveState = signal<CharacterFieldSaveState>('idle');
  readonly error = signal('');
  readonly allSections = CHARACTER_PROFILE_SECTIONS;
  readonly hidden = signal<readonly string[]>([]);
  readonly savingSections = signal(false);

  constructor(route: ActivatedRoute, private readonly repository: EntityRepository, private readonly projects: ProjectRepository) {
    this.projectId = route.snapshot.paramMap.get('projectId') ?? '';
    this.entityId = route.snapshot.paramMap.get('entityId') ?? '';
  }

  async ngOnInit(): Promise<void> {
    try {
      this.entity.set(await this.repository.get(this.projectId, this.entityId, { typeKey: 'CHARACTER', status: 'ACTIVE' }));
      this.hidden.set(hiddenSections(await this.projects.readConfig(this.projectId).catch(() => null)));
    }
    catch (error) { this.error.set(humanError(error)); }
    finally { this.loading.set(false); }
  }

  isHidden(key: string): boolean { return this.hidden().includes(key); }

  /**
   * Enciende o apaga una sección para toda la obra.
   *
   * Se guarda en la configuración del proyecto y no toca ningún dato del
   * personaje: apagar «Historia» esconde la sección, no borra la infancia que
   * alguien escribió. Volver a encenderla la devuelve tal cual estaba.
   */
  async toggle(key: string): Promise<void> {
    if (this.savingSections()) return;
    const siguiente = toggleSection(this.hidden(), key);
    this.savingSections.set(true);
    this.error.set('');
    const anterior = this.hidden();
    this.hidden.set(siguiente);
    try {
      await this.projects.mergeConfig(this.projectId, { [HIDDEN_SECTIONS_KEY]: [...siguiente] });
    } catch (error) {
      this.hidden.set(anterior);
      this.error.set(humanError(error));
    } finally {
      this.savingSections.set(false);
    }
  }

  customValues(): Record<string, unknown> { const value = this.entity()?.data['customFields']; return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}; }
  async save(values: Record<string, unknown>): Promise<void> {
    if (this.saveState() === 'saving') return; this.saveState.set('saving'); this.error.set('');
    try { this.entity.set(await this.repository.patchData(this.projectId, this.entityId, { customFields: values }, { typeKey: 'CHARACTER' })); this.saveState.set('saved'); }
    catch (error) { this.error.set(humanError(error)); this.saveState.set('error'); }
  }
}
