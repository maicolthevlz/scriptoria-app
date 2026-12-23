import {LocalizedDatePipe} from '../../shared/i18n/localized-format.pipe';
import {uiText} from '../../shared/i18n/ui-locale';
import { AdvancedSectionComponent } from '../../shared/components/advanced-section.component';
import {QuickIdeaComposerService} from '../ideas/quick-idea-fab.component';
import { CommonModule, DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { IonContent, IonSpinner } from '@ionic/angular/standalone';
import { Subscription } from 'rxjs';

import { humanError, ProjectRepository, SessionService } from '../../core/services';
import { ManuscriptCollaborationRepository, ManuscriptRole } from '../../data/repositories/manuscript-collaboration.repository';
import {entityNavigationRoute,resolveEntityNavigation} from '../../data/repositories/entity-navigation';
import { DocumentRepository } from '../../data/repositories/document.repository';
import { EntityRepository } from '../../data/repositories/entity.repository';
import { WritingRepository } from '../../data/repositories/writing.repository';
import { ProjectContextRepository } from '../../data/repositories/project-context.repository';
import { SupabaseWritingRepository } from '../../data/supabase/supabase-writing.repository';
import { StoryCompilerSourceRepository } from '../../data/repositories/story-compiler-source.repository';
import { StoryCompilerRepository } from '../../data/repositories/story-compiler.repository';
import { SupabaseStoryCompilerSourceRepository } from '../../data/supabase/supabase-story-compiler-source.repository';
import { SupabaseStoryCompilerRepository } from '../../data/supabase/supabase-story-compiler.repository';
import {
  StructuredEditorChange,
  StructuredEditorComponent,
  StructuredEditorSelection,
} from '../../shared/components/structured-editor.component';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { NarrativeEntity } from '../entities/entity.models';
import { EntityLinkRequest, WriterLinksPanelComponent } from './writer-links-panel.component';
import { WriterHistoryPanelComponent } from './writer-history-panel.component';
import { SceneMemoryComponent } from '../project-context/scene-memory.component';
import { DialogueLensComponent } from '../project-context/dialogue-lens.component';
import { LensCandidate, WriterMoment, chooseVoice, spendsBudget } from '../project-context/lens-arbiter';
import { measureFor, metreWarning } from '../writing-engine/format-measure';
import { BrandOrchestratorService } from '../../shared/motion/brand/brand-orchestrator.service';
import { WritingProfile } from '../writing-engine/writing-engine.models';
import { EditorExperienceConfig, resolveEditorExperience } from '../writing-engine/editor-experience.models';
import {
  AssistantApplyEvent,
  WritingAssistantPanelComponent,
} from '../assistant/writing-assistant-panel.component';
import { WritingAssistantAction, WritingAssistantSelection } from '../assistant/writing-assistant.models';
import { WritingAssistantService } from '../assistant/writing-assistant.service';
import { NarrativeContextRuntimeService } from '../assistant/narrative-context-runtime.service';
import { AssistantContextRefreshGate } from '../assistant/assistant-context-refresh-gate';
import type { NarrativeContext } from '../assistant/narrative-context.models';
import { AssistantMemoryService } from '../assistant/assistant-memory.service';
import { StoryCompilerBackgroundService } from '../story-compiler/story-compiler.background.service';
import { StoryCompilerService } from '../story-compiler/story-compiler.service';
import { NarrativeInspectorComponent } from '../story-compiler/narrative-inspector.component';
import {SmartReferencePopoverComponent} from '../writing-surface/smart-reference-popover.component';
import type {SmartMentionActivation} from '../writing-surface/smart-mention.plugin';
import type {ReferenceCandidate} from '../writing-surface/writing-surface.models';
import {readSmartWriterState,mergeSmartWriterState,type SmartWriterState,type AnchoredWriterNote} from './smart-writer-state';
import type {SmartWriterFeature} from '../gamification/smart-writer-features';
import {ensureReferenceType} from '../writing-surface/reference-type';
import {SmartStudioComponent} from './smart-studio.component';
import {studioFeature,type SmartStudioTool} from './smart-studio.models';
import { discreetContinuityCandidate } from '../story-compiler/discreet-continuity';

/**
 * Cuánto silencio cuenta como pausa.
 *
 * Doce segundos: más que la pausa de pensar la frase siguiente, menos que
 * levantarse a por café. Más corto y el aviso salta a mitad de párrafo, que es
 * justo lo que el árbitro existe para impedir.
 */
const IDLE_PAUSE_MS = 12_000;
import { ContextualPinsComponent } from '../project-context/contextual-pins.component';
import {
  SESSION_INTENTS,
  SessionIntent,
  modeForIntent,
  summarizeSession,
} from './session-intent.models';
import { SessionIntentStore } from './session-intent.store';
import { OfflineSaveQueued } from '../../data/supabase/offline-aware-document.repository';
import { Capacitor } from '@capacitor/core';
import { knownOffline } from '../../data/supabase/offline-save-policy';
import { SyncEngineService } from '../offline/sync-engine.service';
import { OfflineStoreService } from '../offline/offline-store.service';
import { isPending } from '../offline/pending-document';
import { AmbienceService } from '../../shared/sound/ambience.service';
import { AmbiencePanelComponent } from '../../shared/sound/ambience-panel.component';
import { ContinuityNote, noteToShow, shouldAskForNote } from './continuity-note';
import { ContinuityNoteStore } from './continuity-note.store';
import { SprintRoomComponent } from '../writing-engine/sprint-room.component';
import { DeskPreset, DESK_PRESETS, WriterToolState, writerToolState } from './writing-reward-tools.models';
import { WritingToolAction } from './writing-reward-tool.component';
import { EDITOR_REWARD_TOOL_KEYS } from './progression-tools.component';
import { ProgressionFeature } from '../gamification/progression-catalog';
import { intentLabel } from './session-intent.models';
import { DraftBranchesPanelComponent, BranchCreateRequest } from './draft-branches-panel.component';
import { textDocumentJson } from '../offline/offline.models';
import { canRestoreDocumentVersion, persistedDocumentSnapshot, versionRestoreInput } from './document-version-comparison';
import {
  BranchState,
  DraftBranch,
  createBranch as addBranch,
  deleteBranch as removeBranch,
  emptyBranchState,
  promoteBranch as promote,
  readBranchState,
  writeBranchState,
} from './draft-branch.models';
import { GamificationActivityService } from '../gamification/gamification-activity.service';
import { ProgressionAccessService } from '../gamification/progression-access.service';
import { ProgressionToolsComponent } from './progression-tools.component';
import { GamificationEventType } from '../gamification/gamification.models';
import { RewardPersonalizationService } from '../gamification/reward-personalization.service';
import { ScriptoriaMotionService } from '../../shared/motion/scriptoria-motion.service';
import { GestureNavigationService } from '../../shared/navigation/gesture-navigation.service';
import { GlobalSettingsService } from '../settings/global-settings.service';
import { WritingLocale } from '../../shared/i18n/scriptoria-i18n.models';
import {
  NarrativeReviewFinding,
  NarrativeReviewRequest,
  narrativeReviewSeverityLabel,
  narrativeReviewStatusLabel,
  narrativeReviewTypeLabel,
} from '../revision/narrative-review.models';
import { NarrativeReviewService } from '../revision/narrative-review.service';
import { AdPolicyService } from '../monetization/ad-policy.service';
import { AutoBackupService } from '../archive/auto-backup.service';
import { DictationPort, DictationResult } from '../writing-surface/dictation.port';
import { segmentDictation } from '../writing-surface/dictation.models';
import { UnlinkedMention, findUnlinkedMentions } from '../writing-surface/entity-mentions';
import { SuggestionMenuComponent } from '../writing-surface/suggestion-menu.component';
import { ChapterImagesComponent } from './chapter-images.component';
import {
  SpecializedEditorSurfaceComponent,
  TimelineEventRequest,
} from './specialized-editor-surface.component';
import {
  SpecializedEditorState,
  readSpecializedEditorState,
  writeSpecializedEditorState,
} from './specialized-editor-state';
import { ReferenceSuggestionService } from '../writing-surface/reference-suggestion.service';
import { WritingSurfaceController } from '../writing-surface/writing-surface.controller';
import { SuggestionState } from '../writing-surface/suggestion.plugin';
import { ProjectTagRepository } from '../../data/repositories/project-tag.repository';
import { TimelineRepository } from '../../data/repositories/timeline.repository';
import {
  ReferenceKind,
  SlashCommandId,
  collectReferences,
  collectTags,
  typeKeyForKind,
} from '../writing-surface/writing-surface.models';
import {
  DocumentEntityLink,
  DocumentVersion,
  EMPTY_STRUCTURED_DOCUMENT,
  NarrativeDocument,
  SaveDocumentInput,
  StructuredContent,
  WritingStatus,
  documentMetrics,
  documentStatusForWriting,
} from './document.models';
import { TimelineEvent } from '../timeline/timeline.models';
import {
  DocumentRevisionMark,
  REVISION_REASON_OPTIONS,
  RevisionChecklistItem,
  RevisionReason,
  WRITING_STATUS_OPTIONS,
  WritingMode,
  WritingSession,
  activeTimeLabel,
  shouldCountWritingSecond,
  writingSessionProgress,
} from './writing.models';

type SaveState = 'idle' | 'saving' | 'saved' | 'error' | 'offline';

/** One row of the manuscript's table of contents, flattened with its depth. */
interface StructureNode {
  readonly document: NarrativeDocument;
  readonly depth: number;
}

/**
 * Cada motivo dice qué puede hacer el escritor, no qué falló por dentro.
 * Tipado cerrado en vez de `Record<string, string>`: así el compilador exige
 * un mensaje para cada motivo que el puerto puede devolver, y ninguno se
 * queda sin texto.
 */
const DICTATION_REASONS: Record<NonNullable<DictationResult['reason']>, string> = {
  unsupported: 'El dictado solo funciona en la app instalada.',
  denied: 'Sin permiso de micrófono no puedo escuchar.',
  empty: 'No escuché nada. Prueba otra vez.',
  failed: 'El dictado se cortó. Puedes volver a intentarlo.',
};

@Component({
  standalone: true,
  styleUrls: ['./specialized-writing-page.scss'],
  imports: [LocalizedDatePipe, AdvancedSectionComponent, AmbiencePanelComponent,
    CommonModule,
    DatePipe,
    ReactiveFormsModule,
    RouterLink,
    IonContent,
    IonSpinner,
    StructuredEditorComponent,
    SprintRoomComponent,
    WriterLinksPanelComponent,
    WriterHistoryPanelComponent,
    SceneMemoryComponent,
    DialogueLensComponent,
    ContextualPinsComponent,
    DraftBranchesPanelComponent,
    SuggestionMenuComponent,
    ChapterImagesComponent,
    SpecializedEditorSurfaceComponent,
    ScriptoriaIconComponent,
    WritingAssistantPanelComponent,
    NarrativeInspectorComponent,
    ProgressionToolsComponent,
    SmartReferencePopoverComponent,
    SmartStudioComponent,
  ],
  providers: [
    { provide: WritingRepository, useExisting: SupabaseWritingRepository },
    StoryCompilerService,
    StoryCompilerBackgroundService,
    { provide: StoryCompilerSourceRepository, useClass: SupabaseStoryCompilerSourceRepository },
    { provide: StoryCompilerRepository, useClass: SupabaseStoryCompilerRepository },
  ],
  template: `
    <ion-content [fullscreen]="true">
      @if (collaborationNotice()) {
        <aside class="coedit-notice" role="status" style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:12px 18px;border-bottom:1px solid var(--scr-border);background:var(--scr-surface);overflow-wrap:anywhere">
          {{ collaborationNotice() }}
          @if (remoteRevision() && manuscriptRole()) { <button type="button" class="button-secondary" (click)="loadRemoteRevision()" [disabled]="saveState() !== 'saved'">{{ tr('Abrir revisión sincronizada') }}</button> }
          @if (smartAccountMatches() && !canWriteManuscript() && saveState() !== 'saved') { <button type="button" class="button-secondary" (click)="exportUnsavedRecovery()">{{ tr('Exportar mi borrador') }}</button> }
        </aside>
      }
      @if (!manuscriptRole() && !loading()) {
        <section style="padding:24px"><h1>{{ tr('Acceso al manuscrito') }}</h1><p role="alert">{{ error() || collaborationNotice() }}</p><a [routerLink]="['/projects',projectId,'proteccion']">{{ tr('Abrir recuperación local') }}</a></section>
      }
      @if (manuscriptRole() || loading()) {
      <div
        class="editor-page"
        [attr.data-editor-experience]="editorExperience().key"
        [class.writer-mode]="writerMode()"
        [class.focus-mode]="focusMode()"
        [class.session-running]="session()"
        [class.save-in-flight]="saveState() === 'saving'"
        [class.save-failed]="saveState() === 'error'"
        [class.experience-novel]="editorExperience().key === 'NOVEL' || editorExperience().key === 'FANFICTION'"
        [class.experience-visual]="editorExperience().key === 'WEBTOON' || editorExperience().key === 'COMIC'"
        [class.experience-script]="editorExperience().key === 'SCREENPLAY' || editorExperience().key === 'STAGE_PLAY'"
        [class.experience-research]="editorExperience().key === 'NON_FICTION' || editorExperience().key === 'ESSAY' || editorExperience().key === 'MEMOIR'"
        [class.experience-verse]="editorExperience().key === 'POETRY' || editorExperience().key === 'LYRICS'"
        [attr.data-writer-ambient]="writerAmbient()"
        [attr.data-ambient-enabled]="ambientEffectsEnabled()"
        [style.--writer-project-accent]="projectAccent()"
        data-scr-motion-page="writer"
      >
        <div class="writer-atmosphere" aria-hidden="true" data-scr-motion-node="ambient">
          @if (projectBackdrop()) {
            <img [src]="projectBackdrop()" alt="" />
          }
          <span class="atmosphere-orbit orbit-one"></span>
          <span class="atmosphere-orbit orbit-two"></span>
        </div>

        <header class="writer-toolbar" data-scr-motion-node="heading">
          <a
            class="back-link"
            [routerLink]="['/projects', projectId, 'documents']"
            [queryParams]="{ view: document()?.documentType }"
            [attr.aria-label]="tr('Volver al manuscrito')"
            (click)="releaseFocus()"
          >
            ← <span>{{ document()?.documentType === 'SCENE' ? tr('Escenas') : tr('Capítulos') }}</span>
          </a>

          <div class="mode-switch" role="group" [attr.aria-label]="tr('Etapa de escritura')">
            <button
              type="button"
              [class.active]="writingMode() === 'FIRST_DRAFT'"
              (click)="setWritingMode('FIRST_DRAFT')"
            >
              
              {{ tr('Primer borrador') }}
            </button>
            <button
              type="button"
              [class.active]="writingMode() === 'REVISION'"
              (click)="setWritingMode('REVISION')"
            >
              
              {{ tr('Revisión') }}
              @if (openRevisionCount()) {
                <span class="counter">{{ openRevisionCount() }}</span>
              }
            </button>
          </div>

          <div class="toolbar-actions">
            <app-ambience-panel />
            <button type="button" class="quiet-button" [attr.aria-expanded]="progressionToolsOpen()" (click)="progressionToolsOpen.set(!progressionToolsOpen())">{{ tr('Herramientas') }}</button>
            @if (dictationAvailable()) {
              <button
                type="button"
                class="quiet-button dictate"
                [class.active]="dictating()"
                (click)="dictate()"
                [attr.aria-pressed]="dictating()"
                [title]="dictating() ? tr('Detener el dictado') : tr('Dictar. Los nombres de tu obra se enlazan solos')"
              >
                <app-icon [name]="dictating() ? 'square' : 'mic'" size="15" />
                {{ dictating() ? tr('Escuchando…') : tr('Dictar') }}
              </button>
            }
            <button
              type="button"
              class="quiet-button assistant-toggle"
              [class.active]="assistantOpen()"
              (click)="openAssistant()"
              [attr.aria-pressed]="assistantOpen()"
              [title]="tr('Abrir el Taller IA')"
            >
              <app-icon name="sparkles" size="15" />
              
              {{ tr('Asistente') }}
            </button>
            <details class="writer-options" #writerOptions (keydown.escape)="writerOptions.open=false"><summary [attr.aria-label]="tr('Más opciones de escritura')">{{ tr('Más') }}</summary><div class="writer-options-menu"><button type="button" (click)="quickIdeas.show(projectId);writerOptions.open=false">{{ tr('Capturar idea rápida') }}</button><button
              type="button"
              class="quiet-button compiler-toggle"
              (click)="openStoryCompiler()"
              [attr.aria-label]="tr('Guardar el capítulo y revisar la coherencia de toda la historia')"
              [title]="tr('Guardar el capítulo y revisar la coherencia de toda la historia')"
            >
              <app-icon name="scan-search" size="15" />
              
              {{ tr('Integridad') }}
            </button>
            <button
              type="button"
              class="quiet-button typewriter-toggle"
              [class.active]="typewriterMode()"
              (click)="toggleTypewriter()"
              [attr.aria-pressed]="typewriterMode()"
              [title]="tr('Mantener la línea activa en el centro')"
            >
              
              {{ tr('Typewriter') }}
            </button>
            <button
              type="button"
              class="quiet-button"
              [class.active]="focusMode()"
              (click)="toggleFocus()"
              [attr.aria-pressed]="focusMode()"
            >
              {{ focusMode() ? tr('Salir de foco') : tr('Focus') }}
            </button>
            <button
              type="button"
              class="writer-button"
              [class.active]="writerMode()"
              (click)="toggleWriterMode()"
              [attr.aria-pressed]="writerMode()"
            >
              {{ writerMode() ? tr('Salir del modo escritor') : tr('Modo escritor') }}
            </button>
</div></details>          </div>
        </header>

        @if (progressionToolsOpen()) {
          <app-progression-tools [text]="livePlainText() || currentPlainText()"
            [notes]="writerForm.controls.notes.value" [richEditor]="!!structuredEditor"
            [initialTool]="requestedTool()" [words]="wordCount()" [sessionWords]="sessionWords()"
            [activeSeconds]="(session()?.activeSeconds ?? 0) + localActiveSeconds()"
            [session]="session()" [lastSession]="lastCompletedSession()"
            [projectId]="projectId" [documentId]="documentId" [toolState]="writerTools()"
            (toolStateChange)="updateWriterTools($event)" (toolAction)="applyWritingToolAction($event)"
            (notesChange)="writerForm.controls.notes.setValue($event)"
            [replacementPreview]="replacementPreview()" (replaceRequested)="replaceFromTools($event)" (replacementConfirmed)="confirmToolReplacement($event)" (smartAction)="activateSmartTool($event)" (studioAction)="openSmartStudio($event)" (closed)="progressionToolsOpen.set(false);replacementPreview.set(null)" />
          @if (progressionToolNotice()) {<p role="status">{{progressionToolNotice()}}</p>}
        }
        <app-writing-assistant-panel
          [open]="assistantOpen()"
          [projectId]="projectId"
          [documentId]="documentId"
          [projectTitle]="projectTitle()"
          [documentTitle]="document()?.title ?? ''"
          [writingLocale]="writingLocale()"
          [documentText]="livePlainText()"
          [selection]="assistantSelection()"
          [preferredAction]="assistantPreferredAction()"
          [characterNames]="assistantCharacterNames()"
          [locationNames]="assistantLocationNames()"
          [chapterTitles]="chapterTitles()"
          [narrativeContext]="assistantContext()"
          [contextRefreshing]="assistantContextRefreshing()"
          (closed)="assistantOpen.set(false)"
          (applied)="applyAssistant($event)"
        />

        @if (loading()) {
          <div class="center"><ion-spinner /></div>
        }

        @if (error()) {
          <p class="error" role="alert">{{ tr(error()) }}</p>
          <button type="button" class="button-secondary" (click)="exportUnsavedRecovery()">{{ tr('Descargar copia de emergencia del editor') }}</button>
        }

        @if (writerFeatureError()) {
          <aside class="feature-warning" role="status">
            <strong>{{ tr('Herramientas de escritura no disponibles') }}</strong>
            <span>{{ tr(writerFeatureError()) }}</span>
            <button type="button" (click)="reloadWriterFeatures()">{{ tr('Reintentar') }}</button>
          </aside>
        }

        <app-dialogue-lens
          [projectId]="projectId"
          [text]="livePlainText() || currentPlainText()"
          [muted]="!speaks('DIALOGUE')"
          (summaryChange)="dialogueSummary.set($event)"
          (dismissed)="dismissVoice()"
        />

        @if (speaks('UNLINKED_MENTIONS')) {
          <aside class="unlinked" aria-labelledby="unlinked-title">
            <p id="unlinked-title">
              <app-icon name="link" size="14" />
              {{ tr('{p0} La revisión de continuidad no ve esas menciones.', {p0: (voice()?.message)}) }}</p>
            <ul>
              @for (mention of unlinked(); track mention.entityId) {
                <li>
                  <div class="who">
                    <strong>{{ mention.name }}</strong>
                    <small>{{ mention.count }}&nbsp;{{ mention.count === 1 ? tr('vez') : tr('veces') }}</small>
                  </div>
                  <p class="excerpt">{{ mention.excerpt }}</p>
                  <div class="acts">
                    <button
                      type="button"
                      class="link-all"
                      [disabled]="linkingMention() === mention.entityId"
                      (click)="linkMention(mention)"
                    >
                      {{ linkingMention() === mention.entityId ? tr('Enlazando…') : tr('Enlazar todas') }}
                    </button>
                    <button type="button" (click)="dismissMention(mention)">{{ tr('Ahora no') }}</button>
                  </div>
                </li>
              }
            </ul>
          </aside>
        }

        @if (speaks('CONTINUITY')) {
          <aside class="continuity-notice" aria-labelledby="continuity-notice-title" role="status">
            <div>
              <strong id="continuity-notice-title">{{ tr('Continuidad') }}</strong>
              <p>{{ voice()?.message }}</p>
            </div>
            <div class="acts">
              <button type="button" class="review" (click)="reviewContinuityNotice()">{{ tr('Revisar') }}</button>
              <button type="button" (click)="dismissVoice()">{{ tr('Continuar escribiendo') }}</button>
            </div>
          </aside>
        }

        @if (dictationNotice()) {
          <aside class="dictation-notice" role="status">
            <app-icon name="mic" size="14" />
            <span>{{ dictationNotice() }}</span>
            <button type="button" (click)="dictationNotice.set('')" [attr.aria-label]="tr('Descartar')">×</button>
          </aside>
        }

        @if (progressionNotice()) {
          <aside class="progression-notice" role="status" data-scr-motion-anchor="progression" data-scr-motion-achievement-emblem>
            <strong>{{ tr('Progreso actualizado') }}</strong>
            <span>{{ progressionNotice() }}</span>
            <button type="button" (click)="progressionNotice.set('')" [attr.aria-label]="tr('Cerrar')">×</button>
          </aside>
        }

        @if (document(); as item) {
          @if (item.status === 'TRASHED') {
            <section class="trash-notice">
              <h1>{{ item.title }}</h1>
              <p>{{ tr('Este contenido está en la papelera.') }}</p>
              <button class="primary" type="button" (click)="restoreDocument()">{{ tr('Restaurar') }}</button>
            </section>
          } @else {
            <section class="document-heading" [class.visually-condensed]="focusMode()" data-scr-motion-node="heading">
              <form [formGroup]="headerForm">
                <div class="heading-meta">
                  <p class="eyebrow">
                    <span>{{ item.documentType === 'SCENE' ? tr('Escena') : tr('Capítulo') }}</span>
                    @if (projectTitle()) {
                      <a class="writer-project-context" [routerLink]="['/projects', projectId]" (click)="releaseFocus()">
                        <i aria-hidden="true"></i>
                        {{ projectTitle() }}
                        @if (writerMode()) { <small>{{ writerThemeName() }}</small> }
                      </a>
                    }
                  </p>
                  <label>
                    <span>{{ tr('Estado') }}</span>
                    <select formControlName="writingStatus">
                      @for (status of writingStatusOptions; track status.value) {
                        <option [value]="status.value">{{ status.label }}</option>
                      }
                    </select>
                  </label>
                </div>
                <input
                  class="title-input"
                  [style.view-transition-name]="'doc-title-' + item.id"
                  formControlName="title"
                  maxlength="160"
                  required
                  [attr.aria-label]="tr('Título')"
                  aria-describedby="document-title-error"
                />
                @if (
                  headerForm.controls.title.invalid &&
                  (headerForm.controls.title.dirty || saveState() === 'error')
                ) {
                  <small id="document-title-error" class="validation-error" role="alert">
                    
                    {{ tr('Escribe un título para poder guardar el documento.') }}
                  </small>
                }
                <details class="document-summary"><summary>{{ tr('Resumen del documento') }}</summary>
                <textarea
                  formControlName="summary"
                  rows="2"
                  [placeholder]="tr('Resumen opcional')"
                  [attr.aria-label]="tr('Resumen')"
                ></textarea>
                </details>
              </form>

              <div class="document-metrics" [attr.aria-label]="tr('Estado del guardado')">
                <!-- La medida la elige el formato. Un poema no tiene palabras
                     ni minutos de lectura: tiene versos y metro. -->
                <span>{{ tr(measure().primary) }}</span>
                @if (measure().detail) {
                  <span [class.estimated]="measure().estimated">
                    @if (measure().estimated) { ≈ }{{ tr(measure().detail) }}
                  </span>
                }
                <span
                  class="autosave"
                  role="status"
                  aria-live="polite"
                  aria-atomic="true"
                  [class.error-text]="saveState() === 'error'"
                  [attr.data-state]="saveState()"
                >
                  {{ saveLabel() }}
                </span>
              </div>
              <nav class="document-adjacent" [attr.aria-label]="tr('Navegación entre capítulos y escenas')">
                @if (previousDocument(); as previous) {
                  <a [routerLink]="['/projects', projectId, 'documents', previous.id]" [title]="tr('Anterior: {p0}', {p0: (previous.title)})">
                    <span aria-hidden="true">←</span><span>{{ previous.title }}</span>
                  </a>
                } @else { <span></span> }
                <a class="project-return" [routerLink]="['/projects', projectId]">{{ tr('Volver al proyecto') }}</a>
                @if (nextDocument(); as next) {
                  <a [routerLink]="['/projects', projectId, 'documents', next.id]" [title]="tr('Siguiente: {p0}', {p0: (next.title)})">
                    <span>{{ next.title }}</span><span aria-hidden="true">→</span>
                  </a>
                } @else { <span></span> }
              </nav>
            </section>

            <app-specialized-editor-surface
              [embedded]="true"
              [focusMode]="focusMode()"
              [characterNames]="assistantCharacterNames()"
              [experience]="editorExperience()"
              [document]="item"
              [documents]="structureDocuments()"
              [plainText]="livePlainText()"
              [wordCount]="wordCount()"
              [readingMinutes]="readingMinutes()"
              [entityCount]="entityOptions().length"
              [referenceCount]="links().length"
              [timelineEvents]="timelineEvents()"
              [timelineBusy]="timelineBusy()"
              [saveState]="saveState()"
              [editorState]="specializedEditorState()"
              (continueWriting)="focusSpecializedEditor()"
              (assistantRequested)="openAssistant($event)"
              (editorStateChange)="updateSpecializedEditorState($event)"
              (insertRequested)="insertSpecializedText($event)"
              (documentRequested)="openSpecializedDocument($event)"
              (timelineEventRequested)="createMemoirTimelineEvent($event)"
            >

            <section class="writer-grid">
              <!-- The manuscript's table of contents: acts, chapters and the
                   scenes beneath them. Navigation only — it never writes. -->
              @if (structure().length > 1 && !focusMode()) {
                <nav class="writer-structure" [attr.aria-label]="tr('Estructura del manuscrito')">
                  <p class="structure-title">{{ tr('Estructura') }}</p>

                  <ol>
                    @for (node of structure(); track node.document.id) {
                      <li [attr.data-depth]="node.depth">
                        <a
                          class="structure-link"
                          [class.is-current]="node.document.id === item.id"
                          [routerLink]="['/projects', projectId, 'documents', node.document.id]"
                          [attr.aria-current]="node.document.id === item.id ? 'page' : null"
                        >
                          <span class="structure-label">{{ node.document.title }}</span>
                          @if (node.document.wordCount) {
                            <small>{{ node.document.wordCount }}</small>
                          }
                        </a>
                      </li>
                    }
                  </ol>
                </nav>
              }

              <div class="manuscript-column" data-scr-motion-node="manuscript">
                <!-- Lo que dejaste dicho ayer, delante del texto y antes de
                     que el cursor te mire en blanco. Se va sola en cuanto
                     escribes: para entonces ya sirvió. -->
                @if (continuityHook(); as hook) {
                  <aside class="continuity-hook" [attr.aria-label]="tr('Por dónde ibas')">
                    <span class="continuity-eyebrow">{{ tr('Lo dejaste aquí') }}</span>
                    <p>{{ hook.text }}</p>
                  </aside>
                }

                <app-structured-editor
                  #structuredEditor
                  [content]="editorContent()"
                  [readOnly]="!canWriteManuscript()"
                  [minimal]="focusMode()"
                  [typewriterMode]="typewriterMode()"
                    [smartCandidates]="smartCandidates()"
                    [smartReferencesEnabled]="smartLinksOn() && progressionAccess.has('SMART_LINKS')"
                    [universeAutocomplete]="autocompleteOn() && progressionAccess.has('UNIVERSE_AUTOCOMPLETE')"
                    [ignoredSmartForms]="smartWriter().ignoredMentions"
                    [anchoredAnnotations]="smartWriter().notes" (annotationsMapped)="movePrivateNoteAnchors($event)"
                    (mentionActivated)="activeMention.set($event)"
                    (selectionChanged)="manuscriptSelection.set($event)"
                  (contentChange)="onEditorChange($event)"
                  (activity)="noteActivity()"
                  (suggestionChange)="surface.onSuggestion($event)"
                  (suggestionKey)="onSuggestionKey($event)"
                />

                <app-suggestion-menu
                  [items]="surface.items()"
                  [activeIndex]="surface.activeIndex()"
                  [loading]="surface.loading()"
                  [anchorLeft]="surface.anchorLeft()"
                  [anchorTop]="surface.anchorTop()"
                  [ariaLabel]="surface.ariaLabel()"
                  (picked)="surface.pick($event)"
                  (hover)="surface.setActive($event)"
                />

                @if (!focusMode() && item.documentType === 'CHAPTER') {
                  <app-chapter-images
                    #chapterImages
                    [projectId]="projectId"
                    [documentId]="documentId"
                  />
                }

                @if (!focusMode()) {
                  <details class="context-panel" [open]="item.documentType === 'SCENE'">
                    <summary>
                      <span>
                        <strong>{{ tr('Contexto para escribir') }}</strong>
                        <small>{{ tr('Lo que necesitas recordar sin salir del manuscrito.') }}</small>
                      </span>
                    </summary>

                    <form [formGroup]="writerForm" class="context-fields">
                      <label>
                        
                        {{ tr('Contexto narrativo') }}
                        <textarea
                          formControlName="context"
                          rows="4"
                          [placeholder]="tr('Dónde estamos, quién está presente y qué acaba de ocurrir.')"
                        ></textarea>
                      </label>
                      <label>
                        
                        {{ tr('Notas privadas') }}
                        <textarea
                          formControlName="notes"
                          rows="4"
                          [placeholder]="tr('Ideas, recordatorios y decisiones para la próxima sesión.')"
                        ></textarea>
                      </label>
                    </form>

                    @if (item.documentType === 'SCENE') {
                      <form [formGroup]="sceneForm" class="scene-fields">
                        <label>{{ tr('Objetivo') }}<textarea formControlName="objective" rows="3"></textarea></label>
                        <label>{{ tr('Conflicto') }}<textarea formControlName="conflict" rows="3"></textarea></label>
                        <label>{{ tr('Resultado') }}<textarea formControlName="outcome" rows="3"></textarea></label>
                        <label>{{ tr('Emociones') }}<input formControlName="emotions" [placeholder]="tr('Separa con comas')" /></label>
                        <label>{{ tr('Pistas') }}<input formControlName="clues" [placeholder]="tr('Separa con comas')" /></label>
                        <label>{{ tr('Consecuencias') }}<textarea formControlName="consequences" rows="3"></textarea></label>
                      </form>
                    }
                  </details>
                }
              </div>

              <!-- Session lives in the right rail, beside the manuscript, not as
                   a band above it: the reference grammar is
                   structure → manuscript → session. -->
              <section class="session-bar" [class.active-session]="session()" data-scr-motion-node="rail">
                @if (session(); as activeSession) {
                  <div class="session-summary">
                    <span class="live-dot" aria-hidden="true"></span>
                    <span>
                      <small>{{ tr('Sesión activa') }}</small>
                      <strong>{{ sessionTimeLabel() }}</strong>
                    </span>
                    <span>
                      <small>{{ tr('Palabras') }}</small>
                      <strong>+{{ sessionWords() }}</strong>
                    </span>
                    <span>
                      <small>{{ tr('Meta') }}</small>
                      <strong>
                        {{ activeSession.goalWords ? sessionProgress() + '%' : tr('Libre') }}
                      </strong>
                    </span>
                  </div>
                  @if (activeSession.goalWords) {
                    <span class="session-progress" aria-hidden="true">
                      <span [style.width.%]="sessionProgress()"></span>
                    </span>
                  }
                  <button
                    type="button"
                    class="finish-session"
                    (click)="finishSession()"
                    [disabled]="sessionBusy() || saveState() === 'saving'"
                  >
                    
                    {{ tr('Finalizar sesión') }}
                  </button>
                } @else {
                  <div>
                    @if (lastSessionSummary(); as summary) {
                      <small>{{ tr('Sesión completada · {p0}', {p0: (intentLabel(summary.intent))}) }}</small>
                      <strong>
                        {{ tr('{p0} min · {p1} palabras · {p2}', {p0: (summary.minutes), p1: (summary.words), p2: (summary.documentTitle)}) }}</strong>
                      @if (summary.goalWords !== null) {
                        <span class="session-goal-result" [class.is-met]="summary.goalMet">
                          {{ tr('Objetivo: {p0} palabras {p1}', {p0: (summary.goalWords), p1: (summary.goalMet ? '✓' : '')}) }}</span>
                      }
                    } @else {
                      <small>{{ tr('Escribe con intención') }}</small>
                      <strong>{{ tr('Inicia una sesión para medir tiempo activo y progreso real.') }}</strong>
                    }
                    @if (otherActiveSession()) {
                      <span class="other-session">{{ tr('La sesión abierta en otro documento se cerrará al comenzar.') }}</span>
                    }
                  </div>
                  <label class="goal-control">
                    <span>{{ tr('Meta de palabras') }}</span>
                    <input
                      type="number"
                      min="1"
                      max="1000000"
                      [value]="sessionGoal() ?? ''"
                      (input)="setSessionGoal($event)"
                      [placeholder]="tr('Sin meta')"
                    />
                  </label>
                  <fieldset class="intent-picker">
                    <legend>{{ tr('¿Qué harás?') }}</legend>
                    @for (option of sessionIntents; track option.intent) {
                      <button
                        type="button"
                        [class.is-selected]="sessionIntent() === option.intent"
                        [attr.aria-pressed]="sessionIntent() === option.intent"
                        [attr.title]="option.description"
                        (click)="sessionIntent.set(option.intent)"
                      >{{ option.label }}</button>
                    }
                  </fieldset>

                  <button
                    type="button"
                    class="start-session"
                    (click)="startSession()"
                    [disabled]="sessionBusy() || saveState() === 'saving'"
                  >
                    {{ sessionBusy() ? tr('Iniciando…') : tr('Iniciar sesión') }}
                  </button>
                }
              </section>

              <!-- La sala de sprint: una línea mientras no haya sala. Escribir
                   con alguien al otro lado es lo único que crea una cita. -->
              @if (!focusMode()) {
                <app-sprint-room [words]="wordCount()" />
              }

              <!-- La pregunta que evita la página en blanco de mañana. Aparece
                   al terminar una sesión de verdad y se puede saltar: si no se
                   contesta, no pasa nada. -->
              @if (askingNote()) {
                <section class="continuity-ask" [attr.aria-label]="tr('Continuidad')">
                  <label for="continuity-note">{{ tr('¿Qué pasa después?') }}</label>
                  <p>{{ tr('Una línea. Mañana estará aquí esperándote.') }}</p>
                  <input
                    id="continuity-note"
                    type="text"
                    maxlength="280"
                    [value]="noteDraft()"
                    (input)="setNoteDraft($event)"
                    (keydown.enter)="saveContinuityNote()"
                    [placeholder]="tr('Camila abre la puerta del fondo y no hay nadie…')"
                  />
                  <div class="continuity-actions">
                    <button type="button" class="continuity-save" (click)="saveContinuityNote()">
                      
                      {{ tr('Guardar el hilo') }}
                    </button>
                    <button type="button" class="continuity-skip" (click)="dismissNoteQuestion()">
                      
                      {{ tr('Ahora no') }}
                    </button>
                  </div>
                </section>
              }

              @if (writingMode() === 'REVISION' && !focusMode()) {
                <aside class="revision-panel" [attr.aria-label]="tr('Revisión del documento')">
                  <header>
                    <div>
                      <p class="eyebrow">{{ tr('Revisión activa') }}</p>
                      <h2>{{ tr('Marcas por resolver') }}</h2>
                    </div>
                    <button type="button" (click)="openRevisionComposer()">
                      
                      {{ tr('Nueva marca') }}
                    </button>
                  </header>

                  <p class="revision-help">
                    
                    {{ tr('Selecciona un fragmento en el editor y crea una marca, o crea una para todo el documento.') }}
                  </p>

                  @if (revisionComposerOpen()) {
                    <form
                      class="revision-composer"
                      [formGroup]="revisionForm"
                      (ngSubmit)="createRevisionMark()"
                    >
                      @if (capturedSelection(); as selection) {
                        <blockquote>“{{ selection.quotedText }}”</blockquote>
                      } @else {
                        <small>{{ tr('La marca se aplicará a todo el documento.') }}</small>
                      }
                      <label>
                        
                        {{ tr('Motivo') }}
                        <select formControlName="reason">
                          @for (reason of revisionReasons; track reason.value) {
                            <option [value]="reason.value">{{ reason.label }}</option>
                          }
                        </select>
                      </label>
                      <label>
                        
                        {{ tr('Notas') }}
                        <textarea
                          formControlName="notes"
                          rows="3"
                          maxlength="10000"
                          [placeholder]="tr('¿Qué debe mejorar?')"
                        ></textarea>
                      </label>
                      <label>
                        
                        {{ tr('Checklist') }}
                        <textarea
                          formControlName="checklist"
                          rows="3"
                          [placeholder]="tr('Una tarea por línea')"
                        ></textarea>
                      </label>
                      <div class="composer-actions">
                        <button type="button" (click)="closeRevisionComposer()">{{ tr('Cancelar') }}</button>
                        <button type="submit" class="primary" [disabled]="revisionBusy()">
                          
                          {{ tr('Guardar marca') }}
                        </button>
                      </div>
                    </form>
                  }

                  <div class="revision-list">
                    @for (mark of revisionMarks(); track mark.id) {
                      <article [class.resolved]="mark.status === 'RESOLVED'">
                        <header>
                          <span class="reason-chip">{{ revisionReasonLabel(mark.reason) }}</span>
                          <small>v{{ mark.documentVersion }} · {{ mark.createdAt | scrDate:'short' }}</small>
                        </header>
                        @if (mark.selection) {
                          <blockquote>“{{ mark.selection.quotedText }}”</blockquote>
                        } @else {
                          <p class="document-wide">{{ tr('Documento completo') }}</p>
                        }
                        <label>
                          
                          {{ tr('Motivo') }}
                          <select
                            [value]="mark.reason"
                            (change)="updateMarkReason(mark, $event)"
                            [disabled]="revisionBusy()"
                          >
                            @for (reason of revisionReasons; track reason.value) {
                              <option [value]="reason.value">{{ reason.label }}</option>
                            }
                          </select>
                        </label>
                        <label>
                          
                          {{ tr('Notas') }}
                          <textarea
                            rows="3"
                            [value]="mark.notes"
                            (change)="updateMarkNotes(mark, $event)"
                            [disabled]="revisionBusy()"
                          ></textarea>
                        </label>
                        @if (mark.checklist.length) {
                          <div class="checklist">
                            @for (entry of mark.checklist; track entry.id) {
                              <label>
                                <input
                                  type="checkbox"
                                  [checked]="entry.done"
                                  (change)="toggleChecklist(mark, entry.id)"
                                  [disabled]="revisionBusy()"
                                />
                                <span>{{ entry.label }}</span>
                              </label>
                            }
                          </div>
                        }
                        <footer>
                          <button
                            type="button"
                            class="resolve-button"
                            (click)="toggleResolved(mark)"
                            [disabled]="revisionBusy()"
                          >
                            {{ mark.status === 'RESOLVED' ? tr('Reabrir') : tr('Resolver') }}
                          </button>
                          <button
                            type="button"
                            class="delete-mark"
                            (click)="deleteRevisionMark(mark)"
                            [disabled]="revisionBusy()"
                          >
                            
                            {{ tr('Eliminar') }}
                          </button>
                        </footer>
                      </article>
                    } @empty {
                      <div class="empty-revision">
                        <strong>{{ tr('Sin marcas pendientes') }}</strong>
                        <p>{{ tr('Lee con intención y señala lo que quieras mejorar.') }}</p>
                      </div>
                    }
                  </div>
                </aside>
              }
            </section>

            </app-specialized-editor-surface>

            @if(smartAccountMatches()){
            @defer(on interaction; when smartStudioOpen()){<app-smart-studio [projectId]="projectId" [documentId]="documentId" [format]="editorExperience().key" [candidates]="smartCandidates()" [ignoredForms]="smartWriter().ignoredMentions" [text]="livePlainText() || currentPlainText()" [content]="smartCurrentContent()" [drafts]="smartWriter().studio" [unitParentId]="document()?.parentId ?? null" [unitDocumentType]="document()?.documentType ?? 'CHAPTER'" [requestedTool]="requestedStudioTool()" [initiallyOpened]="smartStudioOpen()"
              [readOnly]="!canWriteManuscript()" (entityRequested)="inspectSmartReference($event)" (draftChange)="updateSmartStudio($event)" (ignored)="ignoreSmartMention($event)" (catalogueRefresh)="refreshSmartCatalogue()" (reorderRequested)="applySmartMontage($event)" (reviewSource)="reviewSmartSource($event)" />}
            @placeholder{<button type="button" class="context-toggle" (click)="smartStudioOpen.set(true)">{{ tr('✦ Abrir Mesa creativa') }}</button>}
            @if(activeMention();as mention){<app-smart-reference-popover [projectId]="projectId" [documentId]="documentId" [mention]="mention" [previewEnabled]="quickPreviewOn() && progressionAccess.has('QUICK_ENTITY_PREVIEW')"
              (closed)="activeMention.set(null)" (linked)="confirmSmartLink($event)" (unlinked)="unlinkSmartReference()" (ignored)="ignoreSmartMention($event)" (pinned)="pinSmartReference($event)" (inspect)="inspectSmartReference($event)" />}
            @if(manuscriptSelection();as selected){<div class="smart-selection-actions" role="toolbar" [attr.aria-label]="tr('Acciones del texto seleccionado')">
              <span>«{{selected.quotedText.slice(0,80)}}»</span><label>{{ tr('Crear como') }}<select [value]="selectionEntityKind()" (change)="selectionEntityKind.set($any($event.target).value)"><option value="CHARACTER">{{ tr('Personaje') }}</option><option value="LOCATION">{{ tr('Lugar') }}</option><option value="FACTION">{{ tr('Organización') }}</option><option value="OBJECT">{{ tr('Objeto') }}</option><option value="EVENT">{{ tr('Evento') }}</option><option value="CONCEPT">{{ tr('Concepto') }}</option><option value="LORE">{{ tr('Nota de universo') }}</option></select></label>
              <button type="button" (click)="createSelectionEntity()">{{ tr('Crear ficha y vincular') }}</button><button type="button" (click)="privateNotesOpen.set(true)">{{ tr('Añadir nota privada') }}</button>
            </div>}
            <details class="smart-private-notes" [open]="privateNotesOpen()" (toggle)="privateNotesOpen.set($any($event.target).open)"><summary>{{ tr('Notas ancladas privadas · {p0}', {p0: (smartWriter().notes.length)}) }}</summary>
              @if(manuscriptSelection()){<label>{{ tr('Nota sobre la selección') }}<textarea maxlength="2000" rows="3" [value]="privateNoteDraft()" (input)="privateNoteDraft.set($any($event.target).value)"></textarea></label><button type="button" (click)="addAnchoredNote()">{{ tr('Guardar nota') }}</button>}
              @for(note of smartWriter().notes;track note.id){<article><blockquote>{{note.quote}}</blockquote><p>{{note.note}}</p><button type="button" (click)="jumpToPrivateNote(note)">{{ tr('Volver al fragmento') }}</button><button type="button" (click)="removePrivateNote(note.id)">{{ tr('Quitar nota') }}</button></article>}
              <p>{{ tr('No se añade texto al manuscrito ni se envían estas notas a La Musa. Fragmentos modificados o ausentes se identifican al navegar; la nota se conserva.') }}</p>
            </details>
            }

            <app-narrative-inspector
              class="writer-context-block narrative-inspector-entry"
              [projectId]="projectId"
              [documentId]="documentId"
              [linkedEventId]="inspectorLinkedEventId()"
              [allowDocumentFallback]="inspectorAllowsDocumentFallback()"
              [sourceRevision]="document()?.version ?? null"
              [characterId]="inspectorSubject()?.kind === 'CHARACTER' ? inspectorSubject()?.entityId ?? null : null"
              [characterName]="inspectorSubject()?.name ?? ''"
            />

            @if (!focusMode()) {
              <scr-advanced-section [label]="tr('Planificación y contexto narrativo')"><section class="supporting-panels">
                <button
                  type="button"
                  class="context-toggle"
                  [attr.aria-pressed]="showContext()"
                  (click)="showContext.set(!showContext())"
                >
                  {{ showContext() ? tr('Ocultar contexto') : tr('Mostrar contexto') }}
                </button>

                <app-scene-memory
                  class="writer-context-block"
                  [projectId]="projectId"
                  [documentId]="documentId"
                  [forceOpen]="showContext()"
                  [sourceRevision]="sceneContextRevision()"
                />

                <app-contextual-pins
                  class="writer-context-block"
                  [projectId]="projectId"
                  [documentId]="documentId"
                />

                <app-writer-links-panel
                  [links]="links()"
                  [entityOptions]="entityOptions()"
                  [linking]="linking()"
                  (link)="linkEntity($event)"
                  (unlink)="unlink($event)"
                />

                <app-draft-branches-panel
                  [state]="branchState()"
                  [currentText]="currentPlainText()"
                  [busy]="branchBusy()"
                  (create)="createBranch($event)"
                  (promote)="promoteBranch($event)"
                  (remove)="deleteBranch($event)"
                />

                <app-writer-history-panel
                  [versions]="versions()"
                  [currentVersion]="historyCurrentVersion()"
                  [currentSource]="historyCurrentSource()"
                  [restoreAllowed]="historyRestoreAllowed()"
                  [loading]="historyLoading()"
                  [loaded]="historyLoaded()"
                  [error]="historyError()"
                  (toggled)="historyToggle($event)"
                  (refresh)="refreshHistory()"
                  (restore)="restoreVersion($event)"
                />
              </section></scr-advanced-section>

              <div class="editor-actions">
                <button
                  class="secondary"
                  type="button"
                  (click)="saveNow()"
                  [disabled]="saveState() === 'saving'"
                >
                  
                  {{ tr('Guardar ahora') }}
                </button>
                <button class="danger-button" type="button" (click)="trash()">
                  
                  {{ tr('Mover a la papelera') }}
                </button>
              </div>
            }
          }
        }
      </div>
      }
    </ion-content>
  `,
  styles: [`
    .writer-context-block { display: block; margin-bottom: 14px; }

    .intent-picker {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin: 0 0 10px;
      padding: 0;
      border: 0;
    }

    .intent-picker legend {
      width: 100%;
      margin-bottom: 6px;
      padding: 0;
      color: var(--scr-text-muted);
      font-size: var(--scr-type-eyebrow);
      font-weight: var(--scr-weight-semibold);
      letter-spacing: var(--scr-tracking-eyebrow);
      text-transform: uppercase;
    }

    .intent-picker button {
      min-height: 32px;
      padding: 5px 12px;
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-sm);
      background: transparent;
      color: var(--scr-text-secondary);
      font-size: var(--scr-type-micro);
    }

    .intent-picker button.is-selected {
      border-color: var(--scr-violet-strong);
      background: var(--scr-violet-soft);
      color: var(--scr-accent-contrast);
      font-weight: var(--scr-weight-semibold);
    }

    .session-goal-result { display: block; margin-top: 3px; color: var(--scr-text-muted); font-size: var(--scr-type-micro); }
    .session-goal-result.is-met { color: var(--scr-success); }

    .context-toggle {
      display: flex;
      align-items: center;
      gap: 6px;
      width: 100%;
      min-height: 34px;
      margin-bottom: 10px;
      padding: 6px 10px;
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-sm);
      background: transparent;
      color: var(--scr-text-secondary);
      font-size: var(--scr-type-micro);
    }

    .context-toggle:hover { border-color: var(--scr-border-strong); color: var(--scr-text-primary); }

    /* Writer Mode chrome. Everything here is deliberately quieter than the
       rest of Scriptoria: the manuscript is the subject, the tools are
       hairlines and muted text that step forward only on hover/focus. */
    :host {
      --writer-panel: var(--scr-panel-bg);
      --writer-line: var(--scr-border-subtle);
      display: block;
    }

    /* Wider than the standard content column: three columns at 1180px squeezed
       the manuscript to a 528px measure, and reading width is the one thing
       Writer Mode may never trade away. */
    .editor-page {
      --writer-project-accent: var(--scr-accent);
      position: relative;
      isolation: isolate;
      width: min(100%, 1460px);
      margin-inline: auto;
      padding: clamp(16px, 2.4vw, 28px) clamp(16px, 3vw, 32px)
        calc(var(--scr-space-12) + var(--scr-safe-bottom));
    }

    .writer-atmosphere {
      display: none;
      pointer-events: none;
      user-select: none;
    }

    /* A rule, not a floating card — no shadow competing with the page. */
    .writer-toolbar {
      position: sticky;
      z-index: 20;
      top: 0;
      display: grid;
      grid-template-columns: auto 1fr auto;
      align-items: center;
      gap: var(--scr-space-3);
      margin: 0 0 var(--scr-space-6);
      padding: var(--scr-space-2);
      border: 1px solid var(--scr-border-strong);
      border-radius: var(--scr-radius-md);
      box-shadow: var(--scr-inset-rule);
      background: var(--scr-topbar-bg);
      backdrop-filter: var(--scr-glass-blur);
    }

    .back-link,
    .writer-toolbar button {
      min-height: 38px;
      border: 1px solid transparent;
      border-radius: var(--scr-radius-sm);
      padding: 7px 11px;
      color: var(--scr-text-secondary);
      background: transparent;
      font-family: var(--scr-font-body);
      font-size: var(--scr-type-micro);
      font-weight: var(--scr-weight-semibold);
      text-decoration: none;
      cursor: pointer;
      transition:
        color var(--scr-duration-fast) var(--scr-ease),
        background var(--scr-duration-fast) var(--scr-ease);
    }

    .back-link:hover,
    .writer-toolbar button:hover {
      background: var(--scr-panel-hover);
      color: var(--scr-text-primary);
    }

    .back-link {
      display: inline-flex;
      align-items: center;
      gap: 7px;
    }

    .mode-switch {
      justify-self: center;
      display: flex;
      padding: 3px;
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-sm);
      background: var(--scr-panel-inset);
    }

    .mode-switch button {
      min-height: 32px;
      padding-block: 5px;
      border-radius: var(--scr-radius-sm);
    }

    .mode-switch button.active,
    .quiet-button.active,
    .writer-button.active {
      border-color: var(--scr-border-strong);
      color: var(--scr-text-primary);
      background: var(--scr-surface-selected);
      box-shadow: inset 0 -2px var(--scr-accent-quiet);
    }

    .counter {
      display: inline-grid;
      min-width: 18px;
      height: 18px;
      margin-left: 4px;
      place-items: center;
      border-radius: var(--scr-radius-sm);
      background: var(--scr-accent);
      color: var(--scr-text-on-accent);
      font-size: var(--scr-type-micro);
      font-variant-numeric: tabular-nums;
    }

    .toolbar-actions {
      display: flex;
      gap: 3px;
    }

    .writer-button {
      border-color: var(--scr-border-subtle) !important;
      background: var(--scr-panel-bg) !important;
      color: var(--scr-text-primary);
    }

    .feature-warning,
    .progression-notice,
    .session-bar {
      display: flex;
      align-items: center;
      gap: var(--scr-space-4);
      margin-bottom: var(--scr-space-5);
      padding: var(--scr-space-3) var(--scr-space-4);
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-md);
      background: var(--scr-panel-bg);
    }

    /* Se propone, no se corrige: nada de rojo ni de icono de alarma. Escribir
       un nombre sin enlazarlo no es un error, es lo que hace todo el mundo. */
    .unlinked {
      width: min(100%, var(--scr-reading-width));
      margin: 0 auto var(--scr-space-3);
      padding: var(--scr-space-3);
      border: 1px dashed var(--scr-border-subtle);
      border-radius: var(--scr-radius-md);
      background: var(--scr-panel-inset);
    }

    .unlinked > p {
      display: flex;
      align-items: center;
      gap: 6px;
      margin: 0 0 var(--scr-space-2);
      color: var(--scr-text-muted);
      font-size: var(--scr-type-micro);
    }

    .unlinked ul { display: grid; gap: var(--scr-space-2); margin: 0; padding: 0; list-style: none; }

    .unlinked li {
      display: grid;
      gap: 4px;
      padding: var(--scr-space-2) var(--scr-space-3);
      border-radius: var(--scr-radius-sm);
      background: var(--scr-panel-bg);
    }

    .unlinked .who { display: flex; align-items: baseline; gap: var(--scr-space-2); }
    .unlinked .who small { color: var(--scr-text-muted); font-size: var(--scr-type-nano); }

    .unlinked .excerpt {
      margin: 0;
      color: var(--scr-text-secondary);
      font-size: var(--scr-type-micro);
      line-height: var(--scr-leading-normal);
    }

    .unlinked .acts { display: flex; gap: var(--scr-space-2); flex-wrap: wrap; }

    .unlinked .acts button {
      min-height: var(--scr-touch-target);
      padding: 0 var(--scr-space-3);
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-sm);
      background: transparent;
      color: var(--scr-text-secondary);
      font-size: var(--scr-type-micro);
    }

    .continuity-notice {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--scr-space-3);
      width: min(100%, var(--scr-reading-width));
      margin: 0 auto var(--scr-space-3);
      padding: var(--scr-space-3) var(--scr-space-4);
      border: 1px solid color-mix(in srgb, var(--scr-accent) 35%, var(--scr-border-subtle));
      border-radius: var(--scr-radius-md);
      background: var(--scr-panel-inset);
    }
    .continuity-notice p { margin: 3px 0 0; color: var(--scr-text-secondary); font-size: var(--scr-type-micro); }
    .continuity-notice .acts { display: flex; flex: 0 0 auto; gap: var(--scr-space-2); }
    .continuity-notice button { min-height: var(--scr-touch-target); border: 1px solid var(--scr-border-subtle); border-radius: var(--scr-radius-sm); background: transparent; color: var(--scr-text-secondary); padding: 0 var(--scr-space-3); }
    .continuity-notice .review { border-color: var(--scr-accent); color: var(--scr-accent); }
    @media (max-width: 620px) { .continuity-notice { align-items: stretch; flex-direction: column; } .continuity-notice .acts button { flex: 1; } }

    .unlinked .acts .link-all { border-color: var(--scr-accent); color: var(--scr-accent-contrast); }

    /* El dictado avisa sin alarmar: enlazar tres referencias es una buena
       noticia y equivocarse de micrófono no es un error del manuscrito. */
    .dictation-notice {
      display: flex;
      align-items: center;
      gap: var(--scr-space-2);
      margin: 0 auto var(--scr-space-3);
      padding: var(--scr-space-2) var(--scr-space-3);
      width: min(100%, var(--scr-reading-width));
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-md);
      background: var(--scr-panel-inset);
      color: var(--scr-text-secondary);
      font-size: var(--scr-type-micro);
    }

    .dictation-notice button {
      margin-left: auto;
      min-height: var(--scr-touch-target);
      min-width: var(--scr-touch-target);
      border: 0;
      background: transparent;
      color: var(--scr-text-muted);
    }

    .quiet-button.dictate {
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }

    .feature-warning {
      flex-wrap: wrap;
      border-color: var(--scr-warning-soft);
      background: var(--scr-warning-soft);
      color: var(--scr-warning);
    }

    .progression-notice {
      border-color: color-mix(in srgb, var(--scr-primary) 42%, var(--writer-line));
      background:
        linear-gradient(135deg, color-mix(in srgb, var(--scr-primary) 13%, var(--scr-surface)), var(--writer-panel));
    }

    .progression-notice span {
      flex: 1;
      color: var(--scr-muted);
      font-size: .8rem;
    }

    .progression-notice button {
      width: 34px;
      height: 34px;
      border: 0;
      background: transparent;
      color: var(--scr-muted);
      font-size: 1.2rem;
    }

    .feature-warning strong,
    .feature-warning span {
      display: block;
    }

    .feature-warning span {
      flex: 1 1 360px;
      color: var(--scr-muted);
      font-size: .82rem;
    }

    .feature-warning button,
    .session-bar button {
      min-height: 40px;
      border: 1px solid var(--writer-line);
      border-radius: var(--scr-radius-md);
      padding: 8px 13px;
      background: var(--scr-surface);
      color: var(--ion-text-color);
      font-weight: 750;
    }

    .session-bar > div:first-child {
      flex: 1;
      display: grid;
      gap: 3px;
    }

    .session-bar small {
      color: var(--scr-muted);
      font-size: .7rem;
    }

    .session-bar strong {
      font-size: .86rem;
    }

    .goal-control {
      display: grid;
      gap: 4px;
      color: var(--scr-muted);
      font-size: var(--scr-type-eyebrow);
    }

    .goal-control input {
      width: 130px;
      min-height: 40px;
      border: 1px solid var(--writer-line);
      border-radius: var(--scr-radius-sm);
      padding: 8px 10px;
      background: var(--scr-surface);
      color: var(--ion-text-color);
    }

    .start-session,
    .finish-session {
      border-color: color-mix(in srgb, var(--scr-primary) 55%, var(--writer-line)) !important;
      color: white !important;
      background: linear-gradient(135deg, var(--scr-primary), var(--scr-primary-dark)) !important;
    }

    /* ── El gancho de continuidad ─────────────────────────────────
       Va pegado al manuscrito y con su misma tipografía: es una frase del
       libro, no un aviso del sistema. Discreto a propósito — se lee al llegar
       y desaparece en cuanto se empieza a escribir. */
    .continuity-hook {
      display: grid;
      gap: 4px;
      margin: 0 0 var(--scr-space-4);
      padding: var(--scr-space-3) var(--scr-space-4);
      border-left: 2px solid color-mix(in srgb, var(--writer-project-accent) 60%, transparent);
      border-radius: 0 var(--scr-radius-sm) var(--scr-radius-sm) 0;
      background: color-mix(in srgb, var(--writer-project-accent) 7%, transparent);
    }
    .continuity-eyebrow {
      color: var(--scr-text-muted);
      font-size: var(--scr-type-eyebrow);
      letter-spacing: .12em;
      text-transform: uppercase;
    }
    .continuity-hook p {
      margin: 0;
      font-family: var(--scr-font-writing);
      font-size: 1.02rem;
      line-height: var(--scr-leading-reading);
      color: var(--ion-text-color);
    }

    .continuity-ask {
      display: grid;
      gap: var(--scr-space-2);
      margin-top: var(--scr-space-3);
      padding: var(--scr-space-4);
      border: 1px solid var(--writer-line);
      border-radius: var(--scr-radius-lg);
      background: var(--scr-panel-bg);
    }
    .continuity-ask label { font-size: var(--scr-type-small); color: var(--ion-text-color); }
    .continuity-ask p { margin: 0; color: var(--scr-text-muted); font-size: var(--scr-type-micro); }
    .continuity-ask input {
      min-height: 40px;
      border: 1px solid var(--writer-line);
      border-radius: var(--scr-radius-sm);
      padding: 8px 10px;
      background: var(--scr-surface);
      color: var(--ion-text-color);
      font-family: var(--scr-font-writing);
    }
    .continuity-actions { display: flex; gap: var(--scr-space-2); flex-wrap: wrap; }
    .continuity-actions button {
      min-height: var(--scr-touch-target, 44px);
      padding: 0 16px;
      border: 1px solid var(--writer-line);
      border-radius: var(--scr-radius-sm);
      background: transparent;
      color: var(--ion-text-color);
      font-size: var(--scr-type-small);
    }
    .continuity-save {
      border-color: color-mix(in srgb, var(--scr-primary) 55%, var(--writer-line));
      background: color-mix(in srgb, var(--scr-primary) 16%, transparent);
    }
    .continuity-skip { color: var(--scr-text-muted); }

    .active-session {
      position: relative;
      overflow: hidden;
      border-color: color-mix(in srgb, var(--scr-primary) 42%, var(--writer-line));
      background:
        linear-gradient(145deg, color-mix(in srgb, var(--writer-project-accent) 11%, transparent), transparent 58%),
        var(--scr-panel-bg);
      box-shadow:
        0 18px 44px color-mix(in srgb, var(--writer-project-accent) 10%, transparent),
        inset 0 1px 0 color-mix(in srgb, white 5%, transparent);
    }

    .session-summary {
      display: flex !important;
      align-items: center;
      gap: clamp(14px, 3vw, 28px) !important;
    }

    .session-summary > span:not(.live-dot) {
      display: grid;
      gap: 2px;
    }

    .live-dot {
      width: 9px;
      height: 9px;
      border-radius: 50%;
      background: var(--scr-success);
      box-shadow: 0 0 0 5px color-mix(in srgb, var(--scr-success) 16%, transparent);
      animation: writer-live-pulse 2.4s var(--scr-ease) infinite;
    }

    .session-progress {
      position: absolute;
      right: 0;
      bottom: 0;
      left: 0;
      height: 3px;
      background: color-mix(in srgb, var(--scr-primary) 12%, transparent);
    }

    .session-progress span {
      display: block;
      height: 100%;
      background: var(--scr-primary);
      transition: width .25s ease;
    }

    .other-session {
      color: var(--scr-warning);
      font-size: var(--scr-type-eyebrow);
    }

    /* The chapter title sits on the manuscript's own measure, so the page
       reads as one continuous document rather than a header plus an editor.
       The heading is a sibling of the grid, so it has to reserve the rail
       itself — otherwise it centres on the full page and the title drifts out
       of alignment with the prose underneath. */
    .document-heading {
      display: grid;
      gap: var(--scr-space-2);
      margin: clamp(20px, 4dvh, 44px) 0 var(--scr-space-4);
      width: 100%;
      max-width: calc(100% - var(--scr-rail-width) - var(--scr-space-6));
    }

    .document-heading > form {
      display: grid;
      gap: var(--scr-space-2);
      width: min(100%, var(--scr-reading-width));
      margin-inline: auto;
    }

    /* With the structure column present the heading has to reserve both sides,
       or the title drifts out of line with the prose below it. */
    .editor-page:has(.writer-structure) .document-heading {
      max-width: calc(100% - 220px - var(--scr-rail-width) - (2 * var(--scr-space-6)));
      margin-left: calc(220px + var(--scr-space-6));
    }

    @media (max-width: 980px) {
      .document-heading,
      .editor-page:has(.writer-structure) .document-heading {
        max-width: none;
        margin-left: 0;
      }
    }

    .heading-meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--scr-space-3);
    }

    .heading-meta .eyebrow {
      display: flex;
      align-items: center;
      gap: var(--scr-space-3);
      min-width: 0;
      margin: 0;
    }

    /* The status control sits in the manuscript's heading, so it reads as a
       label with a value — not as a form field parked above the title. */
    .heading-meta label {
      display: flex;
      align-items: center;
      gap: var(--scr-space-2);
      min-width: 0;
      color: var(--scr-text-muted);
      font-size: var(--scr-type-micro);
      white-space: nowrap;
    }

    select,
    input,
    textarea {
      font: inherit;
    }

    .revision-panel select,
    .connections select {
      width: 100%;
      min-height: 42px;
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-sm);
      padding: 8px 10px;
      background: var(--scr-panel-bg);
      color: var(--scr-text-primary);
    }

    /* Compact pill instead of a full-width field: the heading is not a form. */
    .heading-meta select {
      min-height: 30px;
      padding: 4px 8px;
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-sm);
      background: var(--scr-panel-inset);
      color: var(--scr-text-secondary);
      font-size: var(--scr-type-micro);
    }

    .heading-meta select:hover {
      border-color: var(--scr-border-strong);
      color: var(--scr-text-primary);
    }

    .title-input {
      width: 100%;
      min-height: 58px;
      border: 0;
      border-radius: 0;
      padding: 0;
      outline: 0;
      background: transparent;
      color: var(--scr-text-primary);
      font-family: var(--scr-font-display);
      font-size: 2rem;
      font-weight: var(--scr-weight-semibold);
      line-height: var(--scr-leading-tight);
      letter-spacing: var(--scr-tracking-display);
    }

    .title-input::placeholder { color: var(--scr-text-muted); }

    /* The summary reads as prose, so it takes the manuscript typeface. An empty
       one used to reserve its full rows and leave a dead band above the
       metrics; it now grows from a single line. */
    .document-heading textarea {
      width: 100%;
      min-height: 0;
      height: auto;
      field-sizing: content;
      border: 0;
      padding: 4px 0;
      outline: 0;
      resize: vertical;
      background: transparent;
      color: var(--scr-text-secondary);
      font-family: var(--scr-font-reading);
      font-size: var(--scr-type-body);
      line-height: var(--scr-leading-relaxed);
    }

    .validation-error {
      color: var(--scr-danger);
      font-size: .78rem;
    }

    .document-metrics {
      display: flex;
      gap: var(--scr-space-4);
      color: var(--scr-text-muted);
      font-size: var(--scr-type-micro);
      font-variant-numeric: tabular-nums;
    }

    .document-adjacent{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:10px;margin-top:8px;padding-top:8px;border-top:1px solid var(--scr-border-subtle);font-size:var(--scr-type-micro)}.document-adjacent a{display:flex;align-items:center;gap:6px;min-width:0;color:var(--scr-text-secondary);text-decoration:none}.document-adjacent a:last-child{justify-content:flex-end;text-align:right}.document-adjacent a span:not([aria-hidden]){overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.document-adjacent .project-return{justify-content:center;padding:4px 9px;border:1px solid var(--scr-border-subtle);border-radius:999px;white-space:nowrap}.document-adjacent a:hover{color:var(--scr-text-primary)}

    .autosave {
      margin-left: auto;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      min-height: 26px;
      padding: 3px 9px;
      border: 1px solid color-mix(in srgb, currentColor 22%, transparent);
      border-radius: var(--scr-radius-sm);
      color: var(--scr-success);
      background: color-mix(in srgb, currentColor 7%, transparent);
      transition:
        color var(--scr-duration-fast) var(--scr-ease),
        border-color var(--scr-duration-fast) var(--scr-ease),
        background var(--scr-duration-fast) var(--scr-ease);
    }

    .autosave::before {
      content: '';
      width: 6px;
      height: 6px;
      flex: none;
      border-radius: 50%;
      background: currentColor;
      box-shadow: 0 0 0 3px color-mix(in srgb, currentColor 13%, transparent);
    }

    .autosave[data-state='idle'] {
      color: var(--scr-text-muted);
    }

    .autosave[data-state='saving'] {
      color: var(--scr-accent-contrast);
    }

    .autosave[data-state='error'] {
      color: var(--scr-danger);
    }

    .autosave[data-state='saving']::before {
      animation: writer-save-pulse 1s var(--scr-ease) infinite;
    }

    .writer-project-context {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      min-width: 0;
      color: var(--scr-text-secondary);
      font-family: var(--scr-font-body);
      font-size: var(--scr-type-micro);
      font-weight: 550;
      letter-spacing: normal;
      text-transform: none;
    }

    .writer-project-context i {
      width: 5px;
      height: 5px;
      flex: none;
      border-radius: 50%;
      background: var(--writer-project-accent);
      box-shadow: 0 0 0 4px color-mix(in srgb, var(--writer-project-accent) 15%, transparent);
    }

    .writer-project-context small {
      max-width: 150px;
      overflow: hidden;
      color: var(--scr-text-muted);
      font-size: inherit;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    /* Manuscript centre, session/context rail right. The rail is explicit
       placement rather than DOM order, so the revision panel keeps its markup
       untouched and simply stacks under the session. */
    .writer-grid {
      display: grid;
      grid-template-columns: 220px minmax(0, 1fr) minmax(280px, var(--scr-rail-width));
      align-items: start;
      gap: var(--scr-space-4) var(--scr-space-6);
    }

    /* No structure loaded (a lone document): the manuscript takes the space. */
    .writer-grid:not(:has(.writer-structure)) {
      grid-template-columns: minmax(0, 1fr) minmax(280px, var(--scr-rail-width));
    }

    .writer-structure {
      grid-column: 1;
      grid-row: 1 / span 2;
      position: sticky;
      top: 68px;
      min-width: 0;
      max-height: calc(100dvh - 96px);
      overflow-y: auto;
      overscroll-behavior: contain;
    }

    .writer-structure ol { list-style: none; }

    .structure-title {
      margin-bottom: var(--scr-space-2);
      color: var(--scr-text-muted);
      font-size: var(--scr-type-eyebrow);
      font-weight: var(--scr-weight-semibold);
      letter-spacing: var(--scr-tracking-eyebrow);
      text-transform: uppercase;
    }

    .structure-link {
      display: flex;
      align-items: baseline;
      gap: var(--scr-space-2);
      padding: 5px 8px;
      border-radius: var(--scr-radius-xs);
      color: var(--scr-text-secondary);
      font-size: var(--scr-type-micro);
      text-decoration: none;
      transition:
        color var(--scr-duration-fast) var(--scr-ease),
        background var(--scr-duration-fast) var(--scr-ease);
    }

    .structure-link:hover {
      background: var(--scr-panel-hover);
      color: var(--scr-text-primary);
    }

    /* The open document is marked by a violet edge, not a filled block: the
       panel must never compete with the page beside it. */
    .structure-link.is-current {
      box-shadow: inset 2px 0 0 var(--scr-accent);
      background: var(--scr-violet-soft);
      color: var(--scr-text-primary);
      font-weight: var(--scr-weight-semibold);
    }

    .structure-label {
      flex: 1 1 auto;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .structure-link small {
      flex: none;
      color: var(--scr-text-muted);
      font-variant-numeric: tabular-nums;
    }

    /* Acts read as headings; scenes indent under their chapter. */
    .writer-structure li[data-depth='0'] > .structure-link {
      margin-top: var(--scr-space-3);
      color: var(--scr-text-primary);
      font-family: var(--scr-font-display);
      font-size: var(--scr-type-small);
    }

    .writer-structure li[data-depth='1'] > .structure-link { padding-left: 14px; }
    .writer-structure li[data-depth='2'] > .structure-link { padding-left: 26px; }

    .manuscript-column {
      grid-column: 2;
      grid-row: 1 / span 2;
      min-width: 0;
    }

    .writer-grid:not(:has(.writer-structure)) .manuscript-column {
      grid-column: 1;
    }

    .writer-grid > .session-bar {
      grid-column: 3;
      grid-row: 1;
      align-items: stretch;
      flex-direction: column;
      gap: var(--scr-space-3);
      margin-bottom: 0;
    }

    .writer-grid > .revision-panel {
      grid-column: 3;
      grid-row: 2;
    }

    .writer-grid:not(:has(.writer-structure)) > .session-bar,
    .writer-grid:not(:has(.writer-structure)) > .revision-panel {
      grid-column: 2;
    }

    /* Stacked in the rail, the summary reads as a column of figures. */
    .writer-grid > .session-bar .session-summary {
      flex-direction: column;
      align-items: stretch;
      gap: var(--scr-space-2);
    }

    .writer-grid > .session-bar .finish-session,
    .writer-grid > .session-bar .start-session {
      width: 100%;
    }

    /* Focus mode: nothing but the page. */
    .focus-mode .writer-grid {
      grid-template-columns: minmax(0, 1fr);
    }

    .focus-mode .manuscript-column {
      grid-row: auto;
    }

    /* Must sit after the grid rules above: same specificity, so source order
       decides. Below the three-column breakpoint the table of contents folds
       away — on a narrow screen the manuscript wins the space, always. Hiding
       it is not enough, because :has still matches a display:none element, so
       the grid is told explicitly to drop back to two columns. */
    @media (max-width: 1180px) {
      .writer-structure { display: none; }

      .writer-grid,
      .writer-grid:not(:has(.writer-structure)) {
        grid-template-columns: minmax(0, 1fr) minmax(280px, var(--scr-rail-width));
      }

      .manuscript-column,
      .writer-grid:not(:has(.writer-structure)) .manuscript-column {
        grid-column: 1;
      }

      .writer-grid > .session-bar,
      .writer-grid > .revision-panel {
        grid-column: 2;
      }

      .editor-page:has(.writer-structure) .document-heading {
        max-width: calc(100% - var(--scr-rail-width) - var(--scr-space-6));
        margin-left: 0;
      }
    }

    .context-panel,
    .supporting-panels details {
      margin-top: var(--scr-space-4);
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-lg);
      background: var(--scr-panel-bg);
      overflow: clip;
      transition:
        border-color var(--scr-duration-normal) var(--scr-ease),
        background var(--scr-duration-normal) var(--scr-ease),
        box-shadow var(--scr-duration-normal) var(--scr-ease);
    }

    .context-panel[open],
    .supporting-panels details[open] {
      border-color: color-mix(in srgb, var(--writer-project-accent) 28%, var(--scr-border-subtle));
      background:
        linear-gradient(145deg, color-mix(in srgb, var(--writer-project-accent) 5%, transparent), transparent 52%),
        var(--scr-panel-bg);
      box-shadow: 0 16px 42px color-mix(in srgb, var(--scr-shadow-color, #000) 18%, transparent);
    }

    details summary {
      padding: 15px;
      cursor: pointer;
      transition:
        color var(--scr-duration-fast) var(--scr-ease),
        background var(--scr-duration-fast) var(--scr-ease);
    }

    details summary:hover {
      background: color-mix(in srgb, var(--writer-project-accent) 5%, transparent);
      color: var(--scr-text-primary);
    }

    details[open] summary {
      color: var(--scr-text-primary);
    }

    details[open] > :not(summary) {
      animation: writer-context-reveal 260ms var(--scr-ease) both;
    }

    details summary span {
      display: grid;
      gap: 3px;
    }

    details summary small {
      color: var(--scr-muted);
      font-size: var(--scr-type-eyebrow);
    }

    .context-fields,
    .scene-fields,
    .link-form {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
      padding: 0 15px 15px;
    }

    .context-fields label,
    .scene-fields label,
    .link-form label,
    .revision-panel label {
      display: grid;
      gap: 6px;
      color: var(--scr-muted);
      font-size: var(--scr-type-eyebrow);
      font-weight: 650;
    }

    .context-fields textarea,
    .scene-fields textarea,
    .scene-fields input,
    .revision-panel textarea {
      width: 100%;
      border: 1px solid var(--writer-line);
      border-radius: var(--scr-radius-sm);
      padding: 10px;
      resize: vertical;
      background: var(--scr-surface);
      color: var(--ion-text-color);
    }

    .revision-panel {
      position: sticky;
      top: 78px;
      max-height: calc(100dvh - 100px);
      overflow: auto;
      border: 1px solid var(--writer-line);
      border-radius: var(--scr-radius-lg);
      padding: 14px;
      background: var(--writer-panel);
    }

    .revision-panel > header {
      display: flex;
      justify-content: space-between;
      align-items: start;
      gap: 10px;
    }

    .revision-panel h2 {
      margin: 3px 0 0;
      font: 600 1.15rem/1.2 Georgia, serif;
    }

    .revision-panel > header button,
    .composer-actions button,
    .revision-list footer button {
      min-height: 36px;
      border: 1px solid var(--writer-line);
      border-radius: var(--scr-radius-sm);
      padding: 7px 10px;
      background: var(--scr-surface);
      color: var(--ion-text-color);
      font-size: var(--scr-type-eyebrow);
      font-weight: var(--scr-weight-bold);
    }

    .revision-help {
      color: var(--scr-muted);
      font-size: .74rem;
      line-height: var(--scr-leading-normal);
    }

    .revision-composer,
    .revision-list article {
      display: grid;
      gap: 10px;
      margin-top: 12px;
      border: 1px solid var(--writer-line);
      border-radius: var(--scr-radius-md);
      padding: 12px;
      background: var(--scr-surface);
    }

    .revision-composer blockquote,
    .revision-list blockquote {
      max-height: 100px;
      overflow: auto;
      margin: 0;
      border-left: 2px solid var(--scr-primary);
      padding-left: 9px;
      color: var(--scr-muted);
      font: italic .78rem/1.5 Georgia, serif;
    }

    .composer-actions,
    .revision-list footer {
      display: flex;
      justify-content: flex-end;
      gap: 7px;
    }

    .revision-list article.resolved {
      opacity: .62;
    }

    .revision-list article > header {
      display: flex;
      justify-content: space-between;
      gap: 8px;
    }

    .reason-chip {
      color: var(--scr-primary-dark);
      font-size: var(--scr-type-nano);
      font-weight: var(--scr-weight-bold);
      letter-spacing: .04em;
      text-transform: uppercase;
    }

    .document-wide {
      margin: 0;
      color: var(--scr-muted);
      font-size: .74rem;
    }

    .checklist {
      display: grid;
      gap: 7px;
    }

    .checklist label {
      display: flex;
      align-items: start;
      gap: 7px;
      color: var(--ion-text-color);
      font-size: .76rem;
      font-weight: var(--scr-weight-medium);
    }

    .delete-mark {
      color: var(--scr-danger) !important;
    }

    .resolve-button {
      color: var(--scr-success) !important;
    }

    .empty-revision {
      padding: 28px 8px;
      text-align: center;
      color: var(--scr-muted);
    }

    .empty-revision p {
      margin-bottom: 0;
      font-size: .75rem;
    }

    .supporting-panels {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
    }

    .link-list,
    .version-list {
      display: grid;
      gap: 8px;
      padding: 0 15px 14px;
    }

    .link-list article,
    .version-list article {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      padding: 12px;
      border-radius: var(--scr-radius-md);
      background: var(--scr-surface);
    }

    .link-list span,
    .version-list span {
      display: grid;
      gap: 3px;
    }

    .link-list small,
    .version-list small {
      color: var(--scr-muted);
    }

    .link-list button,
    .version-list button {
      border: 0;
      background: transparent;
      color: var(--scr-primary-dark);
      font-weight: var(--scr-weight-bold);
    }

    .link-form {
      border-top: 1px solid var(--writer-line);
      padding-top: 14px;
    }

    .editor-actions {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
      margin-top: 16px;
    }

    .trash-notice {
      padding: 20px;
      border: 1px solid var(--writer-line);
      border-radius: var(--scr-radius-xl);
      background: var(--scr-surface);
    }

    .writer-mode {
      position: fixed;
      z-index: 1200;
      inset: 0;
      width: auto;
      max-width: none;
      overflow: auto;
      overscroll-behavior: contain;
      padding:
        max(clamp(14px, 3vw, 36px), env(safe-area-inset-top))
        max(clamp(14px, 3vw, 36px), env(safe-area-inset-right))
        max(clamp(22px, 4vw, 48px), env(safe-area-inset-bottom))
        max(clamp(14px, 3vw, 36px), env(safe-area-inset-left));
      background:
        radial-gradient(circle at 50% -12%, color-mix(in srgb, var(--writer-project-accent) 12%, transparent), transparent 44%),
        linear-gradient(180deg, color-mix(in srgb, var(--scr-app-bg) 72%, transparent), var(--scr-app-bg) 72%),
        var(--writer-paper, var(--scr-app-bg, var(--ion-background-color)));
      scroll-padding-block: 88px 20dvh;
      animation: writer-stage-enter 460ms cubic-bezier(.2, .75, .24, 1) both;
    }

    .writer-mode .writer-atmosphere {
      position: fixed;
      z-index: 0;
      inset: 0;
      display: block;
      overflow: hidden;
      opacity: .8;
      animation: writer-atmosphere-enter 900ms var(--scr-ease) both;
    }

    .writer-mode[data-ambient-enabled='false'] .writer-atmosphere {
      display: none;
    }

    .writer-atmosphere img {
      position: absolute;
      inset: -8%;
      width: 116%;
      height: 116%;
      object-fit: cover;
      opacity: .13;
      filter: blur(34px) saturate(.72) contrast(1.08);
      transform: scale(1.04);
      -webkit-mask-image: radial-gradient(ellipse 72% 66% at 50% 22%, #000, transparent 78%);
      mask-image: radial-gradient(ellipse 72% 66% at 50% 22%, #000, transparent 78%);
    }

    .writer-atmosphere::before {
      content: '';
      position: absolute;
      inset: 0;
      background:
        radial-gradient(circle at 16% 18%, color-mix(in srgb, var(--writer-project-accent) 18%, transparent), transparent 30%),
        radial-gradient(circle at 84% 28%, color-mix(in srgb, var(--scr-accent) 11%, transparent), transparent 28%),
        radial-gradient(ellipse 58% 42% at 50% 100%, color-mix(in srgb, var(--writer-project-accent) 7%, transparent), transparent 72%);
    }

    .writer-atmosphere::after {
      content: '';
      position: absolute;
      inset: 0;
      opacity: .34;
      background-image: radial-gradient(circle, color-mix(in srgb, var(--scr-text-primary) 36%, transparent) 0 1px, transparent 1.4px);
      background-size: 84px 84px;
      -webkit-mask-image: linear-gradient(to bottom, #000, transparent 72%);
      mask-image: linear-gradient(to bottom, #000, transparent 72%);
    }

    .atmosphere-orbit {
      position: absolute;
      display: block;
      border: 1px solid color-mix(in srgb, var(--writer-project-accent) 16%, transparent);
      border-radius: 50%;
      opacity: .45;
    }

    .orbit-one {
      top: -28vw;
      left: 50%;
      width: min(72vw, 980px);
      aspect-ratio: 1;
      transform: translateX(-50%) rotate(-12deg);
      animation: writer-orbit-drift 22s ease-in-out infinite alternate;
    }

    .orbit-two {
      top: 16%;
      right: -18vw;
      width: min(42vw, 620px);
      aspect-ratio: 1;
      border-color: color-mix(in srgb, var(--scr-accent) 11%, transparent);
      animation: writer-orbit-drift 28s ease-in-out -8s infinite alternate-reverse;
    }

    .writer-mode[data-writer-ambient='grid'] .writer-atmosphere::after {
      opacity: .18;
      background-image:
        linear-gradient(color-mix(in srgb, var(--writer-project-accent) 26%, transparent) 1px, transparent 1px),
        linear-gradient(90deg, color-mix(in srgb, var(--writer-project-accent) 22%, transparent) 1px, transparent 1px);
      background-size: 58px 58px;
      transform: perspective(480px) rotateX(58deg) scale(1.45) translateY(24%);
      transform-origin: center bottom;
      -webkit-mask-image: linear-gradient(to top, #000, transparent 74%);
      mask-image: linear-gradient(to top, #000, transparent 74%);
    }

    .writer-mode[data-writer-ambient='rain'] .writer-atmosphere::after {
      opacity: .18;
      background-image: repeating-linear-gradient(104deg, transparent 0 42px, color-mix(in srgb, var(--writer-project-accent) 32%, transparent) 43px 44px, transparent 45px 88px);
      background-size: 160px 240px;
      animation: writer-rain-drift 7s linear infinite;
    }

    .writer-mode[data-writer-ambient='fireflies'] .atmosphere-orbit,
    .writer-mode[data-writer-ambient='particles'] .atmosphere-orbit,
    .writer-mode[data-writer-ambient='embers'] .atmosphere-orbit {
      border-style: dotted;
      filter: drop-shadow(0 0 8px color-mix(in srgb, var(--writer-project-accent) 34%, transparent));
    }

    .writer-mode[data-writer-ambient='cosmic'] .writer-atmosphere::before,
    .writer-mode[data-writer-ambient='stars'] .writer-atmosphere::before {
      background:
        radial-gradient(circle at 24% 12%, color-mix(in srgb, var(--writer-project-accent) 25%, transparent), transparent 24%),
        radial-gradient(circle at 76% 24%, color-mix(in srgb, var(--scr-accent) 18%, transparent), transparent 30%),
        radial-gradient(circle at 48% 82%, color-mix(in srgb, var(--writer-project-accent) 10%, transparent), transparent 34%);
    }

    .writer-mode[data-writer-ambient='ink_drop'] .writer-atmosphere::before {
      background:
        radial-gradient(ellipse 34% 44% at 12% 18%, color-mix(in srgb, var(--writer-project-accent) 24%, transparent), transparent 72%),
        radial-gradient(ellipse 42% 36% at 92% 76%, color-mix(in srgb, var(--scr-accent) 14%, transparent), transparent 76%);
      filter: blur(18px);
    }

    .writer-mode > .document-heading,
    .writer-mode > .writer-grid,
    .writer-mode > .supporting-panels,
    .writer-mode > .editor-actions,
    .writer-mode > .error,
    .writer-mode > .feature-warning,
    .writer-mode > .progression-notice {
      position: relative;
      z-index: 1;
    }

    .writer-mode .writer-toolbar {
      z-index: 4;
      width: min(100%, 1460px);
      margin-inline: auto;
      border-bottom-color: color-mix(in srgb, var(--writer-project-accent) 22%, var(--scr-border-subtle));
      background: color-mix(in srgb, var(--scr-topbar-bg) 84%, transparent);
      box-shadow: 0 12px 32px color-mix(in srgb, var(--scr-app-bg) 42%, transparent);
      animation: writer-toolbar-enter 420ms 60ms cubic-bezier(.2, .75, .24, 1) both;
    }

    .writer-mode .session-bar,
    .writer-mode .document-heading,
    .writer-mode .writer-grid,
    .writer-mode .supporting-panels,
    .writer-mode .editor-actions,
    .writer-mode > .error,
    .writer-mode > .feature-warning {
      width: min(100%, 1460px);
      margin-inline: auto;
    }

    .writer-mode .document-heading {
      animation: writer-heading-enter 520ms 100ms cubic-bezier(.2, .75, .24, 1) both;
    }

    .writer-mode .manuscript-column {
      animation: writer-manuscript-enter 620ms 140ms cubic-bezier(.18, .76, .22, 1) both;
    }

    .writer-mode .writer-structure {
      opacity: .68;
      animation: writer-panel-left-enter 520ms 200ms cubic-bezier(.2, .75, .24, 1) backwards;
      transition:
        opacity var(--scr-duration-normal) var(--scr-ease),
        transform var(--scr-duration-normal) var(--scr-ease);
    }

    .writer-mode .writer-structure:hover,
    .writer-mode .writer-structure:focus-within {
      opacity: 1;
      transform: translateX(2px);
    }

    .writer-mode .writer-grid > .session-bar,
    .writer-mode .writer-grid > .revision-panel {
      border-color: color-mix(in srgb, var(--writer-project-accent) 20%, var(--writer-line));
      box-shadow: 0 18px 52px color-mix(in srgb, var(--scr-app-bg) 44%, transparent);
      backdrop-filter: var(--scr-glass-blur);
      animation: writer-panel-right-enter 540ms 220ms cubic-bezier(.2, .75, .24, 1) both;
    }

    .writer-mode .writer-grid > .revision-panel {
      animation-delay: 280ms;
    }

    .writer-mode .supporting-panels,
    .writer-mode .editor-actions {
      animation: writer-support-enter 500ms 320ms var(--scr-ease) both;
    }

    .writer-mode .writer-project-context {
      animation: writer-context-glow 3.6s var(--scr-ease) infinite alternate;
    }

    .writer-mode.session-running .manuscript-column {
      filter: drop-shadow(0 28px 58px color-mix(in srgb, var(--writer-project-accent) 7%, transparent));
    }

    .writer-mode.save-failed .autosave {
      box-shadow: 0 0 0 4px color-mix(in srgb, var(--scr-danger) 9%, transparent);
    }

    /* The session no longer sits in the page stack, so the writer-mode width
       clamp above must not give it a stray top margin inside the rail. */
    .writer-mode .writer-grid > .session-bar {
      width: 100%;
      margin: 0;
    }

    .focus-mode .writer-toolbar {
      grid-template-columns: auto 1fr;
      opacity: .34;
      filter: saturate(.7);
      transition:
        opacity .28s var(--scr-ease),
        filter .28s var(--scr-ease),
        transform .28s var(--scr-ease);
    }

    .focus-mode .writer-toolbar:hover,
    .focus-mode .writer-toolbar:focus-within {
      opacity: 1;
      filter: none;
      transform: translateY(1px);
    }

    .focus-mode .mode-switch,
    .focus-mode .writer-button,
    .focus-mode .typewriter-toggle,
    .focus-mode .session-bar,
    .focus-mode .document-heading textarea,
    .focus-mode .heading-meta,
    .focus-mode .document-metrics {
      display: none;
    }

    .focus-mode .document-adjacent { display: none; }

    .focus-mode .document-heading {
      margin-block: 3dvh 0;
      opacity: .72;
      transition: opacity var(--scr-duration-normal) var(--scr-ease);
    }

    .focus-mode .document-heading:focus-within {
      opacity: 1;
    }

    .focus-mode .title-input {
      text-align: center;
      font-size: 1.5rem;
    }

    .focus-mode .writer-grid {
      width: min(100%, 900px);
      margin-inline: auto;
    }

    .writer-mode.focus-mode .writer-atmosphere {
      opacity: .52;
      filter: saturate(.72) brightness(.82);
      transition:
        opacity 600ms var(--scr-ease),
        filter 600ms var(--scr-ease);
    }

    .writer-mode.focus-mode .manuscript-column {
      filter: drop-shadow(0 34px 80px color-mix(in srgb, var(--writer-project-accent) 8%, transparent));
    }

    @media (max-width: 980px) {
      /* Sin raíl lateral, la cabecera usa todo el ancho. La regla de 1180px
         reservaba ese hueco y, al ir antes en el cascade, lo encogía a la mitad en móvil. */
      .document-heading,
      .editor-page:has(.writer-structure) .document-heading {
        max-width: none;
        margin-left: 0;
      }

      .writer-toolbar {
        grid-template-columns: 1fr auto;
      }

      .mode-switch {
        grid-row: 2;
        grid-column: 1 / -1;
        justify-self: stretch;
      }

      .mode-switch button {
        flex: 1;
      }

      /* Below the rail breakpoint everything returns to one column, and the
         manuscript comes first: session and revision follow it. */
      /* Both selectors, deliberately: the 1180px block above also matches here
         and writes this property through the :not(:has(...)) variant, which
         outranks a bare .writer-grid. Without the second selector that
         two-column rule survived below 980px, and its 280px minimum rail ate
         the whole row — the manuscript collapsed to a few pixels wide and the
         editor could not be typed into at all. */
      .writer-grid,
      .writer-grid:not(:has(.writer-structure)) {
        grid-template-columns: minmax(0, 1fr);
      }

      /* The :not(:has(...)) variants are repeated here for the same reason as
         the template above: the base rules place these children in column 2
         through a three-class selector, which outranks a plain child selector
         no matter how late it appears. Left unmatched, session-bar stayed in
         column 2, the grid invented an implicit track for it, and that track
         took the whole row — leaving the manuscript 0px wide. */
      .manuscript-column,
      .writer-grid > .session-bar,
      .writer-grid > .revision-panel,
      .writer-grid:not(:has(.writer-structure)) .manuscript-column,
      .writer-grid:not(:has(.writer-structure)) > .session-bar,
      .writer-grid:not(:has(.writer-structure)) > .revision-panel {
        grid-column: 1;
        grid-row: auto;
      }

      .writer-grid > .session-bar {
        flex-direction: row;
        flex-wrap: wrap;
        align-items: center;
      }

      .writer-grid > .session-bar .session-summary {
        flex-direction: row;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--scr-space-3);
      }

      .writer-grid > .session-bar .finish-session,
      .writer-grid > .session-bar .start-session {
        width: auto;
        margin-left: auto;
      }

      .revision-panel {
        position: static;
        max-height: none;
      }
    }

    /* ── Phone ─────────────────────────────────────────────────────
       The manuscript must be reachable without scrolling. Stacking the
       toolbar and the session bar into columns pushed the first line of
       prose off a 844px screen entirely, so both stay horizontal here and
       the chrome is measured in rows, not cards. */
    @media (max-width: 680px) {
      .editor-page {
        padding-inline: 12px;
      }

      .writer-toolbar {
        grid-template-columns: auto 1fr;
        gap: 6px var(--scr-space-2);
        padding-block: 6px;
      }

      .back-link {
        justify-self: start;
        padding-inline: 6px;
      }

      .toolbar-actions {
        display: flex;
        justify-self: end;
        gap: 2px;
      }

      .toolbar-actions button {
        padding-inline: 8px;
      }

      .toolbar-actions .compiler-toggle {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
      }

      /* Second row, slim: revision mode stays reachable on a phone. */
      .mode-switch {
        grid-row: 2;
        grid-column: 1 / -1;
        justify-self: stretch;
      }

      .mode-switch button {
        flex: 1;
        min-height: var(--scr-touch-target);
      }

      /* One line of session state, not a stacked panel. */
      .session-bar {
        flex-wrap: wrap;
        gap: var(--scr-space-2) var(--scr-space-3);
        margin-bottom: var(--scr-space-3);
        padding: var(--scr-space-2) var(--scr-space-3);
      }

      .session-summary {
        flex-direction: row;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--scr-space-3);
      }

      .session-bar button {
        min-height: var(--scr-touch-target);
        padding: 6px 12px;
      }

      .finish-session {
        margin-left: auto;
      }

      .heading-meta {
        flex-direction: row;
        align-items: center;
        gap: var(--scr-space-2);
      }

      .goal-control input {
        width: 88px;
      }

      .document-heading {
        margin-top: var(--scr-space-4);
      }

      .context-fields,
      .scene-fields,
      .link-form,
      .supporting-panels,
      .editor-actions {
        grid-template-columns: 1fr;
      }

      .writer-mode {
        min-height: 100dvh;
        height: 100dvh;
        padding-inline:
          max(10px, env(safe-area-inset-left))
          max(10px, env(safe-area-inset-right));
        padding-bottom: max(18px, env(safe-area-inset-bottom));
        scroll-padding-block-end: max(42dvh, calc(env(safe-area-inset-bottom) + 120px));
      }

      .writer-mode .writer-toolbar {
        border-radius: 0 0 var(--scr-radius-sm) var(--scr-radius-sm);
        box-shadow: 0 10px 28px color-mix(in srgb, var(--scr-app-bg) 52%, transparent);
      }

      .writer-project-context small {
        display: none;
      }

      .writer-atmosphere img {
        opacity: .08;
        filter: blur(24px) saturate(.68);
      }

      .atmosphere-orbit {
        opacity: .26;
      }
    }

    @media (max-width: 460px) {
      .back-link span,
      /* Por clase, no por posicion. La regla decia :first-child y eso
         significaba "Typewriter" solo mientras Typewriter fuese el primero;
         al anteponer el dictado se ocultaba el boton mas util del telefono. */
      .toolbar-actions .typewriter-toggle {
        display: none;
      }

      .toolbar-actions .compiler-toggle {
        width: 40px;
        padding-inline: 8px;
        font-size: 0;
      }

      .writer-toolbar {
        grid-template-columns: auto minmax(0, 1fr);
      }

      .toolbar-actions {
        min-width: 0;
      }

      .toolbar-actions button {
        min-width: 0;
        max-width: 132px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .writer-mode .document-heading {
        margin-top: var(--scr-space-3);
      }

      .document-metrics {
        gap: var(--scr-space-2);
      }

      .autosave {
        padding-inline: 7px;
      }
    }

    @keyframes writer-stage-enter {
      from { opacity: .12; transform: scale(.992); }
      to { opacity: 1; transform: none; }
    }

    @keyframes writer-atmosphere-enter {
      from { opacity: 0; transform: scale(1.035); }
      to { opacity: .8; transform: none; }
    }

    @keyframes writer-toolbar-enter {
      from { opacity: 0; transform: translateY(-14px); }
      to { opacity: 1; transform: none; }
    }

    @keyframes writer-heading-enter {
      from { opacity: 0; transform: translateY(18px); }
      to { opacity: 1; transform: none; }
    }

    @keyframes writer-manuscript-enter {
      from { opacity: 0; transform: translateY(28px) scale(.992); }
      to { opacity: 1; transform: none; }
    }

    @keyframes writer-panel-left-enter {
      from { opacity: 0; transform: translateX(-24px); }
      to { opacity: .68; transform: none; }
    }

    @keyframes writer-panel-right-enter {
      from { opacity: 0; transform: translateX(28px); }
      to { opacity: 1; transform: none; }
    }

    @keyframes writer-support-enter {
      from { opacity: 0; transform: translateY(14px); }
      to { opacity: 1; transform: none; }
    }

    @keyframes writer-context-reveal {
      from { opacity: 0; transform: translateY(-6px); }
      to { opacity: 1; transform: none; }
    }

    @keyframes writer-context-glow {
      from { opacity: .72; }
      to { opacity: 1; }
    }

    @keyframes writer-orbit-drift {
      from { transform: translateX(-50%) rotate(-12deg) scale(.96); }
      to { transform: translateX(-46%) rotate(4deg) scale(1.04); }
    }

    @keyframes writer-rain-drift {
      from { background-position: 0 -240px; }
      to { background-position: 160px 240px; }
    }

    @keyframes writer-save-pulse {
      0%, 100% { opacity: .42; transform: scale(.82); }
      50% { opacity: 1; transform: scale(1); }
    }

    @keyframes writer-live-pulse {
      0%, 100% { box-shadow: 0 0 0 4px color-mix(in srgb, var(--scr-success) 12%, transparent); }
      50% { box-shadow: 0 0 0 8px color-mix(in srgb, var(--scr-success) 4%, transparent); }
    }

    @media (prefers-reduced-motion: reduce) {
      .writer-mode,
      .writer-mode *,
      .autosave::before,
      .live-dot,
      details[open] > :not(summary) {
        scroll-behavior: auto !important;
        animation: none !important;
        transition-duration: .01ms !important;
        transition-delay: 0ms !important;
      }
    }

    :host-context(html[data-reduce-motion='true']) .writer-mode,
    :host-context(html[data-reduce-motion='true']) .writer-mode *,
    :host-context(html[data-reduce-motion='true']) .autosave::before,
    :host-context(html[data-reduce-motion='true']) .live-dot,
    :host-context(html[data-reduce-motion='true']) details[open] > :not(summary) {
      scroll-behavior: auto !important;
      animation: none !important;
      transition-duration: .01ms !important;
      transition-delay: 0ms !important;
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
/** Cada motivo dice qué puede hacer el escritor, no qué falló por dentro. */
export class DocumentEditorPage implements OnInit, OnDestroy {
  readonly tr = uiText;

  readonly quickIdeas=inject(QuickIdeaComposerService);
  @ViewChild('structuredEditor') structuredEditor?: StructuredEditorComponent;
  @ViewChild('chapterImages') chapterImages?: ChapterImagesComponent;
  @ViewChild(ContextualPinsComponent) contextualPins?:ContextualPinsComponent;
  @ViewChild(NarrativeInspectorComponent) narrativeInspector?:NarrativeInspectorComponent;
  readonly smartCandidates=signal<readonly ReferenceCandidate[]>([]);
  readonly sceneContextRevision=signal(0);
  readonly activeMention=signal<SmartMentionActivation|null>(null);
  readonly manuscriptSelection=signal<StructuredEditorSelection|null>(null);
  readonly selectionEntityKind=signal<ReferenceKind>('CHARACTER');
  readonly smartWriter=signal<SmartWriterState>(readSmartWriterState(null));
  readonly privateNotesOpen=signal(false);readonly privateNoteDraft=signal('');
  readonly inspectorSubject=signal<ReferenceCandidate|null>(null);
  readonly smartLinksOn=signal(true);readonly autocompleteOn=signal(true);readonly quickPreviewOn=signal(true);
  readonly smartAccountMatches=signal(true);
  readonly smartStudioOpen=signal(false);readonly requestedStudioTool=signal<SmartStudioTool|null>(null);
  openSmartStudio(tool:SmartStudioTool):void{if(!this.smartAccountMatches())return;const feature=studioFeature(tool);if(feature&&!this.progressionAccess.has(feature))return;this.requestedStudioTool.set(tool);this.smartStudioOpen.set(true);this.progressionToolsOpen.set(false);}
  smartCurrentContent():Record<string,unknown>{return this.draftContent;}
  updateSmartStudio(change:{tool:SmartStudioTool;fields:Record<string,string>}):void{
    if(!this.smartAccountMatches())return;const feature=studioFeature(change.tool);if(feature&&!this.progressionAccess.has(feature))return;
    this.smartWriter.update(state=>readSmartWriterState({...state,studio:{...state.studio,[change.tool]:change.fields}}));this.changed();
  }
  refreshSmartCatalogue():void{if(!this.smartAccountMatches())return;this.sceneContextRevision.update(value=>value+1);this.suggestions.invalidate(this.projectId);void this.warmSmartCatalogue();}
  reviewSmartSource(source:{entityId:string;literal:string}):void{if(!this.smartAccountMatches())return;const range=this.structuredEditor?.findNarrativeReference(source.entityId,source.literal);if(!range){this.writerFeatureError.set(uiText("El segmento vinculado fue modificado o ya no está en este documento. Vuelve a revisar."));return;}const candidate=this.smartCandidates().find(c=>c.entityId===source.entityId)??{entityId:source.entityId,name:source.literal,kind:'OBJECT' as const,typeKey:range.typeKey,summary:'Fuente por verificar',thumbnailUrl:null};this.activeMention.set({...range,existing:true,candidates:[candidate]});}
  applySmartMontage(input:{expectedJson:string;order:number[]}):void{
    if(!this.smartAccountMatches()||!this.progressionAccess.has('SCENE_TEMPLATES'))return;
    if(!this.structuredEditor?.reorderNarrativeBlocks(input.expectedJson,input.order)){this.writerFeatureError.set(uiText("El documento cambió o su estructura no admite este montaje. Preparálo otra vez; no se ha reemplazado el original."));return;}
    this.changed();
  }
  activateSmartTool(feature:SmartWriterFeature):void {
    if(!this.progressionAccess.has(feature))return;
    if(!this.smartAccountMatches())return;
    if(feature==='SMART_LINKS')this.smartLinksOn.set(true);
    if(feature==='UNIVERSE_AUTOCOMPLETE')this.autocompleteOn.set(true);
    if(feature==='QUICK_ENTITY_PREVIEW')this.quickPreviewOn.set(true);
    this.progressionToolsOpen.set(false);this.structuredEditor?.focusEditor();
  }
  private readonly smartSessions=inject(SessionService);
  private readonly collaboration=inject(ManuscriptCollaborationRepository);
  private readonly localDrafts=inject(OfflineStoreService);
  readonly manuscriptRole=signal<ManuscriptRole|null>(null);
  readonly canWriteManuscript=computed(()=>this.manuscriptRole()==='OWNER'||this.manuscriptRole()==='EDITOR');
  readonly collaborationNotice=signal('');
  readonly remoteRevision=signal<number|null>(null);
  private stopCollaboration?:()=>void;
  private remoteReadRunning=false;
  private startCollaboration():void {
    if(this.stopCollaboration||!this.manuscriptRole()||!this.smartAccountMatches())return;
    this.stopCollaboration=this.collaboration.watch(this.projectId,this.documentId,
      version=>this.observeRemoteRevision(version),role=>this.setManuscriptRole(role),
      ()=>this.collaborationNotice.set(uiText("No se pudo comprobar el estado remoto. El borrador local se conserva; los permisos se verificarán al reconectar.")));
  }
  ionViewDidLeave():void {this.stopCollaboration?.();this.stopCollaboration=undefined;this.replacementPreview.set(null);}

  private setManuscriptRole(role:ManuscriptRole|null):void {
    if(this.manuscriptRole()===role)return;
    if(this.smartAccountMatches())this.structuredEditor?.flushPendingChange();
    this.manuscriptRole.set(role);
    if(!this.canWriteManuscript()) {
      clearTimeout(this.autosaveTimer);
      this.headerForm.disable({emitEvent:false});this.sceneForm.disable({emitEvent:false});this.writerForm.disable({emitEvent:false});
      this.collaborationNotice.set(role==='READER'?'Manuscrito compartido · Solo lectura.':'El acceso compartido ya no está disponible. Tu borrador local no se elimina; puedes recuperarlo o exportarlo.');
    } else {
      this.headerForm.enable({emitEvent:false});this.sceneForm.enable({emitEvent:false});this.writerForm.enable({emitEvent:false});
      this.collaborationNotice.set(role==='EDITOR'?'Manuscrito compartido · Editor. Los cambios simultáneos conservan revisiones.':'');
    }
  }
  private observeRemoteRevision(version?:number):void {
    if(typeof version!=='number'||!Number.isSafeInteger(version)||version<=Math.max(this.document()?.version??0,this.remoteRevision()??0))return;
    this.remoteRevision.set(version);
    this.collaborationNotice.set(uiText("Hay una revisión más reciente de otro dispositivo o colaborador. Tu borrador no se reemplaza automáticamente."));
  }
  async loadRemoteRevision():Promise<void> {
    this.structuredEditor?.flushPendingChange();
    if(this.remoteReadRunning||this.saveState()!=='saved'||!this.manuscriptRole())return;
    this.remoteReadRunning=true;
    const account=this.smartSessions.user()?.id;
    try {
      if(isPending(await this.localDrafts.pendingForDocument(this.documentId))){this.collaborationNotice.set(uiText("Existe un borrador local pendiente. Compara o recupera esa copia antes de abrir otra revisión."));return;}
      const latest=await this.repository.getPersistedDocument(this.projectId,this.documentId);
      this.structuredEditor?.flushPendingChange();
      if(isPending(await this.localDrafts.pendingForDocument(this.documentId)))return;
      if(this.editorDestroyed||!this.manuscriptRole()||account!==this.smartSessions.user()?.id||this.saveState()!=='saved')return;
      this.initialized=false;this.applyDocument(latest);this.initialized=true;
      this.remoteRevision.set(null);this.assistantService.reset();
      this.collaborationNotice.set(this.manuscriptRole()==='READER'?'Manuscrito compartido · Solo lectura.':'Revisión sincronizada abierta.');
    }catch(error){this.error.set(humanError(error));}finally{this.remoteReadRunning=false;}
  }
  private smartAccountGeneration=0;
  private async warmSmartCatalogue():Promise<void>{if(!this.smartAccountMatches())return;const generation=this.smartAccountGeneration,owner=this.smartSessions.user()?.id;await this.suggestions.warm(this.projectId);if(!this.editorDestroyed&&generation===this.smartAccountGeneration&&owner===this.smartSessions.user()?.id)this.smartCandidates.set(this.suggestions.getCachedCandidates(this.projectId));}
  confirmSmartLink(candidate:ReferenceCandidate):void {
    const mention=this.activeMention();if(!mention||!this.smartAccountMatches())return;
    if(this.structuredEditor?.textInRange(mention)!==mention.matched){this.writerFeatureError.set(uiText("El fragmento cambió; vuelve a seleccionar la mención."));this.activeMention.set(null);return;}
    this.structuredEditor.linkNarrativeRange(mention,{entityId:candidate.entityId,typeKey:candidate.typeKey});this.suggestions.rememberUsage(this.projectId,candidate.entityId);this.activeMention.set(null);this.changed();
  }
  unlinkSmartReference():void {const mention=this.activeMention();if(mention)this.structuredEditor?.unlinkNarrativeRange(mention);this.activeMention.set(null);this.changed();}
  ignoreSmartMention(word:string):void {const state=this.smartWriter();if(state.ignoredMentions.length>=200){this.writerFeatureError.set(uiText("El documento ya tiene 200 decisiones de palabras ignoradas; no se elimina ninguna anterior."));return;}this.smartWriter.set(readSmartWriterState({...state,ignoredMentions:[...state.ignoredMentions,word]}));this.activeMention.set(null);this.changed();}
  async pinSmartReference(candidate:ReferenceCandidate):Promise<void>{
    if(!this.smartAccountMatches())return;
    if(!this.contextualPins){this.writerFeatureError.set(uiText("Abre el panel de referencias para fijar esta ficha."));return;}
    const owner=this.smartSessions.user()?.id;
    try{const entity=await this.entities.get(this.projectId,candidate.entityId);if(!this.smartAccountMatches()||this.smartSessions.user()?.id!==owner)return;
      const route=entityNavigationRoute(this.projectId,entity.id,resolveEntityNavigation(entity.typeKey,entity.entityTypeId,{moduleByEntityType:new Map(),worldbuildingEntityTypeIds:new Set([entity.entityTypeId])}));
      await this.contextualPins.add({kind:'ENTITY',id:entity.id,label:entity.name,route});if(this.smartAccountMatches())this.activeMention.set(null);
    }catch(error){if(this.smartAccountMatches())this.writerFeatureError.set(humanError(error));}
  }
  inspectSmartReference(candidate:ReferenceCandidate):void {this.inspectorSubject.set(candidate);this.activeMention.set(null);this.narrativeInspector?.showForCharacter(candidate.kind==='CHARACTER'?candidate.entityId:null,candidate.name);}
  async createSelectionEntity():Promise<void>{const selection=this.manuscriptSelection();if(selection)await this.createReferencedEntity(this.selectionEntityKind(),selection.quotedText,selection,true);}
  addAnchoredNote():void {
    if(!this.smartAccountMatches())return;
    const selected=this.manuscriptSelection(),note=this.privateNoteDraft().trim();if(!selected||!note)return;
    const quote=this.structuredEditor?.textInRange(selected)??'';
    if(!quote||quote.length>1000||this.smartWriter().notes.length>=100){this.writerFeatureError.set(uiText("Selecciona hasta 1000 caracteres. Máximo 100 notas por documento; no se recorta ni se borra ninguna."));return;}
    this.smartWriter.update(state=>readSmartWriterState({...state,notes:[...state.notes,{id:crypto.randomUUID(),quote,note,from:selected.from,to:selected.to,createdAt:new Date().toISOString()}]}));this.privateNoteDraft.set('');this.changed();
  }
  jumpToPrivateNote(note:AnchoredWriterNote):void {if(!this.structuredEditor?.jumpToAnnotation(note))this.writerFeatureError.set(uiText("El fragmento de esta nota fue modificado, eliminado o aparece varias veces. Se conserva la nota sin elegir una ubicación arbitraria."));}
  removePrivateNote(id:string):void {this.smartWriter.update(state=>({...state,notes:state.notes.filter(note=>note.id!==id)}));this.changed();}
  movePrivateNoteAnchors(anchors:readonly {id:string;from:number;to:number;detached?:boolean}[]):void {
    if(!this.smartAccountMatches())return;const positions=new Map(anchors.map(anchor=>[anchor.id,anchor]));
    this.smartWriter.update(state=>readSmartWriterState({...state,notes:state.notes.map(note=>{const anchor=positions.get(note.id);return anchor?{...note,from:anchor.from,to:anchor.to,detached:anchor.detached}:note;})}));
  }

  private readonly suggestions = inject(ReferenceSuggestionService);
  private readonly assistantService = inject(WritingAssistantService);
  private readonly narrativeContextRuntime = inject(NarrativeContextRuntimeService);
  private readonly storyCompiler = inject(StoryCompilerService);
  private readonly assistantMemory = inject(AssistantMemoryService);
  private readonly projectContext = inject(ProjectContextRepository);
  private readonly tagRepository = inject(ProjectTagRepository);
  private readonly timelineRepository = inject(TimelineRepository);
  private readonly preferences = inject(GlobalSettingsService);
  readonly progressionAccess = inject(ProgressionAccessService);
  readonly progressionToolsOpen = signal(false);
  readonly requestedTool = signal<ProgressionFeature>('NAMES');
  readonly writerTools = signal<WriterToolState>(writerToolState(null));
  updateWriterTools(next:WriterToolState):void {
    const previous=this.writerTools(),value=writerToolState(next);
    if(value.wordGoal!==previous.wordGoal && !this.progressionAccess.has('SCOPED_GOALS'))return;
    if(value.readingWpm!==previous.readingWpm && !this.progressionAccess.has('READING_PACE'))return;
    if((value.weeklyWords!==previous.weeklyWords||value.writingDays!==previous.writingDays) && !this.progressionAccess.has('WEEKLY_PLANNER'))return;
    if(value.deadline!==previous.deadline && !this.progressionAccess.has('WRITING_SCHEDULE'))return;
    if(JSON.stringify(value.checklist)!==JSON.stringify(previous.checklist) && !this.progressionAccess.has('REVISION_CHECKLISTS'))return;
    for(const key of new Set([...Object.keys(previous.workshops),...Object.keys(value.workshops)])) {
      if(JSON.stringify(previous.workshops[key as keyof typeof previous.workshops])!==JSON.stringify(value.workshops[key as keyof typeof value.workshops]) && !this.progressionAccess.has(key as ProgressionFeature))return;
    }
    this.writerTools.set(value);this.changed();
  }
  applyWritingToolAction(action:WritingToolAction):void {
    if(action==='RETURN_TO_EDITOR'){this.progressionToolsOpen.set(false);this.replacementPreview.set(null);return;}
    if(action==='ASSISTANT'){if(this.progressionAccess.has('GEMINI'))this.openAssistant();return;}
    if(action==='DICTATE'){if(this.progressionAccess.has('DICTATION'))void this.dictate();return;}
    if(action==='FOCUS'){this.toggleFocus();return;}
    if(action==='TYPEWRITER'){this.toggleTypewriter();return;}
    if(!this.progressionAccess.has('FOCUS_PRESETS')||!Object.hasOwn(DESK_PRESETS,action))return;
    const preset=DESK_PRESETS[action as DeskPreset];
    this.focusMode.set(preset.focus);this.typewriterMode.set(preset.typewriter);
    this.writerMode.set(preset.focus);this.ambience.inFocus.set(preset.focus);
    this.writingMode.set(preset.mode);this.changed();
    this.progressionToolNotice.set(uiText("Preset {p0} aplicado. Tu tema y fuente siguen equipados.", {p0: (preset.label)}));
  }
  readonly progressionToolNotice = signal('');
  readonly replacementPreview=signal<import('./rich-replace-preview').RichReplacePreview|null>(null);
  replaceFromTools(request:import('./rich-replace-preview').ReplaceRequest):void {
    if(!this.progressionAccess.has('ADVANCED_SEARCH'))return;
    this.replacementPreview.set(this.structuredEditor?.previewReplacement(request)??null);
    this.progressionToolNotice.set(uiText("Vista previa local: todavía no se cambió el manuscrito."));
  }
  confirmToolReplacement(indices:number[]):void {
    if(!this.progressionAccess.has('ADVANCED_SEARCH')||!this.canWriteManuscript())return;
    const preview=this.replacementPreview();if(!preview)return;
    const count=this.structuredEditor?.applyReplacementPreview(preview,indices);
    this.replacementPreview.set(null);
    this.progressionToolNotice.set(count==null?'El documento cambió o la selección no es válida. Prepara otra vista previa; no se reemplazó nada.':`${count} coincidencias reemplazadas. Puedes deshacer la operación completa desde el editor.`);
  }
  private readonly motion = inject(ScriptoriaMotionService);
  private readonly brand = inject(BrandOrchestratorService);
  private readonly personalization = inject(RewardPersonalizationService);
  private readonly gestures = inject(GestureNavigationService);
  private readonly sessionIntentStore = inject(SessionIntentStore);
  private readonly continuityNotes = inject(ContinuityNoteStore);
  /** Para poder decir «guardado aquí» y «ya subió» con palabras distintas. */
  private readonly sync = inject(SyncEngineService);
  /** El ambiente de fondo escucha al modo foco a través de esta señal. */
  private readonly ambience = inject(AmbienceService);

  /**
   * Writer Mode vetoes the back gesture (§1.3).
   *
   * A swipe that fires mid-save could leave the last keystrokes unwritten,
   * and one that fires while text is selected is almost certainly the writer
   * dragging a selection handle near the edge — not asking to leave.
   */
  private readonly releaseGestureGuard = this.gestures.registerGuard({
    id: 'writer-mode',
    blocks: () => this.saveState() === 'saving' || hasTextSelection(),
  });

  readonly projectId: string;
  readonly documentId: string;
  readonly writingStatusOptions = WRITING_STATUS_OPTIONS;
  readonly revisionReasons = REVISION_REASON_OPTIONS;

  readonly document = signal<NarrativeDocument | null>(null);
  /** Draft variants of this document, read from its own metadata. */
  readonly branchState = signal<BranchState>(emptyBranchState());
  readonly branchBusy = signal(false);
  readonly structure = signal<StructureNode[]>([]);
  readonly structureDocuments = computed(() => this.structure().map(node => node.document));
  readonly previousDocument = computed(() => this.adjacentDocument(-1));
  readonly nextDocument = computed(() => this.adjacentDocument(1));
  readonly editorContent = signal<StructuredContent>(EMPTY_STRUCTURED_DOCUMENT);
  readonly wordCount = signal(0);
  readonly readingMinutes = signal(0);
  readonly saveState = signal<SaveState>('idle');
  /** Explicit "mostrar contexto" override for Scene Memory (§8.2). */
  readonly showContext = signal(false);
  /** What the writer said this session is for (§9). */
  readonly sessionIntent = signal<SessionIntent>('WRITE');
  readonly sessionIntents = SESSION_INTENTS;
  readonly intentLabel = intentLabel;
  readonly loading = signal(true);
  readonly error = signal('');
  readonly writerFeatureError = signal('');
  readonly progressionNotice = signal('');
  private readonly continuityNoticeCandidate = signal<LensCandidate | null>(null);
  readonly versions = signal<DocumentVersion[]>([]);
  readonly historyLoading = signal(false);
  readonly historyLoaded = signal(false);
  readonly historyError = signal('');
  readonly historyCurrentVersion = signal<DocumentVersion | null>(null);
  readonly historyCurrentSource = computed(() => {
    const current = this.historyCurrentVersion();
    if (!current) return 'No hay una revisión remota confirmada para esta comparación.';
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return `Snapshot remoto cacheado v${current.version} · estás offline; puede no reflejar cambios remotos recientes.`;
    }
    if (this.saveState() !== 'saved') {
      return `Servidor confirmó v${current.version}; el borrador abierto tiene cambios pendientes y no forma parte de la comparación.`;
    }
    return `Snapshot actual confirmado por servidor · v${current.version}. Comparar no guarda ni modifica el manuscrito.`;
  });
  readonly historyRestoreAllowed = computed(() => canRestoreDocumentVersion({
    online: typeof navigator !== 'undefined' && navigator.onLine,
    editorSaved: this.saveState() === 'saved'
      && this.document()?.version === this.historyCurrentVersion()?.version,
    saving: this.saveState() === 'saving',
    sameDocument: true,
    historicalVersion: true,
  }));
  readonly links = signal<DocumentEntityLink[]>([]);
  readonly entityOptions = signal<NarrativeEntity[]>([]);
  readonly timelineEvents = signal<TimelineEvent[]>([]);
  readonly timelineBusy = signal(false);
  readonly specializedEditorState = signal<SpecializedEditorState>({});
  readonly linking = signal(false);
  readonly assistantOpen = signal(false);
  readonly assistantContextRefreshing = signal(false);
  readonly assistantSelection = signal<WritingAssistantSelection | null>(null);
  readonly assistantPreferredAction = signal<WritingAssistantAction | null>(null);
  readonly assistantContext = signal<NarrativeContext | null>(null);
  private readonly assistantContextRefresh = new AssistantContextRefreshGate();
  private assistantContextRefreshTimer: ReturnType<typeof setTimeout> | null = null;
  readonly assistantCharacterNames = computed(() => this.entityOptions()
    .filter(entity => entity.typeKey === 'CHARACTER')
    .map(entity => entity.name));

  inspectorLinkedEventId(): string | null {
    const metadata = this.document()?.metadata ?? {};
    return [metadata['sceneEventId'], metadata['timelineEventId']]
      .find((value): value is string => typeof value === 'string'
        && this.timelineEvents().some(event => event.id === value && event.documentId === this.documentId)) ?? null;
  }

  inspectorAllowsDocumentFallback(): boolean {
    const type = this.document()?.documentType;
    return type !== 'PAGE' && type !== 'PANEL';
  }
  readonly assistantLocationNames = computed(() => this.entityOptions()
    .filter(entity => entity.typeKey === 'PLACE')
    .map(entity => entity.name));

  readonly writerMode = signal(false);
  readonly focusMode = signal(false);
  readonly typewriterMode = signal(false);
  readonly writingMode = signal<WritingMode>('FIRST_DRAFT');

  readonly session = signal<WritingSession | null>(null);
  readonly lastCompletedSession = signal<WritingSession | null>(null);
  readonly otherActiveSession = signal<WritingSession | null>(null);
  readonly sessionGoal = signal<number | null>(500);
  readonly sessionBusy = signal(false);
  readonly localActiveSeconds = signal(0);
  readonly pendingActiveSeconds = signal(0);
  readonly sessionTimeLabel = computed(() =>
    activeTimeLabel((this.session()?.activeSeconds ?? 0) + this.localActiveSeconds()),
  );
  readonly sessionWords = computed(() => {
    const active = this.session();
    if (!active) return 0;
    return Math.max(0, this.wordCount() - active.startWordCount);
  });
  readonly sessionProgress = computed(() => {
    const active = this.session();
    if (!active) return 0;
    return writingSessionProgress({
      ...active,
      wordsWritten: this.sessionWords(),
    });
  });

  readonly revisionMarks = signal<DocumentRevisionMark[]>([]);
  readonly openRevisionCount = computed(
    () => this.revisionMarks().filter(mark => mark.status === 'OPEN').length,
  );
  readonly revisionComposerOpen = signal(false);
  readonly capturedSelection = signal<ReturnType<StructuredEditorComponent['selectionExcerpt']>>(null);
  readonly revisionBusy = signal(false);
  readonly projectTitle = signal('');
  readonly editorExperience = signal<EditorExperienceConfig>(resolveEditorExperience({ projectType: 'BOOK' }));
  readonly projectAccent = signal('var(--scr-accent)');
  readonly projectBackdrop = signal<string | null>(null);
  readonly writingLocale = signal<WritingLocale>('es-CO');
  readonly ambientEffectsEnabled = computed(() => this.preferences.settings().ambientEffects);
  readonly writerAmbient = computed(() =>
    // El fondo equipado, no el tema: es lo que permite combinarlos.
    this.personalization.equippedBackgroundAmbient() ?? 'none',
  );
  readonly writerThemeName = computed(() => this.personalization.equippedThemeName());
  readonly chapterTitles = signal<string[]>([]);
  readonly reviewFindings = signal<NarrativeReviewFinding[]>([]);
  readonly reviewLoading = signal(false);
  readonly reviewError = signal('');
  readonly reviewNotice = signal('');
  readonly reviewBusyFindingId = signal<string | null>(null);
  readonly reviewSource = signal<'LOCAL' | 'PYTHON' | null>(null);

  readonly headerForm;
  readonly sceneForm;
  readonly writerForm;
  readonly revisionForm;

  /**
   * Drives the `@` / `/` / `#` menu. Constructed per page rather than injected
   * so each open editor owns its own menu state.
   */
  readonly surface: WritingSurfaceController;

  private draftContent: StructuredContent = EMPTY_STRUCTURED_DOCUMENT;
  private draftPlainText = '';
  /**
   * El mismo texto, como señal.
   *
   * `draftPlainText` es un campo plano, y una plantilla que lo lea a través de
   * un método no se entera de que cambió: Angular no tiene por qué reevaluarlo.
   * La lente de diálogo se quedaba mostrando el texto de la última carga.
   */
  readonly livePlainText = signal('');
  /** Last reference/tag set written to the server, so a save with no change
   *  in either does not spend a round trip. */
  private syncedReferenceKey = '';
  private syncedTagKey = '';
  private initialized = false;
  private autosaveTimer?: ReturnType<typeof setTimeout>;
  private sessionClock?: ReturnType<typeof setInterval>;
  private heartbeatClock?: ReturnType<typeof setInterval>;
  private progressionTimer?: ReturnType<typeof setTimeout>;
  private progressionSaveTimer?: ReturnType<typeof setTimeout>;
  private editorDestroyed = false;
  private saving = false;
  private saveQueued = false;
  private heartbeatBusy = false;
  private draftRevision = 0;
  private lastActivityAt = 0;
  private windowFocused = true;
  private readonly subscriptions: Subscription[] = [];
  private historyLoadGeneration = 0;
  private experienceRefreshGeneration = 0;

  constructor(
    route: ActivatedRoute,
    fb: FormBuilder,
    private readonly repository: DocumentRepository,
    private readonly entities: EntityRepository,
    private readonly writing: WritingRepository,
    private readonly gamificationActivity: GamificationActivityService,
    private readonly projectRepository: ProjectRepository,
    private readonly reviewService: NarrativeReviewService,
    private readonly router: Router,
    private readonly adPolicy: AdPolicyService,
    private readonly autoBackup: AutoBackupService,
    private readonly dictation: DictationPort,
    private readonly compilerBackground: StoryCompilerBackgroundService,
  ) {
    let smartOwner=this.smartSessions.user()?.id;
    inject(DestroyRef).onDestroy(this.smartSessions.onUserChange(user=>{
      if(user?.id===smartOwner)return;smartOwner=user?.id;this.smartAccountGeneration++;
      this.smartAccountMatches.set(false);
      this.replacementPreview.set(null);
      this.setManuscriptRole(null);this.stopCollaboration?.();
      this.smartCandidates.set([]);this.activeMention.set(null);this.manuscriptSelection.set(null);this.inspectorSubject.set(null);this.privateNotesOpen.set(false);this.privateNoteDraft.set('');
      // Never discard the author's pending document draft on an auth event.
      // Its save lease remains owned by the existing offline/autosave system.
    }));
    this.projectId = route.snapshot.paramMap.get('projectId') ?? '';
    this.documentId = route.snapshot.paramMap.get('documentId') ?? '';
    const tool=route.snapshot.queryParamMap.get('herramienta');
    if(tool && EDITOR_REWARD_TOOL_KEYS.includes(tool as ProgressionFeature)) {
      this.requestedTool.set(tool as ProgressionFeature);this.progressionToolsOpen.set(true);
    }
    this.headerForm = fb.nonNullable.group({
      title: ['', [Validators.required, Validators.maxLength(160)]],
      summary: [''],
      writingStatus: ['NOT_STARTED' as WritingStatus],
    });
    this.sceneForm = fb.nonNullable.group({
      objective: [''],
      conflict: [''],
      outcome: [''],
      emotions: [''],
      clues: [''],
      consequences: [''],
    });
    this.writerForm = fb.nonNullable.group({
      context: [''],
      notes: [''],
    });
    this.revisionForm = fb.nonNullable.group({
      reason: ['OTHER' as RevisionReason, Validators.required],
      notes: ['', Validators.maxLength(10000)],
      checklist: [''],
    });
    this.subscriptions.push(this.headerForm.valueChanges.subscribe(() => this.changed()));
    this.subscriptions.push(this.sceneForm.valueChanges.subscribe(() => this.changed()));
    this.subscriptions.push(this.writerForm.valueChanges.subscribe(() => this.changed()));
    this.subscriptions.push(this.compilerBackground.completed$.subscribe(({ projectId, execution }) => {
      if (projectId !== this.projectId) return;
      this.continuityNoticeCandidate.set(discreetContinuityCandidate(execution, this.documentId));
    }));

    this.surface = new WritingSurfaceController(this.suggestions, {
      projectId: this.projectId,
      insertReference: (range, attrs) => {
        this.structuredEditor?.insertReference(range, attrs);
        this.changed();
      },
      insertPlainReference:(range,attrs)=>{this.structuredEditor?.autocompleteNarrativeRange(range,attrs);this.changed();},
      insertTag: (range, attrs) => {
        this.structuredEditor?.insertTag(range, attrs);
        this.changed();
      },
      clearRange: range => {
        this.structuredEditor?.clearRange(range);
        this.changed();
      },
      insertDivider: range => {
        this.structuredEditor?.insertDivider(range);
        this.changed();
      },
      dismiss: () => this.structuredEditor?.dismissSuggestions(),
      runCommand: (command, range) => void this.runSlashCommand(command, range),
      createEntity: (kind, name, range) => void this.createReferencedEntity(kind, name, range),
    });
  }

  async ngOnInit(): Promise<void> {
    const localBoot = Capacitor.getPlatform() === 'android' || knownOffline();
    void this.progressionAccess.refresh();
    try {
      /*
       * Solo el documento es imprescindible.
       *
       * Antes esto era un `Promise.all` de cinco lecturas, así que **una sola**
       * que fallara tumbaba las cinco y el editor enseñaba «Ocurrió un
       * problema» con el manuscrito perfectamente disponible. Sin conexión
       * pasaba siempre: el capítulo está en la copia local, pero las fichas,
       * los vínculos y el proyecto van a la red.
       *
       * Y no es solo cosa del modo avión: que un panel de referencias caído
       * impida escribir es un mal reparto de prioridades con o sin red. Lo
       * accesorio se degrada a vacío y se sigue escribiendo.
       */
      const [documentResult, linksResult, optionsResult, projectResult, chaptersResult] =
        await Promise.allSettled([
          this.repository.get(this.projectId, this.documentId),
          localBoot ? Promise.resolve([]) : this.repository.listEntityLinks(this.projectId, this.documentId),
          localBoot ? Promise.resolve({items:[]}) : this.entities.list({ projectId: this.projectId, status: 'ACTIVE', pageSize: 50 }),
          this.projectRepository.get(this.projectId),
          this.repository.list({ projectId: this.projectId, documentType: 'CHAPTER', pageSize: 50 }),
        ]);
      if (this.editorDestroyed) return;

      if (documentResult.status === 'rejected') throw documentResult.reason;
      const document = documentResult.value;
      const project = projectResult.status === 'fulfilled' ? projectResult.value : null;
      // Cached ownership permits editing this account's local copy. It never
      // authorizes HTTP: synchronization still uses live Auth, lifecycle and RLS.
      const role = localBoot && project?.project.userId === this.smartSessions.user()?.id
        ? 'OWNER' : await this.collaboration.role(this.projectId,project?.project.userId);
      if(this.editorDestroyed)return;
      if(!role)throw new Error('No tienes acceso a este manuscrito compartido. Las copias locales pendientes se conservan en Recuperación.');
      this.setManuscriptRole(role);

      this.writingLocale.set(project?.project.writingLocale ?? 'es-CO');
      // El perfil decide en qué se mide este documento: una novela en palabras,
      // un poema en versos, un guion en minutos de pantalla. Sin proyecto se
      // deduce del propio documento, que es peor que saberlo y mucho mejor que
      // no abrir nada.
      const experience = resolveEditorExperience({
        projectType: project?.project.projectType ?? 'BOOK',
        formatKey: project?.project.formatKey,
        templateId: project?.project.templateId,
        writingProfile: project?.project.writingProfile,
        editorExperience: project?.project.editorExperience,
      });
      this.editorExperience.set(experience);
      this.writingProfile.set(experience.writingProfile);
      if (experience.key === 'MEMOIR' && !localBoot) {
        try {
          this.timelineEvents.set((await this.timelineRepository.listEvents(this.projectId)).items);
        } catch {
          this.timelineEvents.set([]);
        }
      } else {
        this.timelineEvents.set([]);
      }
      this.applyDocument(document);
      if (project) {
        this.projectTitle.set(project.project.title);
        this.projectAccent.set(project.project.primaryColor || 'var(--scr-accent)');
        this.projectBackdrop.set(
          project.project.coverUrl ?? project.project.representativeImageUrl ?? null,
        );
      }
      this.chapterTitles.set(
        chaptersResult.status === 'fulfilled' ? chaptersResult.value.items.map(item => item.title) : [],
      );
      const links = linksResult.status === 'fulfilled' ? linksResult.value : [];
      this.links.set(links);
      this.entityOptions.set(optionsResult.status === 'fulfilled' ? optionsResult.value.items : []);
      // Seeded from what was just loaded so the first autosave does not resend
      // an unchanged reference set.
      this.syncedReferenceKey = linksResult.status==='fulfilled'
        ? links.filter(link=>link.role==='MENTIONED').map(link=>link.entityId).sort().join(',')
        : '__source_links_unverified__';
      this.syncedTagKey = collectTags(document.contentJson)
        .map(tag => tag.slug).sort().join(',');
      this.initialized = true;
      let pending;
      try{pending=await this.localDrafts.pendingForDocument(this.documentId);}catch(error){this.saveState.set('error');throw error;}
      if(isPending(pending)){
        this.saveState.set(pending?.syncState==='CONFLICT'?'error':'offline');
        this.collaborationNotice.set(uiText("Abriste tu borrador local pendiente. La copia sincronizada no lo reemplaza; resuelve o exporta tus cambios antes de abrir otra revisión."));
      }
      this.startCollaboration();
      // Warmed off the critical path: the `@` catalogue must never delay the
      // moment the writer can start typing.
      void this.warmSmartCatalogue();
      void this.suggestions.warmTags(this.projectId);
      if (localBoot) void this.reloadWriterFeatures().catch(() => {});
      else await this.reloadWriterFeatures();
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.loading.set(false);
      this.motion.refreshActivePage();
    }

    this.windowFocused = document.hasFocus();
    this.sessionClock = setInterval(() => this.tickActiveTime(), 1000);
    this.heartbeatClock = setInterval(() => void this.sendHeartbeat(), 15000);
  }

  releaseFocus(): void {
    const active = document.activeElement;
    if (active instanceof HTMLElement) active.blur();
  }

  /** Ionic may keep this editor alive while settings change elsewhere. */
  async ionViewWillEnter(): Promise<void> {
    if (!this.initialized || this.editorDestroyed) return;
    this.startCollaboration();
    this.refreshSmartCatalogue();
    const generation = ++this.experienceRefreshGeneration;
    try {
      const {project} = await this.projectRepository.get(this.projectId);
      if (this.editorDestroyed || generation !== this.experienceRefreshGeneration) return;
      const experience = resolveEditorExperience(project);
      this.editorExperience.set(experience);
      this.writingProfile.set(experience.writingProfile);
      // Presentation only: never reload or transform a pending manuscript.
      if (experience.key === 'MEMOIR') {
        const events = await this.timelineRepository.listEvents(this.projectId);
        if (!this.editorDestroyed && generation === this.experienceRefreshGeneration) this.timelineEvents.set(events.items);
      } else this.timelineEvents.set([]);
    } catch { /* Keep the last confirmed project experience when offline. */ }
  }

  @HostListener('window:online')
  refreshExperienceAfterReconnect(): void { void this.ionViewWillEnter(); }

  focusSpecializedEditor(): void {
    this.structuredEditor?.focusEditor();
  }

  updateSpecializedEditorState(state: SpecializedEditorState): void {
    this.specializedEditorState.set(state);
    this.changed();
  }

  insertSpecializedText(text: string): void {
    if (!text.trim()) return;
    this.structuredEditor?.insertText(text);
    this.changed();
  }

  async openSpecializedDocument(documentId: string): Promise<void> {
    if (!documentId || documentId === this.documentId) return;
    await this.router.navigate(['/projects', this.projectId, 'documents', documentId]);
  }

  async createMemoirTimelineEvent(request: TimelineEventRequest): Promise<void> {
    if (this.timelineBusy() || !request.title.trim()) return;
    this.timelineBusy.set(true);
    this.writerFeatureError.set('');
    try {
      const parsedYear = Number(request.displayDate.trim());
      const created = await this.timelineRepository.createEvent(this.projectId, {
        title: request.title.trim(),
        description: request.description.trim(),
        displayDate: request.displayDate.trim(),
        sortValue: Number.isFinite(parsedYear) ? parsedYear : null,
        durationValue: null,
        durationUnit: '',
        importance: 'NORMAL',
        locationEntityId: null,
      });
      const linked = await this.timelineRepository.updateEvent(this.projectId, created.id, {
        documentId: this.documentId,
      });
      this.timelineEvents.update(events => [...events, linked].sort((left, right) => {
        const leftOrder = left.sortValue ?? Number.MAX_SAFE_INTEGER;
        const rightOrder = right.sortValue ?? Number.MAX_SAFE_INTEGER;
        return leftOrder - rightOrder || left.title.localeCompare(right.title);
      }));
    } catch (error) {
      this.writerFeatureError.set(humanError(error));
    } finally {
      this.timelineBusy.set(false);
    }
  }

  ngOnDestroy(): void {
    this.replacementPreview.set(null);
    this.stopCollaboration?.();
    this.editorDestroyed = true;
    this.assistantService.reset();
    // Cerrar el editor apaga el ambiente. Sin esto seguiría lloviendo en la
    // pantalla de capítulos, que es exactamente donde nadie lo pidió.
    this.ambience.inFocus.set(false);
    clearTimeout(this.idleTimer);
    clearTimeout(this.autosaveTimer);
    clearInterval(this.sessionClock);
    clearInterval(this.heartbeatClock);
    clearTimeout(this.progressionTimer);
    clearTimeout(this.progressionSaveTimer);
    if (this.progressionSaveTimer) {
      this.progressionSaveTimer = undefined;
      // A durable save was awaiting the batched XP check. Leaving the editor
      // must not cancel that check and let another screen grant it silently.
      void this.gamificationActivity.syncAuthoritativeProgress('WORD_COUNT_UPDATED');
    }
    this.subscriptions.forEach(sub => sub.unsubscribe());
    this.subscriptions.length = 0;
    this.releaseGestureGuard();
    this.compilerBackground.cancel(this.projectId);
    if (this.initialized && this.saveState() !== 'saved') void this.saveNow();
    if (this.session()) void this.sendHeartbeat();
  }

  @HostListener('window:focus')
  onWindowFocus(): void {
    this.windowFocused = true;
  }

  @HostListener('window:blur')
  onWindowBlur(): void {
    this.windowFocused = false;
    this.structuredEditor?.flushPendingChange();
    void this.sendHeartbeat();
  }

  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    if (document.hidden) {
      this.structuredEditor?.flushPendingChange();
      void this.sendHeartbeat();
    }
  }

  @HostListener('window:pagehide')
  onPageHide(): void {
    // Best effort only: page termination cannot await an IndexedDB commit.
    // The regular bounded checkpoints, not this event, establish durability.
    this.structuredEditor?.flushPendingChange();
  }

  @HostListener('document:keydown', ['$event'])
  onDocumentKeydown(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      void this.saveNow();
      return;
    }
    if (event.key !== 'Escape') return;
    if (this.assistantOpen()) {
      this.closeAssistant();
      return;
    }
    if (this.revisionComposerOpen()) {
      this.closeRevisionComposer();
      return;
    }
    if (this.focusMode()) {
      this.focusMode.set(false);
      this.ambience.inFocus.set(false);
      this.changed();
      return;
    }
    if (this.writerMode()) {
      this.writerMode.set(false);
      this.changed();
    }
  }

  onEditorChange(change: StructuredEditorChange): void {
    this.draftContent = change.contentJson;
    this.draftPlainText = change.plainText;
    this.livePlainText.set(change.plainText);
    this.enterWriting();
    this.scheduleUnlinkedScan();
    const metrics = documentMetrics(change.plainText, this.writingLocale());
    this.wordCount.set(metrics.wordCount);
    this.readingMinutes.set(metrics.estimatedReadingMinutes);
    this.noteActivity();
    this.changed();
  }

  noteActivity(): void {
    this.lastActivityAt = Date.now();
  }

  /* ── `@` / `/` / `#` ───────────────────────────────────────────── */

  /**
   * The editor asks whether the menu wanted this key. Answering through a
   * mutable box keeps the plugin synchronous — ProseMirror needs the verdict
   * before the key is allowed to reach the document.
   */
  onSuggestionKey(payload: { event: KeyboardEvent; handled: { value: boolean } }): void {
    payload.handled.value = this.surface.onKeyDown(payload.event);
  }

  private async runSlashCommand(command: SlashCommandId, range: { from: number; to: number }): Promise<void> {
    // The `/query` text always goes, whatever the command then does.
    this.structuredEditor?.clearRange(range);
    this.changed();

    switch (command) {
      case 'IMAGE':
        // Scrolls the chapter gallery into view rather than opening a modal:
        // it is where the 3-image budget is visible.
        this.chapterImages?.focusUpload();
        return;
      case 'NOTE':
        this.showContext.set(true);
        queueMicrotask(() => this.writerForm.controls.notes.markAsTouched());
        return;
      case 'ASSISTANT':
        this.openAssistant();
        return;
      case 'SCENE':
        await this.router.navigate(['/projects', this.projectId, 'documents'], {
          queryParams: { create: 'SCENE', parent: this.documentId },
        });
        return;
      case 'CHARACTER':
      case 'LOCATION':
      case 'OBJECT':
        // Re-opens the picker already scoped to one kind by typing the sigil
        // back for the writer.
        this.structuredEditor?.replaceRange(range.from, range.from, '@');
        return;
      default:
        return;
    }
  }

  /**
   * `@` on a name the project does not have yet.
   *
   * The entity is created first and the reference inserted only once it has a
   * real id — a reference to an entity that failed to save would be a link to
   * nothing.
   */
  private async createReferencedEntity(
    kind: ReferenceKind,
    name: string,
    range: { from: number; to: number },
    plain=false,
  ): Promise<void> {
    const trimmed = name.trim();
    if(!this.smartAccountMatches())return;
    if (!trimmed) return;
    if(trimmed.length>160){this.writerFeatureError.set(uiText("Selecciona un nombre de hasta 160 caracteres, no un párrafo completo."));return;}
    this.structuredEditor?.flushPendingChange();const revision=this.draftRevision,owner=this.smartSessions.user()?.id;

    this.writerFeatureError.set('');
    try {
      const typeKey = typeKeyForKind(kind);
      const type = await ensureReferenceType(this.entities,this.projectId,kind,()=>owner===this.smartSessions.user()?.id&&!this.editorDestroyed);
      if(owner!==this.smartSessions.user()?.id||this.editorDestroyed)return;
      const entity = await this.entities.create({
        projectId: this.projectId,
        entityTypeId: type.id,
        typeKey,
        name: trimmed,
        summary: '',
        data: {},
      });
      this.suggestions.invalidate(this.projectId);
      void this.warmSmartCatalogue();this.structuredEditor?.flushPendingChange();
      if(this.editorDestroyed||owner!==this.smartSessions.user()?.id)return;
      if(this.draftRevision!==revision){this.writerFeatureError.set(uiText("La ficha se creó, pero el texto cambió mientras se guardaba. Vincúlala cuando el fragmento esté seleccionado de nuevo."));return;}
      if(plain)this.structuredEditor?.linkNarrativeRange(range,{entityId:entity.id,typeKey:entity.typeKey});
      else this.structuredEditor?.insertReference(range, {
        entityId: entity.id,
        typeKey: entity.typeKey,
        label: entity.name,
      });
      this.changed();
    } catch (error) {
      this.structuredEditor?.dismissSuggestions();
      this.writerFeatureError.set(humanError(error));
    }
  }

  /**
   * Reconciles this chapter's `@` references and `#` tags after a save.
   *
   * Runs after the document row is written, never before: linking a chapter to
   * an entity whose text failed to save would leave the graph claiming an
   * appearance the manuscript does not contain. Failures are non-fatal — the
   * writing is already safe, and the next autosave retries.
   */
  private async syncWritingSurface(): Promise<void> {
    const references = collectReferences(this.draftContent);
    const tags = collectTags(this.draftContent);

    const referenceKey = references.map(reference => reference.entityId).sort().join(',');
    const tagKey = tags.map(tag => tag.slug).sort().join(',');
    if (referenceKey === this.syncedReferenceKey && tagKey === this.syncedTagKey) return;

    try {
      if (referenceKey !== this.syncedReferenceKey) {
        await this.tagRepository.syncDocumentReferences({
          projectId: this.projectId,
          documentId: this.documentId,
          entityIds: references.map(reference => reference.entityId),
        });
        this.syncedReferenceKey = referenceKey;
        this.sceneContextRevision.update(value=>value+1);
      }
      if (tagKey !== this.syncedTagKey) {
        await this.tagRepository.syncDocumentTags({
          projectId: this.projectId,
          documentId: this.documentId,
          tags,
        });
        this.syncedTagKey = tagKey;
        this.suggestions.invalidate(this.projectId);
        void this.suggestions.warmTags(this.projectId);
      }
    } catch {
      // Left unsynced on purpose: the manuscript saved, and forcing an error
      // banner here would suggest the writing was lost when it was not.
    }
  }

  setWritingMode(mode: WritingMode): void {
    if (this.writingMode() === mode) return;
    this.writingMode.set(mode);
    if (mode === 'REVISION') {
      this.headerForm.controls.writingStatus.setValue('IN_REVIEW');
    }
    this.changed();
  }

  toggleWriterMode(): void {
    this.writerMode.update(value => !value);
    if (!this.writerMode()) { this.focusMode.set(false); this.ambience.inFocus.set(false); }
    this.changed();
    queueMicrotask(() => this.structuredEditor?.focusEditor());
  }

  toggleFocus(): void {
    this.focusMode.update(value => !value);
    this.ambience.inFocus.set(this.focusMode());
    if (this.focusMode()) this.writerMode.set(true);
    this.changed();
    queueMicrotask(() => this.structuredEditor?.focusEditor());
  }

  openAssistant(preferredAction?: WritingAssistantAction): void {
    if (this.assistantContextRefreshTimer) {
      clearTimeout(this.assistantContextRefreshTimer);
      this.assistantContextRefreshTimer = null;
    }
    // A root-scoped service can outlive a lazy editor. Purge the previous
    // chapter and invalidate any late response before opening this context.
    this.assistantService.reset();
    this.assistantContextRefreshing.set(true);
    this.assistantPreferredAction.set(preferredAction ?? null);
    const selection = this.structuredEditor?.selectionExcerpt() ?? null;
    const currentDocument = this.document();
    const metadata = currentDocument?.metadata ?? {};
    const linkedEventId = [metadata['sceneEventId'], metadata['timelineEventId']]
      .find((value): value is string => typeof value === 'string'
        && this.timelineEvents().some(event => event.id === value && event.documentId === this.documentId)) ?? null;
    this.assistantSelection.set(selection);
    this.assistantContext.set(this.narrativeContextRuntime.build({
      profile: 'CONTINUATION',
      projectId: this.projectId,
      projectTitle: this.projectTitle(),
      documentId: this.documentId,
      documentTitle: currentDocument?.title ?? '',
      locale: this.writingLocale(),
      documentText: this.livePlainText(),
      selectedText: selection?.quotedText ?? null,
      selectionRange: selection ? { from: selection.from, to: selection.to } : null,
      documentVersion: currentDocument?.version ?? null,
      documentUpdatedAt: currentDocument?.updatedAt?.toISOString() ?? null,
      linkedEventId,
    }));
    this.assistantOpen.set(true);
    // Always refresh on open: the prose revision does not represent changes to
    // canon, entities, knowledge, timeline or the compiler's source snapshot.
    void this.refreshAssistantStoryContext(this.assistantContextRefresh.begin(), this.projectId, this.documentId);
  }

  private async refreshAssistantStoryContext(generation: number, projectId: string, documentId: string): Promise<void> {
    try {
      const [executionResult, sceneMemoryResult, scenePinsResult] = await Promise.allSettled([
        this.storyCompiler.compile(projectId, { force: true }),
        this.projectContext.getSceneMemory(projectId, documentId),
        this.projectContext.listPins(projectId, 'SCENE', documentId),
      ]);
      const execution = executionResult.status === 'fulfilled' ? executionResult.value : null;
      const currentDocument = this.document();
      const selection = this.assistantSelection();
      const metadata = currentDocument?.metadata ?? {};
      const linkedEventId = [metadata['sceneEventId'], metadata['timelineEventId']]
        .find((value): value is string => typeof value === 'string'
          && this.timelineEvents().some(event => event.id === value && event.documentId === documentId)) ?? null;
      const input = {
        profile: 'CONTINUATION' as const,
        projectId,
        projectTitle: this.projectTitle(),
        documentId,
        documentTitle: currentDocument?.title ?? '',
        locale: this.writingLocale(),
        documentText: this.livePlainText(),
        selectedText: selection?.quotedText ?? null,
        selectionRange: selection ? { from: selection.from, to: selection.to } : null,
        documentVersion: currentDocument?.version ?? null,
        documentUpdatedAt: currentDocument?.updatedAt?.toISOString() ?? null,
        linkedEventId,
      };
      const contextInput = {
        ...input,
        execution,
        sceneMemory: sceneMemoryResult.status === 'fulfilled' ? sceneMemoryResult.value : null,
        contextualPins: scenePinsResult.status === 'fulfilled' ? scenePinsResult.value : [],
        sceneMemoryUnavailable: sceneMemoryResult.status === 'rejected',
        contextualPinsUnavailable: scenePinsResult.status === 'rejected',
      };
      const contextWithoutMemories = this.narrativeContextRuntime.build(contextInput);
      let memories: Awaited<ReturnType<AssistantMemoryService['relevant']>> = [];
      let memorySourceStatus = { MODIFIED: 0, DELETED: 0, UNAVAILABLE: 0, LATER: 0, UNVERIFIED: 0 };
      let memorySourcesUnavailable = !execution;
      if (execution) {
        try {
          const sourceDocuments = new Map<string, { id: string; order: number | null; sourceVersion: number | null; sourceUpdatedAt: string | null }>(execution.snapshot.continuity.documents.map(document => [document.id, {
            id: document.id, order: document.order, sourceVersion: document.version ?? null, sourceUpdatedAt: document.updatedAt ?? null,
          }]));
          for (const unit of execution.snapshot.narrativeUnits ?? []) {
            if (!sourceDocuments.has(unit.sourceDocumentId)) sourceDocuments.set(unit.sourceDocumentId, {
              id: unit.sourceDocumentId, order: null, sourceVersion: unit.sourceVersion, sourceUpdatedAt: unit.sourceUpdatedAt,
            });
          }
          const selectionResult = await this.assistantMemory.selectRelevant(
            projectId,
            `${selection?.quotedText ?? ''} ${this.livePlainText().slice(-4_000)}`,
            {
              currentDocumentId: contextWithoutMemories.document.id,
              currentDocumentFingerprint: contextWithoutMemories.document.sourceFingerprint,
              currentDocumentVersion: contextWithoutMemories.document.sourceVersion,
              currentDocumentUpdatedAt: contextWithoutMemories.document.sourceUpdatedAt,
              currentDocumentOrder: contextWithoutMemories.document.order,
              currentDocuments: [...sourceDocuments.values()],
              currentEntityIds: execution.snapshot.continuity.entities.map(entity => entity.id),
              sourceInventoryComplete: Boolean(execution.snapshot.coverage.continuity || execution.snapshot.narrativeUnitCoverage?.complete),
              entityInventoryComplete: execution.snapshot.coverage.continuity,
              compilerSnapshotFingerprint: contextWithoutMemories.freshness.compilerSnapshotFingerprint,
            },
          );
          memories = [...selectionResult.memories];
          memorySourceStatus = { ...selectionResult.sources };
        } catch {
          memorySourcesUnavailable = true;
        }
      }
      if (!this.assistantOpen() || this.projectId !== projectId || this.documentId !== documentId
        || !this.assistantContextRefresh.isCurrent(generation)) return;
      this.assistantContext.set(this.narrativeContextRuntime.build({ ...contextInput, memories, memorySourceStatus, memorySourcesUnavailable }));
      if (execution) void this.assistantMemory.rememberCompilerState(projectId, execution).catch(() => undefined);
    } catch { /* The editor remains usable; the current prose-only context is safe. */ }
    finally {
      if (this.assistantContextRefresh.isCurrent(generation) && this.assistantOpen()
        && this.projectId === projectId && this.documentId === documentId) {
        this.assistantContextRefreshing.set(false);
      }
    }
  }

  closeAssistant(): void {
    this.assistantContextRefresh.invalidate();
    this.assistantContextRefreshing.set(false);
    if (this.assistantContextRefreshTimer) {
      clearTimeout(this.assistantContextRefreshTimer);
      this.assistantContextRefreshTimer = null;
    }
    this.assistantService.reset();
    this.assistantOpen.set(false);
    this.assistantPreferredAction.set(null);
    this.assistantSelection.set(null);
    this.assistantContext.set(null);
    queueMicrotask(() => this.structuredEditor?.focusEditor());
  }

  applyAssistant(event: AssistantApplyEvent): void {
    // Flush deferred typing before accepting any preview. A stale/late event
    // cannot cross documents, sessions or revoked/readonly permissions.
    this.structuredEditor?.flushPendingChange();
    if (!this.smartAccountMatches() || !this.canWriteManuscript() || !this.assistantOpen()
      || event.projectId !== this.projectId || event.documentId !== this.documentId
      || event.sourceText !== this.livePlainText()
      || event.requestKey !== this.assistantService.resultRequestKey()
      || this.assistantService.result()?.content !== event.text || !event.text.trim()) return;
    if (event.mode === 'REPLACE' && event.selection) {
      this.structuredEditor?.replaceRange(event.selection.from, event.selection.to, event.text);
    } else {
      this.structuredEditor?.insertText(event.text);
    }
    this.noteActivity();
    this.changed();
  }

  toggleTypewriter(): void {
    this.typewriterMode.update(value => !value);
    this.changed();
    queueMicrotask(() => this.structuredEditor?.focusEditor());
  }

  changed(): void {
    if (!this.initialized || !this.canWriteManuscript()) return;
    this.draftRevision++;
    this.checkpointLocal();
    if (this.assistantOpen()) {
      this.assistantService.reset();
      this.assistantContextRefreshing.set(true);
      this.scheduleAssistantContextRefresh();
    }
    this.saveState.set('idle');
    clearTimeout(this.autosaveTimer);
    this.autosaveTimer = setTimeout(() => void this.saveNow(), 1200);
  }

  private scheduleAssistantContextRefresh(): void {
    if (this.assistantContextRefreshTimer) clearTimeout(this.assistantContextRefreshTimer);
    // Immediately replace the old compiler-backed context with the current
    // prose-only snapshot; never send a known stale revision while recompiling.
    this.assistantSelection.set(null);
    const currentDocument = this.document();
    this.assistantContext.set(this.narrativeContextRuntime.build({
      profile: 'CONTINUATION',
      projectId: this.projectId,
      projectTitle: this.projectTitle(),
      documentId: this.documentId,
      documentTitle: currentDocument?.title ?? '',
      locale: this.writingLocale(),
      documentText: this.livePlainText(),
      selectedText: null,
      documentVersion: currentDocument?.version ?? null,
      documentUpdatedAt: currentDocument?.updatedAt?.toISOString() ?? null,
    }));
    const generation = this.assistantContextRefresh.begin();
    const projectId = this.projectId;
    const documentId = this.documentId;
    this.assistantContextRefreshTimer = setTimeout(() => {
      this.assistantContextRefreshTimer = null;
      if (this.assistantOpen()) void this.refreshAssistantStoryContext(generation, projectId, documentId);
    }, 900);
  }

  /** The live text as the branch panel compares it. */
  currentPlainText(): string {
    return this.draftPlainText || this.document()?.plainText || '';
  }

  async createBranch(request: BranchCreateRequest): Promise<void> {
    await this.persistBranchState(state => addBranch(state, {
      name: request.name,
      text: this.currentPlainText(),
      wordCount: this.wordCount(),
    }));
  }

  /**
   * Promotion swaps which text is live and writes the *promoted* text into
   * the document. The previous main is preserved by `promoteBranch`, so an
   * author can always walk it back.
   */
  async promoteBranch(branch: DraftBranch): Promise<void> {
    const current = this.document();
    if (!current || this.branchBusy()) return;

    const result = promote(
      this.branchState(),
      branch.id,
      { text: this.currentPlainText(), wordCount: this.wordCount() },
    );
    if (!result) return;

    this.branchBusy.set(true);
    this.writerFeatureError.set('');

    try {
      await this.saveNow();
      if (this.saveState() === 'error') return;

      const latest = this.document();
      if (!latest) return;

      const metrics = documentMetrics(result.nextMainText, this.writingLocale());
      const saved = await this.repository.save({
        projectId: this.projectId,
        documentId: this.documentId,
        expectedVersion: latest.version,
        observedLocalRevision: latest.localRevision,
        title: this.headerForm.getRawValue().title,
        summary: latest.summary ?? '',
        contentJson: textDocumentJson(result.nextMainText) as StructuredContent,
        plainText: result.nextMainText,
        writingLocale: this.writingLocale(),
        status: latest.status,
        writingStatus: latest.writingStatus,
        metadata: writeBranchState(latest.metadata, result.state),
      });

      void metrics;
      // applyDocument rehydrates the editor, forms and counters from the
      // saved row — the same path a version restore takes.
      this.initialized = false;
      this.applyDocument(saved);
      this.initialized = true;
      this.branchState.set(result.state);
      this.saveState.set('saved');
    } catch (error) {
      this.writerFeatureError.set(humanError(error));
    } finally {
      this.branchBusy.set(false);
    }
  }

  async deleteBranch(branch: DraftBranch): Promise<void> {
    await this.persistBranchState(state => removeBranch(state, branch.id));
  }

  /** Writes a new branch state into the document without touching its text. */
  private async persistBranchState(
    change: (state: BranchState) => BranchState,
  ): Promise<void> {
    const current = this.document();
    if (!current || this.branchBusy()) return;

    this.branchBusy.set(true);
    this.writerFeatureError.set('');

    try {
      await this.saveNow();
      if (this.saveState() === 'error') return;

      const latest = this.document();
      if (!latest) return;

      const next = change(readBranchState(latest.metadata));
      const saved = await this.repository.save({
        projectId: this.projectId,
        documentId: this.documentId,
        expectedVersion: latest.version,
        observedLocalRevision: latest.localRevision,
        title: this.headerForm.getRawValue().title,
        summary: latest.summary ?? '',
        contentJson: latest.contentJson,
        plainText: latest.plainText,
        writingLocale: this.writingLocale(),
        status: latest.status,
        writingStatus: latest.writingStatus,
        metadata: writeBranchState(latest.metadata, next),
      });

      this.document.set(saved);
      if(this.remoteRevision()!==null && this.remoteRevision()!<=saved.version) {
        this.remoteRevision.set(null);
        this.collaborationNotice.set(this.manuscriptRole()==='EDITOR'?'Manuscrito compartido · Editor.':'');
      }
      this.branchState.set(next);
    } catch (error) {
      this.writerFeatureError.set(humanError(error));
    } finally {
      this.branchBusy.set(false);
    }
  }

  private buildSaveInput(current:NarrativeDocument):SaveDocumentInput {
      const header = this.headerForm.getRawValue();
      const scene = this.sceneForm.getRawValue();
      const writer = this.writerForm.getRawValue();
      const metadata = writeSpecializedEditorState({
        ...mergeSmartWriterState(current.metadata,this.smartWriter()),
        ...(current.documentType === 'SCENE'
          ? {
              scene: {
                objective: scene.objective,
                conflict: scene.conflict,
                outcome: scene.outcome,
                emotions: this.tags(scene.emotions),
                clues: this.tags(scene.clues),
                consequences: scene.consequences,
              },
            }
          : {}),
        writer: {
          ...this.object(current.metadata['writer']),
          mode: this.writingMode(),
          fullscreen: this.writerMode(),
          focusMode: this.focusMode(),
          typewriterMode: this.typewriterMode(),
          context: writer.context,
          notes: writer.notes,
          tools: {...this.object(this.object(current.metadata['writer'])['tools']),...this.writerTools(),workshops:{...this.object(this.object(this.object(current.metadata['writer'])['tools'])['workshops']),...this.writerTools().workshops}},
        },
      }, this.specializedEditorState());
      return {
        projectId: this.projectId,
        documentId: this.documentId,
        expectedVersion: current.version,
        observedLocalRevision: current.localRevision,
        title: header.title,
        summary: header.summary,
        contentJson: this.draftContent,
        plainText: this.draftPlainText,
        writingLocale: this.writingLocale(),
        status: documentStatusForWriting(header.writingStatus),
        writingStatus: header.writingStatus,
        metadata,
      };
  }

  exportUnsavedRecovery():void{
    if(!this.smartAccountMatches())return;
    this.structuredEditor?.flushPendingChange();const current=this.document();if(!current)return;
    const url=URL.createObjectURL(new Blob([JSON.stringify({format:'scriptoria-editor-recovery-v1',snapshot:this.buildSaveInput(current)},null,2)],{type:'application/json;charset=utf-8'}));
    const anchor=document.createElement('a');anchor.href=url;anchor.download=`scriptoria-unsaved-${this.documentId}.json`;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),30_000);
  }
  private checkpointLocal():void {
    const current=this.document();if(!current||!this.initialized||!this.canWriteManuscript())return;
    const revision=this.draftRevision;
    void this.repository.captureLocal(this.buildSaveInput(current)).catch(()=>{
      if(revision===this.draftRevision){this.saveState.set('error');this.error.set(uiText("No se pudo confirmar la copia local. No cierres el editor; exporta o copia el texto antes de salir."));}
    });
  }

  async saveNow(): Promise<void> {
    this.structuredEditor?.flushPendingChange();
    if(!this.canWriteManuscript())return;
    const current = this.document();
    if (!current) return;
    if (this.saveState() === 'saved') return;
    if (this.headerForm.invalid) {
      this.headerForm.controls.title.markAsTouched();
      this.error.set(uiText("Escribe un título antes de guardar. El contenido permanece en pantalla."));
      this.saveState.set('error');
      return;
    }
    if (this.saving) {
      this.saveQueued = true;
      return;
    }
    this.saving = true;
    this.saveState.set('saving');
    this.error.set('');
    const captured = this.draftRevision;
    try {
      const saved = await this.repository.save(this.buildSaveInput(current));
      const completedChapter =
        current.documentType === 'CHAPTER' &&
        current.writingStatus !== 'COMPLETE' &&
        saved.writingStatus === 'COMPLETE';
      this.document.set(saved);
      this.saveState.set(
        captured === this.draftRevision && !this.saveQueued ? 'saved' : 'idle',
      );
      // Fire-and-forget: the manuscript is already durable, and the reference
      // graph must never hold up the save indicator.
      void this.syncWritingSurface().finally(() => this.compilerBackground.schedule({
        projectId: this.projectId,
        // The compiler compares source fingerprints after the reference graph
        // is durable. Marking every prose save as a structural DOCUMENT change
        // forced unrelated timeline/plot rules and defeated incremental scope.
        dirtyNodes: [],
        deep: completedChapter,
      }));
      if (completedChapter) {
        clearTimeout(this.progressionSaveTimer);
        this.progressionSaveTimer=undefined;
        void this.syncProgression('CHAPTER_COMPLETED');
      } else if (Math.floor(current.wordCount/100)!==Math.floor(saved.wordCount/100) && !this.progressionSaveTimer) {
        if (this.editorDestroyed) {
          void this.gamificationActivity.syncAuthoritativeProgress('WORD_COUNT_UPDATED');
          return;
        }
        // Only after a durable save crosses an XP boundary; never per keystroke.
        this.progressionSaveTimer=setTimeout(()=>{
          this.progressionSaveTimer=undefined;
          void this.syncProgression('WORD_COUNT_UPDATED');
        },30000);
      }
    } catch (error) {
      // Sin red el texto no se pierde: quedó en este dispositivo y en la cola.
      // Se dice con esas palabras y no con «Sin guardar», que es lo que haría
      // cerrar el portátil creyendo que se perdió el capítulo.
      if (error instanceof OfflineSaveQueued) {
        this.saveState.set('offline');
        this.error.set('');
      } else {
        this.error.set(this.conflictMessage(error));
        this.saveState.set('error');
      }
    } finally {
      this.saving = false;
      if (this.saveQueued || captured !== this.draftRevision) {
        this.saveQueued = false;
        void this.saveNow();
      }
    }
  }

  async openStoryCompiler(): Promise<void> {
    await this.saveNow();
    if (this.saveState() === 'error') return;
    await this.router.navigate(['/projects', this.projectId, 'continuidad'], {
      queryParams: { deep: 1, from: this.documentId },
    });
  }

  async startSession(): Promise<void> {
    if (this.sessionBusy()) return;
    this.sessionBusy.set(true);
    this.writerFeatureError.set('');
    try {
      await this.saveNow();
      if (this.saveState() === 'error') return;
      const active = await this.writing.startSession({
        projectId: this.projectId,
        documentId: this.documentId,
        mode: modeForIntent(this.sessionIntent()),
        goalWords: this.sessionGoal(),
        startWordCount: this.wordCount(),
      });
      this.session.set(active);
      this.sessionIntents_remember(active.id);
      this.otherActiveSession.set(null);
      this.localActiveSeconds.set(0);
      this.pendingActiveSeconds.set(0);
      this.lastActivityAt = Date.now();
      this.writerMode.set(true);
      queueMicrotask(() => this.structuredEditor?.focusEditor());
    } catch (error) {
      this.writerFeatureError.set(humanError(error));
    } finally {
      this.sessionBusy.set(false);
    }
  }

  private sessionIntents_remember(sessionId: string): void {
    this.sessionIntentStore.remember(sessionId, this.sessionIntent());
  }

  /* ── El gancho de continuidad ─────────────────────────────────────
     Al cerrar se pide una línea sobre lo que viene después; al volver, esa
     línea está delante del texto. La página en blanco no está al principio
     del libro: está al principio de cada sesión. */

  private readonly savedNote = signal<ContinuityNote | null>(null);
  /** Se apaga en cuanto se teclea: para entonces el gancho ya hizo su trabajo. */
  private readonly noteConsumed = signal(false);
  readonly askingNote = signal(false);
  readonly noteDraft = signal('');

  /**
   * La línea que se enseña al llegar, o nada.
   *
   * Se compara contra el texto **guardado** y no contra el que se está
   * tecleando: `noteToShow` normaliza el documento entero para ver si la línea
   * ya está escrita, y hacerlo en cada pulsación sería trabajo por fotograma
   * en el sitio donde menos se puede gastar.
   */
  readonly continuityHook = computed<ContinuityNote | null>(() => {
    if (this.noteConsumed()) return null;
    return noteToShow(this.savedNote(), Date.now(), this.currentPlainText());
  });

  /**
   * El gancho se gasta al escribir.
   *
   * No se guarda «ya la vio»: si volvió a abrir y se puso a escribir, la línea
   * cumplió. Dejarla puesta obligaría a cerrarla a mano, y una nota vieja
   * flotando sobre el capítulo es exactamente el ruido que esto evita.
   */
  private consumeContinuityNote(): void {
    if (this.noteConsumed()) return;
    this.noteConsumed.set(true);
    if (!this.savedNote()) return;
    this.continuityNotes.forget(this.documentId);
    this.savedNote.set(null);
  }

  setNoteDraft(event: Event): void {
    this.noteDraft.set((event.target as HTMLInputElement | HTMLTextAreaElement).value);
  }

  saveContinuityNote(): void {
    this.savedNote.set(this.continuityNotes.save(this.documentId, this.noteDraft()));
    // No se vuelve a enseñar en esta visita: acaba de escribirla.
    this.noteConsumed.set(true);
    this.askingNote.set(false);
    this.noteDraft.set('');
  }

  dismissNoteQuestion(): void {
    this.askingNote.set(false);
    this.noteDraft.set('');
  }

  /** Summary of the session that just ended, for the completion card. */
  readonly lastSessionSummary = computed(() => {
    const finished = this.lastCompletedSession();
    if (!finished) return null;
    return summarizeSession(
      finished,
      this.document()?.title ?? 'este documento',
      this.sessionIntentStore.resolve(finished),
    );
  });

  /* ── La medida del formato ────────────────────────────────────────
     Scriptoria contaba palabras y minutos de lectura para todo. A una novela
     le vale; a un poema le decía «142 palabras · 1 min», que no es una medida
     peor sino otra cosa. */

  readonly writingProfile = signal<WritingProfile>('NOVEL');

  readonly measure = computed(() => measureFor(
    this.writingProfile(),
    this.livePlainText() || this.currentPlainText(),
    this.writingLocale(),
  ));

  /**
   * El aviso de metro, solo para quien escribe en verso.
   *
   * Entra por el árbitro como una lente más: en un poema, «un verso se sale
   * del endecasílabo» compite con las demás notas y no se apila encima.
   */
  private readonly metreNotice = computed(() => {
    const profile = this.writingProfile();
    if (profile !== 'POETRY' && profile !== 'LYRICS') return '';
    return metreWarning(this.livePlainText() || this.currentPlainText());
  });

  /* ── El árbitro ───────────────────────────────────────────────────
     Siete avisos pueden aparecer a la vez en esta pantalla. El árbitro decide
     cuál —si alguno— se ha ganado la interrupción.

     Gobierna solo el **consejo no pedido**. El aviso de dictado y el de
     progresión son respuestas a algo que el escritor acaba de hacer, y
     silenciar una respuesta es peor que darla: parece que el botón no
     funcionó. Esos siguen fuera. */

  readonly moment = signal<WriterMoment>('OPENING');
  private idleTimer: ReturnType<typeof setTimeout> | undefined;

  /**
   * Escribir es el momento en que casi nadie tiene derecho a hablar, y la
   * pausa el momento en que alguno sí.
   *
   * `finishSession()` no basta como única puerta a `FINISHING`: solo existe si
   * el escritor abrió una sesión cronometrada, y quien no use esa función no
   * llegaría nunca — el mantenimiento quedaría mudo para siempre. Dejar de
   * teclear es la señal que sí tiene todo el mundo.
   */
  private enterWriting(): void {
    this.moment.set('WRITING');
    // Ya está escribiendo: el gancho de ayer sobra a partir de aquí.
    this.consumeContinuityNote();
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => this.moment.set('FINISHING'), IDLE_PAUSE_MS);
  }
  private readonly dismissedVoices = signal<readonly string[]>([]);
  private readonly spokenThisSession = signal(0);

  private readonly lensCandidates = computed<LensCandidate[]>(() => {
    const out: LensCandidate[] = [];

    const pending = this.unlinked();
    if (pending.length) {
      // El id nombra el aviso concreto, no la lente: apartar «Elena, 6 veces»
      // no puede callar «Marcus, 3 veces» de mañana.
      out.push({
        kind: 'UNLINKED_MENTIONS',
        id: `unlinked:${pending.map(item => item.entityId).sort().join(',')}`,
        // Sin género gramatical: el titular se completa en la plantilla con
        // una misma frase, y «no la ve» / «no lo ve» obligaría a saber el
        // género de cada personaje para una sola línea de aviso.
        message: pending.length === 1
          ? `Nombras a ${pending[0]!.name} ${pending[0]!.count === 1 ? 'una vez' : `${pending[0]!.count} veces`} sin enlazar.`
          : `${pending.length} personajes aparecen sin enlazar en este capítulo.`,
      });
    }

    const dialogue = this.dialogueSummary();
    if (dialogue) out.push({ kind: 'DIALOGUE', id: `dialogue:${dialogue}`, message: dialogue });

    // En verso, la lente de diálogo calla y habla esta: son la misma clase de
    // nota —«tu obra no cumple sus propias normas»— sobre formatos distintos.
    const metre = this.metreNotice();
    if (metre) out.push({ kind: 'METRE', id: `metre:${metre}`, message: metre });

    const continuity = this.continuityNoticeCandidate();
    if (continuity) out.push(continuity);

    return out;
  });

  /**
   * Los avisos que se pintan solos y no le toca al árbitro repartir.
   *
   * Son respuestas a algo que el escritor acaba de hacer —pulsar el micrófono,
   * cerrar la sesión— o a algo que está roto. Callarlas sería peor que darlas:
   * parece que el botón no funcionó. Se pintan siempre; lo que hacen es cerrar
   * la boca al árbitro mientras están en pantalla.
   */
  private readonly floorTaken = computed(() => Boolean(
    this.writerFeatureError() || this.progressionNotice() || this.dictationNotice() || this.error(),
  ));

  readonly voice = computed(() => chooseVoice({
    moment: this.moment(),
    candidates: this.lensCandidates(),
    dismissed: this.dismissedVoices(),
    spokenThisSession: this.spokenThisSession(),
    floorTaken: this.floorTaken(),
  }));

  /** Lo que la lente de diálogo querría decir; la decisión no es suya. */
  readonly dialogueSummary = signal('');

  speaks(kind: LensCandidate['kind']): boolean {
    return this.voice()?.kind === kind;
  }

  /**
   * La cuota se gasta al **resolverse** el aviso, no al pintarse.
   *
   * En parte porque es lo correcto —mientras el primer aviso sigue en pantalla
   * no hay ningún segundo compitiendo con él; la cuota solo importa cuando el
   * hueco queda libre—, y en parte porque contarlo al pintarse exigiría un
   * efecto que lee `voice()` y escribe `spokenThisSession`, del que `voice()`
   * depende. Ese efecto se vuelve dependiente de sí mismo y Angular deja de
   * ejecutarlo: es literalmente el fallo que dejó muda la lente de diálogo.
   */
  private spendBudget(): void {
    const voice = this.voice();
    if (voice && spendsBudget(voice)) this.spokenThisSession.update(count => count + 1);
  }

  /** Apartar el aviso: ni vuelve este, ni entra otro detrás en esta sesión. */
  dismissVoice(): void {
    const voice = this.voice();
    if (!voice) return;
    this.spendBudget();
    this.dismissedVoices.update(list => [...list, voice.id]);
  }

  async reviewContinuityNotice(): Promise<void> {
    const voice = this.voice();
    if (!voice || voice.kind !== 'CONTINUITY') return;
    this.spendBudget();
    this.dismissedVoices.update(list => [...list, voice.id]);
    await this.router.navigate(['/projects', this.projectId, 'continuidad'], {
      queryParams: { from: this.documentId },
    });
  }

  /* ── Menciones sin enlazar ────────────────────────────────────────
     El motor de continuidad solo ve lo que está enlazado, así que un nombre
     escrito sin `@` es invisible para él. Esto cierra ese hueco, y de la única
     forma honesta: proponiendo. Un enlace que el escritor no puso es una
     afirmación sobre su obra, y esas las hace él. */

  readonly unlinked = signal<readonly UnlinkedMention[]>([]);
  readonly linkingMention = signal('');
  private unlinkedTimer?: ReturnType<typeof setTimeout>;

  /**
   * Se recalcula sin prisa. Recorrer el capítulo entero contra el reparto en
   * cada pulsación sería el tipo de coste que hace que el editor se sienta
   * pesado en un teléfono, y esto no es urgente: la mención sigue ahí.
   */
  private scheduleUnlinkedScan(): void {
    clearTimeout(this.unlinkedTimer);
    this.unlinkedTimer = setTimeout(() => this.scanUnlinked(), 2500);
  }

  private scanUnlinked(): void {
    const text = this.currentPlainText();
    const catalogue = this.suggestions.getCachedCandidates(this.projectId);
    if (!text || !catalogue?.length) {
      this.unlinked.set([]);
      return;
    }
    const linked = collectReferences(this.draftContent).map(reference => reference.entityId);
    this.unlinked.set(findUnlinkedMentions(text, catalogue, linked));
  }

  /**
   * Enlaza todas las apariciones de esa entidad en el capítulo, de una vez.
   *
   * De una vez porque enlazar doce menciones una a una es exactamente el
   * trabajo que nadie hace, y sin hacerlo la continuidad sigue medio ciega.
   */
  async linkMention(mention: UnlinkedMention): Promise<void> {
    if (this.linkingMention()) return;
    this.linkingMention.set(mention.entityId);
    try {
      const candidate = this.suggestions.getCachedCandidates(this.projectId)
        ?.find(entry => entry.entityId === mention.entityId);
      if (!candidate) return;

      this.structuredEditor?.linkAllOccurrences(mention.forms, {
        entityId: candidate.entityId,
        typeKey: candidate.typeKey,
        label: candidate.name,
      });
      this.changed();
      // Arreglarlo cuenta igual que apartarlo: el aviso ya cumplió su función,
      // y encadenar «bien, ahora esto otro» es como se pierde a un escritor.
      this.spendBudget();
      this.unlinked.set(this.unlinked().filter(item => item.entityId !== mention.entityId));
    } finally {
      this.linkingMention.set('');
    }
  }

  dismissMention(mention: UnlinkedMention): void {
    this.spendBudget();
    this.unlinked.set(this.unlinked().filter(item => item.entityId !== mention.entityId));
  }

  /* ── Dictado ──────────────────────────────────────────────────────
     Nadie escribe una novela tecleando en un teléfono; mucha gente la dicta
     caminando. Lo que lo hace útil y no un juguete es que decir «Elena»
     produzca la referencia de verdad — la misma arista que leen el grafo, la
     continuidad y el pulso. */

  readonly dictating = signal(false);
  readonly dictationNotice = signal('');

  dictationAvailable(): boolean {
    return this.dictation.available();
  }

  async dictate(): Promise<void> {
    if (this.dictating()) {
      this.dictation.cancel();
      this.dictating.set(false);
      return;
    }

    if(!this.progressionAccess.has('DICTATION')) {
      this.dictationNotice.set(this.progressionAccess.requirement('DICTATION')+'. Desbloquea el dictado en Recompensas.');
      return;
    }

    this.dictating.set(true);
    this.dictationNotice.set('');
    try {
      const result = await this.dictation.listen(this.writingLocale());
      if (!result.heard) {
        this.dictationNotice.set(DICTATION_REASONS[result.reason ?? 'failed']);
        return;
      }

      // El reparto sale del mismo catálogo caliente que alimenta al menú de
      // `@`, así que dictar no cuesta una petición de red por frase.
      const catalogue = this.suggestions.suggest(this.projectId, '') ?? [];
      const byId = new Map(catalogue.map(entry => [entry.entityId, entry]));
      const segments = segmentDictation(
        result.transcript,
        catalogue.map(entry => ({ entityId: entry.entityId, name: entry.name })),
      );

      this.structuredEditor?.insertDictated(segments.map(segment => {
        const entity = segment.entityId ? byId.get(segment.entityId) : undefined;
        return entity
          ? { text: segment.text, reference: { entityId: entity.entityId, typeKey: entity.typeKey } }
          : { text: segment.text };
      }));
      this.changed();

      const named = segments.filter(segment => segment.entityId).length;
      this.dictationNotice.set(
        named
          ? `${named} ${named === 1 ? 'referencia enlazada' : 'referencias enlazadas'}.`
          : '',
      );
    } catch {
      this.dictationNotice.set(DICTATION_REASONS.failed);
    } finally {
      this.dictating.set(false);
    }
  }

  async finishSession(): Promise<void> {
    const active = this.session();
    if (!active || this.sessionBusy()) return;
    this.sessionBusy.set(true);
    this.writerFeatureError.set('');
    try {
      await this.saveNow();
      if (this.saveState() === 'error') return;
      const finished = await this.writing.finishSession({
        sessionId: active.id,
        currentWordCount: this.wordCount(),
        activeSeconds: this.pendingActiveSeconds(),
        status: 'COMPLETED',
      });
      this.session.set(null);
      this.lastCompletedSession.set(finished);
      this.localActiveSeconds.set(0);
      this.pendingActiveSeconds.set(0);
      this.sessionGoal.set(finished.goalWords);
      const completedGoal = finished.goalWords !== null
        && finished.goalWords > 0
        && finished.wordsWritten >= finished.goalWords;
      void this.syncProgression(completedGoal ? 'WRITING_GOAL_COMPLETED' : 'WRITING_SESSION_COMPLETED');

      // La copia local, sin pedirla. Va después de cerrar la sesión y sin
      // `await`: escribir el manuscrito a disco tarda, y quien acaba de
      // terminar de escribir no debe esperar a nada. `maybeBackup` decide si
      // toca y nunca lanza, así que un fallo de disco no puede llegar aquí.
      void this.autoBackup.maybeBackup(this.projectId, this.wordCount() > 0);

      // Cerrar la sesión es el único hueco cómodo para el mantenimiento.
      this.moment.set('FINISHING');

      // La pregunta que hace que mañana no empiece en blanco. Solo después de
      // una sesión de verdad: preguntarlo tras cincuenta palabras convierte un
      // gesto en un formulario.
      if (shouldAskForNote({ words: finished.wordsWritten, hasNote: this.savedNote() !== null })) {
        this.askingNote.set(true);
      }

      // La página que se dobla como marcapáginas. Va aquí y no en el botón:
      // si el guardado falla, no hay nada que celebrar.
      this.brand.sessionFinished();

      // Never interrupt the writer. The root shell consumes this only after
      // the user navigates to a safe, non-writing route.
      this.adPolicy.queueInterstitial('SESSION_END_INTERSTITIAL');
    } catch (error) {
      this.writerFeatureError.set(humanError(error));
    } finally {
      this.sessionBusy.set(false);
    }
  }

  setSessionGoal(event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    this.sessionGoal.set(Number.isFinite(value) && value > 0 ? Math.min(1000000, Math.floor(value)) : null);
  }

  async reloadWriterFeatures(): Promise<void> {
    this.writerFeatureError.set('');
    try {
      const [marks, active] = await Promise.all([
        this.writing.listRevisionMarks(this.projectId, this.documentId),
        this.writing.activeSession(),
      ]);
      this.revisionMarks.set(marks);
      if (active?.documentId === this.documentId) {
        this.session.set(active);
        this.sessionGoal.set(active.goalWords);
        this.otherActiveSession.set(null);
      } else {
        this.session.set(null);
        this.otherActiveSession.set(active);
      }
    } catch (error) {
      this.writerFeatureError.set(humanError(error));
    }
  }

  openRevisionComposer(): void {
    this.capturedSelection.set(this.structuredEditor?.selectionExcerpt() ?? null);
    this.revisionForm.reset({ reason: 'OTHER', notes: '', checklist: '' });
    this.revisionComposerOpen.set(true);
  }

  closeRevisionComposer(): void {
    this.revisionComposerOpen.set(false);
    this.capturedSelection.set(null);
  }

  async createRevisionMark(): Promise<void> {
    if (this.revisionForm.invalid || this.revisionBusy()) return;
    this.revisionBusy.set(true);
    this.writerFeatureError.set('');
    try {
      const value = this.revisionForm.getRawValue();
      const mark = await this.writing.createRevisionMark({
        projectId: this.projectId,
        documentId: this.documentId,
        selection: this.capturedSelection(),
        reason: value.reason,
        notes: value.notes.trim(),
        checklist: this.checklistFromText(value.checklist),
      });
      this.revisionMarks.update(items => [mark, ...items]);
      this.closeRevisionComposer();
      if (this.headerForm.controls.writingStatus.value !== 'IN_REVIEW') {
        this.headerForm.controls.writingStatus.setValue('IN_REVIEW');
      }
    } catch (error) {
      this.writerFeatureError.set(humanError(error));
    } finally {
      this.revisionBusy.set(false);
    }
  }

  async updateMarkReason(mark: DocumentRevisionMark, event: Event): Promise<void> {
    const reason = (event.target as HTMLSelectElement).value as RevisionReason;
    await this.updateMark(mark, { reason });
  }

  async updateMarkNotes(mark: DocumentRevisionMark, event: Event): Promise<void> {
    const notes = (event.target as HTMLTextAreaElement).value;
    await this.updateMark(mark, { notes });
  }

  async toggleChecklist(mark: DocumentRevisionMark, itemId: string): Promise<void> {
    const checklist = mark.checklist.map(item =>
      item.id === itemId ? { ...item, done: !item.done } : item,
    );
    await this.updateMark(mark, { checklist });
  }

  async toggleResolved(mark: DocumentRevisionMark): Promise<void> {
    if (this.revisionBusy()) return;
    this.revisionBusy.set(true);
    this.writerFeatureError.set('');
    try {
      const saved = await this.writing.setRevisionMarkResolved(
        this.projectId,
        mark.id,
        mark.status !== 'RESOLVED',
      );
      this.replaceMark(saved);
      if (mark.status !== 'RESOLVED' && saved.status === 'RESOLVED') {
        void this.syncProgression('REVISION_RESOLVED');
      }
    } catch (error) {
      this.writerFeatureError.set(humanError(error));
    } finally {
      this.revisionBusy.set(false);
    }
  }

  async deleteRevisionMark(mark: DocumentRevisionMark): Promise<void> {
    if (
      this.revisionBusy() ||
      !confirm(uiText("¿Eliminar esta marca de revisión? Esta acción no modifica el manuscrito."))
    ) {
      return;
    }
    this.revisionBusy.set(true);
    this.writerFeatureError.set('');
    try {
      await this.writing.deleteRevisionMark(this.projectId, mark.id);
      this.revisionMarks.update(items => items.filter(item => item.id !== mark.id));
    } catch (error) {
      this.writerFeatureError.set(humanError(error));
    } finally {
      this.revisionBusy.set(false);
    }
  }

  revisionReasonLabel(reason: RevisionReason): string {
    return this.revisionReasons.find(item => item.value === reason)?.label ?? reason;
  }

  sessionDuration(session: WritingSession): string {
    return activeTimeLabel(session.activeSeconds);
  }

  async historyToggle(event: Event): Promise<void> {
    if ((event.target as HTMLDetailsElement).open && !this.historyLoaded()) await this.refreshHistory();
  }

  async refreshHistory(): Promise<void> {
    if (this.historyLoading()) return;
    const generation = ++this.historyLoadGeneration;
    this.historyLoading.set(true);
    this.historyError.set('');
    this.historyLoaded.set(false);
    this.versions.set([]);
    this.historyCurrentVersion.set(null);
    try {
      const [versions, current] = await Promise.all([
        this.repository.listVersions(this.projectId, this.documentId),
        this.repository.getPersistedDocument(this.projectId, this.documentId),
      ]);
      if (generation !== this.historyLoadGeneration) return;
      if (current.projectId !== this.projectId || current.id !== this.documentId
        || versions.some(version => version.projectId !== this.projectId || version.documentId !== this.documentId)) {
        throw new Error('El historial recibido no corresponde al documento abierto.');
      }
      this.versions.set(versions);
      this.historyCurrentVersion.set(persistedDocumentSnapshot(current));
      this.historyLoaded.set(true);
    } catch (error) {
      if (generation === this.historyLoadGeneration) this.historyError.set(humanError(error));
    } finally {
      if (generation === this.historyLoadGeneration) this.historyLoading.set(false);
    }
  }

  @HostListener('window:online')
  onHistoryConnectionRestored(): void {
    if (this.historyLoaded() || this.historyError()) void this.refreshHistory();
  }

  async restoreVersion(version: DocumentVersion): Promise<void> {
    // Flush a pending editor transaction before checking state. If it exposed
    // unsaved work, stop; never replace that local draft with an older snapshot.
    this.structuredEditor?.flushPendingChange();
    const current = this.document();
    if (!current) return;
    const persistedCurrent = this.historyCurrentVersion();
    const isLoadedVersion = this.versions().some(candidate => candidate.id === version.id
      && candidate.projectId === this.projectId && candidate.documentId === this.documentId);
    const allowed = canRestoreDocumentVersion({
      online: typeof navigator !== 'undefined' && navigator.onLine,
      editorSaved: this.saveState() === 'saved' && persistedCurrent?.version === current.version,
      saving: this.saveState() === 'saving' || this.saving,
      sameDocument: Boolean(persistedCurrent)
        && version.projectId === this.projectId && version.documentId === this.documentId,
      historicalVersion: isLoadedVersion && version.version < current.version,
    });
    if (!allowed) {
      this.historyError.set(uiText("No se restauró: guarda/sincroniza el borrador y actualiza el historial para confirmar la última revisión online. La comparación no modificó el documento."));
      return;
    }
    if (!confirm(uiText("Comparaste la versión {p0}. ¿Restaurarla ahora? Se creará una revisión nueva y se conservará el historial.", {p0: (version.version)}))) return;
    try {
      const saved = await this.repository.restoreVersionSnapshot(versionRestoreInput(version, current, this.writingLocale()));
      this.initialized = false;
      this.applyDocument(saved);
      this.initialized = true;
      this.saveState.set('saved');
      await this.refreshHistory();
    } catch (error) {
      this.historyError.set(humanError(error));
    }
  }

  async linkEntity(request: EntityLinkRequest): Promise<void> {
    if (!request.entityId || this.linking()) return;
    this.linking.set(true);
    try {
      await this.repository.linkEntity(this.projectId, this.documentId, request.entityId, request.role);
      this.links.set(await this.repository.listEntityLinks(this.projectId, this.documentId));
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.linking.set(false);
    }
  }

  async unlink(link: DocumentEntityLink): Promise<void> {
    try {
      await this.repository.unlinkEntity(this.projectId, link.id);
      this.links.update(items => items.filter(item => item.id !== link.id));
    } catch (error) {
      this.error.set(humanError(error));
    }
  }

  async trash(): Promise<void> {
    if(this.manuscriptRole()!=='OWNER')return;
    if (!confirm(uiText("¿Mover este contenido a la papelera?"))) return;
    try {
      if (this.session()) {
        await this.finishSession();
        if (this.session()) return;
      }
      this.structuredEditor?.flushPendingChange();
      const current=this.document();if(!current)return;
      await this.repository.captureLocal(this.buildSaveInput(current));
      await this.repository.moveToTrash(this.projectId, this.documentId,current.version);
      await this.router.navigate(
        ['/projects', this.projectId, 'documents'],
        { queryParams: { view: this.document()?.documentType }, replaceUrl: true },
      );
    } catch (error) {
      this.error.set(humanError(error));
    }
  }

  async restoreDocument(): Promise<void> {
    if(this.manuscriptRole()!=='OWNER')return;
    try {
      const current=this.document();if(!current)return;
      await this.repository.restore(this.projectId, this.documentId,current.version);
      this.applyDocument(await this.repository.get(this.projectId, this.documentId));
    } catch (error) {
      this.error.set(humanError(error));
    }
  }

  /**
   * «Guardado» y «sincronizado» no son lo mismo, y aquí se dicen distinto.
   *
   * El texto está a salvo en el dispositivo en cuanto se guarda; llegar al
   * servidor es otra cosa que puede tardar. Confundirlos en una sola palabra
   * es lo que hace que un escritor cierre el portátil creyendo que su capítulo
   * está en la nube cuando sigue en una cola, así que la etiqueta sigue al
   * motor hasta que la cola se vacía de verdad.
   */
  saveLabel(): string {
    if (this.saveState() === 'saving') return 'Guardando…';
    if (this.saveState() === 'error') return uiText("Sin guardar");
    if (this.saveState() === 'offline') {
      if (this.sync.storageError()) return uiText("Guardado local · No se pudo comprobar sincronización");
      if (!this.sync.ready()) return uiText("Guardado local · Comprobando pendientes");
      const sync = this.sync.state();
      if (sync === 'CONFLICT') return uiText("Guardado aquí · hay que decidir");
      if (sync === 'SYNCING') return uiText("Guardado aquí · subiendo");
      if (this.sync.pending() === 0) return uiText("Guardado y sincronizado");
      return uiText("Guardado aquí · se enviará solo");
    }
    if (this.saveState() === 'saved') return uiText("Guardado");
    return uiText("Cambios pendientes");
  }

  /**
   * The manuscript's own table of contents. Read-only navigation: it never
   * mutates anything, and a failure leaves the panel empty rather than
   * blocking writing.
   */
  private async loadStructure(): Promise<void> {
    try {
      const page = await this.repository.list({ projectId: this.projectId, pageSize: 200 });
      const byParent = new Map<string, NarrativeDocument[]>();
      for (const item of page.items) {
        const key = item.parentId ?? '';
        const siblings = byParent.get(key);
        if (siblings) siblings.push(item);
        else byParent.set(key, [item]);
      }
      for (const siblings of byParent.values()) {
        siblings.sort((first, second) => first.position - second.position);
      }

      const flattened: StructureNode[] = [];
      const walk = (parentId: string, depth: number): void => {
        for (const item of byParent.get(parentId) ?? []) {
          flattened.push({ document: item, depth });
          if (depth < 2) walk(item.id, depth + 1);
        }
      };
      walk('', 0);
      this.structure.set(flattened);
    } catch {
      this.structure.set([]);
    }
  }

  private applyDocument(documentItem: NarrativeDocument): void {
    this.document.set(documentItem);
    // Lo primero que se ve al llegar: la línea que se dejó ayer. Se lee aquí y
    // no en el constructor porque hasta que no hay documento no hay texto
    // contra el que comprobar si ya se escribió.
    this.savedNote.set(this.continuityNotes.read(this.documentId));
    void this.loadStructure();
    this.headerForm.setValue(
      {
        title: documentItem.title,
        summary: documentItem.summary ?? '',
        writingStatus: documentItem.writingStatus,
      },
      { emitEvent: false },
    );
    const scene = this.object(documentItem.metadata['scene']);
    this.sceneForm.setValue(
      {
        objective: this.text(scene['objective'] ?? documentItem.metadata['objective']),
        conflict: this.text(scene['conflict'] ?? documentItem.metadata['conflict']),
        outcome: this.text(scene['outcome'] ?? documentItem.metadata['outcome']),
        emotions: this.list(scene['emotions'] ?? documentItem.metadata['emotions']).join(', '),
        clues: this.list(scene['clues'] ?? documentItem.metadata['clues']).join(', '),
        consequences: this.text(scene['consequences'] ?? documentItem.metadata['consequences']),
      },
      { emitEvent: false },
    );
    const writer = this.object(documentItem.metadata['writer']);
    this.writerTools.set(writerToolState(writer['tools']));
    this.smartWriter.set(readSmartWriterState(documentItem.metadata['smartWriter']));
    this.writerForm.setValue(
      {
        context: this.text(writer['context']),
        notes: this.text(writer['notes']),
      },
      { emitEvent: false },
    );
    this.writingMode.set(
      writer['mode'] === 'REVISION' ||
      documentItem.writingStatus === 'IN_REVIEW' ||
      documentItem.writingStatus === 'NEEDS_WORK'
        ? 'REVISION'
        : 'FIRST_DRAFT',
    );
    this.writerMode.set(writer['fullscreen'] === true);
    this.focusMode.set(writer['focusMode'] === true);
    this.typewriterMode.set(writer['typewriterMode'] === true);
    this.draftContent = documentItem.contentJson;
    this.draftPlainText = documentItem.plainText;
    this.livePlainText.set(documentItem.plainText);
    this.specializedEditorState.set(readSpecializedEditorState(documentItem.metadata));
    this.branchState.set(readBranchState(documentItem.metadata));
    this.editorContent.set(documentItem.contentJson);
    const metrics = documentMetrics(documentItem.plainText, this.writingLocale());
    this.wordCount.set(metrics.wordCount);
    this.readingMinutes.set(metrics.estimatedReadingMinutes);
    this.saveState.set('saved');
  }

  private adjacentDocument(offset: -1 | 1): NarrativeDocument | null {
    const items = this.structure();
    const current = items.findIndex(node => node.document.id === this.documentId);
    if (current < 0) return null;
    return items[current + offset]?.document ?? null;
  }

  private tickActiveTime(): void {
    if (!shouldCountWritingSecond({
      hasSession: Boolean(this.session()),
      windowFocused: this.windowFocused,
      documentHidden: document.hidden,
      lastActivityAt: this.lastActivityAt,
      now: Date.now(),
    })) return;
    this.localActiveSeconds.update(value => value + 1);
    this.pendingActiveSeconds.update(value => value + 1);
  }

  private async sendHeartbeat(): Promise<void> {
    const active = this.session();
    const pending = this.pendingActiveSeconds();
    if (!active || this.heartbeatBusy || pending <= 0) return;
    this.heartbeatBusy = true;
    try {
      const saved = await this.writing.heartbeatSession({
        sessionId: active.id,
        currentWordCount: this.wordCount(),
        activeSeconds: pending,
        goalWords: this.sessionGoal(),
      });
      this.pendingActiveSeconds.update(value => Math.max(0, value - pending));
      this.localActiveSeconds.update(value => Math.max(0, value - pending));
      this.session.set(saved);
    } catch (error) {
      this.writerFeatureError.set(humanError(error));
    } finally {
      this.heartbeatBusy = false;
    }
  }

  private async updateMark(
    mark: DocumentRevisionMark,
    changes: Partial<Pick<DocumentRevisionMark, 'reason' | 'notes' | 'checklist'>>,
  ): Promise<void> {
    if (this.revisionBusy()) return;
    this.revisionBusy.set(true);
    this.writerFeatureError.set('');
    try {
      const saved = await this.writing.updateRevisionMark({
        projectId: this.projectId,
        markId: mark.id,
        reason: changes.reason ?? mark.reason,
        notes: changes.notes ?? mark.notes,
        checklist: changes.checklist ?? mark.checklist,
      });
      this.replaceMark(saved);
    } catch (error) {
      this.writerFeatureError.set(humanError(error));
    } finally {
      this.revisionBusy.set(false);
    }
  }

  private replaceMark(mark: DocumentRevisionMark): void {
    this.revisionMarks.update(items =>
      items.map(item => item.id === mark.id ? mark : item),
    );
  }

  private checklistFromText(value: string): RevisionChecklistItem[] {
    return value
      .split(/\r?\n/u)
      .map(label => label.trim())
      .filter(Boolean)
      .slice(0, 100)
      .map((label, index) => ({
        id: `${Date.now().toString(36)}-${index.toString(36)}`,
        label,
        done: false,
      }));
  }

  private tags(value: string): string[] {
    return value.split(',').map(item => item.trim()).filter(Boolean);
  }

  private object(value: unknown): Record<string, unknown> {
    return value && typeof value === 'object' && !Array.isArray(value)
      ? value as Record<string, unknown>
      : {};
  }

  private text(value: unknown): string {
    return typeof value === 'string' ? value : '';
  }

  private list(value: unknown): string[] {
    return Array.isArray(value)
      ? value.filter((item): item is string => typeof item === 'string')
      : [];
  }

  private conflictMessage(error: unknown): string {
    const message = error instanceof Error ? error.message : String(error);
    return message.toLowerCase().includes('version conflict')
      ? 'El documento cambió en otra sesión. Tus cambios siguen en pantalla; recarga antes de volver a guardar.'
      : humanError(error);
  }

  private async syncProgression(reason: GamificationEventType): Promise<void> {
    const result = await this.gamificationActivity.syncAuthoritativeProgress(reason);
    if (this.editorDestroyed) return;
    if (!result || (!result.xpGained && !result.unlockedRewards.length && !result.unlockedAchievements.length)) return;
    const parts: string[] = [];
    if (result.xpGained) parts.push(`+${result.xpGained} XP`);
    if (result.unlockedRewards.length) {
      parts.push(`Desbloqueaste ${result.unlockedRewards.map(item => item.name).join(', ')}`);
    }
    if (result.unlockedAchievements.length) {
      parts.push(`Logro: ${result.unlockedAchievements.map(item => item.name).join(', ')}`);
    }
    this.progressionNotice.set(parts.join(' · '));
    clearTimeout(this.progressionTimer);
    this.progressionTimer = setTimeout(() => this.progressionNotice.set(''), 7000);
  }
}

/**
 * True while the writer has an active text selection.
 *
 * Selection handles live at the screen edges on touch devices, which is
 * exactly where the back gesture starts — without this check, dragging a
 * handle would navigate away mid-edit.
 */
function hasTextSelection(): boolean {
  if (typeof window === 'undefined') return false;
  const selection = window.getSelection();
  return Boolean(selection && !selection.isCollapsed && selection.toString().trim());
}
