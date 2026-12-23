import {uiText} from '../../shared/i18n/ui-locale';
import { AdvancedSectionComponent } from '../../shared/components/advanced-section.component';
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  signal,
} from "@angular/core";
import { FormBuilder, ReactiveFormsModule, Validators } from "@angular/forms";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { IonContent, IonSpinner } from "@ionic/angular/standalone";
import { humanError } from "../../core/services";
import { DocumentRepository } from "../../data/repositories/document.repository";
import { EntityRepository } from "../../data/repositories/entity.repository";
import { PlotRepository } from "../../data/repositories/plot.repository";
import { SupabasePlotRepository } from "../../data/supabase/supabase-plot.repository";
import { NarrativeDocument } from "../documents/document.models";
import { NarrativeEntity } from "../entities/entity.models";
import {
  StoryBeat,
  StoryBeatType,
  StoryCausalRelation,
  StoryPromiseStatus,
  StorySetupStatus,
  StoryThread,
  StoryThreadEntity,
  TimelineOption,
} from "./plot.models";
const BEAT_TYPES: readonly { value: StoryBeatType; label: string }[] = [
  { value: "SETUP", get label(){return uiText("Preparación");} },
  { value: "SEED", get label(){return uiText("Semilla");} },
  { value: "QUESTION", get label(){return uiText("Pregunta");} },
  { value: "CLUE", get label(){return uiText("Pista");} },
  { value: "CAUSE", get label(){return uiText("Causa");} },
  { value: "TURN", get label(){return uiText("Giro");} },
  { value: "REVELATION", get label(){return uiText("Revelación");} },
  { value: "EFFECT", get label(){return uiText("Efecto");} },
  { value: "CONSEQUENCE", get label(){return uiText("Consecuencia");} },
  { value: "RESOLUTION", get label(){return uiText("Resolución");} },
  { value: "PROMISE", get label(){return uiText("Promesa narrativa");} },
  { value: "FULFILLMENT", get label(){return uiText("Cumplimiento");} },
];
const CAUSAL_RELATIONS: readonly {
  value: StoryCausalRelation;
  label: string;
}[] = [
  { value: "CAUSES", get label(){return uiText("Es causado por");} },
  { value: "ENABLES", get label(){return uiText("Es habilitado por");} },
  { value: "REQUIRES", get label(){return uiText("Requiere");} },
  { value: "RESULTS_IN", get label(){return uiText("Resulta de");} },
];
@Component({
  standalone: true,
  imports: [AdvancedSectionComponent, 
    CommonModule,
    ReactiveFormsModule,
    RouterLink,
    IonContent,
    IonSpinner,
  ],
  providers: [{ provide: PlotRepository, useExisting: SupabasePlotRepository }],
  template: `
    <ion-content [fullscreen]="true">
      <div class="page plot-detail">
      <header>
        <a [routerLink]="['/projects', projectId, 'plot']">{{ tr('← Trama') }}</a
        ><span class="save-state">{{ saveLabel() }}</span>
      </header>
      <div class="center" *ngIf="loading()"><ion-spinner /></div>
      <p class="error" *ngIf="error()">{{ tr(error()) }}</p>
      <ng-container *ngIf="thread() as item"
        ><form [formGroup]="threadForm" class="thread-form">
          <p class="eyebrow">{{ item.threadType.replaceAll("_", " ") }}</p>
          <input
            [attr.aria-label]="tr('Título')" class="title-input"
            formControlName="title"
            maxlength="160"
          /><textarea
            [attr.aria-label]="tr('Descripción')" formControlName="description"
            rows="3"
            [placeholder]="tr('¿Qué promete y qué debe resolver?')"
          ></textarea>
          <div class="thread-settings">
            <label
              >{{ tr('Estado') }}<select formControlName="status">
                <option value="PLANNED">{{ tr('Planeada') }}</option>
                <option value="ACTIVE">{{ tr('Activa') }}</option>
                <option value="PAUSED">{{ tr('Pausada') }}</option>
                <option value="RESOLVED">{{ tr('Resuelta') }}</option>
                <option value="DROPPED">{{ tr('Descartada') }}</option>
              </select></label
            ><label
              >{{ tr('Color') }}<input type="color" formControlName="colorToken"
            /></label>
          </div>
        </form>
        <section>
          <div class="section-title">
            <div>
              <h2>{{ tr('Momentos de la trama') }}</h2>
              <p class="muted">
                
                {{ tr('Ordena semillas, causas, pistas, promesas y consecuencias.') }}
              </p>
            </div>
          </div>
          <form
            [formGroup]="beatForm"
            (ngSubmit)="createBeat()"
            class="beat-creator"
          >
            <label
              >{{ tr('Tipo') }}<select formControlName="type">
                <option *ngFor="let type of beatTypes" [value]="type.value">
                  {{ type.label }}
                </option>
              </select></label
            ><label
              >{{ tr('Descripción') }}<textarea
                formControlName="description"
                rows="3"
              ></textarea></label
            ><label
              >{{ tr('Capítulo o escena') }}<select formControlName="documentId">
                <option value="">{{ tr('Sin vínculo') }}</option>
                <option
                  *ngFor="let document of documents()"
                  [value]="document.id"
                >
                  {{ document.documentType }} · {{ document.title }}
                </option>
              </select></label
            ><label
              >{{ tr('Evento') }}<select formControlName="eventId">
                <option value="">{{ tr('Sin vínculo') }}</option>
                <option *ngFor="let event of events()" [value]="event.id">
                  {{ event.title }}
                </option>
              </select></label
            ><scr-advanced-section [label]="tr('Causas y dependencias')"><label
              >{{ tr('Dependencia previa') }}<select formControlName="causedBy">
                <option value="">{{ tr('Sin dependencia') }}</option>
                <option *ngFor="let beat of beats()" [value]="beat.id">
                  {{ beatLabel(beat) }} · {{ beat.description }}
                </option>
              </select></label
            ></scr-advanced-section><label *ngIf="beatForm.controls.causedBy.value"
              >{{ tr('Relación') }}<select formControlName="causalRelation">
                <option
                  *ngFor="let relation of causalRelations"
                  [value]="relation.value"
                >
                  {{ relation.label }}
                </option>
              </select></label
            ><label *ngIf="beatForm.controls.type.value === 'PROMISE'"
              >{{ tr('Límite narrativo') }}<select formControlName="promiseDeadlineEventId">
                <option value="">{{ tr('Sin límite') }}</option>
                <option *ngFor="let event of events()" [value]="event.id">
                  {{ event.title }}
                </option>
              </select></label
            ><button class="primary" [disabled]="beatForm.invalid || busy()">
              
              {{ tr('Añadir beat') }}
            </button>
          </form>
          <div class="beat-list">
            <article
              *ngFor="
                let beat of beats();
                let index = index;
                trackBy: trackBeat
              "
            >
              <span class="beat-index">{{ index + 1 }}</span
              ><span
                ><small>{{ beatLabel(beat) }}</small
                ><strong>{{ beat.description }}</strong
                ><em *ngIf="beat.causedByBeatId"
                  >↳ {{ causalRelationLabel(beat.causalRelation) }} #{{
                    causeIndex(beat) + 1
                  }}</em
                ><em *ngIf="setupStatus(beat)"
                  >{{ tr('Setup · {p0}', {p0: (setupStatus(beat))}) }}</em
                ><em *ngIf="promiseStatus(beat)"
                  >{{ tr('Promesa · {p0}', {p0: (promiseStatus(beat))}) }}<span *ngIf="promiseDeadlineLabel(beat)">
                    {{ tr('· límite: {p0}', {p0: (promiseDeadlineLabel(beat))}) }}</span
                  ></em
                ><em *ngIf="beat.documentId">{{
                  documentName(beat.documentId)
                }}</em
                ><em *ngIf="beat.timelineEventId">{{
                  eventName(beat.timelineEventId)
                }}</em></span
              >
              <div>
                <button
                  type="button"
                  (click)="moveBeat(index, -1)"
                  [disabled]="index === 0 || busy()"
                >
                  ↑</button
                ><button
                  type="button"
                  (click)="moveBeat(index, 1)"
                  [disabled]="index === beats().length - 1 || busy()"
                >
                  ↓</button
                ><button
                  type="button"
                  class="danger"
                  (click)="removeBeat(beat)"
                >
                  ×
                </button>
              </div>
            </article>
          </div>
          <scr-advanced-section [label]="tr('Seguimiento de cabos abiertos')"><details class="intelligence">
            <summary>
              <span
                ><strong>{{ tr('Seguimiento inteligente') }}</strong
                ><small
                  >{{ tr('Empareja setups/payoffs y actualiza promesas.') }}</small
                ></span
              >
            </summary>
            <form
              [formGroup]="trackingForm"
              (ngSubmit)="saveTracking()"
              class="beat-creator tracking-form"
            >
              <label
                >{{ tr('Beat') }}<select formControlName="beatId" (change)="loadTracking()">
                  <option value="">{{ tr('Selecciona') }}</option>
                  <option *ngFor="let beat of beats()" [value]="beat.id">
                    {{ beatLabel(beat) }} · {{ beat.description }}
                  </option>
                </select></label
              ><ng-container *ngIf="trackingBeat() as selected"
                ><ng-container *ngIf="isSetup(selected)"
                  ><label
                    >{{ tr('Estado del setup') }}<select formControlName="setupStatus">
                      <option value="OPEN">{{ tr('Abierto') }}</option>
                      <option value="PLANNED">{{ tr('Payoff planificado') }}</option>
                      <option value="INTENTIONAL">
                        
                        {{ tr('Abierto intencionalmente') }}
                      </option>
                      <option value="RESOLVED">{{ tr('Resuelto') }}</option>
                    </select></label
                  ><label
                    >{{ tr('Payoff') }}<select formControlName="payoffBeatId">
                      <option value="">{{ tr('Sin payoff enlazado') }}</option>
                      <option
                        *ngFor="let beat of payoffOptions(selected.id)"
                        [value]="beat.id"
                      >
                        {{ beatLabel(beat) }} · {{ beat.description }}
                      </option>
                    </select></label
                  ><label
                    >{{ tr('Alertar después de') }}<input
                      type="number"
                      min="1"
                      max="100"
                      formControlName="maxGapDocuments" /></label></ng-container
                ><ng-container *ngIf="selected.beatType === 'PROMISE'"
                  ><label
                    >{{ tr('Estado de promesa') }}<select formControlName="promiseStatus">
                      <option value="OPEN">{{ tr('Abierta') }}</option>
                      <option value="PLANNED">{{ tr('Planificada') }}</option>
                      <option value="FULFILLED">{{ tr('Cumplida') }}</option>
                      <option value="WAIVED">
                        
                        {{ tr('Descartada intencionalmente') }}
                      </option>
                    </select></label
                  ><label
                    >{{ tr('Límite narrativo') }}<select formControlName="deadlineEventId">
                      <option value="">{{ tr('Sin límite') }}</option>
                      <option *ngFor="let event of events()" [value]="event.id">
                        {{ event.title }}
                      </option>
                    </select></label
                  ><label
                    >{{ tr('Cumplida por') }}<select formControlName="fulfilledByBeatId">
                      <option value="">{{ tr('Sin cumplimiento') }}</option>
                      <option
                        *ngFor="let beat of payoffOptions(selected.id)"
                        [value]="beat.id"
                      >
                        {{ beatLabel(beat) }} · {{ beat.description }}
                      </option>
                    </select></label
                  ></ng-container
                ><button class="secondary" [disabled]="busy()">
                  
                  {{ tr('Guardar seguimiento') }}
                </button></ng-container
              >
            </form>
          </details></scr-advanced-section>
        </section>
        <scr-advanced-section [label]="tr('Entidades relacionadas')"><details class="connections">
          <summary>
            <span
              ><strong>{{ tr('Entidades conectadas') }}</strong
              ><small>{{ tr('Personajes, lugares, objetos y poderes.') }}</small></span
            >
          </summary>
          <div class="entity-links">
            <article *ngFor="let link of linkedEntities()">
              <span
                ><strong>{{ link.entityName }}</strong
                ><small>{{ link.entityType }} · {{ link.role }}</small></span
              ><button type="button" (click)="unlinkEntity(link)">
                
                {{ tr('Quitar') }}
              </button>
            </article>
          </div>
          <form [formGroup]="entityForm" (ngSubmit)="linkEntity()">
            <label
              >{{ tr('Entidad') }}<select formControlName="entityId">
                <option value="">{{ tr('Selecciona') }}</option>
                <option
                  *ngFor="let entity of entityOptions()"
                  [value]="entity.id"
                >
                  {{ entity.name }} · {{ entity.typeKey }}
                </option>
              </select></label
            ><label
              >{{ tr('Rol') }}<input
                formControlName="role"
                maxlength="50"
                [placeholder]="tr('Protagonista, lugar clave, objeto semilla…')" /></label
            ><button class="secondary" [disabled]="entityForm.invalid">
              
              {{ tr('Conectar') }}
            </button>
          </form>
        </details></scr-advanced-section>
        <button class="danger-button archive" type="button" (click)="archive()">
          
          {{ tr('Archivar trama') }}
        </button></ng-container
      >
      </div>
    </ion-content>
  `,
  styles: [
    `
      .title-input {
        border: 0;
        background: transparent;
        border-radius: 0;
        padding: 0;
        font:
          700 clamp(2rem, 8vw, 3rem)/1.1 Georgia,
          serif;
      }
      .thread-form {
        margin: 0 0 24px;
      }
      .thread-settings {
        display: grid;
        grid-template-columns: 1fr 100px;
        gap: 10px;
      }
      select {
        width: 100%;
        min-height: 50px;
        border: 1px solid var(--scr-border);
        border-radius: var(--scr-radius-lg);
        padding: 12px;
        background: var(--scr-surface);
        color: var(--ion-text-color);
      }
      .beat-creator {
        padding: 16px;
        border: 1px solid var(--scr-border);
        border-radius: var(--scr-radius-xl);
        background: var(--scr-surface);
      }
      .beat-list {
        display: grid;
        gap: 9px;
      }
      .beat-list article {
        display: grid;
        grid-template-columns: auto 1fr auto;
        gap: 12px;
        align-items: start;
        padding: 13px;
        border: 1px solid var(--scr-border);
        border-radius: var(--scr-radius-lg);
        background: var(--scr-surface);
      }
      .beat-index {
        display: grid;
        place-items: center;
        width: 32px;
        height: 32px;
        border-radius: var(--scr-radius-md);
        background: var(--scr-surface-soft);
        font-weight: var(--scr-weight-bold);
      }
      .beat-list article > span:nth-child(2) {
        display: grid;
        gap: 3px;
      }
      .beat-list small {
        color: var(--scr-primary-dark);
        font-weight: var(--scr-weight-bold);
        font-size: var(--scr-type-eyebrow);
      }
      .beat-list em {
        font-size: var(--scr-type-eyebrow);
        color: var(--scr-muted);
      }
      .beat-list article > div {
        display: grid;
      }
      .beat-list button {
        min-width: 38px;
        min-height: 34px;
        border: 0;
        background: var(--scr-surface-soft);
        color: var(--scr-primary-dark);
      }
      .beat-list .danger {
        color: var(--scr-danger);
      }
      .connections,
      .intelligence {
        margin-top: 18px;
      }
      .tracking-form {
        display: grid;
        gap: 10px;
        margin-top: 10px;
      }
      .entity-links {
        display: grid;
        gap: 8px;
        padding-top: 14px;
      }
      .entity-links article {
        display: flex;
        justify-content: space-between;
        gap: 10px;
        padding: 11px;
        background: var(--scr-surface-soft);
        border-radius: var(--scr-radius-md);
      }
      .entity-links span {
        display: grid;
      }
      .entity-links small {
        color: var(--scr-muted);
      }
      .entity-links button {
        border: 0;
        background: transparent;
        color: var(--scr-danger);
      }
      .archive {
        margin-top: 16px;
      }
      .save-state {
        color: var(--scr-success);
        font-size: 0.75rem;
      }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlotDetailPage implements OnInit, OnDestroy {
  readonly tr = uiText;

  readonly projectId: string;
  readonly threadId: string;
  readonly beatTypes = BEAT_TYPES;
  readonly causalRelations = CAUSAL_RELATIONS;
  readonly thread = signal<StoryThread | null>(null);
  readonly beats = signal<StoryBeat[]>([]);
  readonly documents = signal<NarrativeDocument[]>([]);
  readonly events = signal<TimelineOption[]>([]);
  readonly entityOptions = signal<NarrativeEntity[]>([]);
  readonly linkedEntities = signal<StoryThreadEntity[]>([]);
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly saveState = signal<"idle" | "saving" | "saved" | "error">("idle");
  readonly error = signal("");
  readonly threadForm;
  readonly beatForm;
  readonly trackingForm;
  readonly entityForm;
  private initialized = false;
  private timer?: ReturnType<typeof setTimeout>;
  private readonly threadSub: import("rxjs").Subscription;
  constructor(
    route: ActivatedRoute,
    fb: FormBuilder,
    private readonly repository: PlotRepository,
    private readonly documentRepo: DocumentRepository,
    private readonly entityRepo: EntityRepository,
    private readonly router: Router,
  ) {
    this.projectId = route.snapshot.paramMap.get("projectId") ?? "";
    this.threadId = route.snapshot.paramMap.get("threadId") ?? "";
    this.threadForm = fb.nonNullable.group({
      title: ["", [Validators.required, Validators.maxLength(160)]],
      description: [""],
      status: ["PLANNED"],
      colorToken: ["#b85c34"],
    });
    this.beatForm = fb.nonNullable.group({
      type: ["SEED" as StoryBeatType],
      description: ["", Validators.required],
      documentId: [""],
      eventId: [""],
      causedBy: [""],
      causalRelation: ["CAUSES" as StoryCausalRelation],
      promiseDeadlineEventId: [""],
    });
    this.trackingForm = fb.nonNullable.group({
      beatId: [""],
      setupStatus: ["OPEN" as StorySetupStatus],
      payoffBeatId: [""],
      maxGapDocuments: [6],
      promiseStatus: ["OPEN" as StoryPromiseStatus],
      deadlineEventId: [""],
      fulfilledByBeatId: [""],
    });
    this.entityForm = fb.nonNullable.group({
      entityId: ["", Validators.required],
      role: ["", Validators.required],
    });
    this.threadSub = this.threadForm.valueChanges.subscribe(() => {
      if (this.initialized) {
        clearTimeout(this.timer);
        this.timer = setTimeout(() => void this.saveThread(), 800);
      }
    });
  }
  async ngOnInit(): Promise<void> {
    try {
      const [thread, beats, chapters, scenes, events, entities, links] =
        await Promise.all([
          this.repository.get(this.projectId, this.threadId),
          this.repository.listBeats(this.projectId, this.threadId),
          this.documentRepo.list({
            projectId: this.projectId,
            documentType: "CHAPTER",
            pageSize: 50,
          }),
          this.documentRepo.list({
            projectId: this.projectId,
            documentType: "SCENE",
            pageSize: 50,
          }),
          this.repository.listTimelineOptions(this.projectId),
          this.entityRepo.list({
            projectId: this.projectId,
            status: "ACTIVE",
            pageSize: 50,
          }),
          this.repository.listEntities(this.projectId, this.threadId),
        ]);
      this.thread.set(thread);
      this.beats.set(beats);
      this.documents.set([...chapters.items, ...scenes.items]);
      this.events.set(events);
      this.entityOptions.set(entities.items);
      this.linkedEntities.set(links);
      this.threadForm.setValue(
        {
          title: thread.title,
          description: thread.description ?? "",
          status: thread.status,
          colorToken: thread.colorToken ?? "#b85c34",
        },
        { emitEvent: false },
      );
      this.initialized = true;
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.loading.set(false);
    }
  }
  ngOnDestroy(): void {
    clearTimeout(this.timer);
    this.threadSub.unsubscribe();
  }
  async saveThread(): Promise<void> {
    if (this.saveState() === "saving" || this.threadForm.invalid) return;
    this.saveState.set("saving");
    try {
      const value = this.threadForm.getRawValue();
      this.thread.set(
        await this.repository.update(this.projectId, this.threadId, {
          title: value.title,
          description: value.description,
          status: value.status as StoryThread["status"],
          colorToken: value.colorToken,
        }),
      );
      this.saveState.set("saved");
    } catch (error) {
      this.error.set(humanError(error));
      this.saveState.set("error");
    }
  }
  async createBeat(): Promise<void> {
    if (this.beatForm.invalid || this.busy()) return;
    this.busy.set(true);
    try {
      const value = this.beatForm.getRawValue();
      const metadata: Record<string, unknown> = {};
      if (this.isSetupType(value.type)) {
        metadata["setupStatus"] = "OPEN";
        metadata["maxGapDocuments"] = 6;
      }
      if (value.type === "PROMISE") {
        metadata["promise"] = {
          status: "OPEN",
          deadlineEventId: value.promiseDeadlineEventId || null,
          fulfilledByBeatId: null,
        };
      }
      const beat = await this.repository.createBeat(
        this.projectId,
        this.threadId,
        value.type,
        value.description,
        value.documentId || null,
        value.eventId || null,
        value.causedBy || null,
        value.causalRelation,
        metadata,
      );
      this.beats.update((items) => [...items, beat]);
      this.beatForm.reset({
        type: "SEED",
        description: "",
        documentId: "",
        eventId: "",
        causedBy: "",
        causalRelation: "CAUSES",
        promiseDeadlineEventId: "",
      });
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.busy.set(false);
    }
  }
  async moveBeat(index: number, direction: -1 | 1): Promise<void> {
    const target = index + direction;
    if (target < 0 || target >= this.beats().length || this.busy()) return;
    const previous = this.beats();
    const next = [...previous];
    [next[index], next[target]] = [next[target], next[index]];
    this.beats.set(next);
    this.busy.set(true);
    try {
      await this.repository.reorderBeats(this.projectId, this.threadId, next);
    } catch (error) {
      this.beats.set(previous);
      this.error.set(humanError(error));
    } finally {
      this.busy.set(false);
    }
  }
  async removeBeat(beat: StoryBeat): Promise<void> {
    if (!confirm(uiText("¿Eliminar este beat?"))) return;
    try {
      await this.repository.removeBeat(this.projectId, beat.id);
      this.beats.update((items) => items.filter((item) => item.id !== beat.id));
    } catch (error) {
      this.error.set(humanError(error));
    }
  }
  async linkEntity(): Promise<void> {
    if (this.entityForm.invalid) return;
    try {
      const value = this.entityForm.getRawValue();
      await this.repository.linkEntity(
        this.projectId,
        this.threadId,
        value.entityId,
        value.role,
      );
      this.entityForm.reset();
      this.linkedEntities.set(
        await this.repository.listEntities(this.projectId, this.threadId),
      );
    } catch (error) {
      this.error.set(humanError(error));
    }
  }
  async unlinkEntity(link: StoryThreadEntity): Promise<void> {
    try {
      await this.repository.unlinkEntity(
        this.projectId,
        this.threadId,
        link.entityId,
        link.role,
      );
      this.linkedEntities.update((items) =>
        items.filter((item) => item !== link),
      );
    } catch (error) {
      this.error.set(humanError(error));
    }
  }
  trackingBeat(): StoryBeat | null {
    return (
      this.beats().find(
        (item) => item.id === this.trackingForm.controls.beatId.value,
      ) ?? null
    );
  }
  isSetup(beat: StoryBeat): boolean {
    return this.isSetupType(beat.beatType);
  }
  isSetupType(type: StoryBeatType): boolean {
    return (
      type === "SETUP" ||
      type === "SEED" ||
      type === "QUESTION" ||
      type === "CLUE"
    );
  }
  payoffOptions(beatId: string): StoryBeat[] {
    return this.beats().filter(
      (item) =>
        item.id !== beatId &&
        (item.beatType === "REVELATION" ||
          item.beatType === "RESOLUTION" ||
          item.beatType === "FULFILLMENT"),
    );
  }
  loadTracking(): void {
    const beat = this.trackingBeat();
    if (!beat) return;
    const promise = this.record(beat.metadata["promise"]);
    this.trackingForm.patchValue(
      {
        setupStatus: this.enumSetupStatus(beat.metadata["setupStatus"]),
        payoffBeatId: this.text(beat.metadata["payoffBeatId"]),
        maxGapDocuments: this.number(beat.metadata["maxGapDocuments"], 6),
        promiseStatus: this.enumPromiseStatus(promise["status"]),
        deadlineEventId: this.text(promise["deadlineEventId"]),
        fulfilledByBeatId: this.text(promise["fulfilledByBeatId"]),
      },
      { emitEvent: false },
    );
  }
  async saveTracking(): Promise<void> {
    const beat = this.trackingBeat();
    if (!beat || this.busy()) return;
    this.busy.set(true);
    try {
      const value = this.trackingForm.getRawValue();
      const metadata: Record<string, unknown> = { ...beat.metadata };
      if (this.isSetup(beat)) {
        metadata["setupStatus"] = value.setupStatus;
        metadata["payoffBeatId"] = value.payoffBeatId || null;
        metadata["maxGapDocuments"] = Math.max(
          1,
          Math.min(100, value.maxGapDocuments),
        );
      }
      if (beat.beatType === "PROMISE") {
        metadata["promise"] = {
          status: value.promiseStatus,
          deadlineEventId: value.deadlineEventId || null,
          fulfilledByBeatId: value.fulfilledByBeatId || null,
        };
      }
      const saved = await this.repository.updateBeat(this.projectId, beat.id, {
        metadata,
      });
      this.beats.update((items) =>
        items.map((item) => (item.id === saved.id ? saved : item)),
      );
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.busy.set(false);
    }
  }
  async archive(): Promise<void> {
    if (!confirm(uiText("¿Archivar esta trama?"))) return;
    try {
      await this.repository.remove(this.projectId, this.threadId);
      await this.router.navigate(["/projects", this.projectId, "plot"]);
    } catch (error) {
      this.error.set(humanError(error));
    }
  }
  beatLabel(beat: StoryBeat): string {
    return (
      BEAT_TYPES.find((type) => type.value === beat.beatType)?.label ??
      beat.beatType
    );
  }
  causeIndex(beat: StoryBeat): number {
    return this.beats().findIndex((item) => item.id === beat.causedByBeatId);
  }
  causalRelationLabel(relation: StoryCausalRelation): string {
    return (
      CAUSAL_RELATIONS.find((item) => item.value === relation)?.label ??
      relation
    );
  }
  setupStatus(beat: StoryBeat): string {
    return this.isSetup(beat)
      ? this.enumSetupStatus(beat.metadata["setupStatus"])
      : "";
  }
  promiseStatus(beat: StoryBeat): string {
    if (beat.beatType !== "PROMISE") return "";
    return this.enumPromiseStatus(
      this.record(beat.metadata["promise"])["status"],
    );
  }
  promiseDeadlineLabel(beat: StoryBeat): string {
    const eventId = this.text(
      this.record(beat.metadata["promise"])["deadlineEventId"],
    );
    return eventId ? this.eventName(eventId) : "";
  }
  documentName(id: string): string {
    return (
      this.documents().find((item) => item.id === id)?.title ?? "Documento"
    );
  }
  eventName(id: string): string {
    return this.events().find((item) => item.id === id)?.title ?? "Evento";
  }
  saveLabel(): string {
    return this.saveState() === "saving"
      ? "Guardando…"
      : this.saveState() === "saved"
        ? "Guardado"
        : this.saveState() === "error"
          ? "Sin guardar"
          : "";
  }
  trackBeat(_index: number, beat: StoryBeat): string {
    return beat.id;
  }
  private enumSetupStatus(value: unknown): StorySetupStatus {
    return value === "PLANNED" ||
      value === "INTENTIONAL" ||
      value === "RESOLVED"
      ? value
      : "OPEN";
  }
  private enumPromiseStatus(value: unknown): StoryPromiseStatus {
    return value === "PLANNED" || value === "FULFILLED" || value === "WAIVED"
      ? value
      : "OPEN";
  }
  private record(value: unknown): Record<string, unknown> {
    return value !== null && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  }
  private text(value: unknown): string {
    return typeof value === "string" ? value : "";
  }
  private number(value: unknown, fallback: number): number {
    return typeof value === "number" && Number.isFinite(value)
      ? value
      : fallback;
  }
}
