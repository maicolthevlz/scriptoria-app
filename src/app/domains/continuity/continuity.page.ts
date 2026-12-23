import {localizedDateFormat} from '../../shared/i18n/ui-locale';
import {uiText} from '../../shared/i18n/ui-locale';
import { AdvancedSectionComponent } from '../../shared/components/advanced-section.component';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from "@angular/core";
import { ReactiveFormsModule, Validators, FormBuilder } from "@angular/forms";
import { ActivatedRoute, RouterLink } from "@angular/router";
import { IonContent } from "@ionic/angular/standalone";

import { PerformanceTelemetryService } from "../../core/performance-telemetry.service";
import { StoryCompilerSourceRepository } from "../../data/repositories/story-compiler-source.repository";
import { StoryCompilerRepository } from "../../data/repositories/story-compiler.repository";
import { StoryCanonRepository } from "../../data/repositories/story-canon.repository";
import { SupabaseStoryCompilerSourceRepository } from "../../data/supabase/supabase-story-compiler-source.repository";
import { SupabaseStoryCompilerRepository } from "../../data/supabase/supabase-story-compiler.repository";
import { SupabaseStoryCanonRepository } from "../../data/supabase/supabase-story-canon.repository";
import { ScriptoriaIconComponent } from "../../shared/components/scriptoria-icon.component";
import { ConnectionStateComponent } from "../../shared/design-system/connection-state.component";
import { EmptyStateComponent } from "../../shared/design-system/empty-state.component";
import { PageHeaderComponent } from "../../shared/design-system/primitives";
import {
  StoryFinding,
  StoryFindingCategory,
  StoryFindingSeverity,
  StoryFindingStatus,
  StoryDirtyNodeKind,
} from "../story-compiler/story-compiler.models";
import {
  StoryCompilerExecution,
  StoryCompilerService,
} from "../story-compiler/story-compiler.service";
import {
  StoryKnowledgeFact,
  buildStoryKnowledgeGraph,
} from "../story-compiler/story-knowledge";
import { buildStoryIntelligenceGraph } from "../story-compiler/story-intelligence";
import { StoryCanonContract } from "../story-compiler/story-intelligence.models";
import { NarrativeInspectorComponent } from "../story-compiler/narrative-inspector.component";
import { analyzeStoryChangeImpact } from "../story-compiler/story-change-intelligence";
import {
  StoryChangeTarget,
  StoryChangeTargetKind,
  StoryBuildChangeKind,
  StoryImpactLevel,
  StoryUsageKind,
} from "../story-compiler/story-change-intelligence.models";
import { analyzePulse } from "./pulse.engine";
import { WorkPulseComponent } from "./pulse.component";
import { deriveStoryCompilerCoverage, projectStoryFinding } from "../findings/unified-findings";
import type { FindingCoverageState, UnifiedFinding } from "../findings/unified-findings.models";

/** Project-scoped deterministic Story Compiler report. */
@Component({
  selector: "app-continuity-page",
  standalone: true,
  imports: [AdvancedSectionComponent, 
    IonContent,
    RouterLink,
    PageHeaderComponent,
    EmptyStateComponent,
    ConnectionStateComponent,
    ScriptoriaIconComponent,
    WorkPulseComponent,
    ReactiveFormsModule,
    NarrativeInspectorComponent,
  ],
  providers: [
    StoryCompilerService,
    {
      provide: StoryCompilerSourceRepository,
      useClass: SupabaseStoryCompilerSourceRepository,
    },
    {
      provide: StoryCompilerRepository,
      useClass: SupabaseStoryCompilerRepository,
    },
    { provide: StoryCanonRepository, useClass: SupabaseStoryCanonRepository },
  ],
  template: `
    <ion-content [fullscreen]="true">
      <div class="scr-page continuity-page">
        <app-page-header
          [heading]="tr('Estado de tu historia')"
          eyebrow="Story Compiler"
          icon="scan-search"
          [subheading]="tr('Comprueba la coherencia estructural de tu universo. Scriptoria detecta; tú decides.')"
        />

        @if (loading()) {
          <div class="state">
            <span class="spinner"></span>
            <p>{{ tr('Compilando la historia…') }}</p>
          </div>
        } @else if (error()) {
          <app-connection-state
            [heading]="tr('Necesitamos leer tu proyecto para revisarlo')"
            [message]="tr('No pudimos leer los datos estructurados. Tu manuscrito no se modificó.')"
            [showRetry]="true"
            (retry)="reload(true)"
          />
        } @else if (!analysed()) {
          <app-empty-state
            icon="scan-search"
            [heading]="tr('Empieza a escribir para revisar tu historia')"
            [message]="tr('Escribe un capítulo y enlaza entidades con @ para construir el grafo de tu historia.')"
          />
        } @else if (build(); as report) {
          <section
            class="build-banner"
            [attr.data-state]="report.summary.state"
          >
            <div>
              <scr-advanced-section [label]="tr('Detalles del análisis')"><span class="eyebrow"
                >{{ tr('Scriptoria Story Build · {p0}', {p0: (report.manifest.storyCompilerVersion)}) }}</span
              ></scr-advanced-section>
              <strong>{{ buildHeadline(report.summary.state) }}</strong>
            </div>
            <scr-advanced-section [label]="tr('Revisión detallada')"><div class="build-actions">
              <span class="mode"
                >{{ tr('{p0} · {p1} · {p2} ms', {p0: (execution()?.runKind === "DEEP" ? tr('PROFUNDA') : report.manifest.executionMode), p1: (coverageLabel(coverageReport()?.state ?? "NOT_ANALYZED")), p2: (executionDurationMs())}) }}@if (execution()?.executionTarget === "WORKER") {  {{ tr('· WORKER') }} }
                @if (execution()?.snapshotSource === "OFFLINE_CACHE") {  {{ tr('· OFFLINE') }} }
              </span
              >
              <button type="button" (click)="reload(true, true)">
                <app-icon name="scan-search" size="14" />
                
                {{ tr('Compilación profunda') }}
              </button>
            </div></scr-advanced-section>
          </section>

          @if (execution()?.persistenceWarning) {
            <p class="persistence-warning">
              <app-icon name="alert-triangle" size="15" />
              {{ execution()?.persistenceWarning }}
            </p>
          }
          @if (hasPartialCoverage(report)) {
            <p class="persistence-warning">
              <app-icon name="scan-search" size="15" />
              
              {{ tr('Cobertura parcial: las fuentes aún no desplegadas o los capítulos sin revisión no se evalúan; sus hallazgos anteriores se conservan.') }}
            </p>
          }
          @if (actionError()) {
            <p class="persistence-warning danger">{{ tr(actionError()) }}</p>
          }

          <scr-advanced-section [label]="tr('Explorar la historia')" #inspector>@defer (when inspector.expanded()) {<app-narrative-inspector
            [projectId]="projectId"
            [execution]="execution()"
          />}</scr-advanced-section>

          <div class="summary">
            <div class="tile error">
              <strong>{{ report.summary.errors }}</strong
              ><span>{{ tr('errores') }}</span>
            </div>
            <div class="tile warning">
              <strong>{{ report.summary.warnings }}</strong
              ><span>{{ tr('advertencias') }}</span>
            </div>
            <div class="tile risk">
              <strong>{{ report.summary.risks }}</strong
              ><span>{{ tr('riesgos') }}</span>
            </div>
            <div class="tile">
              <strong>{{ context()?.documents?.length ?? 0 }}</strong
              ><span>{{ tr('capítulos') }}</span>
            </div>
          </div>

          <scr-advanced-section [label]="tr('Canon, conocimientos y cambios')"><section class="change-intelligence" aria-labelledby="change-intelligence-title">
            <header>
              <div>
                <span class="eyebrow">{{ tr('Change Intelligence') }}</span>
                <h2 id="change-intelligence-title">{{ tr('Antes de cambiar, mira qué depende') }}</h2>
              </div>
              <span class="coverage-chip" [attr.data-coverage]="impactReport()?.coverage ?? 'PARTIAL'">
                {{ impactReport()?.coverage === "FULL" ? tr('Cobertura completa') : tr('Cobertura parcial') }}
              </span>
            </header>

            <div class="change-picker">
              <label>
                
                {{ tr('Tipo de elemento') }}
                <select [value]="changeTargetKind()" (change)="changeTargetType($event)">
                  <option value="ENTITY">{{ tr('Entidad') }}</option>
                  <option value="DOCUMENT">{{ tr('Documento') }}</option>
                  <option value="EVENT">{{ tr('Evento') }}</option>
                  <option value="THREAD">{{ tr('Hilo narrativo') }}</option>
                  <option value="STORY_BEAT">{{ tr('Beat') }}</option>
                  <option value="CANON">{{ tr('Contrato de canon') }}</option>
                </select>
              </label>
              <label>
                
                {{ tr('Elemento') }}
                <select [value]="changeTargetId()" (change)="changeTarget($event)">
                  @if (!changeTargets().length) {
                    <option value="">{{ tr('No hay elementos de este tipo') }}</option>
                  }
                  @for (target of changeTargets(); track target.id) {
                    <option [value]="target.id">{{ target.label }}</option>
                  }
                </select>
              </label>
            </div>

            @if (impactReport(); as impact) {
              <div class="impact-stats">
                <div><strong>{{ impact.usages.length }}</strong><span>{{ tr('usos explícitos') }}</span></div>
                <div><strong>{{ impact.affectedDocumentIds.length }}</strong><span>{{ tr('documentos afectados') }}</span></div>
                <div><strong>{{ impact.affectedEntityIds.length }}</strong><span>{{ tr('entidades relacionadas') }}</span></div>
                <div><strong>{{ impact.affectedRuleIds.length }}</strong><span>{{ tr('reglas a reevaluar') }}</span></div>
              </div>

              <div class="change-columns">
                <details open>
                  <summary>{{ tr('Buscar usos') }} <small>{{ impact.usages.length }}</small></summary>
                  @if (impact.usages.length) {
                    <ul class="usage-list">
                      @for (usage of impact.usages; track usage.id) {
                        <li>
                          <span class="usage-kind">{{ usageKindLabel(usage.kind) }}</span>
                          <strong>{{ usage.label }}</strong>
                          <small>{{ usage.detail }}</small>
                          @if (usage.documentId) {
                            <a [routerLink]="chapterRoute(usage.documentId)">{{ tr('Abrir documento') }}</a>
                          }
                        </li>
                      }
                    </ul>
                  } @else {
                    <p class="change-empty">{{ tr('No hay referencias estructuradas para este elemento.') }}</p>
                  }
                </details>

                <details open>
                  <summary>{{ tr('Propagación segura') }} <small>{{ impact.propagation.length }}</small></summary>
                  <ul class="impact-list">
                    @for (node of impact.propagation; track node.id) {
                      <li [attr.data-level]="node.level">
                        <span>{{ impactLevelLabel(node.level) }}</span>
                        <strong>{{ node.label }}</strong>
                        <small>{{ node.reason }}</small>
                      </li>
                    }
                  </ul>
                </details>
              </div>
            } @else {
              <p class="change-empty">{{ tr('Selecciona un elemento para localizar sus usos y calcular el alcance.') }}</p>
            }
          </section>

          @if (execution()?.comparison; as comparison) {
            <details class="build-comparison">
              <summary>
                <span><app-icon name="git-branch" size="16" />  {{ tr('Comparar con la compilación anterior') }}</span>
                <small>{{ tr('{p0} nodos cambiaron', {p0: (comparison.nodeChanges.length)}) }}</small>
              </summary>
              <div class="comparison-content">
                <div class="comparison-state">
                  <span>{{ comparison.baselineState }}</span>
                  <app-icon name="arrow-right" size="14" />
                  <strong>{{ comparison.currentState }}</strong>
                  <small>{{ formatBuildDate(comparison.baselineCreatedAt) }}</small>
                </div>
                <div class="delta-grid">
                  <span [attr.data-delta]="comparison.summaryDelta.errors">{{ tr('{p0} errores', {p0: (signedDelta(comparison.summaryDelta.errors))}) }}</span>
                  <span [attr.data-delta]="comparison.summaryDelta.warnings">{{ tr('{p0} advertencias', {p0: (signedDelta(comparison.summaryDelta.warnings))}) }}</span>
                  <span [attr.data-delta]="comparison.summaryDelta.risks">{{ tr('{p0} riesgos', {p0: (signedDelta(comparison.summaryDelta.risks))}) }}</span>
                  <span [attr.data-delta]="comparison.summaryDelta.information">{{ tr('{p0} info', {p0: (signedDelta(comparison.summaryDelta.information))}) }}</span>
                </div>
                <div class="comparison-lists">
                  <div>
                    <strong>{{ tr('Cambios estructurales') }}</strong>
                    @if (comparison.nodeChanges.length) {
                      <ul>
                        @for (node of comparison.nodeChanges.slice(0, 12); track node.key) {
                          <li><span>{{ buildChangeLabel(node.change) }}</span> {{ nodeKindLabel(node.kind) }}</li>
                        }
                      </ul>
                    } @else {
                      <small>{{ tr('El snapshot estructurado no cambió.') }}</small>
                    }
                  </div>
                  <div>
                    <strong>{{ tr('Hallazgos de esta corrida') }}</strong>
                    <p>{{ tr('{p0} nuevos · {p1} resueltos', {p0: (comparison.newFindings.length), p1: (comparison.resolvedFindings.length)}) }}</p>
                    @if (comparison.ruleChanges.length) {
                      <small>{{ tr('{p0} reglas cambiaron de versión.', {p0: (comparison.ruleChanges.length)}) }}</small>
                    }
                  </div>
                </div>
              </div>
            </details>
          }

          @if (hasAdvancedCoverage()) {
            <section
              class="advanced-summary"
              [attr.aria-label]="tr('Grafo de conocimiento')"
            >
              <div>
                <strong>{{ report.metrics.knowledgeFacts }}</strong
                ><span>{{ tr('hechos y secretos') }}</span>
              </div>
              <div>
                <strong>{{ report.metrics.knowledgeAssertions }}</strong
                ><span>{{ tr('estados de conocimiento') }}</span>
              </div>
              <div>
                <strong>{{ report.metrics.aliasesIndexed }}</strong
                ><span>{{ tr('alias indexados') }}</span>
              </div>
              <div>
                <strong>{{ report.metrics.povDocuments }}</strong
                ><span>{{ tr('capítulos con POV') }}</span>
              </div>
            </section>
          }

          @if (knowledgeGraph(); as graph) {
            @if (graph.facts.length) {
              <details class="knowledge-panel">
                <summary>
                  <span
                    ><app-icon name="scan-search" size="16" />  {{ tr('Conocimiento y secretos') }}</span
                  >
                  <small
                    >{{ tr('{p0} secretos · {p1} hechos', {p0: (secretCount()), p1: (graph.facts.length)}) }}</small
                  >
                </summary>
                <div class="knowledge-list">
                  @for (fact of graph.facts; track fact.id) {
                    <article>
                      <span class="fact-kind">{{
                        fact.secret ? tr('SECRETO') : fact.kind
                      }}</span>
                      <strong>{{ fact.label }}</strong>
                      @if (fact.reconciliation?.status === 'CONFLICTING') {
                        <small>{{ tr('Definiciones en conflicto · revisa las declaraciones de origen en los hallazgos.') }}</small>
                      }
                      <small>
                        {{ tr('{p0} estado(s)', {p0: (assertionCount(fact))}) }}@if (fact.readerRevealEventId) {
                          {{ tr('· Revelación: {p0}', {p0: (eventTitle(fact.readerRevealEventId))}) }}}
                      </small>
                    </article>
                  }
                </div>
              </details>
            }
          }

          @if (hasStoryIntelligenceCoverage()) {
            <section
              class="story-intelligence-summary"
              [attr.aria-label]="tr('Story Intelligence')"
            >
              <div>
                <strong>{{ report.metrics.canonContracts }}</strong
                ><span>{{ tr('contratos de canon') }}</span>
              </div>
              <div>
                <strong>{{ report.metrics.causalEdges }}</strong
                ><span>{{ tr('enlaces causales') }}</span>
              </div>
              <div>
                <strong>{{ report.metrics.setupMarkers }}</strong
                ><span>{{ tr('setups') }}</span>
              </div>
              <div>
                <strong>{{ report.metrics.narrativePromises }}</strong
                ><span>{{ tr('promesas') }}</span>
              </div>
            </section>

            <details class="knowledge-panel canon-panel">
              <summary>
                <span
                  ><app-icon name="shield-check" size="16" />  {{ tr('Contratos de canon') }}</span
                >
                <small
                  >{{ tr('{p0} reglas · versionadas', {p0: (latestCanonContracts().length)}) }}</small
                >
              </summary>
              <div class="canon-content">
                @if (latestCanonContracts().length) {
                  <div class="knowledge-list">
                    @for (
                      contract of latestCanonContracts();
                      track contract.id
                    ) {
                      <article>
                        <span class="fact-kind"
                          >{{ contract.contractKey }} · v{{
                            contract.version
                          }}</span
                        >
                        <strong>{{ contract.title }}</strong>
                        <small>{{
                          contract.description || tr('Regla explícita del universo')
                        }}</small>
                        <small
                          >{{ contract.severity }} ·
                          {{ contract.enabled ? tr('ACTIVA') : tr('PAUSADA') }}</small
                        >
                        <button
                          type="button"
                          class="canon-toggle"
                          (click)="toggleCanon(contract)"
                          [disabled]="canonBusy()"
                        >
                          {{
                            contract.enabled
                              ? tr('Pausar versión')
                              : tr('Activar versión')
                          }}
                        </button>
                      </article>
                    }
                  </div>
                }
                <form
                  [formGroup]="canonForm"
                  (ngSubmit)="createCanonVersion()"
                  class="canon-form"
                >
                  <p class="form-heading">{{ tr('Nueva regla o nueva versión') }}</p>
                  <label
                    >{{ tr('Clave estable') }}<input
                      formControlName="contractKey"
                      maxlength="80"
                      [placeholder]="tr('portales-nocturnos')"
                  /></label>
                  <label
                    >{{ tr('Título') }}<input
                      formControlName="title"
                      maxlength="160"
                      [placeholder]="tr('Los portales solo funcionan de noche')"
                  /></label>
                  <label
                    >{{ tr('Condición') }}<textarea
                      formControlName="condition"
                      rows="2"
                      [placeholder]="tr('Cuando alguien intenta abrir un portal')"
                    ></textarea>
                  </label>
                  <label
                    >{{ tr('Restricción') }}<textarea
                      formControlName="constraint"
                      rows="2"
                      [placeholder]="tr('Debe ser de noche')"
                    ></textarea>
                  </label>
                  <label
                    >{{ tr('Severidad') }}<select formControlName="severity">
                      <option value="ERROR">{{ tr('Error objetivo') }}</option>
                      <option value="WARNING">{{ tr('Advertencia') }}</option>
                      <option value="RISK">{{ tr('Riesgo') }}</option>
                      <option value="INFO">{{ tr('Información') }}</option>
                    </select></label
                  >
                  <label
                    >{{ tr('Vigente desde') }}<select formControlName="activeFromEventId">
                      <option value="">{{ tr('Desde el inicio') }}</option>
                      @for (event of timelineOptions(); track event.id) {
                        <option [value]="event.id">{{ event.title }}</option>
                      }
                    </select></label
                  >
                  <label
                    >{{ tr('Vigente hasta') }}<select formControlName="activeUntilEventId">
                      <option value="">{{ tr('Sin final') }}</option>
                      @for (event of timelineOptions(); track event.id) {
                        <option [value]="event.id">{{ event.title }}</option>
                      }
                    </select></label
                  >
                  <label class="wide"
                    >{{ tr('Descripción') }}<textarea
                      formControlName="description"
                      rows="2"
                      [placeholder]="tr('Contexto para explicar la regla al revisar hallazgos')"
                    ></textarea>
                  </label>
                  <button
                    type="submit"
                    class="canon-save"
                    [disabled]="canonForm.invalid || canonBusy()"
                  >
                    
                    {{ tr('Guardar versión inmutable') }}
                  </button>
                </form>
                <p class="canon-help">
                  
                  {{ tr('Usa la misma clave para crear una versión posterior. Cada evento se evalúa contra la versión vigente en su posición narrativa.') }}
                </p>
              </div>
            </details>
          }

          </scr-advanced-section><scr-advanced-section [label]="tr('Resultados por área')"><section class="checks" [attr.aria-label]="tr('Resultado por sistema')">
            @for (section of report.sections; track section.category) {
              <div class="check" [attr.data-state]="section.state">
                <app-icon
                  [name]="iconForCategory(section.category)"
                  size="15"
                />
                <span>{{ categoryLabel(section.category) }}</span>
                <strong>{{ sectionStateLabel(section.state) }}</strong>
              </div>
            }
          </section></scr-advanced-section>

          @if (!report.findings.length) {
            @if (coverageReport()?.state === "ANALYZED_EMPTY") {
              <app-empty-state
                icon="check-circle"
                [heading]="tr('Sin conflictos en las reglas cubiertas')"
                [message]="tr('No se encontraron conflictos en las fuentes estructuradas y reglas que esta compilación pudo verificar. No evalúa calidad literaria ni demuestra comprensión exhaustiva del manuscrito.')"
              />
            } @else {
              <app-empty-state
                icon="scan-search"
                [heading]="tr('Sin hallazgos en la cobertura disponible')"
                [message]="tr('El análisis fue parcial o no cubrió todas las fuentes. Esto no significa que la historia esté libre de conflictos.')"
              />
            }
          } @else {
            <div class="regression-row">
              <span>{{ tr('{p0} nuevos', {p0: (report.newFindings.length)}) }}</span>
              <span>{{ tr('{p0} sin cambio', {p0: (report.unchangedFindings.length)}) }}</span>
              <span>{{ tr('{p0} resueltos', {p0: (report.resolvedFindings.length)}) }}</span>
            </div>
            <ul class="findings">
              @for (finding of report.findings; track finding.fingerprint) {
                <li
                  class="finding"
                  [attr.data-severity]="finding.severity"
                  [attr.data-status]="finding.status"
                >
                  <span class="mark" aria-hidden="true">
                    <app-icon
                      [name]="iconForCategory(finding.category)"
                      size="17"
                    />
                  </span>
                  <div class="body">
                    <div class="finding-heading">
                      <p class="title">{{ finding.title }}</p>
                      <scr-advanced-section [label]="tr('Confianza')"><span class="confidence"
                        >{{ tr('{p0}% confianza', {p0: (confidencePercent(finding))}) }}</span
                      ></scr-advanced-section>
                    </div>
                    <scr-advanced-section [label]="tr('Origen de la observación')"><span class="finding-origin">{{ findingOriginLabel(finding) }} · {{ findingFreshnessLabel(finding) }}</span></scr-advanced-section>
                    <p class="detail">{{ finding.message }}</p>
                    <details class="evidence">
                      <summary>
                        {{ tr('Por qué lo detectó · {p0} evidencia(s)', {p0: (finding.evidence.length)}) }}</summary>
                      <ul>
                        @for (item of finding.evidence; track item.id) {
                          <li>{{ item.label }}</li>
                        }
                      </ul>
                      <code
                        >{{ finding.ruleId }}&#64;{{
                          finding.ruleVersion
                        }}</code
                      >
                    </details>
                    <div class="actions">
                      @if (finding.chapterId) {
                        <a
                          class="jump"
                          [routerLink]="chapterRoute(finding.chapterId)"
                        >
                          
                          {{ tr('Ver capítulo') }} <app-icon name="arrow-right" size="13" />
                        </a>
                      }
                      @if (finding.status === "ACTIVE") {
                        <button
                          type="button"
                          (click)="ignoreOnce(finding)"
                          [disabled]="actionBusy() === finding.fingerprint"
                        >
                          
                          {{ tr('Ignorar una vez') }}
                        </button>
                        <button
                          type="button"
                          (click)="markIntentional(finding)"
                          [disabled]="actionBusy() === finding.fingerprint"
                        >
                          
                          {{ tr('Marcar intencional') }}
                        </button>
                      }
                    </div>
                  </div>
                  <span class="badge"
                    >{{ severityLabel(finding.severity) }} ·
                    {{ statusLabel(finding.status) }}</span
                  >
                </li>
              }
            </ul>
          }

          @if (pulse(); as shape) {
            <app-work-pulse [pulse]="shape" />
          }

          <scr-advanced-section [label]="tr('Cómo se revisó')"><p class="foot">
            {{ tr('Se procesaron {p0} nodos con {p1} reglas; {p2} reglas y {p3} hallazgos se reutilizaron de forma segura. La compilación usa referencias estructuradas y hashes; no guarda el manuscrito dentro de los hallazgos.', {p0: (report.metrics.nodesProcessed), p1: (report.metrics.rulesExecuted), p2: (report.metrics.rulesReused), p3: (report.metrics.findingsReused)}) }}</p></scr-advanced-section>
        }
      </div>
    </ion-content>
  `,
  styles: [
    `
      ion-content {
        flex: 1 1 auto;
        width: 100%;
        min-height: 0;
      }
      .continuity-page {
        display: grid;
        align-content: start;
        gap: var(--scr-space-5);
      }
      .build-banner {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--scr-space-4);
        padding: var(--scr-space-4);
        border: 1px solid var(--scr-border-subtle);
        border-radius: var(--scr-radius-lg);
        background: var(--scr-surface-raised);
        box-shadow: var(--scr-inset-rule);
        border-left: 3px solid var(--scr-accent-quiet);
      }
      .build-banner > div {
        display: grid;
        gap: 4px;
      }
      .build-banner strong {
        font-size: var(--scr-type-subtitle);
      }
      .build-banner[data-state="PASS"] {
        border-color: color-mix(
          in srgb,
          var(--scr-success) 42%,
          var(--scr-border-subtle)
        );
      }
      .build-banner[data-state="FAIL"] {
        border-color: color-mix(
          in srgb,
          var(--scr-danger) 48%,
          var(--scr-border-subtle)
        );
      }
      .eyebrow,
      .mode,
      .confidence {
        color: var(--scr-text-muted);
        font-size: var(--scr-type-nano);
        letter-spacing: var(--scr-tracking-eyebrow);
        text-transform: uppercase;
      }
      .mode {
        white-space: nowrap;
      }
      .build-actions {
        display: flex;
        align-items: center;
        gap: 10px;
      }
      .build-actions button {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-height: 36px;
        padding: 0 11px;
        border: 1px solid var(--scr-border-subtle);
        border-radius: var(--scr-radius-md);
        background: var(--scr-primary);
        color: var(--scr-on-primary);
        font: inherit;
        font-size: var(--scr-type-micro);
        font-weight: var(--scr-weight-semibold);
        cursor: pointer;
      }
      .persistence-warning {
        display: flex;
        align-items: center;
        gap: 8px;
        margin: 0;
        padding: 10px 12px;
        border-radius: var(--scr-radius-md);
        background: var(--scr-warning-soft);
        color: var(--scr-text-secondary);
        font-size: var(--scr-type-micro);
      }
      .persistence-warning.danger {
        background: var(--scr-danger-soft);
        color: var(--scr-danger);
      }
      .summary {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: var(--scr-space-3);
      }
      .tile {
        display: grid;
        gap: 2px;
        padding: var(--scr-space-4);
        border: 1px solid var(--scr-border-subtle);
        border-radius: var(--scr-radius-lg);
        background: var(--scr-panel-bg);
      }
      .tile strong {
        font-size: var(--scr-type-title);
        color: var(--scr-text-primary);
      }
      .tile.error strong {
        color: var(--scr-danger);
      }
      .tile.warning strong {
        color: var(--scr-warning);
      }
      .tile.risk strong {
        color: var(--scr-accent-contrast);
      }
      .tile span {
        color: var(--scr-text-muted);
        font-size: var(--scr-type-micro);
      }
      .change-intelligence,
      .build-comparison {
        border: 1px solid color-mix(in srgb, var(--scr-accent) 28%, var(--scr-border-subtle));
        border-radius: var(--scr-radius-lg);
        background: color-mix(in srgb, var(--scr-panel-bg) 94%, transparent);
      }
      .change-intelligence {
        display: grid;
        gap: 12px;
        padding: var(--scr-space-4);
      }
      .change-intelligence > header,
      .build-comparison > summary {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }
      .change-intelligence h2 {
        margin: 3px 0 0;
        font-size: var(--scr-type-subtitle);
      }
      .coverage-chip {
        padding: 5px 9px;
        border-radius: 999px;
        background: var(--scr-success-soft);
        color: var(--scr-success);
        font-size: var(--scr-type-nano);
        white-space: nowrap;
      }
      .coverage-chip[data-coverage="PARTIAL"] {
        background: var(--scr-warning-soft);
        color: var(--scr-warning);
      }
      .change-picker {
        display: grid;
        grid-template-columns: minmax(150px, 0.45fr) minmax(220px, 1fr);
        gap: 9px;
      }
      .change-picker label {
        display: grid;
        gap: 4px;
        color: var(--scr-text-muted);
        font-size: var(--scr-type-nano);
      }
      .change-picker select {
        width: 100%;
        min-height: 40px;
        padding: 7px 10px;
        border: 1px solid var(--scr-border-subtle);
        border-radius: var(--scr-radius-md);
        background: var(--scr-surface-soft);
        color: var(--scr-text-primary);
        font: inherit;
      }
      .impact-stats {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 8px;
      }
      .impact-stats div {
        display: grid;
        gap: 2px;
        padding: 9px;
        border-radius: var(--scr-radius-md);
        background: var(--scr-surface-soft);
      }
      .impact-stats strong { color: var(--scr-accent-contrast); }
      .impact-stats span { color: var(--scr-text-muted); font-size: var(--scr-type-nano); }
      .change-columns,
      .comparison-lists {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 9px;
      }
      .change-columns details {
        min-width: 0;
        border: 1px solid var(--scr-border-subtle);
        border-radius: var(--scr-radius-md);
        background: var(--scr-surface-soft);
      }
      .change-columns summary,
      .build-comparison > summary {
        padding: 10px 12px;
        cursor: pointer;
        font-weight: var(--scr-weight-semibold);
      }
      .change-columns summary small,
      .build-comparison summary small {
        float: right;
        color: var(--scr-text-muted);
        font-weight: var(--scr-weight-regular);
      }
      .usage-list,
      .impact-list,
      .comparison-lists ul {
        display: grid;
        gap: 7px;
        margin: 0;
        padding: 0 10px 10px;
        list-style: none;
      }
      .usage-list li,
      .impact-list li {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr);
        gap: 2px 7px;
        padding: 8px;
        border: 1px solid var(--scr-border-subtle);
        border-radius: var(--scr-radius-sm);
        background: var(--scr-panel-bg);
      }
      .usage-list strong,
      .impact-list strong { min-width: 0; overflow-wrap: anywhere; }
      .usage-list small,
      .impact-list small { grid-column: 2; color: var(--scr-text-muted); }
      .usage-list a {
        grid-column: 2;
        color: var(--scr-accent-contrast);
        font-size: var(--scr-type-nano);
      }
      .usage-kind,
      .impact-list li > span {
        grid-row: 1 / span 2;
        align-self: start;
        padding: 3px 6px;
        border-radius: 999px;
        background: var(--scr-violet-soft);
        color: var(--scr-accent-contrast);
        font-size: var(--scr-type-nano);
      }
      .impact-list li[data-level="DOWNSTREAM"] > span {
        background: var(--scr-warning-soft);
        color: var(--scr-warning);
      }
      .change-empty {
        margin: 0;
        padding: 12px;
        color: var(--scr-text-muted);
        font-size: var(--scr-type-micro);
      }
      .build-comparison > summary span {
        display: inline-flex;
        align-items: center;
        gap: 7px;
      }
      .comparison-content {
        display: grid;
        gap: 10px;
        padding: 0 12px 12px;
      }
      .comparison-state {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .comparison-state small { margin-left: auto; color: var(--scr-text-muted); }
      .delta-grid {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 7px;
      }
      .delta-grid span {
        padding: 7px;
        border-radius: var(--scr-radius-sm);
        background: var(--scr-surface-soft);
        color: var(--scr-text-secondary);
        font-size: var(--scr-type-nano);
        text-align: center;
      }
      .delta-grid span[data-delta^="-"] { color: var(--scr-success); }
      .comparison-lists > div {
        padding: 10px;
        border: 1px solid var(--scr-border-subtle);
        border-radius: var(--scr-radius-md);
        background: var(--scr-surface-soft);
      }
      .comparison-lists ul { margin-top: 7px; padding: 0; }
      .comparison-lists li,
      .comparison-lists p,
      .comparison-lists small { color: var(--scr-text-muted); font-size: var(--scr-type-nano); }
      .comparison-lists li span { color: var(--scr-accent-contrast); }
      .advanced-summary {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 8px;
        padding: 10px;
        border: 1px solid
          color-mix(in srgb, var(--scr-accent) 28%, var(--scr-border-subtle));
        border-radius: var(--scr-radius-lg);
        background: color-mix(in srgb, var(--scr-violet-soft) 34%, transparent);
      }
      .advanced-summary div {
        display: grid;
        gap: 2px;
        min-width: 0;
      }
      .advanced-summary strong {
        color: var(--scr-accent-contrast);
        font-size: var(--scr-type-subtitle);
      }
      .advanced-summary span {
        color: var(--scr-text-muted);
        font-size: var(--scr-type-nano);
      }
      .story-intelligence-summary {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 8px;
      }
      .story-intelligence-summary div {
        display: grid;
        gap: 2px;
        padding: 10px;
        border: 1px solid
          color-mix(in srgb, var(--scr-primary) 25%, var(--scr-border-subtle));
        border-radius: var(--scr-radius-md);
        background: color-mix(in srgb, var(--scr-panel-bg) 90%, transparent);
      }
      .story-intelligence-summary strong {
        color: var(--scr-primary-dark);
        font-size: var(--scr-type-subtitle);
      }
      .story-intelligence-summary span {
        color: var(--scr-text-muted);
        font-size: var(--scr-type-nano);
      }
      .knowledge-panel {
        border: 1px solid var(--scr-border-subtle);
        border-radius: var(--scr-radius-lg);
        background: var(--scr-panel-bg);
      }
      .knowledge-panel summary {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        min-height: 46px;
        padding: 9px 12px;
        cursor: pointer;
      }
      .knowledge-panel summary span {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        font-weight: var(--scr-weight-semibold);
      }
      .knowledge-panel summary small {
        color: var(--scr-text-muted);
      }
      .knowledge-list {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
        gap: 8px;
        padding: 0 10px 10px;
      }
      .knowledge-list article {
        display: grid;
        gap: 3px;
        padding: 10px;
        border: 1px solid var(--scr-border-subtle);
        border-radius: var(--scr-radius-md);
        background: var(--scr-surface-soft);
      }
      .knowledge-list small,
      .fact-kind {
        color: var(--scr-text-muted);
        font-size: var(--scr-type-nano);
      }
      .fact-kind {
        color: var(--scr-accent-contrast);
        letter-spacing: var(--scr-tracking-eyebrow);
      }
      .canon-content {
        display: grid;
        gap: 10px;
        padding: 0 10px 10px;
      }
      .canon-content .knowledge-list {
        padding: 0;
      }
      .canon-toggle {
        justify-self: start;
        min-height: 32px;
        padding: 0 9px;
        border: 1px solid var(--scr-border-subtle);
        border-radius: var(--scr-radius-md);
        background: transparent;
        color: var(--scr-text-secondary);
      }
      .canon-form {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 9px;
        padding: 12px;
        border: 1px solid var(--scr-border-subtle);
        border-radius: var(--scr-radius-md);
        background: var(--scr-surface-soft);
      }
      .canon-form label {
        display: grid;
        gap: 4px;
        color: var(--scr-text-muted);
        font-size: var(--scr-type-nano);
      }
      .canon-form input,
      .canon-form textarea,
      .canon-form select {
        width: 100%;
        min-height: 40px;
        padding: 8px 10px;
        border: 1px solid var(--scr-border-subtle);
        border-radius: var(--scr-radius-md);
        background: var(--scr-panel-bg);
        color: var(--scr-text-primary);
        font: inherit;
      }
      .canon-form .wide,
      .form-heading,
      .canon-save {
        grid-column: 1 / -1;
      }
      .form-heading,
      .canon-help {
        margin: 0;
        color: var(--scr-text-muted);
        font-size: var(--scr-type-micro);
      }
      .canon-save {
        min-height: 40px;
        border: 0;
        border-radius: var(--scr-radius-md);
        background: var(--scr-primary);
        color: var(--scr-on-primary);
        font-weight: var(--scr-weight-semibold);
      }
      .checks {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
        gap: 8px;
      }
      .check {
        display: grid;
        grid-template-columns: auto 1fr auto;
        align-items: center;
        gap: 8px;
        min-height: 42px;
        padding: 8px 10px;
        border: 1px solid var(--scr-border-subtle);
        border-radius: var(--scr-radius-md);
        background: color-mix(in srgb, var(--scr-panel-bg) 82%, transparent);
        font-size: var(--scr-type-micro);
      }
      .check strong {
        color: var(--scr-success);
        font-size: var(--scr-type-nano);
      }
      .check[data-state="WARNING"] strong {
        color: var(--scr-warning);
      }
      .check[data-state="FAIL"] strong {
        color: var(--scr-danger);
      }
      .check[data-state="NOT_RUN"] {
        opacity: 0.62;
      }
      .check[data-state="NOT_RUN"] strong {
        color: var(--scr-text-muted);
      }
      .check[data-state="PARTIAL"] strong {
        color: var(--scr-accent-contrast);
      }
      .regression-row {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        color: var(--scr-text-muted);
        font-size: var(--scr-type-micro);
      }
      .regression-row span {
        padding: 5px 9px;
        border: 1px solid var(--scr-border-subtle);
        border-radius: 999px;
      }
      .findings {
        display: grid;
        gap: 0;
        margin: 0;
        padding: 0;
        list-style: none;
      }
      .finding {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr) auto;
        gap: var(--scr-space-3);
        align-items: start;
        padding: var(--scr-space-4);
        border: 0;
        border-bottom: 1px solid var(--scr-border-subtle);
        border-left: 3px solid var(--scr-border-strong);
        border-radius: 0;
        background: var(--scr-surface-subtle);
      }
      .finding[data-severity="ERROR"] {
        border-color: color-mix(
          in srgb,
          var(--scr-danger) 48%,
          var(--scr-border-subtle)
        );
      }
      .finding[data-severity="WARNING"] {
        border-color: color-mix(
          in srgb,
          var(--scr-warning) 42%,
          var(--scr-border-subtle)
        );
      }
      .finding[data-status="SUPPRESSED"],
      .finding[data-status="IGNORED"],
      .finding[data-status="ACCEPTED"] {
        opacity: 0.72;
      }
      .mark {
        display: grid;
        place-items: center;
        width: 34px;
        height: 34px;
        border-radius: var(--scr-radius-md);
        background: var(--scr-violet-soft);
        color: var(--scr-accent-contrast);
      }
      .finding[data-severity="ERROR"] .mark {
        background: var(--scr-danger-soft);
        color: var(--scr-danger);
      }
      .finding-heading {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 10px;
      }
      .title {
        margin: 0;
        font-weight: var(--scr-weight-semibold);
      }
      .detail {
        margin: 3px 0 0;
        color: var(--scr-text-secondary);
        font-size: var(--scr-type-micro);
        line-height: var(--scr-leading-normal);
      }
      .evidence {
        margin-top: 9px;
        color: var(--scr-text-muted);
        font-size: var(--scr-type-nano);
      }
      .evidence summary {
        cursor: pointer;
      }
      .evidence ul {
        margin: 7px 0;
        padding-left: 18px;
      }
      .evidence code {
        overflow-wrap: anywhere;
        font-family: var(--scr-font-mono);
      }
      .actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 7px;
        margin-top: 10px;
      }
      .actions button,
      .jump {
        min-height: 34px;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 0 10px;
        border: 1px solid var(--scr-border-subtle);
        border-radius: var(--scr-radius-md);
        background: transparent;
        color: var(--scr-text-secondary);
        font: inherit;
        font-size: var(--scr-type-micro);
        cursor: pointer;
      }
      .actions button:disabled {
        cursor: wait;
        opacity: 0.55;
      }
      .jump {
        color: var(--scr-accent-contrast);
        text-decoration: none;
      }
      .badge {
        color: var(--scr-text-muted);
        font-size: var(--scr-type-nano);
        letter-spacing: var(--scr-tracking-eyebrow);
        text-transform: uppercase;
        white-space: nowrap;
      }
      .state {
        min-height: 180px;
        display: grid;
        place-content: center;
        justify-items: center;
        gap: 10px;
        color: var(--scr-text-muted);
      }
      .spinner {
        width: 28px;
        height: 28px;
        border: 2px solid var(--scr-border-subtle);
        border-top-color: var(--scr-accent);
        border-radius: 50%;
        animation: spin 0.65s linear infinite;
      }
      @keyframes spin {
        to {
          transform: rotate(360deg);
        }
      }
      .foot {
        margin: 0;
        color: var(--scr-text-muted);
        font-size: var(--scr-type-micro);
        line-height: var(--scr-leading-normal);
      }
      @media (max-width: 720px) {
        .summary {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
        .advanced-summary {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
        .story-intelligence-summary,
        .canon-form {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
        .change-picker,
        .change-columns,
        .comparison-lists {
          grid-template-columns: 1fr;
        }
        .impact-stats,
        .delta-grid {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
        .finding {
          grid-template-columns: auto minmax(0, 1fr);
        }
        .badge {
          grid-column: 2;
          grid-row: 2;
        }
        .finding-heading {
          display: grid;
          gap: 3px;
        }
        .build-banner {
          align-items: flex-start;
        }
        .build-actions {
          align-items: flex-end;
          flex-direction: column;
        }
      }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContinuityPage implements OnInit {
  readonly tr = uiText;

  private readonly route = inject(ActivatedRoute);
  private readonly compiler = inject(StoryCompilerService);
  private readonly canon = inject(StoryCanonRepository);
  private readonly fb = inject(FormBuilder);
  private readonly telemetry = inject(PerformanceTelemetryService);
  readonly projectId =
    this.route.snapshot.paramMap.get("projectId") ?? "";

  readonly execution = signal<StoryCompilerExecution | null>(null);
  readonly loading = signal(true);
  readonly error = signal(false);
  readonly actionError = signal("");
  readonly actionBusy = signal<string | null>(null);
  readonly canonBusy = signal(false);
  readonly context = computed(() => this.execution()?.context ?? null);
  readonly build = computed(() => this.execution()?.build ?? null);
  readonly coverageReport = computed(() => {
    const execution = this.execution();
    if (!execution) return null;
    return deriveStoryCompilerCoverage({
      projectId: this.projectId,
      state: execution.build.summary.coverage,
      findingCount: execution.build.findings.length,
      analyzedAt: execution.build.manifest.builtAt,
      snapshotFingerprint: execution.build.manifest.snapshotFingerprint,
      coveredRuleIds: execution.build.manifest.coveredRuleIds,
      partiallyCoveredRuleIds: execution.build.manifest.partiallyCoveredRuleIds,
      sourceWarning: execution.persistenceWarning,
    });
  });
  readonly executionDurationMs = computed(
    () => this.execution()?.timings.totalMs ?? this.build()?.metrics.durationMs ?? 0,
  );
  readonly knowledgeGraph = computed(() => {
    const snapshot = this.execution()?.snapshot;
    return snapshot ? buildStoryKnowledgeGraph(snapshot) : null;
  });
  readonly intelligenceGraph = computed(() => {
    const snapshot = this.execution()?.snapshot;
    return snapshot ? buildStoryIntelligenceGraph(snapshot) : null;
  });
  readonly changeTargetKind = signal<StoryChangeTargetKind>("ENTITY");
  readonly changeTargetId = signal("");
  readonly changeTargets = computed<StoryChangeTarget[]>(() => {
    const snapshot = this.execution()?.snapshot;
    if (!snapshot) return [];
    const kind = this.changeTargetKind();
    let targets: StoryChangeTarget[] = [];
    if (kind === "ENTITY") {
      targets = snapshot.continuity.entities.map((item) => ({ kind, id: item.id, label: item.name }));
    } else if (kind === "DOCUMENT") {
      targets = snapshot.continuity.documents.map((item) => ({ kind, id: item.id, label: item.title }));
    } else if (kind === "EVENT") {
      const events = new Map<string, StoryChangeTarget>();
      for (const item of [...snapshot.continuity.events, ...snapshot.timelineEvents]) {
        events.set(item.id, { kind, id: item.id, label: item.title });
      }
      targets = [...events.values()];
    } else if (kind === "THREAD") {
      const threads = new Map<string, StoryChangeTarget>();
      for (const item of snapshot.continuity.threads) {
        threads.set(item.id, { kind, id: item.id, label: item.name });
      }
      for (const item of snapshot.plotThreads ?? []) {
        threads.set(item.id, { kind, id: item.id, label: item.title });
      }
      targets = [...threads.values()];
    } else if (kind === "STORY_BEAT") {
      targets = (snapshot.plotBeats ?? []).map((item) => ({
        kind,
        id: item.id,
        label: item.description || item.beatType,
      }));
    } else {
      targets = (snapshot.canonContracts ?? []).map((item) => ({
        kind,
        id: item.id,
        label: `${item.title} · v${item.version}`,
      }));
    }
    return targets.sort((left, right) => left.label.localeCompare(right.label, "es"));
  });
  readonly selectedChangeTarget = computed(() =>
    this.changeTargets().find((item) => item.id === this.changeTargetId()) ?? null,
  );
  readonly impactReport = computed(() => {
    const snapshot = this.execution()?.snapshot;
    const target = this.selectedChangeTarget();
    return snapshot && target
      ? analyzeStoryChangeImpact(snapshot, target, this.build()?.findings ?? [])
      : null;
  });
  readonly canonForm = this.fb.nonNullable.group({
    contractKey: [
      "",
      [Validators.required, Validators.minLength(2), Validators.maxLength(80)],
    ],
    title: ["", [Validators.required, Validators.maxLength(160)]],
    description: [""],
    condition: ["", Validators.required],
    constraint: ["", Validators.required],
    severity: ["WARNING" as StoryCanonContract["severity"]],
    activeFromEventId: [""],
    activeUntilEventId: [""],
  });
  readonly analysed = computed(() => {
    const snapshot = this.context();
    return Boolean(
      snapshot && (snapshot.documents.length || snapshot.entities.length),
    );
  });
  readonly pulse = computed(() => {
    const snapshot = this.context();
    return snapshot ? analyzePulse(snapshot) : null;
  });

  ngOnInit(): void {
    const deep = this.route.snapshot.queryParamMap.get("deep") === "1";
    void this.reload(deep, deep);
  }

  async reload(force = false, deep = false): Promise<void> {
    if (!this.projectId) {
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    this.error.set(false);
    let renderStartedAt: number | null = null;
    try {
      const execution = deep
        ? await this.compiler.compileDeep(this.projectId)
        : await this.compiler.compile(this.projectId, { force });
      renderStartedAt = monotonicNow();
      this.execution.set(execution);
      this.ensureChangeTarget();
    } catch {
      this.error.set(true);
    } finally {
      this.loading.set(false);
      if (renderStartedAt !== null) this.recordRenderAfterPaint(renderStartedAt);
    }
  }

  private recordRenderAfterPaint(startedAt: number): void {
    const record = () => this.telemetry.record({
      metric: "STORY_COMPILER_RENDER",
      context: "CONTINUITY",
      durationMs: monotonicNow() - startedAt,
      numericValue: this.build()?.findings.length ?? 0,
    });
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => requestAnimationFrame(record));
    } else {
      setTimeout(record, 0);
    }
  }
  changeTargetType(event: Event): void {
    this.changeTargetKind.set((event.target as HTMLSelectElement).value as StoryChangeTargetKind);
    this.changeTargetId.set(this.changeTargets()[0]?.id ?? "");
  }
  changeTarget(event: Event): void {
    this.changeTargetId.set((event.target as HTMLSelectElement).value);
  }
  usageKindLabel(kind: StoryUsageKind): string {
    return {
      MANUSCRIPT_MENTION: "Texto",
      EVENT_ROLE: "Evento",
      EVENT_PARTICIPATION: "Participa",
      TIMELINE_STATE: "Estado",
      THREAD_MEMBER: "Hilo",
      PLOT_BEAT: "Beat",
      CANON_BOUNDARY: "Canon",
      REVIEW_FINDING: "Revisión",
      COMPILER_FINDING: "Hallazgo",
    }[kind];
  }
  impactLevelLabel(level: StoryImpactLevel): string {
    return { DIRECT: "Directo", DEPENDENT: "Relacionado", DOWNSTREAM: "Posterior" }[level];
  }
  signedDelta(value: number): string {
    return value > 0 ? `+${value}` : String(value);
  }
  buildChangeLabel(change: StoryBuildChangeKind): string {
    return { ADDED: "Añadido", MODIFIED: "Modificado", REMOVED: "Eliminado" }[change];
  }
  nodeKindLabel(kind: StoryDirtyNodeKind): string {
    return {
      DOCUMENT: "documento",
      ENTITY: "entidad",
      MENTION: "mención",
      EVENT: "evento",
      TIMELINE_STATE: "estado temporal",
      TIMELINE_PARTICIPATION: "participación",
      REVISION_FINDING: "revisión",
      THREAD: "hilo",
      STORY_BEAT: "beat",
      PROMISE: "promesa",
      RELATIONSHIP: "relación",
      KNOWLEDGE: "conocimiento",
      POV: "POV",
      CANON: "canon",
      EXCEPTION: "excepción",
      RULE: "regla",
      ENGINE: "motor",
    }[kind];
  }
  formatBuildDate(value: string): string {
    const parsed = new Date(value);
    return Number.isFinite(parsed.getTime())
      ? localizedDateFormat({ dateStyle: "short", timeStyle: "short" }).format(parsed)
      : "Compilación anterior";
  }

  async ignoreOnce(finding: StoryFinding): Promise<void> {
    await this.createException(finding, "FINDING");
  }
  async markIntentional(finding: StoryFinding): Promise<void> {
    await this.createException(
      finding,
      finding.entities.length === 1 ? "ENTITY" : "FINDING",
    );
  }
  chapterRoute(documentId: string): string[] {
    return ["/projects", this.projectId, "documents", documentId];
  }
  buildHeadline(state: "PASS" | "WARNING" | "FAIL"): string {
    return state === "PASS"
      ? "Historia sin conflictos estructurales"
      : state === "FAIL"
        ? "La historia contiene conflictos verificables"
        : "La historia merece una revisión estructural";
  }
  confidencePercent(finding: StoryFinding): number {
    return Math.round(finding.confidence * 100);
  }
  findingProjection(finding: StoryFinding): UnifiedFinding {
    const execution = this.execution();
    return projectStoryFinding(finding, {
      currentDocumentVersions: new Map((execution?.snapshot.continuity.documents ?? []).flatMap(document =>
        typeof document.version === "number" ? [[document.id, document.version] as const] : [])),
      narrativeUnits: execution?.snapshot.narrativeUnits,
      validatedAt: execution?.build.manifest.builtAt ?? null,
    });
  }
  findingOriginLabel(finding: StoryFinding): string {
    const projection = this.findingProjection(finding);
    const method = projection.uncertainty.method === "DETERMINISTIC"
      ? "Regla determinista"
      : projection.uncertainty.method === "HEURISTIC"
        ? "Revisión heurística"
        : projection.uncertainty.method === "EXTERNAL_REVIEW" ? "Revisión externa" : "Análisis";
    const basis = projection.uncertainty.dataBasis === "ANNOTATION_DEPENDENT"
      ? "sobre anotaciones"
      : projection.uncertainty.dataBasis === "AUTHOR_DECLARED"
        ? "sobre canon declarado por el autor"
        : projection.uncertainty.dataBasis === "MANUSCRIPT_HEURISTIC"
          ? "sobre texto"
          : "sobre datos estructurados";
    return uiText("{p0} {p1} · {p2}", {p0: (method), p1: (basis), p2: (projection.origins[0])});
  }
  findingFreshnessLabel(finding: StoryFinding): string {
    return {
      CURRENT: "fuente vigente",
      MODIFIED: "fuente modificada desde el build",
      DELETED: "fuente eliminada",
      UNAVAILABLE: "vigencia no disponible",
      UNKNOWN: "vigencia desconocida",
    }[this.findingProjection(finding).freshness];
  }
  coverageLabel(coverage: FindingCoverageState | null): string {
    return {
      ANALYZED_EMPTY: "Analizado sin hallazgos",
      ANALYZED_WITH_FINDINGS: "Analizado con hallazgos",
      PARTIAL: "Cobertura parcial",
      NOT_ANALYZED: "Sin cobertura de reglas",
      STALE: "Análisis obsoleto",
      FAILED: "Análisis fallido",
    }[coverage ?? "NOT_ANALYZED"];
  }
  hasPartialCoverage(report: StoryCompilerExecution["build"]): boolean {
    return report.sections.some((section) => section.coverage !== "FULL");
  }
  hasAdvancedCoverage(): boolean {
    const coverage = this.execution()?.snapshot.coverage;
    return (
      coverage?.knowledge === true ||
      coverage?.aliases === true ||
      coverage?.pov === true
    );
  }
  hasStoryIntelligenceCoverage(): boolean {
    const coverage = this.execution()?.snapshot.coverage;
    return (
      coverage?.canon === true ||
      coverage?.causal === true ||
      coverage?.plot === true ||
      coverage?.promises === true
    );
  }
  latestCanonContracts(): StoryCanonContract[] {
    const latest = new Map<string, StoryCanonContract>();
    for (const contract of this.intelligenceGraph()?.contracts ?? []) {
      const previous = latest.get(contract.contractKey);
      if (!previous || contract.version > previous.version)
        latest.set(contract.contractKey, contract);
    }
    return [...latest.values()].sort((left, right) =>
      left.title.localeCompare(right.title, "es"),
    );
  }
  timelineOptions(): readonly { id: string; title: string }[] {
    return this.execution()?.snapshot.timelineEvents ?? [];
  }
  async createCanonVersion(): Promise<void> {
    if (this.canonForm.invalid || this.canonBusy()) return;
    this.canonBusy.set(true);
    this.actionError.set("");
    try {
      const value = this.canonForm.getRawValue();
      await this.canon.createVersion({
        projectId: this.projectId,
        contractKey: value.contractKey,
        title: value.title,
        description: value.description,
        condition: { statement: value.condition.trim() },
        constraint: { statement: value.constraint.trim() },
        severity: value.severity,
        scope: {},
        activeFromEventId: value.activeFromEventId || null,
        activeUntilEventId: value.activeUntilEventId || null,
        exceptions: [],
      });
      this.canonForm.reset({
        contractKey: "",
        title: "",
        description: "",
        condition: "",
        constraint: "",
        severity: "WARNING",
        activeFromEventId: "",
        activeUntilEventId: "",
      });
      await this.reload(true);
    } catch {
      this.actionError.set(
        uiText("No se pudo guardar la versión del contrato de canon. Comprueba que la migración Fase 4 esté aplicada."),
      );
    } finally {
      this.canonBusy.set(false);
    }
  }
  async toggleCanon(contract: StoryCanonContract): Promise<void> {
    if (this.canonBusy()) return;
    this.canonBusy.set(true);
    this.actionError.set("");
    try {
      await this.canon.setEnabled(
        this.projectId,
        contract.id,
        !contract.enabled,
      );
      await this.reload(true);
    } catch {
      this.actionError.set(uiText("No se pudo actualizar el contrato de canon."));
    } finally {
      this.canonBusy.set(false);
    }
  }
  secretCount(): number {
    return (
      this.knowledgeGraph()?.facts.filter((fact) => fact.secret).length ?? 0
    );
  }
  assertionCount(fact: StoryKnowledgeFact): number {
    return (
      this.knowledgeGraph()?.assertions.filter(
        (assertion) => assertion.factId === fact.id,
      ).length ?? 0
    );
  }
  eventTitle(eventId: string): string {
    return (
      this.execution()?.snapshot.timelineEvents.find(
        (event) => event.id === eventId,
      )?.title ?? "evento no disponible"
    );
  }
  severityLabel(severity: StoryFindingSeverity): string {
    return {
      ERROR: "Error",
      WARNING: "Advertencia",
      RISK: "Riesgo",
      INFO: "Info",
    }[severity];
  }
  sectionStateLabel(
    state: "PASS" | "WARNING" | "FAIL" | "PARTIAL" | "NOT_RUN",
  ): string {
    return {
      PASS: "PASS",
      WARNING: "REVISAR",
      FAIL: "CONFLICTO",
      PARTIAL: "COBERTURA PARCIAL",
      NOT_RUN: "SIN ANALIZAR",
    }[state];
  }
  statusLabel(status: StoryFindingStatus): string {
    return {
      ACTIVE: "Activo",
      RESOLVED: "Resuelto",
      IGNORED: "Ignorado",
      ACCEPTED: "Aceptado",
      SUPPRESSED: "Excepción",
    }[status];
  }
  categoryLabel(category: StoryFindingCategory): string {
    return {
      CHARACTER: "Personajes",
      TIMELINE: "Timeline",
      KNOWLEDGE: "Conocimiento",
      OBJECT: "Objetos",
      CANON: "Canon",
      RELATIONSHIP: "Relaciones",
      PLOT: "Hilos",
      REFERENCE: "Referencias",
      STRUCTURE: "Estructura",
      EDITORIAL: "Revisión",
    }[category];
  }
  iconForCategory(category: StoryFindingCategory): string {
    return {
      CHARACTER: "user-round",
      TIMELINE: "clock",
      KNOWLEDGE: "scan-search",
      OBJECT: "package",
      CANON: "alert-triangle",
      RELATIONSHIP: "git-branch",
      PLOT: "git-branch",
      REFERENCE: "arrow-right",
      STRUCTURE: "scan-search",
      EDITORIAL: "scan-search",
    }[category];
  }

  private async createException(
    finding: StoryFinding,
    scope: "FINDING" | "ENTITY",
  ): Promise<void> {
    if (this.actionBusy()) return;
    this.actionBusy.set(finding.fingerprint);
    this.actionError.set("");
    try {
      await this.compiler.createException({
        exception: {
          projectId: this.projectId,
          scope,
          intent: scope === "ENTITY" ? "MARK_INTENTIONAL" : "IGNORE_ONCE",
          ruleId: finding.ruleId,
          fingerprint: scope === "FINDING" ? finding.fingerprint : null,
          entityId: scope === "ENTITY" ? (finding.entities[0] ?? null) : null,
          condition: null,
          validFrom: null,
          validUntil: null,
          activeFrom: null,
          activeUntil: null,
          reason:
            scope === "ENTITY"
              ? "Marcado como intencional por el escritor desde Integridad de la historia."
              : "Hallazgo ignorado una vez por el escritor.",
          enabled: true,
        },
      });
      await this.reload(true);
    } catch {
      this.actionError.set(
        uiText("No se pudo guardar la excepción. El hallazgo sigue activo."),
      );
    } finally {
      this.actionBusy.set(null);
    }
  }

  private ensureChangeTarget(): void {
    if (this.changeTargets().some((item) => item.id === this.changeTargetId())) return;
    this.changeTargetId.set(this.changeTargets()[0]?.id ?? "");
  }
}

function monotonicNow(): number {
  return typeof performance === "undefined" ? Date.now() : performance.now();
}
