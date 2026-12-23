import {LocalizedNumberPipe} from '../../shared/i18n/localized-format.pipe';
import {uiText} from '../../shared/i18n/ui-locale';
import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { IonContent } from '@ionic/angular/standalone';

import { ProjectRepository, humanError } from '../../core/services';
import { WritingRepository } from '../../data/repositories/writing.repository';
import { SupabaseWritingRepository } from '../../data/supabase/supabase-writing.repository';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { VisualAssetComponent } from '../../shared/components/visual-asset.component';
import { EmptyStateComponent } from '../../shared/design-system/empty-state.component';
import {
  PageHeaderComponent,
  ProgressBarComponent,
  ProjectCoverComponent,
} from '../../shared/design-system/primitives';
import { ShellStateService } from '../../shared/shell/shell-state.service';
import { ScriptoriaMotionService } from '../../shared/motion/scriptoria-motion.service';
import { Project } from '../../shared/models';
import { WritingEngineService } from '../writing-engine/writing-engine.service';
import { NarrativeDocument } from './document.models';

interface WriterTarget {
  readonly project: Project;
  readonly document: NarrativeDocument | null;
  readonly openRevisionMarks: number;
}

/**
 * "Escritor Mode" as a global destination.
 *
 * The reference treats Writer Mode as a first-class place, not a route buried
 * under a project. This page resolves where the writer actually left off —
 * across their real projects — and hands straight over to the editor. When
 * there is nothing to resume it offers the shortest path to somewhere to
 * write rather than a dead end.
 */
@Component({
  selector: 'app-writer-entry',
  standalone: true,
  imports: [LocalizedNumberPipe, 
    DecimalPipe,
    RouterLink,
    IonContent,
    ScriptoriaIconComponent,
    VisualAssetComponent,
    EmptyStateComponent,
    PageHeaderComponent,
    ProgressBarComponent,
    ProjectCoverComponent,
  ],
  providers: [{ provide: WritingRepository, useExisting: SupabaseWritingRepository }],
  template: `
    <ion-content [fullscreen]="true">
    <div class="scr-page is-narrow writer-entry" data-scr-motion-page="writer-entry">
      <div class="writer-atmosphere" aria-hidden="true" data-scr-motion-node="ambient"><app-visual-asset assetKey="writerPortalAtmosphere" [priority]="true" /></div>
      <app-page-header
        data-scr-motion-node="heading"
        [heading]="tr('Escritor Mode')"
        [eyebrow]="tr('Sesión de escritura')"
        icon="pen-tool"
        [subheading]="tr('Retoma exactamente donde lo dejaste.')"
      />

      @if (loading()) {
        <div class="resume-card is-loading" aria-busy="true">
          <span class="scr-visually-hidden">{{ tr('Buscando tu última página…') }}</span>
        </div>
      } @else if (error(); as message) {
        <app-empty-state
          [heading]="tr('No pudimos abrir tu escritorio')"
          [message]="message"
          icon="alert-triangle"
          [actionLabel]="tr('Reintentar')"
          (action)="resolve()"
        />
      } @else if (targets().length) {
        @for (target of targets(); track target.project.id) {
          <article class="resume-card" data-scr-motion-node="card" data-scr-motion-hover>
            <a class="resume-cover" [routerLink]="['/projects', target.project.id]" [attr.aria-label]="tr('Abrir proyecto {p0}', {p0: target.project.title})" data-scr-motion-press>
              <app-project-cover
                [url]="target.project.coverUrl"
                [icon]="target.project.icon"
                [tint]="target.project.primaryColor"
              />
            </a>

            <div class="resume-body">
              <p class="scr-eyebrow">{{ workspaceLabel(target.project) }} · {{ target.project.title }}</p>

              <h2>{{ target.document?.title || tr('Sin capítulo abierto') }}</h2>

              <p class="resume-meta">
                @if (target.document) {
                  <span>{{ tr('{p0} palabras', {p0: (target.document.wordCount | scrNumber)}) }}</span>
                }
                @if (target.openRevisionMarks > 0) {
                  <span class="needs-work">
                    <app-icon name="alert-circle" size="13" />
                    {{ tr('{p0} marcas por revisar', {p0: (target.openRevisionMarks)}) }}</span>
                }
              </p>

              <app-progress-bar
                [value]="target.project.progress"
                [label]="tr('Progreso de la obra')"
                [showValue]="true"
                [ariaLabel]="tr('Progreso de {p0}', {p0: (target.project.title)})"
              />

              <div class="resume-actions">
                @if (target.document) {
                  <a
                    class="scr-button is-primary"
                    [routerLink]="['/projects', target.project.id, 'documents', target.document.id]"
                    [queryParams]="toolQuery"
                    data-scr-motion-press
                  >
                    <app-icon name="feather" size="16" />
                    
                    {{ tr('Continuar escribiendo') }}
                  </a>
                } @else {
                  <a
                    class="scr-button is-primary"
                    [routerLink]="['/projects', target.project.id, 'documents']"
                    data-scr-motion-press
                  >
                    <app-icon name="plus" size="16" />
                    
                    {{ tr('Empezar un capítulo') }}
                  </a>
                }

                <a class="scr-button is-ghost" [routerLink]="['/projects', target.project.id]" data-scr-motion-press>
                  
                  {{ tr('Abrir el estudio') }}
                  <app-icon name="arrow-right" size="15" />
                </a>
              </div>
            </div>
          </article>
        }
      } @else {
        <app-empty-state
          [heading]="tr('Aún no hay nada que escribir')"
          [message]="tr('Crea una obra y Scriptoria recordará siempre tu última página.')"
          asset="emptyDocuments"
          icon="feather"
          [actionLabel]="tr('Crear un proyecto')"
          [actionRoute]="['/projects', 'new', 'type']"
        />
      }
    </div>
    </ion-content>
  `,
  styles: [`
    /* ion-content is this route's only vertical scroller: the shell slot it
       sits in is overflow:hidden and Ionic locks the document body. */
    ion-content { flex: 1 1 auto; width: 100%; min-height: 0; }

    /* overflow-x: clip, not hidden — hidden would turn this into a scroll
       container and take the vertical scroll back from ion-content. The
       atmosphere layer is inset -24px on both sides. */
    .writer-entry { position:relative;isolation:isolate;display: grid; align-content: start; gap: var(--scr-space-4); overflow-x: clip; }
    .writer-entry>:not(.writer-atmosphere){position:relative;z-index:1}.writer-atmosphere{position:absolute;z-index:-1;inset:-24px -24px auto;height:230px;overflow:hidden;border-radius:0 0 var(--scr-radius-xl) var(--scr-radius-xl);opacity:.19;mask-image:linear-gradient(180deg,black 0%,transparent 92%);filter:saturate(.72) contrast(.9);pointer-events:none}

    .resume-card {
      display: grid;
      grid-template-columns: 120px 1fr;
      gap: var(--scr-space-5);
      padding: var(--scr-space-5);
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-lg);
      background: var(--scr-panel-bg);
    }

    .resume-card.is-loading {
      min-height: 200px;
      opacity: .5;
      animation: resume-pulse 1.5s var(--scr-ease) infinite;
    }

    @keyframes resume-pulse { 50% { opacity: .25; } }

    .resume-body { display: grid; align-content: start; gap: var(--scr-space-3); min-width: 0; }

    .resume-body h2 {
      font-family: var(--scr-font-display);
      font-size: 1.3rem;
      font-weight: var(--scr-weight-semibold);
      line-height: var(--scr-leading-tight);
    }

    .resume-meta {
      display: flex;
      flex-wrap: wrap;
      gap: var(--scr-space-3);
      color: var(--scr-text-secondary);
      font-size: var(--scr-type-micro);
    }

    .needs-work { display: inline-flex; align-items: center; gap: 4px; color: var(--scr-warning); }

    .resume-actions { display: flex; flex-wrap: wrap; gap: var(--scr-space-2); margin-top: var(--scr-space-1); }

    @media (max-width: 620px) {
      .resume-card { grid-template-columns: 84px 1fr; gap: var(--scr-space-4); padding: var(--scr-space-4); }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WriterEntryPage implements OnInit {
  readonly tr = uiText;

  private readonly route=inject(ActivatedRoute);
  readonly toolQuery=this.route.snapshot.queryParamMap.get('herramienta') ? {herramienta:this.route.snapshot.queryParamMap.get('herramienta')} : {};
  private readonly projects = inject(ProjectRepository);
  private readonly writing = inject(WritingRepository);
  private readonly shell = inject(ShellStateService);
  private readonly motion = inject(ScriptoriaMotionService);
  private readonly writingEngine = inject(WritingEngineService);

  readonly loading = signal(true);
  readonly error = signal('');
  readonly targets = signal<WriterTarget[]>([]);

  workspaceLabel(project: Project): string {
    return this.writingEngine.workspaceFor(project).label;
  }

  ngOnInit(): void {
    void this.resolve();
  }

  async resolve(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      const projects = await this.projects.list({ status: 'ACTIVE', sort: 'UPDATED' });
      this.shell.recentProjects.set(projects);

      // Only the three most recent projects get a resume lookup — the goal is
      // to get the writer back to work, not to enumerate the whole library.
      const candidates = projects.slice(0, 3);
      const resolved = await Promise.all(
        candidates.map(async project => {
          try {
            const target = await this.writing.continueTarget(project.id);
            return {
              project,
              document: target?.document ?? null,
              openRevisionMarks: target?.openRevisionMarks ?? 0,
            } satisfies WriterTarget;
          } catch {
            return { project, document: null, openRevisionMarks: 0 } satisfies WriterTarget;
          }
        }),
      );

      this.targets.set(resolved);
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.loading.set(false);
      this.motion.refreshActivePage();
    }
  }
}
