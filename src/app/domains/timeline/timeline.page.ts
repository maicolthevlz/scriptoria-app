import {uiText} from '../../shared/i18n/ui-locale';
import { AdvancedSectionComponent } from '../../shared/components/advanced-section.component';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { IonContent, IonSpinner } from '@ionic/angular/standalone';
import { humanError } from '../../core/services';
import { EntityRepository } from '../../data/repositories/entity.repository';
import { TimelineRepository } from '../../data/repositories/timeline.repository';
import { SupabaseTimelineRepository } from '../../data/supabase/supabase-timeline.repository';
import { NarrativeEntity } from '../entities/entity.models';
import { StoryNarrativeMode, STORY_NARRATIVE_MODES } from '../continuity/continuity.models';
import { ContinuityIssue, TimelineEvent, TimelineImportance } from './timeline.models';

const IMPORTANCE_OPTIONS: readonly { value: TimelineImportance; label: string }[] = [
  { value: 'LOW', get label(){return uiText("Baja");} },
  { value: 'NORMAL', get label(){return uiText("Normal");} },
  { value: 'HIGH', get label(){return uiText("Alta");} },
  { value: 'CRITICAL', get label(){return uiText("Crítica");} },
];
const NARRATIVE_MODE_LABELS: Readonly<Record<StoryNarrativeMode, string>> = {
  get CANONICAL(){return uiText("Canónico");}, get FLASHBACK(){return uiText("Flashback");}, get DREAM(){return uiText("Sueño");}, get VISION(){return uiText("Visión");},
  get MEMORY(){return uiText("Recuerdo");}, get RECORDING(){return uiText("Grabación / registro");}, get ALTERNATE_UNIVERSE(){return uiText("Universo alterno");},
};

@Component({
  standalone: true,
  imports: [AdvancedSectionComponent, CommonModule, ReactiveFormsModule, RouterLink, IonContent, IonSpinner],
  providers: [
    SupabaseTimelineRepository,
    { provide: TimelineRepository, useExisting: SupabaseTimelineRepository },
  ],
  template: `
    <ion-content [fullscreen]="true">
      <div class="page timeline-page">
        <header>
          <a [routerLink]="['/projects', projectId]">{{ tr('← Proyecto') }}</a>
          <button class="primary compact" type="button" *ngIf="!creating()" (click)="creating.set(true)">{{ tr('Nuevo evento') }}</button>
        </header>

        <p class="eyebrow">{{ tr('Cronología narrativa') }}</p>
        <h1>{{ tr('Línea temporal') }}</h1>
        <p class="muted">{{ tr('Ordena los hechos según el calendario de tu mundo y detecta contradicciones antes de escribirlas.') }}</p>

        <form *ngIf="creating()" [formGroup]="createForm" (ngSubmit)="createEvent()" class="event-form">
          <div class="form-heading">
            <div><strong>{{ tr('Nuevo evento') }}</strong><small>{{ tr('Solo el título es obligatorio.') }}</small></div>
            <button type="button" class="icon-button" [attr.aria-label]="tr('Cerrar')" (click)="creating.set(false)">×</button>
          </div>
          <label>{{ tr('Título') }}<input formControlName="title" maxlength="160" [placeholder]="tr('La coronación, el primer encuentro…')"></label>
          <label>{{ tr('Descripción') }}<textarea formControlName="description" rows="3" [placeholder]="tr('Qué ocurre y por qué importa')"></textarea></label>
          <div class="form-grid">
            <label>{{ tr('Fecha ficticia') }}<input formControlName="displayDate" maxlength="100" [placeholder]="tr('Año 483, día del eclipse')"></label>
            <label>{{ tr('Orden') }}<input type="number" formControlName="sortValue" inputmode="decimal" placeholder="10"></label>
            <label>{{ tr('Importancia') }}<select formControlName="importance"><option *ngFor="let option of importanceOptions" [value]="option.value">{{option.label}}</option></select></label>
            <scr-advanced-section [label]="tr('Narración')"><label>{{ tr('Modo narrativo') }}<select formControlName="narrativeMode"><option *ngFor="let mode of narrativeModes" [value]="mode">{{narrativeModeLabel(mode)}}</option></select></label></scr-advanced-section>
            <label>{{ tr('Lugar') }}<select formControlName="locationEntityId"><option value="">{{ tr('Sin lugar') }}</option><option *ngFor="let place of places()" [value]="place.id">{{place.name}}</option></select></label>
            <scr-advanced-section [label]="tr('Duración del evento')"><label>{{ tr('Duración') }}<input type="number" min="0" formControlName="durationValue" inputmode="decimal" placeholder="3"></label>
            <label>{{ tr('Unidad') }}<input formControlName="durationUnit" maxlength="40" [placeholder]="tr('horas, días, lunas…')"></label>
</scr-advanced-section>          </div>
          <div class="actions">
            <button type="button" class="secondary" (click)="creating.set(false)">{{ tr('Cancelar') }}</button>
            <button class="primary" [disabled]="createForm.invalid || saving()">{{saving() ? tr('Creando…') : tr('Crear evento')}}</button>
          </div>
        </form>

        <section class="continuity-panel" [class.has-errors]="errorCount()">
          <div class="panel-title">
            <span class="panel-icon">✓</span>
            <span><strong>{{ tr('Control de continuidad') }}</strong><small *ngIf="!checking()">{{issues().length ? issueSummary() : tr('Sin inconsistencias detectadas')}}</small><small *ngIf="checking()">{{ tr('Analizando cronología…') }}</small></span>
            <button type="button" class="secondary compact" (click)="refreshIssues()" [disabled]="checking()">{{ tr('Revisar') }}</button>
          </div>
          <div class="issue-list" *ngIf="issues().length">
            <a *ngFor="let issue of issues(); trackBy: trackIssue" [routerLink]="issue.eventId ? ['/projects', projectId, 'timeline', issue.eventId] : null" [class.warning]="issue.severity === 'WARNING'">
              <span>{{issue.severity === 'ERROR' ? '!' : 'i'}}</span>
              <span><strong>{{issue.title}}</strong><small>{{issue.description}}</small></span>
            </a>
          </div>
        </section>

        <label class="search-label"><span class="sr-only">{{ tr('Buscar eventos') }}</span><input [value]="search()" (input)="searchChanged($event)" [placeholder]="tr('Buscar en la cronología…')"></label>

        <div class="center" *ngIf="loading()"><ion-spinner /></div>
        <p class="error" *ngIf="error()">{{tr(error())}}</p>
        <section class="empty compact-empty" *ngIf="!loading() && !events().length">
          <h2>{{search() ? tr('No hay coincidencias') : tr('Tu línea temporal está en blanco')}}</h2>
          <p class="muted">{{search() ? tr('Prueba con otro título.') : tr('Crea el primer evento y asígnale una fecha ficticia o un orden.')}}</p>
        </section>

        <section class="event-list" [attr.aria-label]="tr('Eventos de la cronología')">
          <a *ngFor="let event of events(); let index = index; trackBy: trackEvent" [routerLink]="['/projects', projectId, 'timeline', event.id]" [attr.data-importance]="event.importance">
            <span class="timeline-mark"><i></i></span>
            <span class="event-order">{{event.sortValue ?? (index + 1)}}</span>
            <span class="event-copy">
              <small>{{event.displayDate || tr('Fecha pendiente')}}<ng-container *ngIf="event.durationValue"> · {{event.durationValue}} {{event.durationUnit || tr('unidades')}}</ng-container></small>
              <strong>{{event.title}}</strong>
              <small *ngIf="narrativeMode(event) !== 'CANONICAL'">{{narrativeModeLabel(narrativeMode(event))}}</small>
              <p *ngIf="event.description">{{event.description}}</p>
              <em>{{importanceLabel(event.importance)}}</em>
            </span>
            <span class="chevron">›</span>
          </a>
        </section>
        <button *ngIf="hasMore()" type="button" class="secondary load-more" (click)="loadMore()" [disabled]="loadingMore()">{{loadingMore() ? tr('Cargando…') : tr('Cargar más')}}</button>
      </div>
    </ion-content>
  `,
  styles: [`
    .timeline-page{padding-bottom:72px}.timeline-page>header{padding-bottom:20px;border-bottom:1px solid var(--scr-border-strong)}.event-form,.continuity-panel{margin:20px 0;padding:16px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-xl);background:var(--scr-surface)}
    .form-heading,.panel-title{display:flex;align-items:center;gap:12px;margin-bottom:14px}.form-heading>div,.panel-title>span:nth-child(2){display:grid;gap:2px;flex:1}.form-heading small,.panel-title small{color:var(--scr-muted)}
    .icon-button{width:44px;height:44px;border:0;border-radius: var(--scr-radius-md);background:var(--scr-surface-soft);color:var(--ion-text-color);font-size:1.5rem}.form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
    select{width:100%;min-height:50px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-lg);padding:12px;background:var(--scr-surface);color:var(--ion-text-color)}
    .continuity-panel{border-color:color-mix(in srgb,var(--scr-success) 35%,var(--scr-border));background:color-mix(in srgb,var(--scr-success) 5%,var(--scr-surface))}.continuity-panel.has-errors{border-color:color-mix(in srgb,var(--scr-danger) 40%,var(--scr-border));background:color-mix(in srgb,var(--scr-danger) 4%,var(--scr-surface))}.panel-title{margin:0}.panel-icon{display:grid;place-items:center;width:38px;height:38px;border-radius:50%;background:var(--scr-success);color:#fff;font-weight: var(--scr-weight-bold)}.has-errors .panel-icon{background:var(--scr-danger)}
    .issue-list{display:grid;gap:8px;margin-top:14px}.issue-list a{display:grid;grid-template-columns:28px 1fr;gap:9px;padding:10px;border-radius: var(--scr-radius-md);background:color-mix(in srgb,var(--scr-danger) 9%,var(--scr-surface));color:var(--ion-text-color)}.issue-list a>span:first-child{display:grid;place-items:center;width:26px;height:26px;border-radius:50%;background:var(--scr-danger);color:#fff;font-weight: var(--scr-weight-bold)}.issue-list a.warning{background:color-mix(in srgb,#e59b21 10%,var(--scr-surface))}.issue-list a.warning>span:first-child{background:#c47a06}.issue-list a>span:last-child{display:grid}.issue-list small{color:var(--scr-muted);line-height: var(--scr-leading-snug)}
    .search-label{display:block;margin:20px 0 12px}

    /* A chronology, not a list of cards. Events sit directly on a continuous
       spine that fades at both ends — the era runs past the screen rather than
       starting and stopping at the first and last row. */
    .event-list{display:grid;position:relative}
    .event-list::before{content:'';position:absolute;top:0;bottom:0;left:12px;width:1px;background:linear-gradient(180deg,transparent,var(--scr-border-subtle) 8%,var(--scr-border-subtle) 92%,transparent);pointer-events:none}
    .event-list>a{display:grid;grid-template-columns:24px 44px minmax(0,1fr) 18px;gap:8px;min-height:96px;color:var(--scr-text-primary);transition:background var(--scr-duration-fast) var(--scr-ease)}
    .event-list>a:hover{background:var(--scr-panel-hover)}
    .timeline-mark{position:relative;display:flex;justify-content:center}
    /* The node is the only thing on the spine; its ring is the page colour so
       it reads as punched through the line. */
    .timeline-mark i{position:relative;z-index:1;width:11px;height:11px;margin-top:24px;border:3px solid var(--scr-bg);border-radius:50%;background:var(--scr-accent);transition:transform var(--scr-duration) var(--scr-ease-out),box-shadow var(--scr-duration) var(--scr-ease-out)}
    .event-list>a:hover .timeline-mark i{transform:scale(1.25);box-shadow:0 0 0 4px var(--scr-violet-glow)}
    /* Weight reads before colour: a turning point is simply bigger. */
    .event-list>a[data-importance=HIGH] .timeline-mark i{width:13px;height:13px;background:var(--scr-warning)}
    .event-list>a[data-importance=CRITICAL] .timeline-mark i{width:15px;height:15px;background:var(--scr-danger);box-shadow:0 0 0 3px color-mix(in srgb,var(--scr-danger) 22%,transparent)}
    .event-order{display:grid;place-items:start center;padding-top:21px;color:var(--scr-text-muted);font-size:.76rem;font-weight: var(--scr-weight-semibold);font-variant-numeric:tabular-nums}
    .event-copy{align-self:start;display:grid;gap:4px;margin-bottom:0;padding:16px 15px;border-bottom:1px solid var(--scr-divider);border-radius:0;background:transparent}
    .event-copy strong{font-family:var(--scr-font-editorial);font-size:1.15rem;font-weight: var(--scr-weight-semibold)}
    .event-copy small,.event-copy p{color:var(--scr-text-secondary)}.event-copy p{display:-webkit-box;overflow:hidden;margin:0;-webkit-line-clamp:2;-webkit-box-orient:vertical}.event-copy em{width:max-content;padding:3px 7px;border-radius:var(--scr-radius-xs);background:var(--scr-surface-subtle);color:var(--scr-primary-dark);font-size:var(--scr-type-nano);font-style:normal;font-weight: var(--scr-weight-bold);text-transform:uppercase}.chevron{padding-top:26px;color:var(--scr-muted);font-size:1.4rem}.load-more{display:block;margin:16px auto}.compact-empty{min-height:260px}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)}
    @media(max-width:520px){.form-grid{grid-template-columns:1fr}.panel-title{align-items:flex-start}.panel-title button{align-self:center}.event-list>a{grid-template-columns:20px 32px minmax(0,1fr) 12px;gap:5px}.event-copy{padding:13px}.event-list::before{left:10px}}
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TimelinePage implements OnInit, OnDestroy {
  readonly tr = uiText;

  readonly projectId: string;
  readonly importanceOptions = IMPORTANCE_OPTIONS;
  readonly narrativeModes = STORY_NARRATIVE_MODES;
  readonly events = signal<TimelineEvent[]>([]);
  readonly places = signal<NarrativeEntity[]>([]);
  readonly issues = signal<ContinuityIssue[]>([]);
  readonly search = signal('');
  readonly creating = signal(false);
  readonly saving = signal(false);
  readonly loading = signal(true);
  readonly loadingMore = signal(false);
  readonly checking = signal(false);
  readonly hasMore = signal(false);
  readonly error = signal('');
  readonly createForm;
  private page = 0;
  private searchTimer?: ReturnType<typeof setTimeout>;
  private requestVersion = 0;

  constructor(
    route: ActivatedRoute,
    formBuilder: FormBuilder,
    private readonly repository: TimelineRepository,
    private readonly entityRepository: EntityRepository,
    private readonly router: Router,
  ) {
    this.projectId = route.snapshot.paramMap.get('projectId') ?? '';
    this.createForm = formBuilder.nonNullable.group({
      title: ['', [Validators.required, Validators.maxLength(160)]],
      description: [''],
      displayDate: [''],
      sortValue: [''],
      durationValue: [''],
      durationUnit: [''],
      importance: ['NORMAL' as TimelineImportance],
      narrativeMode: ['CANONICAL' as StoryNarrativeMode],
      locationEntityId: [''],
    });
  }

  async ngOnInit(): Promise<void> {
    try {
      const [result, places, issues] = await Promise.all([
        this.repository.listEvents(this.projectId),
        this.loadPlaces(),
        this.repository.detectIssues(this.projectId),
      ]);
      this.events.set(result.items);
      this.hasMore.set(result.hasMore);
      this.places.set(places);
      this.issues.set(issues);
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.loading.set(false);
    }
  }

  ngOnDestroy(): void {
    clearTimeout(this.searchTimer);
  }

  async createEvent(): Promise<void> {
    if (this.createForm.invalid || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    try {
      const value = this.createForm.getRawValue();
      const event = await this.repository.createEvent(this.projectId, {
        title: value.title,
        description: value.description,
        displayDate: value.displayDate,
        sortValue: this.optionalNumber(value.sortValue),
        durationValue: this.optionalNumber(value.durationValue),
        durationUnit: value.durationUnit,
        importance: value.importance,
        locationEntityId: value.locationEntityId || null,
        narrativeMode: value.narrativeMode,
      });
      await this.router.navigate(['/projects', this.projectId, 'timeline', event.id]);
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.saving.set(false);
    }
  }

  searchChanged(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.search.set(value);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => void this.reload(), 350);
  }

  async reload(): Promise<void> {
    const version = ++this.requestVersion;
    this.loading.set(true);
    this.error.set('');
    try {
      const result = await this.repository.listEvents(this.projectId, this.search(), 0);
      if (version !== this.requestVersion) return;
      this.page = 0;
      this.events.set(result.items);
      this.hasMore.set(result.hasMore);
    } catch (error) {
      if (version === this.requestVersion) this.error.set(humanError(error));
    } finally {
      if (version === this.requestVersion) this.loading.set(false);
    }
  }

  async loadMore(): Promise<void> {
    if (!this.hasMore() || this.loadingMore()) return;
    this.loadingMore.set(true);
    try {
      const nextPage = this.page + 1;
      const result = await this.repository.listEvents(this.projectId, this.search(), nextPage);
      this.page = nextPage;
      this.events.update(items => [...items, ...result.items]);
      this.hasMore.set(result.hasMore);
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.loadingMore.set(false);
    }
  }

  async refreshIssues(): Promise<void> {
    if (this.checking()) return;
    this.checking.set(true);
    try {
      this.issues.set(await this.repository.detectIssues(this.projectId));
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.checking.set(false);
    }
  }

  errorCount(): number {
    return this.issues().filter(issue => issue.severity === 'ERROR').length;
  }

  issueSummary(): string {
    const errors = this.errorCount();
    const warnings = this.issues().length - errors;
    return [errors ? `${errors} error${errors === 1 ? '' : 'es'}` : '', warnings ? `${warnings} aviso${warnings === 1 ? '' : 's'}` : '']
      .filter(Boolean)
      .join(' · ');
  }

  importanceLabel(importance: TimelineImportance): string {
    return IMPORTANCE_OPTIONS.find(option => option.value === importance)?.label ?? importance;
  }
  narrativeMode(event: TimelineEvent): StoryNarrativeMode {
    const value = event.metadata['narrativeMode'];
    return STORY_NARRATIVE_MODES.includes(value as StoryNarrativeMode) ? value as StoryNarrativeMode : 'CANONICAL';
  }
  narrativeModeLabel(mode: StoryNarrativeMode): string { return NARRATIVE_MODE_LABELS[mode]; }

  trackEvent(_index: number, event: TimelineEvent): string { return event.id; }
  trackIssue(_index: number, issue: ContinuityIssue): string { return issue.id; }

  private optionalNumber(value: string): number | null {
    if (value.trim() === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  private async loadPlaces(): Promise<NarrativeEntity[]> {
    const items: NarrativeEntity[] = [];
    for (let page = 0; page < 20; page += 1) {
      const result = await this.entityRepository.list({
        projectId: this.projectId,
        typeKey: 'PLACE',
        status: 'ACTIVE',
        page,
        pageSize: 50,
      });
      items.push(...result.items);
      if (!result.hasMore) break;
    }
    return items;
  }
}
