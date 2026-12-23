import {uiText} from '../../shared/i18n/ui-locale';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { IonContent, IonSpinner } from '@ionic/angular/standalone';
import { debounceTime } from 'rxjs';
import { humanError } from '../../core/services';
import { AppearanceRepository } from '../../data/repositories/appearance.repository';
import { EntityRepository } from '../../data/repositories/entity.repository';
import { AppearanceOption, CharacterAppearance } from '../appearances/appearance.models';
import { NarrativeEntity } from '../entities/entity.models';

type AutosaveState = 'idle' | 'saving' | 'saved' | 'error';

@Component({
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, IonContent, IonSpinner],
  template: `
    <ion-content [fullscreen]="true">
      <div class="page narrative-page">
        <header><a [routerLink]="['/projects', projectId, 'characters', entityId]">{{ tr('← Perfil') }}</a></header>
        <div class="center" *ngIf="loading()"><ion-spinner [attr.aria-label]="tr('Cargando arco narrativo')" /></div>
        <p class="error" role="alert" *ngIf="error()">{{tr(error())}}</p>
        <ng-container *ngIf="character() as item">
          <p class="eyebrow">{{ tr('Recorrido de {p0}', {p0: (item.name)}) }}</p>
          <h1>{{ tr('Arco y apariciones') }}</h1>
          <p class="muted">{{ tr('Define su transformación y conecta dónde participa en la historia.') }}</p>

          <details open>
            <summary><span><strong>{{ tr('Arco narrativo') }}</strong><small>{{ tr('Del estado inicial a la transformación final.') }}</small></span><span class="save-state" [class.error-text]="arcState() === 'error'">{{arcStateLabel()}}</span></summary>
            <form [formGroup]="arcForm" class="section-fields" (ngSubmit)="saveArc()">
              <label>{{ tr('Estado inicial') }}<textarea formControlName="startingState" rows="3" [placeholder]="tr('¿Quién es al comenzar?')"></textarea></label>
              <label>{{ tr('Detonante') }}<textarea formControlName="incitingIncident" rows="3" [placeholder]="tr('¿Qué rompe su equilibrio?')"></textarea></label>
              <label>{{ tr('Decisión crucial') }}<textarea formControlName="turningPoint" rows="3"></textarea></label>
              <label>{{ tr('Crisis y punto más bajo') }}<textarea formControlName="crisis" rows="3"></textarea></label>
              <label>{{ tr('Clímax personal') }}<textarea formControlName="climax" rows="3"></textarea></label>
              <label>{{ tr('Transformación final') }}<textarea formControlName="endingState" rows="3" [placeholder]="tr('¿Qué aprendió, ganó o perdió?')"></textarea></label>
              <label>{{ tr('Estado del arco') }}
                <select formControlName="status"><option value="PLANNED">{{ tr('Planeado') }}</option><option value="ACTIVE">{{ tr('En desarrollo') }}</option><option value="RESOLVED">{{ tr('Resuelto') }}</option><option value="DROPPED">{{ tr('Descartado') }}</option></select>
              </label>
              <button class="secondary" [disabled]="arcState() === 'saving'">{{ tr('Guardar ahora') }}</button>
            </form>
          </details>

          <details class="appearances" open>
            <summary><span><strong>{{ tr('Apariciones') }}</strong><small>{{ tr('Capítulos, escenas y eventos conectados.') }}</small></span><span class="count">{{appearances().length}}</span></summary>
            <div class="appearance-list" *ngIf="appearances().length">
              <article *ngFor="let appearance of appearances(); trackBy: trackAppearance">
                <div><small class="eyebrow">{{appearanceType(appearance)}}</small><strong>{{appearance.title}}</strong><span>{{appearance.role}}</span><small *ngIf="appearance.detail">{{appearance.detail}}</small></div>
                <button type="button" class="danger-link" (click)="unlink(appearance)" [disabled]="busyAppearance() === appearance.key">{{ tr('Quitar') }}</button>
              </article>
            </div>
            <div class="empty compact-empty" *ngIf="!appearances().length"><p class="muted">{{ tr('Todavía no está vinculado a capítulos, escenas o eventos.') }}</p></div>

            <form *ngIf="documentOptions().length" [formGroup]="documentForm" (ngSubmit)="linkDocument()" class="link-form">
              <h3>{{ tr('Vincular capítulo o escena') }}</h3>
              <label>{{ tr('Contenido') }}<select formControlName="targetId"><option value="">{{ tr('Selecciona') }}</option><option *ngFor="let option of documentOptions()" [value]="option.id">{{option.type}} · {{option.title}}</option></select></label>
              <label>{{ tr('Participación') }}<select formControlName="role"><option value="PRESENT">{{ tr('Presente') }}</option><option value="POV">{{ tr('Punto de vista') }}</option><option value="MENTIONED">{{ tr('Mencionado') }}</option></select></label>
              <button class="secondary" [disabled]="documentForm.invalid || linking()">{{ tr('Vincular') }}</button>
            </form>
            <form *ngIf="eventOptions().length" [formGroup]="eventForm" (ngSubmit)="linkEvent()" class="link-form">
              <h3>{{ tr('Vincular evento') }}</h3>
              <label>{{ tr('Evento') }}<select formControlName="targetId"><option value="">{{ tr('Selecciona') }}</option><option *ngFor="let option of eventOptions()" [value]="option.id">{{option.title}}</option></select></label>
              <label>{{ tr('Rol') }}<input formControlName="role" maxlength="50" [placeholder]="tr('Participante, testigo, responsable…')"></label>
              <button class="secondary" [disabled]="eventForm.invalid || linking()">{{ tr('Vincular') }}</button>
            </form>
            <p class="muted hint" *ngIf="!documentOptions().length && !eventOptions().length">{{ tr('Las opciones aparecerán aquí cuando existan capítulos, escenas o eventos en el proyecto.') }}</p>
          </details>
        </ng-container>
      </div>
    </ion-content>
  `,
  styles: [`
    details{margin-bottom:14px}select{width:100%;min-height:50px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-lg);padding:12px 14px;background:var(--scr-surface);color:var(--ion-text-color)}.appearances{margin-top:14px}.count{display:grid;place-items:center;min-width:32px;height:32px;border-radius:999px;background:var(--scr-surface-soft)}.appearance-list{display:grid;gap:10px;padding-top:16px}.appearance-list article{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px;background:var(--scr-surface-soft);border-radius: var(--scr-radius-lg)}.appearance-list article>div{display:grid;gap:3px;min-width:0}.appearance-list span,.appearance-list small{color:var(--scr-muted)}.danger-link{border:0;background:transparent;color:var(--scr-danger);min-height:44px;font-weight: var(--scr-weight-bold)}.compact-empty{min-height:130px}.link-form{border-top:1px solid var(--scr-border);padding-top:16px}.link-form h3{margin:0}.hint{padding:12px 4px}
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CharacterNarrativePage implements OnInit {
  readonly tr = uiText;

  readonly projectId: string;
  readonly entityId: string;
  readonly character = signal<NarrativeEntity | null>(null);
  readonly appearances = signal<CharacterAppearance[]>([]);
  readonly documentOptions = signal<AppearanceOption[]>([]);
  readonly eventOptions = signal<AppearanceOption[]>([]);
  readonly arcState = signal<AutosaveState>('idle');
  readonly loading = signal(true);
  readonly linking = signal(false);
  readonly busyAppearance = signal('');
  readonly error = signal('');
  readonly arcForm;
  readonly documentForm;
  readonly eventForm;
  private initialized = false;

  constructor(route: ActivatedRoute, fb: FormBuilder, destroyRef: DestroyRef, private readonly entities: EntityRepository, private readonly appearanceRepository: AppearanceRepository) {
    this.projectId = route.snapshot.paramMap.get('projectId') ?? '';
    this.entityId = route.snapshot.paramMap.get('entityId') ?? '';
    this.arcForm = fb.nonNullable.group({ startingState: [''], incitingIncident: [''], turningPoint: [''], crisis: [''], climax: [''], endingState: [''], status: ['PLANNED'] });
    this.documentForm = fb.nonNullable.group({ targetId: ['', Validators.required], role: ['PRESENT', Validators.required] });
    this.eventForm = fb.nonNullable.group({ targetId: ['', Validators.required], role: ['', [Validators.required, Validators.maxLength(50)]] });
    this.arcForm.valueChanges.pipe(debounceTime(900), takeUntilDestroyed(destroyRef)).subscribe(() => { if (this.initialized) void this.saveArc(); });
  }

  async ngOnInit(): Promise<void> {
    try {
      const [character, appearances, documents, events] = await Promise.all([
        this.entities.get(this.projectId, this.entityId), this.appearanceRepository.listForEntity(this.projectId, this.entityId),
        this.appearanceRepository.listDocumentOptions(this.projectId), this.appearanceRepository.listEventOptions(this.projectId),
      ]);
      if (character.typeKey !== 'CHARACTER') throw new Error('La entidad solicitada no es un personaje.');
      this.character.set(character); this.appearances.set(appearances); this.documentOptions.set(documents); this.eventOptions.set(events);
      const arc = this.objectValue(character.data['narrativeArc']);
      this.arcForm.patchValue({
        startingState: this.text(arc['startingState']), incitingIncident: this.text(arc['incitingIncident']), turningPoint: this.text(arc['turningPoint']),
        crisis: this.text(arc['crisis']), climax: this.text(arc['climax']), endingState: this.text(arc['endingState']), status: this.text(arc['status']) || 'PLANNED',
      }, { emitEvent: false });
      this.initialized = true;
    } catch (error) { this.error.set(humanError(error)); }
    finally { this.loading.set(false); }
  }

  async saveArc(): Promise<void> {
    if (!this.initialized || this.arcState() === 'saving') return;
    this.arcState.set('saving'); this.error.set('');
    try { const updated = await this.entities.patchData(this.projectId, this.entityId, { narrativeArc: this.arcForm.getRawValue() }); this.character.set(updated); this.arcState.set('saved'); }
    catch (error) { this.error.set(humanError(error)); this.arcState.set('error'); }
  }

  async linkDocument(): Promise<void> {
    if (this.documentForm.invalid || this.linking()) return; this.linking.set(true); this.error.set('');
    try { const value = this.documentForm.getRawValue(); await this.appearanceRepository.linkDocument(this.projectId, value.targetId, this.entityId, value.role); this.documentForm.reset({ targetId: '', role: 'PRESENT' }); await this.reloadAppearances(); }
    catch (error) { this.error.set(humanError(error)); } finally { this.linking.set(false); }
  }

  async linkEvent(): Promise<void> {
    if (this.eventForm.invalid || this.linking()) return; this.linking.set(true); this.error.set('');
    try { const value = this.eventForm.getRawValue(); await this.appearanceRepository.linkEvent(this.projectId, value.targetId, this.entityId, value.role); this.eventForm.reset({ targetId: '', role: '' }); await this.reloadAppearances(); }
    catch (error) { this.error.set(humanError(error)); } finally { this.linking.set(false); }
  }

  async unlink(item: CharacterAppearance): Promise<void> {
    if (this.busyAppearance()) return; this.busyAppearance.set(item.key); this.error.set('');
    try {
      if (item.kind === 'DOCUMENT' && item.linkId) await this.appearanceRepository.unlinkDocument(this.projectId, item.linkId);
      else await this.appearanceRepository.unlinkEvent(this.projectId, item.targetId, this.entityId, item.role);
      this.appearances.update(items => items.filter(entry => entry.key !== item.key));
    } catch (error) { this.error.set(humanError(error)); } finally { this.busyAppearance.set(''); }
  }

  arcStateLabel(): string { return this.arcState() === 'saving' ? 'Guardando…' : this.arcState() === 'saved' ? 'Guardado' : this.arcState() === 'error' ? 'Error al guardar' : ''; }
  appearanceType(item: CharacterAppearance): string { return item.kind === 'EVENT' ? 'Evento' : item.targetType === 'CHAPTER' ? 'Capítulo' : 'Escena'; }
  trackAppearance(_index: number, item: CharacterAppearance): string { return item.key; }
  private async reloadAppearances(): Promise<void> { this.appearances.set(await this.appearanceRepository.listForEntity(this.projectId, this.entityId)); }
  private objectValue(value: unknown): Record<string, unknown> { return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}; }
  private text(value: unknown): string { return typeof value === 'string' ? value : ''; }
}
