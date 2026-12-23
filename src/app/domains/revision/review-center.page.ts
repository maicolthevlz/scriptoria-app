import {LocalizedDatePipe} from '../../shared/i18n/localized-format.pipe';
import {uiText} from '../../shared/i18n/ui-locale';
import { AdvancedSectionComponent } from '../../shared/components/advanced-section.component';
import { CommonModule, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { IonContent, IonSpinner } from '@ionic/angular/standalone';

import { DocumentRepository } from '../../data/repositories/document.repository';
import { humanError, ProjectRepository } from '../../core/services';
import {
  NarrativeReviewFinding,
  NarrativeReviewSeverity,
  narrativeReviewSeverityLabel,
  narrativeReviewStatusLabel,
  narrativeReviewTypeLabel,
} from './narrative-review.models';
import { NarrativeReviewService } from './narrative-review.service';
import { GamificationActivityService } from '../gamification/gamification-activity.service';
import { RewardPersonalizationService } from '../gamification/reward-personalization.service';
import { MascotAvatarComponent } from '../mascots/mascot-avatar.component';
import { MascotState } from '../mascots/mascot.models';
import { MascotService } from '../mascots/mascot.service';
import type { MascotVisualVariant } from '../mascots/mascot-visuals.catalog';
import { deriveNarrativeReviewCoverage, projectNarrativeReviewFinding } from '../findings/unified-findings';
import type { FindingCoverageReport } from '../findings/unified-findings.models';
import { Project } from '../../shared/models';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { VisualAssetComponent } from '../../shared/components/visual-asset.component';
import { ConnectionStateComponent } from '../../shared/design-system/connection-state.component';
import {
  FilterChip,
  FilterChipsComponent,
  StatTileComponent,
  StatusBadgeComponent,
  StatusTone,
} from '../../shared/design-system/primitives';

/** Most severe first, so the chip row reads as a priority ladder. */
const SEVERITY_ORDER: readonly NarrativeReviewSeverity[] = ['HIGH', 'MEDIUM', 'LOW'];

@Component({
  selector: 'app-review-center',
  standalone: true,
  imports: [LocalizedDatePipe, AdvancedSectionComponent, 
    CommonModule,
    DatePipe,
    RouterLink,
    IonContent,
    IonSpinner,
    ScriptoriaIconComponent,
    VisualAssetComponent,
    ConnectionStateComponent,
    FilterChipsComponent,
    StatTileComponent,
    StatusBadgeComponent,
    MascotAvatarComponent,
  ],
  template: `
    <ion-content [fullscreen]="true">
      <div class="review-shell">
        <header class="review-header">
          <app-visual-asset class="review-atmosphere" assetKey="revisionObservatoryAtmosphere" [priority]="true" />
          <div class="header-copy">
            <a class="back-link" [routerLink]="['/projects', projectId]" [attr.aria-label]="tr('Volver al proyecto')" (click)="releaseFocus()">
              <app-icon name="arrow-left" size="18" />
              <span>{{ tr('Proyecto') }}</span>
            </a>

            <span class="eyebrow">{{ tr('Centro de revisión') }}</span>
            <h1>{{ project()?.title ?? tr('Revisión del proyecto') }}</h1>
            <p>
              
              {{ tr('Analiza, acepta o descarta hallazgos reales del manuscrito y salta al documento cuando quieras hacer la corrección dentro del editor.') }}
            </p>
          </div>

          <div class="header-actions">
            <a class="folio-guide" routerLink="/mascotas" [attr.aria-label]="tr('Abrir a Folio en Mascotas')">
              <app-mascot-avatar
                mascot="FOLIO"
                [state]="folioState()"
                [variant]="folioVariant()"
                [accessoryTokens]="folioAccessoryTokens()"
              />
              <span>
                <strong>Folio</strong>
                <small>{{ folioState() === 'HATCHED' ? tr('Cuida el hilo de tu revisión') : tr('Despiértalo al resolver una revisión') }}</small>
              </span>
            </a>
            <button type="button" class="refresh-btn" (click)="load()" [disabled]="loading() || refreshing()">
              <app-icon name="refresh-cw" size="18" />
              <span>{{ refreshing() ? tr('Actualizando…') : tr('Actualizar') }}</span>
            </button>
          </div>
        </header>

        @if (loading()) {
          <section class="loading-state">
            <ion-spinner />
            <p>{{ tr('Cargando hallazgos reales de revisión…') }}</p>
          </section>
        }

        @if (error()) {
          <app-connection-state
            [compact]="true"
            [heading]="tr('La revisión necesita conexión')"
            [message]="tr('Los hallazgos se consultan contra el proyecto. Vuelve a conectarte para recuperar el análisis sin inventar resultados.')"
            [showRetry]="true"
            (retry)="load()"
          >
            <section class="error-state" role="alert">
              <app-icon name="alert-triangle" size="24" />
              <p>{{ tr(error()) }}</p>
            </section>
          </app-connection-state>
        }

        @if (!loading() && project(); as currentProject) {
          <scr-advanced-section [label]="tr('Resumen detallado')"><section class="stats-grid" [attr.aria-label]="tr('Resumen de revisión')">
            <app-stat-tile
              [value]="openCount()"
              [label]="tr('Pendientes')"
              icon="alert-circle"
              [tone]="openCount() > 0 ? 'warning' : 'accent'"
            />
            <app-stat-tile [value]="historyCount()" [label]="tr('Historial')" icon="clock" [quiet]="true" />
            <app-stat-tile
              [value]="openDocuments()"
              [label]="tr('Documentos con hallazgos')"
              icon="book-text"
              [quiet]="true"
            />
            <app-stat-tile
              [value]="lastSource() ?? '—'"
              [label]="tr('Motor usado')"
              icon="shield"
              [quiet]="true"
            />
          </section></scr-advanced-section>

          @if (coverage(); as report) {
            <section class="coverage-note" [attr.data-coverage]="report.state" aria-live="polite">
              <strong>{{ coverageLabel(report.state) }}</strong>
              <span>
                {{ tr('{p0} documentos/versiones revisados', {p0: (report.coveredUnits.length)}) }}@if (report.uncoveredUnits.length) { {{ tr('· {p0} pendientes u obsoletos', {p0: (report.uncoveredUnits.length)}) }}}
              </span>
              <small>{{ translateAll(report.limitations) }}</small>
            </section>
          }

          @if (severityChips().length > 1) {
            <app-filter-chips
              [chips]="severityChips()"
              [active]="severityFilter()"
              [ariaLabel]="tr('Severidad del hallazgo')"
              (select)="severityFilter.set($event)"
            />
          }

          <section class="panel">
            <header class="panel-header">
              <div>
                <span class="eyebrow">{{ tr('Hallazgos abiertos') }}</span>
                <h2>{{ tr('Revisión activa') }}</h2>
              </div>
              <small>{{ currentProject.title }}</small>
            </header>

            @if (visibleFindings().length > 0) {
              <div class="finding-list">
                @for (finding of visibleFindings(); track finding.id) {
                  <article class="finding-card">
                    <div class="finding-head">
                      <div>
                        <strong>{{ finding.title }}</strong>
                        <small>
                          {{ documentTitle(finding.documentId) }}
                          · {{ narrativeReviewTypeLabel(finding.findingType) }}
                        </small>
                        <small class="finding-provenance">
                          {{ findingOriginLabel(finding) }} · v{{ finding.documentVersion }}
                          · {{ findingFreshnessLabel(finding) }}
                          @if (unifiedFinding(finding).lastValidatedAt; as validatedAt) { {{ tr('· Revisado {p0}', {p0: (validatedAt | scrDate:'short')}) }}}
                          · {{ unifiedFinding(finding).ruleId }}
                        </small>
                      </div>
                      <div class="chips">
                        <app-status-badge
                          [label]="narrativeReviewSeverityLabel(finding.severity)"
                          [tone]="severityTone(finding.severity)"
                        />
                        <app-status-badge [label]="narrativeReviewStatusLabel(finding.status)" />
                      </div>
                    </div>

                    <p class="finding-text">{{ finding.explanation }}</p>
                    @if (finding.fragment) {
                      <blockquote>“{{ finding.fragment }}”</blockquote>
                    }
                    @if (finding.suggestion) {
                      <p class="suggestion"><strong>{{ tr('Sugerencia:') }}</strong> {{ finding.suggestion }}</p>
                    }

                    <footer class="finding-actions">
                      <button type="button" class="secondary" (click)="openDocument(finding.documentId)">
                        
                        {{ tr('Abrir documento') }}
                      </button>
                      <button
                        type="button"
                        class="secondary"
                        (click)="acceptFinding(finding)"
                        [disabled]="busyFindingId() === finding.id"
                      >
                        
                        {{ tr('Aceptar') }}
                      </button>
                      <button
                        type="button"
                        class="ghost"
                        (click)="postponeFinding(finding)"
                        [disabled]="busyFindingId() === finding.id"
                        [title]="tr('La aparta de pendientes sin darla por resuelta')"
                      >
                        
                        {{ tr('Después') }}
                      </button>
                      <button
                        type="button"
                        class="ghost"
                        (click)="dismissFinding(finding)"
                        [disabled]="busyFindingId() === finding.id"
                      >
                        
                        {{ tr('Descartar') }}
                      </button>
                    </footer>
                  </article>
                }
              </div>
            } @else {
              <div class="empty-state">
                <app-icon name="sparkles" size="28" />
                <p>{{ tr('No hay hallazgos abiertos en la lista cargada. Esto no confirma que todos los documentos estén analizados ni que la revisión sea exhaustiva.') }}</p>
              </div>
            }
          </section>

          @if (historyFindings().length > 0) {
            <section class="panel">
              <header class="panel-header">
                <div>
                  <span class="eyebrow">{{ tr('Historial reciente') }}</span>
                  <h2>{{ tr('Últimas decisiones') }}</h2>
                </div>
              </header>

              <div class="history-list">
                @for (finding of historyFindings(); track finding.id) {
                  <article class="history-card">
                    <strong>{{ finding.title }}</strong>
                    <small>
                      {{ documentTitle(finding.documentId) }} ·
                      {{ narrativeReviewStatusLabel(finding.status) }} ·
                      {{ finding.updatedAt | scrDate:'short' }}
                    </small>
                  </article>
                }
              </div>
            </section>
          }
        }
      </div>
    </ion-content>
  `,
  styles: [`
    :host {
      display: block;
      color: var(--scr-text-primary, #f5f2ff);
      background: var(--scr-app-bg, #050914);
      min-height: 100%;
    }

    .review-shell {
      width: min(1120px, 100%);
      margin: 0 auto;
      padding: clamp(18px, 4vw, 32px);
      display: grid;
      gap: 18px;
    }

    .review-header,
    .panel,
    .stats-grid {
      border: 1px solid var(--scr-border-soft, rgba(165, 143, 255, 0.12));
      background: var(--scr-panel-bg, rgba(10, 17, 31, 0.93));
      border-radius: var(--scr-radius-xl);
      box-shadow: var(--scr-shadow-soft, 0 22px 54px rgba(0, 0, 0, 0.22));
    }

    .review-header {
      position: relative;
      isolation: isolate;
      overflow: hidden;
      display: flex;
      justify-content: space-between;
      gap: 16px;
      padding: 22px;
      align-items: flex-start;
    }

    .review-header > :not(.review-atmosphere) { position: relative; z-index: 1; }
    .review-atmosphere { z-index:-1; opacity:.2; filter:saturate(.7) contrast(.9); mask-image:linear-gradient(90deg,transparent 0%,black 40%,black 100%); }

    .header-copy {
      display: grid;
      gap: 8px;
      max-width: 720px;
    }

    .back-link {
      display: inline-flex;
      gap: 8px;
      align-items: center;
      color: var(--scr-muted, #9a96b4);
      text-decoration: none;
      width: fit-content;
    }

    .eyebrow {
      color: var(--scr-lavender, #b9a7ff);
      font-size: 0.72rem;
      text-transform: uppercase;
      letter-spacing: 0.16em;
    }

    h1, h2, p {
      margin: 0;
    }

    h1 {
      font: 700 clamp(1.7rem, 4vw, 2.45rem)/1.08 Georgia, serif;
    }

    .header-copy p {
      color: var(--scr-muted, #9a96b4);
      line-height: var(--scr-leading-normal);
      max-width: 68ch;
    }

    .header-actions {
      display: flex;
      gap: 10px;
      align-items: center;
      flex-wrap: wrap;
    }

    .folio-guide {
      display: flex;
      align-items: center;
      gap: 7px;
      max-width: 220px;
      padding: 4px 9px 4px 4px;
      border: 1px solid color-mix(in srgb, var(--scr-primary) 30%, var(--scr-border-soft));
      border-radius: var(--scr-radius-lg);
      background: color-mix(in srgb, var(--scr-primary) 7%, var(--scr-panel-bg));
      color: inherit;
      text-decoration: none;
    }

    .folio-guide app-mascot-avatar { width: 48px; flex: none; }
    .folio-guide span { display: grid; min-width: 0; }
    .folio-guide strong { font-size: var(--scr-type-micro); }
    .folio-guide small { color: var(--scr-muted, #9a96b4); font-size: var(--scr-type-nano); line-height: 1.25; }

    .refresh-btn,
    .secondary,
    .ghost {
      min-height: 40px;
      border-radius: var(--scr-radius-md);
      border: 1px solid var(--scr-border-soft, rgba(165, 143, 255, 0.12));
      padding: 0 14px;
      color: inherit;
      background: transparent;
    }

    .refresh-btn {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      background: color-mix(in srgb, var(--scr-accent) 10%, transparent);
    }

    .loading-state,
    .error-state,
    .empty-state {
      display: grid;
      place-items: center;
      gap: 10px;
      padding: 28px;
      text-align: center;
      color: var(--scr-muted, #9a96b4);
    }

    .stats-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      overflow: hidden;
    }

    .coverage-note {
      display: grid;
      grid-template-columns: auto 1fr;
      gap: 4px 12px;
      padding: 12px 16px;
      border: 1px solid var(--scr-border-soft, rgba(165, 143, 255, 0.12));
      border-radius: var(--scr-radius-lg, 14px);
      background: color-mix(in srgb, var(--scr-panel-bg, #101525) 88%, transparent);
      color: var(--scr-muted, #a6a1bb);
      font-size: 0.84rem;
    }

    .coverage-note strong { color: var(--scr-text-primary, #f5f2ff); }
    .coverage-note small { grid-column: 1 / -1; }
    .coverage-note[data-coverage="FAILED"],
    .coverage-note[data-coverage="STALE"] { border-color: var(--scr-warning, #e6a756); }
    .finding-provenance { opacity: 0.8; }

    .stat-card {
      padding: 18px;
      display: grid;
      gap: 6px;
      border-right: 1px solid var(--scr-border-soft, rgba(165, 143, 255, 0.12));
    }

    .stat-card:last-child {
      border-right: 0;
    }

    .stat-value {
      font-size: 1.7rem;
      font-weight: var(--scr-weight-bold);
    }

    .stat-label {
      color: var(--scr-muted, #9a96b4);
      font-size: 0.78rem;
    }

    .panel {
      padding: 18px;
      display: grid;
      gap: 16px;
    }

    .panel-header {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      align-items: center;
    }

    .finding-list,
    .history-list {
      display: grid;
      gap: 12px;
    }

    .finding-card,
    .history-card {
      border: 1px solid var(--scr-border-soft, rgba(165, 143, 255, 0.12));
      border-radius: var(--scr-radius-lg);
      padding: 16px;
      background: var(--scr-panel-hover);
      display: grid;
      gap: 10px;
    }

    .finding-head {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      align-items: flex-start;
    }

    .finding-head small,
    .history-card small,
    .finding-text,
    .suggestion {
      color: var(--scr-muted, #9a96b4);
    }

    .chips {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
      justify-content: flex-end;
    }

    .chip {
      padding: 4px 8px;
      border-radius: 999px;
      background: var(--scr-panel-hover);
      font-size: 0.7rem;
    }

    .chip.severity-high { background: color-mix(in srgb, var(--scr-danger) 12%, transparent); color: var(--scr-danger); }
    .chip.severity-medium { background: color-mix(in srgb, var(--scr-warning) 12%, transparent); color: var(--scr-warning); }
    .chip.severity-low { background: color-mix(in srgb, var(--scr-accent) 12%, transparent); color: var(--scr-accent-quiet); }

    blockquote {
      margin: 0;
      padding-left: 12px;
      border-left: 3px solid var(--scr-primary, #7c5cff);
      color: var(--scr-text-primary, #f5f2ff);
      font-style: italic;
    }

    .finding-actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }

    .finding-actions button:disabled {
      opacity: 0.6;
      cursor: wait;
    }

    @media (max-width: 880px) {
      .review-header {
        flex-direction: column;
      }

      .stats-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }

      .stat-card:nth-child(2n) {
        border-right: 0;
      }
    }

    @media (max-width: 640px) {
      .stats-grid {
        grid-template-columns: 1fr;
      }

      .stat-card {
        border-right: 0;
        border-bottom: 1px solid var(--scr-border-soft, rgba(165, 143, 255, 0.12));
      }

      .stat-card:last-child {
        border-bottom: 0;
      }

      .finding-head {
        flex-direction: column;
      }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReviewCenterPage implements OnInit {
  readonly tr = uiText;
  translateAll(lines: readonly string[]): string { return lines.map(line => uiText(line)).join(' '); }

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly projects = inject(ProjectRepository);
  private readonly documents = inject(DocumentRepository);
  private readonly review = inject(NarrativeReviewService);
  private readonly gamification = inject(GamificationActivityService);
  readonly mascots = inject(MascotService);
  private readonly rewards = inject(RewardPersonalizationService);

  readonly projectId = this.route.snapshot.paramMap.get('projectId') ?? '';
  readonly loading = signal(true);
  readonly refreshing = signal(false);
  readonly error = signal('');
  readonly project = signal<Project | null>(null);
  readonly documentTitles = signal<Record<string, string>>({});
  readonly documentVersions = signal<ReadonlyMap<string, number>>(new Map());
  readonly removedDocumentIds = signal<ReadonlySet<string>>(new Set());
  readonly unavailableDocumentIds = signal<ReadonlySet<string>>(new Set());
  readonly documentReviewTimes = signal<ReadonlyMap<string, string>>(new Map());
  readonly coverage = signal<FindingCoverageReport | null>(null);
  readonly openFindings = signal<NarrativeReviewFinding[]>([]);
  readonly historyFindings = signal<NarrativeReviewFinding[]>([]);
  readonly busyFindingId = signal<string | null>(null);
  readonly lastSource = signal<string | null>(null);
  readonly notice = signal('');

  /** Severity filter over the loaded findings. `all` shows everything. */
  readonly severityFilter = signal('all');

  readonly openCount = computed(() => this.openFindings().length);
  readonly historyCount = computed(() => this.historyFindings().length);
  readonly openDocuments = computed(() => new Set(this.openFindings().map(item => item.documentId)).size);
  readonly folioVariant = computed<MascotVisualVariant>(() => {
    if (this.folioState() !== 'HATCHED') return 'egg-closed';
    if (this.error() || this.openCount() > 0) return 'concerned';
    if (this.refreshing()) return 'thinking';
    return 'happy';
  });

  readonly visibleFindings = computed(() => {
    const filter = this.severityFilter();
    if (filter === 'all') return this.openFindings();
    return this.openFindings().filter(finding => finding.severity === filter);
  });

  /**
   * Only offers severities that are actually present, so the writer never
   * taps a filter that turns the panel blank.
   */
  readonly severityChips = computed<FilterChip[]>(() => {
    const findings = this.openFindings();
    if (!findings.length) return [];

    const present = SEVERITY_ORDER.filter(
      severity => findings.some(finding => finding.severity === severity),
    );

    return [
      { key: 'all', get label(){return uiText("Todos");}, count: findings.length },
      ...present.map(severity => ({
        key: severity,
        label: narrativeReviewSeverityLabel(severity),
        count: findings.filter(finding => finding.severity === severity).length,
      })),
    ];
  });

  /** Semantic, subdued tones — a review panel must not read like an alarm. */
  severityTone(severity: NarrativeReviewSeverity): StatusTone {
    if (severity === 'HIGH') return 'danger';
    if (severity === 'MEDIUM') return 'warning';
    return 'info';
  }

  narrativeReviewTypeLabel = narrativeReviewTypeLabel;
  narrativeReviewSeverityLabel = narrativeReviewSeverityLabel;
  narrativeReviewStatusLabel = narrativeReviewStatusLabel;

  async ngOnInit(): Promise<void> {
    // Folio is contextual decoration; its network read never blocks findings.
    void Promise.all([this.mascots.initialize(), this.rewards.initialize()]);
    await this.load();
  }

  folioState(): MascotState {
    return this.mascots.folio()?.state ?? 'EGG';
  }

  folioAccessoryTokens(): readonly string[] {
    return this.mascots.equippedAccessoryTokens('FOLIO', this.rewards.library()?.definitions);
  }

  documentTitle(documentId: string): string {
    return this.documentTitles()[documentId] ?? documentId.slice(0, 8);
  }

  unifiedFinding(finding: NarrativeReviewFinding) {
    return projectNarrativeReviewFinding(finding, {
      currentDocumentVersions: this.documentVersions(),
      removedDocumentIds: this.removedDocumentIds(),
      unavailableDocumentIds: this.unavailableDocumentIds(),
      documentValidatedAt: this.documentReviewTimes(),
    });
  }

  findingOriginLabel(finding: NarrativeReviewFinding): string {
    return this.unifiedFinding(finding).uncertainty.method === 'EXTERNAL_REVIEW'
      ? 'Revisión externa · Python'
      : 'Análisis heurístico local';
  }

  findingFreshnessLabel(finding: NarrativeReviewFinding): string {
    return {
      CURRENT: 'fuente vigente',
      MODIFIED: 'fuente modificada desde la revisión',
      DELETED: 'fuente eliminada',
      UNAVAILABLE: 'vigencia no disponible',
      UNKNOWN: 'vigencia desconocida',
    }[this.unifiedFinding(finding).freshness];
  }

  coverageLabel(state: FindingCoverageReport['state']): string {
    return {
      ANALYZED_EMPTY: 'Analizado sin hallazgos',
      ANALYZED_WITH_FINDINGS: 'Analizado con hallazgos',
      PARTIAL: 'Análisis parcial',
      NOT_ANALYZED: 'No analizado completamente',
      STALE: 'Análisis obsoleto',
      FAILED: 'Cobertura no disponible',
    }[state];
  }

  async load(): Promise<void> {
    if (!this.projectId) {
      this.error.set(uiText("No se recibió un proyecto válido."));
      this.loading.set(false);
      return;
    }

    this.refreshing.set(true);
    this.error.set('');
    try {
      const [projectResult, documentPage, open, history] = await Promise.all([
        this.projects.get(this.projectId),
        this.documents.list({ projectId: this.projectId, pageSize: 50 }),
        this.review.listProjectOpenFindings(this.projectId, 100),
        this.review.listProjectHistory(this.projectId, 100),
      ]);
      this.project.set(projectResult.project);
      this.documentTitles.set(
        Object.fromEntries(documentPage.items.map(document => [document.id, document.title])),
      );
      const documentVersions = new Map(documentPage.items.map(document => [document.id, document.version]));
      this.documentVersions.set(documentVersions);
      this.openFindings.set(open);
      this.historyFindings.set(history.filter(item => item.status !== 'OPEN'));
      const referencedDocumentIds = new Set([...open, ...history].map(finding => finding.documentId));
      const missingFromPage = [...referencedDocumentIds].filter(id => !documentVersions.has(id));
      this.removedDocumentIds.set(documentPage.hasMore ? new Set() : new Set(missingFromPage));
      this.unavailableDocumentIds.set(documentPage.hasMore ? new Set(missingFromPage) : new Set());
      this.lastSource.set(open[0]?.source ?? history[0]?.source ?? null);
      try {
        const runs = await this.review.listRecentRuns(this.projectId, 1_000);
        const currentVersions = this.documentVersions();
        const validatedAt = new Map<string, string>();
        for (const run of runs) {
          if (currentVersions.get(run.documentId) !== run.documentVersion || validatedAt.has(run.documentId)) continue;
          validatedAt.set(run.documentId, run.analyzedAt.toISOString());
        }
        this.documentReviewTimes.set(validatedAt);
        this.coverage.set(deriveNarrativeReviewCoverage({
          projectId: this.projectId,
          documents: documentPage.items.map(document => ({ id: document.id, version: document.version, plainText: document.plainText })),
          runs,
          hasMoreDocuments: documentPage.hasMore,
          runsTruncated: runs.length >= 1_000,
        }));
        this.lastSource.set(open[0]?.source ?? runs[0]?.source ?? history[0]?.source ?? null);
      } catch {
        this.documentReviewTimes.set(new Map());
        this.coverage.set(deriveNarrativeReviewCoverage({
          projectId: this.projectId,
          documents: documentPage.items.map(document => ({ id: document.id, version: document.version, plainText: document.plainText })),
          runs: [],
          hasMoreDocuments: documentPage.hasMore,
          failed: true,
        }));
      }
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.loading.set(false);
      this.refreshing.set(false);
    }
  }

  openDocument(documentId: string): void {
    void this.router.navigate(['/projects', this.projectId, 'documents', documentId]);
  }

  async acceptFinding(finding: NarrativeReviewFinding): Promise<void> {
    await this.updateFinding(finding, 'ACCEPTED');
  }

  async dismissFinding(finding: NarrativeReviewFinding): Promise<void> {
    await this.updateFinding(finding, 'DISMISSED');
  }

  /** Aparta la sugerencia sin cerrarla. No concede XP: no se resolvió nada. */
  async postponeFinding(finding: NarrativeReviewFinding): Promise<void> {
    await this.updateFinding(finding, 'LATER');
  }

  private async updateFinding(
    finding: NarrativeReviewFinding,
    status: 'ACCEPTED' | 'DISMISSED' | 'LATER',
  ): Promise<void> {
    if (this.busyFindingId()) return;
    this.busyFindingId.set(finding.id);
    this.error.set('');
    try {
      let saved: NarrativeReviewFinding;
      if (status === 'ACCEPTED') saved = await this.review.markAccepted(this.projectId, finding.id);
      else if (status === 'LATER') saved = await this.review.markLater(this.projectId, finding.id);
      else saved = await this.review.markDismissed(this.projectId, finding.id);

      this.openFindings.update(items => items.filter(item => item.id !== finding.id));
      this.historyFindings.update(items => [saved, ...items].slice(0, 100));

      // Posponer no otorga progreso: el hallazgo sigue vivo y sin resolver.
      // Dar XP por apartarlo convertiría la lista en algo que conviene vaciar
      // sin leer, que es justo lo contrario de para qué existe.
      if (status === 'LATER') return;

      const result = await this.gamification.syncAuthoritativeProgress('REVISION_RESOLVED');
      if (result?.xpGained || result?.unlockedRewards.length) {
        this.notice.set(
          [
            result.xpGained ? `+${result.xpGained} XP` : null,
            result.unlockedRewards.length
              ? `Desbloqueaste ${result.unlockedRewards.map(item => item.name).join(', ')}`
              : null,
          ].filter(Boolean).join(' · '),
        );
      }
      this.lastSource.set(saved.source);
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.busyFindingId.set(null);
    }
  }

  releaseFocus(): void {
    const active = document.activeElement;
    if (active instanceof HTMLElement) active.blur();
  }
}
