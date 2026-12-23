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
import { Subscription } from "rxjs";
import { FormBuilder, ReactiveFormsModule, Validators } from "@angular/forms";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { IonContent, IonSpinner } from "@ionic/angular/standalone";
import { humanError } from "../../core/services";
import { EntityRepository } from "../../data/repositories/entity.repository";
import { TimelineRepository } from "../../data/repositories/timeline.repository";
import { StoryCanonRepository } from "../../data/repositories/story-canon.repository";
import { SupabaseTimelineRepository } from "../../data/supabase/supabase-timeline.repository";
import { SupabaseStoryCanonRepository } from "../../data/supabase/supabase-story-canon.repository";
import { NarrativeEntity } from "../entities/entity.models";
import {
  StoryNarrativeMode,
  STORY_NARRATIVE_MODES,
  normalizeNarrativeMode,
} from "../continuity/continuity.models";
import {
  StoryEpistemicStatus,
  StoryFactKind,
  StoryTruthStatus,
  storyKnowledgeFactId,
} from "../story-compiler/story-knowledge";
import {
  StoryCanonContract,
  StoryCanonOutcome,
} from "../story-compiler/story-intelligence.models";
import {
  ContinuityIssue,
  ContinuityProperty,
  ContinuityState,
  TimelineEvent,
  TimelineImportance,
  TimelineParticipation,
  TimelineParticipationRole,
} from "./timeline.models";
import { storyTimeIndex } from "./temporal-semantics";

const ROLES: readonly { value: TimelineParticipationRole; label: string }[] = [
  { value: "PARTICIPANT", get label(){return uiText("Participa");} },
  { value: "WITNESS", get label(){return uiText("Es testigo");} },
  { value: "RESPONSIBLE", get label(){return uiText("Es responsable");} },
  { value: "USES_POWER", get label(){return uiText("Usa un poder");} },
  { value: "USES_KNOWLEDGE", get label(){return uiText("Usa información");} },
  { value: "REVEALS_SECRET", get label(){return uiText("Revela un secreto");} },
  { value: "USES_ALIAS", get label(){return uiText("Usa una identidad / alias");} },
  { value: "PRIVATE_THOUGHT", get label(){return uiText("Pensamiento privado");} },
];

const KNOWLEDGE_ROLES = new Set<TimelineParticipationRole>([
  "USES_KNOWLEDGE",
  "REVEALS_SECRET",
  "USES_ALIAS",
]);

interface EventCanonObservation {
  readonly contractKey: string;
  readonly expectedVersion: number;
  readonly outcome: StoryCanonOutcome;
  readonly reason: string;
  readonly entityIds: readonly string[];
}

const PROPERTIES: readonly {
  value: ContinuityProperty;
  label: string;
  hint: string;
}[] = [
  {
    value: "LOCATION",
    get label(){return uiText("Ubicación");},
    get hint(){return uiText("Dónde se encuentra la entidad desde este evento.");},
  },
  {
    value: "OWNER",
    get label(){return uiText("Propietario");},
    get hint(){return uiText("Quién posee el objeto desde este evento.");},
  },
  {
    value: "LIFE_STATUS",
    get label(){return uiText("Estado vital");},
    get hint(){return uiText("Registra una muerte, resurrección o regreso.");},
  },
  {
    value: "TRANSFORMATION",
    get label(){return uiText("Transformación");},
    get hint(){return uiText("Cambio físico, emocional o de identidad.");},
  },
  {
    value: "POWER_ACQUIRED",
    get label(){return uiText("Poder adquirido");},
    get hint(){return uiText("Desde cuándo puede usar esta habilidad.");},
  },
  {
    value: "KNOWLEDGE",
    get label(){return uiText("Conocimiento");},
    get hint(){return uiText("Qué información aprende desde este punto.");},
  },
  {
    value: "RELATIONSHIP",
    get label(){return uiText("Relación");},
    get hint(){return uiText("Vínculo persistente; solo marca exclusivo si dos valores no pueden coexistir.");},
  },
];

const NARRATIVE_MODE_LABELS: Readonly<Record<StoryNarrativeMode, string>> = {
  get CANONICAL(){return uiText("Canónico");},
  get FLASHBACK(){return uiText("Flashback");},
  get DREAM(){return uiText("Sueño");},
  get VISION(){return uiText("Visión");},
  get MEMORY(){return uiText("Recuerdo");},
  get RECORDING(){return uiText("Grabación / registro");},
  get ALTERNATE_UNIVERSE(){return uiText("Universo alterno");},
};

@Component({
  standalone: true,
  imports: [AdvancedSectionComponent, 
    CommonModule,
    ReactiveFormsModule,
    RouterLink,
    IonContent,
    IonSpinner,
  ],
  providers: [
    SupabaseTimelineRepository,
    { provide: TimelineRepository, useExisting: SupabaseTimelineRepository },
    { provide: StoryCanonRepository, useClass: SupabaseStoryCanonRepository },
  ],
  template: `
    <ion-content [fullscreen]="true">
      <div class="page event-page">
        <header>
          <a [routerLink]="['/projects', projectId, 'timeline']"
            >{{ tr('← Cronología') }}</a
          >
          <span class="save-state">{{ saveLabel() }}</span>
        </header>
        <div class="center" *ngIf="loading()"><ion-spinner /></div>
        <p class="error" *ngIf="error()">{{ tr(error()) }}</p>

        <ng-container *ngIf="event() as current">
          <form
            [formGroup]="eventForm"
            (ngSubmit)="saveEvent()"
            class="event-editor"
          >
            <p class="eyebrow">{{ tr('Evento narrativo') }}</p>
            <input
              class="title-input"
              formControlName="title"
              maxlength="160"
              [attr.aria-label]="tr('Título del evento')"
            />
            <textarea
              [attr.aria-label]="tr('Descripción')" formControlName="description"
              rows="4"
              [placeholder]="tr('Describe qué ocurre, quién lo provoca y qué cambia.')"
            ></textarea>
            <div class="event-grid">
              <label
                >{{ tr('Fecha ficticia') }}<input
                  formControlName="displayDate"
                  maxlength="100"
                  [placeholder]="tr('Año 483, noche del eclipse')"
              /></label>
              <label
                >{{ tr('Orden') }}<input
                  type="number"
                  formControlName="sortValue"
                  inputmode="decimal"
              /></label>
              <label
                >{{ tr('Importancia') }}<select formControlName="importance">
                  <option value="LOW">{{ tr('Baja') }}</option>
                  <option value="NORMAL">{{ tr('Normal') }}</option>
                  <option value="HIGH">{{ tr('Alta') }}</option>
                  <option value="CRITICAL">{{ tr('Crítica') }}</option>
                </select></label
              >
              <scr-advanced-section [label]="tr('Orden de la narración')"><label
                >{{ tr('Modo narrativo') }}<select formControlName="narrativeMode">
                  <option *ngFor="let mode of narrativeModes" [value]="mode">
                    {{ narrativeModeLabel(mode) }}
                  </option>
                </select></label
              ></scr-advanced-section>
              <label
                >{{ tr('Lugar') }}<select formControlName="locationEntityId">
                  <option value="">{{ tr('Sin lugar') }}</option>
                  <option *ngFor="let place of places()" [value]="place.id">
                    {{ place.name }}
                  </option>
                </select></label
              >
              <scr-advanced-section [label]="tr('Punto de vista y duración')"><label
                >{{ tr('POV del evento') }}<select formControlName="povEntityId">
                  <option value="">{{ tr('Hereda del capítulo') }}</option>
                  <option
                    *ngFor="let character of characters()"
                    [value]="character.id"
                  >
                    {{ character.name }}
                  </option>
                </select></label
              >
              <label
                >{{ tr('Duración') }}<input
                  type="number"
                  min="0"
                  formControlName="durationValue"
                  inputmode="decimal"
              /></label>
              <label
                >{{ tr('Unidad') }}<input
                  formControlName="durationUnit"
                  maxlength="40"
                  [placeholder]="tr('horas, días…')"
              /></label>
</scr-advanced-section>            </div>
            <button
              class="primary save-button"
              [disabled]="eventForm.invalid || saveState() === 'saving'"
            >
              
              {{ tr('Guardar evento') }}
            </button>
          </form>

          <section class="local-issues" *ngIf="eventIssues().length">
            <h2>{{ tr('Inconsistencias en este punto') }}</h2>
            <article
              *ngFor="let issue of eventIssues(); trackBy: trackIssue"
              [class.warning]="issue.severity === 'WARNING'"
            >
              <span>{{ issue.severity === "ERROR" ? "!" : "i" }}</span
              ><span
                ><strong>{{ issue.title }}</strong
                ><small>{{ issue.description }}</small></span
              >
            </article>
          </section>

          <scr-advanced-section [label]="tr('Reglas de la historia')"><section
            class="canon-panel"
            *ngIf="activeCanonContracts().length || canonObservations().length"
          >
            <div class="section-title">
              <div>
                <h2>{{ tr('Canon en este evento') }}</h2>
                <p class="muted">
                  
                  {{ tr('Declara el resultado de una regla explícita. El compilador no interpreta prosa.') }}
                </p>
              </div>
            </div>
            <div
              class="chip-list canon-observations"
              *ngIf="canonObservations().length"
            >
              <article
                *ngFor="
                  let observation of canonObservations();
                  let index = index
                "
              >
                <span>
                  <strong>{{
                    canonContractLabel(
                      observation.contractKey,
                      observation.expectedVersion
                    )
                  }}</strong>
                  <small
                    >{{ tr('{p0} · versión {p1}', {p0: (canonOutcomeLabel(observation.outcome)), p1: (observation.expectedVersion)}) }}</small
                  >
                  <em *ngIf="observation.reason">{{ observation.reason }}</em>
                </span>
                <button
                  type="button"
                  [attr.aria-label]="tr('Quitar observación de canon')"
                  (click)="removeCanonObservation(index)"
                >
                  ×
                </button>
              </article>
            </div>
            <form
              [formGroup]="canonForm"
              (ngSubmit)="addCanonObservation()"
              class="inline-form canon-form"
              *ngIf="activeCanonContracts().length"
            >
              <label
                >{{ tr('Contrato') }}
                <select formControlName="contractKey">
                  <option value="">{{ tr('Selecciona') }}</option>
                  <option
                    *ngFor="let contract of activeCanonContracts()"
                    [value]="contract.contractKey"
                  >
                    {{ contract.title }} · v{{ contract.version }}
                  </option>
                </select>
              </label>
              <label
                >{{ tr('Resultado') }}
                <select formControlName="outcome">
                  <option value="SATISFIED">{{ tr('Cumplido') }}</option>
                  <option value="VIOLATED">{{ tr('Incumplido') }}</option>
                  <option value="EXEMPT">{{ tr('Excepción intencional') }}</option>
                  <option value="UNKNOWN">{{ tr('Aún desconocido') }}</option>
                </select>
              </label>
              <label
                >{{ tr('Entidad afectada (opcional)') }}
                <select formControlName="entityId">
                  <option value="">{{ tr('Sin entidad concreta') }}</option>
                  <option *ngFor="let entity of entities()" [value]="entity.id">
                    {{ entity.name }} · {{ entity.typeKey }}
                  </option>
                </select>
              </label>
              <label
                >{{ tr('Justificación') }}
                <input
                  formControlName="reason"
                  maxlength="500"
                  [placeholder]="tr('Evidencia o excepción verificable')"
                />
                <small *ngIf="canonForm.controls.outcome.value === 'VIOLATED'"
                  >{{ tr('Obligatoria para registrar una infracción.') }}</small
                >
              </label>
              <button
                class="secondary"
                [disabled]="
                  canonForm.invalid || !canAddCanonObservation() || busy()
                "
              >
                
                {{ tr('Registrar resultado') }}
              </button>
            </form>
          </section></scr-advanced-section>

          <section>
            <div class="section-title">
              <div>
                <h2>{{ tr('Participantes') }}</h2>
                <p class="muted">
                  
                  {{ tr('Personajes, objetos, lugares o poderes involucrados.') }}
                </p>
              </div>
            </div>
            <div class="chip-list" *ngIf="participations().length">
              <article
                *ngFor="
                  let participation of participations();
                  trackBy: trackParticipation
                "
              >
                <span
                  ><strong>{{ participation.entityName }}</strong
                  ><small
                    >{{ roleLabel(participation.role) }} ·
                    {{ participation.entityType }}</small
                  ><em *ngIf="powerName(participation)"
                    >{{ tr('Poder: {p0}', {p0: (powerName(participation))}) }}</em
                  ><em *ngIf="knowledgeFactLabel(participation)"
                    >{{ tr('Hecho: {p0}', {p0: (knowledgeFactLabel(participation))}) }}</em
                  ><em
                    *ngIf="
                      participation.metadata['perspectiveAssertion'] === true
                    "
                    >{{ tr('Estado privado / POV') }}</em
                  ><em
                    *ngIf="
                      participation.metadata['postDeathException'] === true
                    "
                    >{{ tr('Excepción posmuerte') }}</em
                  ></span
                >
                <button
                  type="button"
                  [attr.aria-label]="tr('Quitar participante')"
                  (click)="removeParticipation(participation)"
                >
                  ×
                </button>
              </article>
            </div>
            <form
              [formGroup]="participationForm"
              (ngSubmit)="addParticipation()"
              class="inline-form"
            >
              <label
                >{{ tr('Entidad') }}<select formControlName="entityId">
                  <option value="">{{ tr('Selecciona') }}</option>
                  <option *ngFor="let entity of entities()" [value]="entity.id">
                    {{ entity.name }} · {{ entity.typeKey }}
                  </option>
                </select></label
              >
              <label
                >{{ tr('Rol') }}<select formControlName="role">
                  <option *ngFor="let role of roles" [value]="role.value">
                    {{ role.label }}
                  </option>
                </select></label
              >
              <label
                *ngIf="participationForm.controls.role.value === 'USES_POWER'"
                >{{ tr('Poder usado') }}<select formControlName="powerEntityId">
                  <option value="">{{ tr('Selecciona') }}</option>
                  <option *ngFor="let power of powers()" [value]="power.id">
                    {{ power.name }}
                  </option>
                </select></label
              >
              <label *ngIf="roleNeedsKnowledgeFact()"
                >{{ tr('Hecho estructurado') }}<select formControlName="knowledgeFactId">
                  <option value="">{{ tr('Selecciona') }}</option>
                  <option
                    *ngFor="let fact of knowledgeFacts()"
                    [value]="fact.id"
                  >
                    {{ fact.label }}
                  </option></select
                ><small
                  >{{ tr('Primero registra el conocimiento en un evento.') }}</small
                ></label
              >
              <label
                class="check-label"
                *ngIf="
                  participationForm.controls.role.value === 'USES_KNOWLEDGE' ||
                  participationForm.controls.role.value === 'PRIVATE_THOUGHT'
                "
                ><input
                  type="checkbox"
                  formControlName="perspectiveAssertion"
                />
                
                {{ tr('Se presenta como pensamiento o certeza privada') }}</label
              >
              <label class="check-label"
                ><input type="checkbox" formControlName="postDeathException" />
                
                {{ tr('Aparición intencional después de morir') }}</label
              >
              <button
                class="secondary"
                [disabled]="
                  participationForm.invalid || !canAddParticipation() || busy()
                "
              >
                
                {{ tr('Añadir participante') }}
              </button>
            </form>
          </section>

          <scr-advanced-section [label]="tr('Estado en esta parte de la historia')"><section>
            <div class="section-title">
              <div>
                <h2>{{ tr('Estados de continuidad') }}</h2>
                <p class="muted">
                  
                  {{ tr('Registra cambios que permanecen más allá de este evento.') }}
                </p>
              </div>
            </div>
            <div class="state-list" *ngIf="states().length">
              <article *ngFor="let state of states(); trackBy: trackState">
                <span class="state-key">{{
                  propertyLabel(state.propertyKey)
                }}</span>
                <span
                  ><strong>{{ state.subjectName }}</strong>
                  <p>{{ stateValue(state) }}</p>
                  <small
                    >{{ tr('Desde este evento') }}<span *ngIf="state.endsAtEventId">
                      {{ tr('hasta {p0}', {p0: (eventName(state.endsAtEventId))}) }}</span
                    ></small
                  ><em *ngIf="state.notes">{{ state.notes }}</em></span
                >
                <button
                  type="button"
                  [attr.aria-label]="tr('Eliminar estado')"
                  (click)="removeState(state)"
                >
                  ×
                </button>
              </article>
            </div>

            <form
              [formGroup]="stateForm"
              (ngSubmit)="addState()"
              class="state-form"
            >
              <label
                >{{ tr('Tipo de cambio') }}<select formControlName="propertyKey">
                  <option
                    *ngFor="let property of properties"
                    [value]="property.value"
                  >
                    {{ property.label }}
                  </option></select
                ><small>{{ propertyHint() }}</small></label
              >
              <label
                >{{ tr('Entidad afectada') }}<select formControlName="subjectEntityId">
                  <option value="">{{ tr('Selecciona') }}</option>
                  <option
                    *ngFor="let entity of subjectOptions()"
                    [value]="entity.id"
                  >
                    {{ entity.name }} · {{ entity.typeKey }}
                  </option>
                </select></label
              >

              <label *ngIf="stateForm.controls.propertyKey.value === 'LOCATION'"
                >{{ tr('Nueva ubicación') }}<select formControlName="valueEntityId">
                  <option value="">{{ tr('Selecciona') }}</option>
                  <option *ngFor="let place of places()" [value]="place.id">
                    {{ place.name }}
                  </option>
                </select></label
              >
              <label *ngIf="stateForm.controls.propertyKey.value === 'OWNER'"
                >{{ tr('Nuevo propietario') }}<select formControlName="valueEntityId">
                  <option value="">{{ tr('Selecciona') }}</option>
                  <option *ngFor="let entity of entities()" [value]="entity.id">
                    {{ entity.name }} · {{ entity.typeKey }}
                  </option>
                </select></label
              >
              <label
                *ngIf="
                  stateForm.controls.propertyKey.value === 'POWER_ACQUIRED'
                "
                >{{ tr('Poder adquirido') }}<select formControlName="valueEntityId">
                  <option value="">{{ tr('Selecciona') }}</option>
                  <option *ngFor="let power of powers()" [value]="power.id">
                    {{ power.name }}
                  </option>
                </select></label
              >
              <label
                *ngIf="stateForm.controls.propertyKey.value === 'RELATIONSHIP'"
                >{{ tr('Vínculo con') }}<select formControlName="valueEntityId">
                  <option value="">{{ tr('Selecciona') }}</option>
                  <option *ngFor="let entity of entities()" [value]="entity.id">
                    {{ entity.name }} · {{ entity.typeKey }}
                  </option>
                </select></label
              >
              <label
                *ngIf="stateForm.controls.propertyKey.value === 'RELATIONSHIP'"
                >{{ tr('Tipo de relación') }}<input
                  formControlName="relationshipKey"
                  maxlength="80"
                  [placeholder]="tr('pareja, alianza, mentoría…')"
              /></label>
              <label
                *ngIf="stateForm.controls.propertyKey.value === 'RELATIONSHIP'"
                >{{ tr('Nombre visible') }}<input
                  formControlName="relationshipLabel"
                  maxlength="120"
                  [placeholder]="tr('Pareja actual')"
              /></label>
              <label
                class="check-label"
                *ngIf="stateForm.controls.propertyKey.value === 'RELATIONSHIP'"
                ><input
                  type="checkbox"
                  formControlName="relationshipExclusive"
                />
                
                {{ tr('Este tipo de relación es exclusivo') }}</label
              >
              <label
                *ngIf="stateForm.controls.propertyKey.value === 'LIFE_STATUS'"
                >{{ tr('Nuevo estado') }}<select formControlName="lifeStatus">
                  <option value="ALIVE">{{ tr('Vivo / regresa') }}</option>
                  <option value="DEAD">{{ tr('Muere') }}</option>
                </select></label
              >
              <label
                *ngIf="
                  stateForm.controls.propertyKey.value === 'TRANSFORMATION'
                "
                >{{ tr('Transformación') }}<textarea
                  formControlName="textValue"
                  rows="3"
                  [placeholder]="tr('Describe qué cambia')"
                ></textarea>
              </label>
              <ng-container
                *ngIf="stateForm.controls.propertyKey.value === 'KNOWLEDGE'"
              >
                <label
                  >{{ tr('Hecho o información') }}<textarea
                    formControlName="textValue"
                    rows="3"
                    [placeholder]="tr('Qué sabe, cree, sospecha o desconoce')"
                  ></textarea>
                </label>
                <label
                  >{{ tr('Estado del personaje') }}<select
                    formControlName="epistemicStatus"
                  >
                    <option value="KNOWS">{{ tr('Lo sabe') }}</option>
                    <option value="BELIEVES">{{ tr('Lo cree') }}</option>
                    <option value="SUSPECTS">{{ tr('Lo sospecha') }}</option>
                    <option value="WAS_TOLD">{{ tr('Se lo contaron') }}</option>
                    <option value="WITNESSED">{{ tr('Lo presenció') }}</option>
                    <option value="ASSUMES">{{ tr('Lo asume') }}</option>
                    <option value="LIES_ABOUT">{{ tr('Miente sobre ello') }}</option>
                    <option value="DOES_NOT_KNOW">{{ tr('No lo sabe') }}</option>
                  </select></label
                >
                <label
                  >{{ tr('Tipo') }}<select formControlName="knowledgeKind">
                    <option value="FACT">{{ tr('Hecho') }}</option>
                    <option value="SECRET">{{ tr('Secreto') }}</option>
                    <option value="ALIAS">{{ tr('Identidad / alias') }}</option>
                  </select></label
                >
                <label
                  >{{ tr('Verdad canónica') }}<select formControlName="truthStatus">
                    <option value="TRUE">{{ tr('Verdadero') }}</option>
                    <option value="FALSE">{{ tr('Falso') }}</option>
                    <option value="UNKNOWN">{{ tr('Aún desconocido') }}</option>
                  </select></label
                >
                <label
                  >{{ tr('Fuente (opcional)') }}<select
                    formControlName="knowledgeSourceEntityId"
                  >
                    <option value="">{{ tr('Sin personaje fuente') }}</option>
                    <option
                      *ngFor="let entity of entities()"
                      [value]="entity.id"
                    >
                      {{ entity.name }} · {{ entity.typeKey }}
                    </option>
                  </select></label
                >
                <label
                  *ngIf="stateForm.controls.knowledgeKind.value === 'SECRET'"
                  >{{ tr('Revelación prevista al lector') }}<select
                    formControlName="readerRevealEventId"
                  >
                    <option value="">{{ tr('Sin punto fijado') }}</option>
                    <option *ngFor="let option of events()" [value]="option.id">
                      {{ option.displayDate || tr('Sin fecha') }} ·
                      {{ option.title }}
                    </option>
                  </select></label
                >
                <label
                  *ngIf="stateForm.controls.knowledgeKind.value === 'ALIAS'"
                  >{{ tr('Entidad cuya identidad se revela') }}<select
                    formControlName="aliasEntityId"
                  >
                    <option value="">{{ tr('Selecciona') }}</option>
                    <option
                      *ngFor="let entity of entities()"
                      [value]="entity.id"
                    >
                      {{ entity.name }}
                    </option>
                  </select></label
                >
                <label
                  *ngIf="stateForm.controls.knowledgeKind.value === 'ALIAS'"
                  >{{ tr('Alias conocido') }}<input
                    formControlName="aliasValue"
                    maxlength="120"
                    [placeholder]="tr('Sujeto 17, la capitana…')"
                /></label>
              </ng-container>
              <label
                >{{ tr('Termina en') }}<select formControlName="endsAtEventId">
                  <option value="">{{ tr('Sin final definido') }}</option>
                  <option
                    *ngFor="let option of endEventOptions()"
                    [value]="option.id"
                  >
                    {{ option.displayDate || tr('Sin fecha') }} · {{ option.title }}
                  </option>
                </select></label
              >
              <label
                >{{ tr('Notas') }}<textarea
                  formControlName="notes"
                  rows="2"
                  [placeholder]="tr('Excepciones o contexto adicional')"
                ></textarea>
              </label>
              <label
                class="check-label"
                *ngIf="
                  stateForm.controls.propertyKey.value === 'LIFE_STATUS' &&
                  stateForm.controls.lifeStatus.value === 'DEAD'
                "
                ><input type="checkbox" formControlName="exception" />  {{ tr('Muerte aparente o excepción intencional') }}</label
              >
              <button
                class="primary"
                [disabled]="stateForm.invalid || !canAddState() || busy()"
              >
                
                {{ tr('Registrar cambio') }}
              </button>
            </form>
          </section></scr-advanced-section>

          <button
            type="button"
            class="danger-button delete-event"
            (click)="deleteEvent()"
          >
            
            {{ tr('Eliminar evento') }}
          </button>
        </ng-container>
      </div>
    </ion-content>
  `,
  styles: [
    `
      .event-page {
        padding-bottom: 72px;
      }
      .save-state {
        color: var(--scr-success);
        font-size: 0.76rem;
      }
      .event-editor {
        margin-bottom: 26px;
      }
      .title-input {
        border: 0;
        background: transparent;
        border-radius: 0;
        padding: 0;
        font:
          700 clamp(2rem, 8vw, 3rem)/1.08 Georgia,
          serif;
      }
      .event-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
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
      .save-button {
        margin-top: 12px;
      }
      section {
        margin-top: 28px;
      }
      .local-issues {
        display: grid;
        gap: 8px;
        padding: 15px;
        border: 1px solid
          color-mix(in srgb, var(--scr-danger) 40%, var(--scr-border));
        border-radius: var(--scr-radius-xl);
        background: color-mix(
          in srgb,
          var(--scr-danger) 5%,
          var(--scr-surface)
        );
      }
      .local-issues h2 {
        margin: 0 0 4px;
        font-size: 1.05rem;
      }
      .local-issues article {
        display: grid;
        grid-template-columns: 28px 1fr;
        gap: 8px;
      }
      .local-issues article > span:first-child {
        display: grid;
        place-items: center;
        width: 26px;
        height: 26px;
        border-radius: 50%;
        background: var(--scr-danger);
        color: #fff;
        font-weight: var(--scr-weight-bold);
      }
      .local-issues article.warning > span:first-child {
        background: #c47a06;
      }
      .local-issues article > span:last-child {
        display: grid;
      }
      .local-issues small {
        color: var(--scr-muted);
      }
      .chip-list,
      .state-list {
        display: grid;
        gap: 9px;
        margin-bottom: 12px;
      }
      .chip-list article,
      .state-list article {
        display: flex;
        align-items: flex-start;
        gap: 10px;
        padding: 12px;
        border: 1px solid var(--scr-border);
        border-radius: var(--scr-radius-lg);
        background: var(--scr-surface);
      }
      .chip-list article > span,
      .state-list article > span:nth-child(2) {
        display: grid;
        gap: 2px;
        flex: 1;
      }
      .chip-list small,
      .state-list small {
        color: var(--scr-muted);
      }
      .chip-list em,
      .state-list em {
        color: var(--scr-primary-dark);
        font-size: var(--scr-type-eyebrow);
      }
      .chip-list button,
      .state-list button {
        width: 40px;
        height: 40px;
        border: 0;
        border-radius: var(--scr-radius-md);
        background: var(--scr-surface-soft);
        color: var(--scr-danger);
        font-size: 1.3rem;
      }
      .inline-form,
      .state-form {
        display: grid;
        gap: 10px;
        padding: 16px;
        border: 1px solid var(--scr-border);
        border-radius: var(--scr-radius-xl);
        background: var(--scr-surface);
      }
      .canon-panel {
        padding: 16px;
        border: 1px solid
          color-mix(in srgb, var(--scr-primary) 32%, var(--scr-border));
        border-radius: var(--scr-radius-xl);
        background: color-mix(
          in srgb,
          var(--scr-primary) 4%,
          var(--scr-surface)
        );
      }
      .canon-form {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .canon-form button {
        grid-column: 1/-1;
      }
      .canon-observations em {
        font-style: normal;
      }
      .check-label {
        display: flex !important;
        flex-direction: row !important;
        align-items: center;
        gap: 10px;
      }
      .check-label input {
        width: 20px;
        height: 20px;
        min-height: 20px;
      }
      .state-list article {
        display: grid;
        grid-template-columns: auto 1fr auto;
      }
      .state-key {
        padding: 5px 8px;
        border-radius: 999px;
        background: var(--scr-surface-soft);
        color: var(--scr-primary-dark);
        font-size: var(--scr-type-nano);
        font-weight: var(--scr-weight-bold);
        text-transform: uppercase;
      }
      .state-list p {
        margin: 0;
      }
      .state-form label > small {
        color: var(--scr-muted);
        font-weight: var(--scr-weight-regular);
        line-height: var(--scr-leading-snug);
      }
      .delete-event {
        margin-top: 32px;
      }
      @media (max-width: 520px) {
        .event-grid,
        .canon-form {
          grid-template-columns: 1fr;
        }
        .state-list article {
          grid-template-columns: 1fr auto;
        }
        .state-key {
          grid-column: 1/-1;
          width: max-content;
        }
        .state-list article > span:nth-child(2) {
          grid-column: 1;
        }
        .state-list article > button {
          grid-column: 2;
          grid-row: 2;
        }
      }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TimelineEventPage implements OnInit, OnDestroy {
  readonly tr = uiText;

  readonly projectId: string;
  readonly eventId: string;
  readonly roles = ROLES;
  readonly properties = PROPERTIES;
  readonly narrativeModes = STORY_NARRATIVE_MODES;
  readonly event = signal<TimelineEvent | null>(null);
  readonly events = signal<TimelineEvent[]>([]);
  readonly entities = signal<NarrativeEntity[]>([]);
  readonly participations = signal<TimelineParticipation[]>([]);
  readonly states = signal<ContinuityState[]>([]);
  readonly allStates = signal<ContinuityState[]>([]);
  readonly issues = signal<ContinuityIssue[]>([]);
  readonly canonContracts = signal<StoryCanonContract[]>([]);
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly saveState = signal<"idle" | "saving" | "saved" | "error">("idle");
  readonly error = signal("");
  readonly eventForm;
  readonly participationForm;
  readonly stateForm;
  readonly canonForm;
  private readonly stateSub: Subscription;

  constructor(
    route: ActivatedRoute,
    formBuilder: FormBuilder,
    private readonly repository: TimelineRepository,
    private readonly entityRepository: EntityRepository,
    private readonly canonRepository: StoryCanonRepository,
    private readonly router: Router,
  ) {
    this.projectId = route.snapshot.paramMap.get("projectId") ?? "";
    this.eventId = route.snapshot.paramMap.get("eventId") ?? "";
    this.eventForm = formBuilder.nonNullable.group({
      title: ["", [Validators.required, Validators.maxLength(160)]],
      description: [""],
      displayDate: [""],
      sortValue: [""],
      durationValue: [""],
      durationUnit: [""],
      importance: ["NORMAL" as TimelineImportance],
      narrativeMode: ["CANONICAL" as StoryNarrativeMode],
      locationEntityId: [""],
      povEntityId: [""],
    });
    this.participationForm = formBuilder.nonNullable.group({
      entityId: ["", Validators.required],
      role: ["PARTICIPANT" as TimelineParticipationRole, Validators.required],
      powerEntityId: [""],
      knowledgeFactId: [""],
      perspectiveAssertion: [false],
      postDeathException: [false],
    });
    this.stateForm = formBuilder.nonNullable.group({
      propertyKey: ["LOCATION" as ContinuityProperty, Validators.required],
      subjectEntityId: ["", Validators.required],
      valueEntityId: [""],
      textValue: [""],
      lifeStatus: ["ALIVE"],
      endsAtEventId: [""],
      notes: [""],
      exception: [false],
      relationshipKey: [""],
      relationshipLabel: [""],
      relationshipExclusive: [false],
      epistemicStatus: ["KNOWS" as StoryEpistemicStatus],
      knowledgeKind: ["FACT" as StoryFactKind],
      truthStatus: ["UNKNOWN" as StoryTruthStatus],
      knowledgeSourceEntityId: [""],
      readerRevealEventId: [""],
      aliasEntityId: [""],
      aliasValue: [""],
    });
    this.canonForm = formBuilder.nonNullable.group({
      contractKey: ["", Validators.required],
      outcome: ["SATISFIED" as StoryCanonOutcome, Validators.required],
      reason: [""],
      entityId: [""],
    });
    this.stateSub = this.stateForm.controls.propertyKey.valueChanges.subscribe(
      () => {
        this.stateForm.patchValue(
          {
            subjectEntityId: "",
            valueEntityId: "",
            textValue: "",
            exception: false,
            relationshipKey: "",
            relationshipLabel: "",
            relationshipExclusive: false,
            epistemicStatus: "KNOWS",
            knowledgeKind: "FACT",
            truthStatus: "UNKNOWN",
            knowledgeSourceEntityId: "",
            readerRevealEventId: "",
            aliasEntityId: "",
            aliasValue: "",
          },
          { emitEvent: false },
        );
      },
    );
  }

  ngOnDestroy(): void {
    this.stateSub.unsubscribe();
  }

  async ngOnInit(): Promise<void> {
    try {
      const [
        event,
        events,
        entities,
        participations,
        states,
        allStates,
        issues,
        canonContracts,
      ] = await Promise.all([
        this.repository.getEvent(this.projectId, this.eventId),
        this.loadEvents(),
        this.loadEntities(),
        this.repository.listParticipations(this.projectId, this.eventId),
        this.repository.listStates(this.projectId, this.eventId),
        this.repository.listStates(this.projectId),
        this.repository.detectIssues(this.projectId),
        this.loadCanonContracts(),
      ]);
      this.event.set(event);
      this.events.set(events);
      this.entities.set(entities);
      this.participations.set(participations);
      this.states.set(states);
      this.allStates.set(allStates);
      this.issues.set(issues);
      this.canonContracts.set(canonContracts);
      this.eventForm.setValue({
        title: event.title,
        description: event.description ?? "",
        displayDate: event.displayDate ?? "",
        sortValue: event.sortValue?.toString() ?? "",
        durationValue: event.durationValue?.toString() ?? "",
        durationUnit: event.durationUnit ?? "",
        importance: event.importance,
        narrativeMode: normalizeNarrativeMode(event.metadata["narrativeMode"]),
        locationEntityId: event.locationEntityId ?? "",
        povEntityId:
          typeof event.metadata["povEntityId"] === "string"
            ? event.metadata["povEntityId"]
            : "",
      });
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.loading.set(false);
    }
  }

  places(): NarrativeEntity[] {
    return this.entities().filter((entity) => entity.typeKey === "PLACE");
  }
  characters(): NarrativeEntity[] {
    return this.entities().filter((entity) => entity.typeKey === "CHARACTER");
  }
  powers(): NarrativeEntity[] {
    return this.entities().filter((entity) => entity.typeKey === "POWER");
  }
  knowledgeFacts(): readonly { id: string; label: string }[] {
    const facts = new Map<string, string>();
    for (const state of this.allStates().filter(
      (item) => item.propertyKey === "KNOWLEDGE",
    )) {
      const label =
        typeof state.valueData?.["fact"] === "string"
          ? state.valueData["fact"].trim()
          : "";
      if (!label) continue;
      const id =
        typeof state.valueData?.["factId"] === "string"
          ? state.valueData["factId"]
          : storyKnowledgeFactId(label);
      if (!facts.has(id)) facts.set(id, label);
    }
    return [...facts]
      .map(([id, label]) => ({ id, label }))
      .sort((left, right) => left.label.localeCompare(right.label));
  }
  roleNeedsKnowledgeFact(): boolean {
    return KNOWLEDGE_ROLES.has(this.participationForm.controls.role.value);
  }
  subjectOptions(): NarrativeEntity[] {
    const property = this.stateForm.controls.propertyKey.value;
    if (property === "OWNER")
      return this.entities().filter((entity) => entity.typeKey === "OBJECT");
    if (
      property === "LIFE_STATUS" ||
      property === "TRANSFORMATION" ||
      property === "KNOWLEDGE" ||
      property === "POWER_ACQUIRED"
    ) {
      return this.entities().filter((entity) => entity.typeKey === "CHARACTER");
    }
    return this.entities();
  }

  endEventOptions(): TimelineEvent[] {
    const currentIndex = this.events().findIndex(
      (event) => event.id === this.eventId,
    );
    return currentIndex < 0
      ? this.events().filter((event) => event.id !== this.eventId)
      : this.events().slice(currentIndex + 1);
  }

  eventIssues(): ContinuityIssue[] {
    return this.issues().filter((issue) => issue.eventId === this.eventId);
  }

  activeCanonContracts(): StoryCanonContract[] {
    const ranks = storyTimeIndex(this.events());
    const eventRank = ranks.get(this.eventId);
    const latest = new Map<string, StoryCanonContract>();
    for (const contract of this.canonContracts()) {
      if (!contract.enabled) continue;
      if (eventRank === undefined) {
        if (contract.activeFromEventId || contract.activeUntilEventId) continue;
      } else {
        const from = contract.activeFromEventId
          ? ranks.get(contract.activeFromEventId)
          : undefined;
        const until = contract.activeUntilEventId
          ? ranks.get(contract.activeUntilEventId)
          : undefined;
        if (
          (from !== undefined && eventRank < from) ||
          (until !== undefined && eventRank >= until)
        )
          continue;
      }
      const current = latest.get(contract.contractKey);
      if (!current || contract.version > current.version)
        latest.set(contract.contractKey, contract);
    }
    return [...latest.values()].sort((left, right) =>
      left.title.localeCompare(right.title),
    );
  }

  canonObservations(): EventCanonObservation[] {
    const raw = this.event()?.metadata["canonObservations"];
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((item) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return [];
      const record = item as Record<string, unknown>;
      const contractKey =
        typeof record["contractKey"] === "string"
          ? record["contractKey"].trim()
          : "";
      const expectedVersion =
        typeof record["expectedVersion"] === "number"
          ? Math.max(1, Math.floor(record["expectedVersion"]))
          : 1;
      const outcome = record["outcome"];
      if (!contractKey || !this.isCanonOutcome(outcome)) return [];
      return [
        {
          contractKey,
          expectedVersion,
          outcome,
          reason:
            typeof record["reason"] === "string"
              ? record["reason"].slice(0, 500)
              : "",
          entityIds: Array.isArray(record["entityIds"])
            ? [
                ...new Set(
                  record["entityIds"].filter(
                    (value): value is string =>
                      typeof value === "string" && value.length > 0,
                  ),
                ),
              ]
            : [],
        },
      ];
    });
  }

  canonContractLabel(contractKey: string, version: number): string {
    const contract = this.canonContracts().find(
      (item) => item.contractKey === contractKey && item.version === version,
    );
    return contract?.title ?? contractKey;
  }

  canonOutcomeLabel(outcome: StoryCanonOutcome): string {
    return (
      {
        SATISFIED: "Cumplido",
        VIOLATED: "Incumplido",
        EXEMPT: "Excepción intencional",
        UNKNOWN: "Desconocido",
      } as const
    )[outcome];
  }

  canAddCanonObservation(): boolean {
    const value = this.canonForm.getRawValue();
    if (!value.contractKey) return false;
    if (
      (value.outcome === "VIOLATED" || value.outcome === "EXEMPT") &&
      !value.reason.trim()
    )
      return false;
    return !this.canonObservations().some(
      (item) => item.contractKey === value.contractKey,
    );
  }

  async addCanonObservation(): Promise<void> {
    if (this.canonForm.invalid || !this.canAddCanonObservation() || this.busy())
      return;
    const current = this.event();
    if (!current) return;
    const value = this.canonForm.getRawValue();
    const contract = this.activeCanonContracts().find(
      (item) => item.contractKey === value.contractKey,
    );
    if (!contract) return;
    this.busy.set(true);
    this.error.set("");
    try {
      const observation: EventCanonObservation = {
        contractKey: contract.contractKey,
        expectedVersion: contract.version,
        outcome: value.outcome,
        reason: value.reason.trim(),
        entityIds: value.entityId ? [value.entityId] : [],
      };
      const saved = await this.repository.updateEvent(
        this.projectId,
        this.eventId,
        {
          metadata: {
            ...current.metadata,
            canonObservations: [...this.canonObservations(), observation],
          },
        },
      );
      this.event.set(saved);
      this.canonForm.reset({
        contractKey: "",
        outcome: "SATISFIED",
        reason: "",
        entityId: "",
      });
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.busy.set(false);
    }
  }

  async removeCanonObservation(index: number): Promise<void> {
    if (this.busy()) return;
    const current = this.event();
    if (!current) return;
    const observations = this.canonObservations().filter(
      (_item, itemIndex) => itemIndex !== index,
    );
    this.busy.set(true);
    this.error.set("");
    try {
      const saved = await this.repository.updateEvent(
        this.projectId,
        this.eventId,
        {
          metadata: { ...current.metadata, canonObservations: observations },
        },
      );
      this.event.set(saved);
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.busy.set(false);
    }
  }

  async saveEvent(): Promise<void> {
    if (this.eventForm.invalid || this.saveState() === "saving") return;
    this.saveState.set("saving");
    this.error.set("");
    try {
      const value = this.eventForm.getRawValue();
      const saved = await this.repository.updateEvent(
        this.projectId,
        this.eventId,
        {
          title: value.title,
          description: value.description || null,
          displayDate: value.displayDate || null,
          sortValue: this.optionalNumber(value.sortValue),
          durationValue: this.optionalNumber(value.durationValue),
          durationUnit: value.durationUnit || null,
          importance: value.importance,
          locationEntityId: value.locationEntityId || null,
          metadata: {
            ...this.event()?.metadata,
            narrativeMode: value.narrativeMode,
            povEntityId: value.povEntityId || null,
          },
        },
      );
      this.event.set(saved);
      this.saveState.set("saved");
    } catch (error) {
      this.error.set(humanError(error));
      this.saveState.set("error");
    }
  }

  canAddParticipation(): boolean {
    const value = this.participationForm.getRawValue();
    if (value.role === "USES_POWER" && !value.powerEntityId) return false;
    if (KNOWLEDGE_ROLES.has(value.role) && !value.knowledgeFactId) return false;
    return !this.participations().some(
      (item) => item.entityId === value.entityId && item.role === value.role,
    );
  }

  async addParticipation(): Promise<void> {
    if (
      this.participationForm.invalid ||
      !this.canAddParticipation() ||
      this.busy()
    )
      return;
    this.busy.set(true);
    this.error.set("");
    try {
      const value = this.participationForm.getRawValue();
      const metadata: Record<string, unknown> = {};
      if (value.role === "USES_POWER" && value.powerEntityId)
        metadata["powerEntityId"] = value.powerEntityId;
      if (KNOWLEDGE_ROLES.has(value.role) && value.knowledgeFactId) {
        metadata["knowledgeFactId"] = value.knowledgeFactId;
      }
      if (
        (value.role === "USES_KNOWLEDGE" || value.role === "PRIVATE_THOUGHT") &&
        value.perspectiveAssertion
      ) {
        metadata["perspectiveAssertion"] = true;
      }
      if (value.postDeathException) metadata["postDeathException"] = true;
      await this.repository.addParticipation(
        this.projectId,
        this.eventId,
        value.entityId,
        value.role,
        metadata,
      );
      this.participationForm.reset({
        entityId: "",
        role: "PARTICIPANT",
        powerEntityId: "",
        knowledgeFactId: "",
        perspectiveAssertion: false,
        postDeathException: false,
      });
      await this.refreshContinuity();
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.busy.set(false);
    }
  }

  async removeParticipation(
    participation: TimelineParticipation,
  ): Promise<void> {
    if (!confirm(uiText("¿Quitar a {p0} de este evento?", {p0: (participation.entityName)})))
      return;
    this.busy.set(true);
    try {
      await this.repository.removeParticipation(
        this.projectId,
        this.eventId,
        participation.entityId,
        participation.role,
      );
      await this.refreshContinuity();
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.busy.set(false);
    }
  }

  canAddState(): boolean {
    const value = this.stateForm.getRawValue();
    if (!value.subjectEntityId) return false;
    if (
      value.propertyKey === "LOCATION" ||
      value.propertyKey === "OWNER" ||
      value.propertyKey === "POWER_ACQUIRED"
    ) {
      return Boolean(value.valueEntityId);
    }
    if (value.propertyKey === "RELATIONSHIP")
      return Boolean(value.valueEntityId && value.relationshipKey.trim());
    if (value.propertyKey === "KNOWLEDGE") {
      if (!value.textValue.trim()) return false;
      if (value.knowledgeKind === "ALIAS")
        return Boolean(value.aliasEntityId && value.aliasValue.trim());
      return true;
    }
    if (value.propertyKey === "TRANSFORMATION")
      return Boolean(value.textValue.trim());
    return Boolean(value.lifeStatus);
  }

  async addState(): Promise<void> {
    if (this.stateForm.invalid || !this.canAddState() || this.busy()) return;
    this.busy.set(true);
    this.error.set("");
    try {
      const value = this.stateForm.getRawValue();
      let valueData: Record<string, unknown> | null = null;
      if (value.propertyKey === "LIFE_STATUS")
        valueData = { status: value.lifeStatus, exception: value.exception };
      if (value.propertyKey === "TRANSFORMATION")
        valueData = { description: value.textValue.trim() };
      if (value.propertyKey === "KNOWLEDGE") {
        const fact = value.textValue.trim();
        valueData = {
          fact,
          factId: storyKnowledgeFactId(fact),
          epistemicStatus: value.epistemicStatus,
          kind: value.knowledgeKind,
          truthStatus: value.truthStatus,
          isSecret: value.knowledgeKind === "SECRET",
          sourceEventId: this.eventId,
          sourceEntityId: value.knowledgeSourceEntityId || null,
          readerRevealEventId: value.readerRevealEventId || null,
          aliasEntityId: value.aliasEntityId || null,
          alias: value.aliasValue.trim() || null,
          confidence: 1,
        };
      }
      if (value.propertyKey === "RELATIONSHIP")
        valueData = {
          relationshipKey: value.relationshipKey.trim().toLowerCase(),
          label: value.relationshipLabel.trim() || value.relationshipKey.trim(),
          exclusive: value.relationshipExclusive,
        };
      await this.repository.createState(this.projectId, {
        subjectEntityId: value.subjectEntityId,
        propertyKey: value.propertyKey,
        valueEntityId: value.valueEntityId || null,
        valueData,
        startsAtEventId: this.eventId,
        endsAtEventId: value.endsAtEventId || null,
        notes: value.notes,
      });
      this.stateForm.reset({
        propertyKey: "LOCATION",
        subjectEntityId: "",
        valueEntityId: "",
        textValue: "",
        lifeStatus: "ALIVE",
        endsAtEventId: "",
        notes: "",
        exception: false,
        relationshipKey: "",
        relationshipLabel: "",
        relationshipExclusive: false,
        epistemicStatus: "KNOWS",
        knowledgeKind: "FACT",
        truthStatus: "UNKNOWN",
        knowledgeSourceEntityId: "",
        readerRevealEventId: "",
        aliasEntityId: "",
        aliasValue: "",
      });
      await this.refreshContinuity();
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.busy.set(false);
    }
  }

  async removeState(state: ContinuityState): Promise<void> {
    if (!confirm(uiText("¿Eliminar este estado de continuidad?"))) return;
    this.busy.set(true);
    try {
      await this.repository.removeState(this.projectId, state.id);
      await this.refreshContinuity();
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.busy.set(false);
    }
  }

  async deleteEvent(): Promise<void> {
    if (
      !confirm(
        uiText("¿Eliminar este evento? Sus participaciones desaparecerán y los estados enlazados quedarán sin evento."),
      )
    )
      return;
    try {
      await this.repository.removeEvent(this.projectId, this.eventId);
      await this.router.navigate(["/projects", this.projectId, "timeline"]);
    } catch (error) {
      this.error.set(humanError(error));
    }
  }

  propertyHint(): string {
    return (
      PROPERTIES.find(
        (item) => item.value === this.stateForm.controls.propertyKey.value,
      )?.hint ?? ""
    );
  }
  propertyLabel(property: ContinuityProperty): string {
    return (
      PROPERTIES.find((item) => item.value === property)?.label ?? property
    );
  }
  roleLabel(role: string): string {
    return ROLES.find((item) => item.value === role)?.label ?? role;
  }
  narrativeModeLabel(mode: StoryNarrativeMode): string {
    return NARRATIVE_MODE_LABELS[mode];
  }
  eventName(eventId: string): string {
    return (
      this.events().find((event) => event.id === eventId)?.title ??
      "otro evento"
    );
  }
  powerName(participation: TimelineParticipation): string {
    const powerId = participation.metadata["powerEntityId"];
    return typeof powerId === "string"
      ? (this.entities().find((entity) => entity.id === powerId)?.name ?? "")
      : "";
  }
  knowledgeFactLabel(participation: TimelineParticipation): string {
    const factId = participation.metadata["knowledgeFactId"];
    return typeof factId === "string"
      ? (this.knowledgeFacts().find((fact) => fact.id === factId)?.label ?? "")
      : "";
  }
  stateValue(state: ContinuityState): string {
    if (state.valueEntityName) return state.valueEntityName;
    if (state.propertyKey === "LIFE_STATUS")
      return state.valueData?.["status"] === "DEAD"
        ? "Muere"
        : "Vive / regresa";
    if (state.propertyKey === "TRANSFORMATION")
      return String(
        state.valueData?.["description"] ?? "Transformación registrada",
      );
    if (state.propertyKey === "KNOWLEDGE") {
      const status = this.epistemicStatusLabel(
        String(state.valueData?.["epistemicStatus"] ?? "KNOWS"),
      );
      const fact = String(
        state.valueData?.["fact"] ?? "Conocimiento registrado",
      );
      return `${status}: ${fact}`;
    }
    if (state.propertyKey === "RELATIONSHIP") {
      const label = String(state.valueData?.["label"] ?? "Relación");
      return `${label}${state.valueEntityName ? ` con ${state.valueEntityName}` : ""}${state.valueData?.["exclusive"] === true ? " · exclusiva" : ""}`;
    }
    return "Cambio registrado";
  }
  epistemicStatusLabel(status: string): string {
    return (
      (
        {
          KNOWS: "Sabe",
          BELIEVES: "Cree",
          SUSPECTS: "Sospecha",
          WAS_TOLD: "Le contaron",
          WITNESSED: "Presenció",
          ASSUMES: "Asume",
          LIES_ABOUT: "Miente sobre",
          DOES_NOT_KNOW: "No sabe",
        } as Record<string, string>
      )[status] ?? status
    );
  }
  saveLabel(): string {
    return {
      idle: "",
      saving: "Guardando…",
      saved: "Guardado",
      error: "Sin guardar",
    }[this.saveState()];
  }
  trackParticipation(_index: number, item: TimelineParticipation): string {
    return `${item.entityId}:${item.role}`;
  }
  trackState(_index: number, state: ContinuityState): string {
    return state.id;
  }
  trackIssue(_index: number, issue: ContinuityIssue): string {
    return issue.id;
  }

  private async refreshContinuity(): Promise<void> {
    const [participations, states, allStates, issues] = await Promise.all([
      this.repository.listParticipations(this.projectId, this.eventId),
      this.repository.listStates(this.projectId, this.eventId),
      this.repository.listStates(this.projectId),
      this.repository.detectIssues(this.projectId),
    ]);
    this.participations.set(participations);
    this.states.set(states);
    this.allStates.set(allStates);
    this.issues.set(issues);
  }

  private optionalNumber(value: string): number | null {
    if (value.trim() === "") return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  private async loadEvents(): Promise<TimelineEvent[]> {
    const items: TimelineEvent[] = [];
    for (let page = 0; page < 40; page += 1) {
      const result = await this.repository.listEvents(this.projectId, "", page);
      items.push(...result.items);
      if (!result.hasMore) break;
    }
    return items;
  }

  private async loadEntities(): Promise<NarrativeEntity[]> {
    const items: NarrativeEntity[] = [];
    for (let page = 0; page < 20; page += 1) {
      const result = await this.entityRepository.list({
        projectId: this.projectId,
        status: "ACTIVE",
        page,
        pageSize: 50,
      });
      items.push(...result.items);
      if (!result.hasMore) break;
    }
    return items;
  }

  private async loadCanonContracts(): Promise<StoryCanonContract[]> {
    try {
      return await this.canonRepository.list(this.projectId);
    } catch {
      // Phase 4 degrades silently until its migration reaches the remote database.
      return [];
    }
  }

  private isCanonOutcome(value: unknown): value is StoryCanonOutcome {
    return (
      value === "SATISFIED" ||
      value === "VIOLATED" ||
      value === "EXEMPT" ||
      value === "UNKNOWN"
    );
  }
}
