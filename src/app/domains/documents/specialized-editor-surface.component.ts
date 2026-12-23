import {uiText} from '../../shared/i18n/ui-locale';
import { AdvancedSectionComponent } from '../../shared/components/advanced-section.component';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output, computed, signal } from '@angular/core';

import { TimelineEvent } from '../timeline/timeline.models';
import { WritingAssistantAction } from '../assistant/writing-assistant.models';
import { EDITOR_EXPERIENCE_REGISTRY, EditorExperienceConfig, EditorExperienceKey } from '../writing-engine/editor-experience.models';
import { NarrativeDocument } from './document.models';
import { SpecializedEditorState } from './specialized-editor-state';
import { SpecializedEditorIconComponent } from './specialized-editor-icon.component';
import {
  dialogueInsertion,
  estimateAudioTimecode,
  primaryMetric,
} from './specialized-editor-metrics';
import {
  SpecializedStructureItem,
  SpecializedStructureKind,
  createSpecializedStructureItem,
  moveSpecializedStructureItem,
  removeSpecializedStructureItem,
  updateSpecializedStructureItem,
} from './specialized-editor-structure';

type SurfaceTool = {
  readonly label: string;
  readonly detail: string;
};

type ScriptBlock = {
  readonly kind: 'heading' | 'action' | 'character' | 'parenthetical' | 'dialogue' | 'transition' | 'note';
  readonly text: string;
};

export interface TimelineEventRequest {
  readonly title: string;
  readonly displayDate: string;
  readonly description: string;
}

const TOOLS: Readonly<Record<EditorExperienceKey, readonly SurfaceTool[]>> = {
  NOVEL: [
    { get label(){return uiText("Escena");}, detail: 'Objetivo, conflicto y resultado' },
    { label: 'POV', detail: 'Voz y distancia narrativa' },
    { get label(){return uiText("Contexto");}, detail: 'Lugar, tiempo y continuidad' },
  ],
  FANFICTION: [
    { get label(){return uiText("Canon");}, detail: 'Reglas y hechos registrados' },
    { get label(){return uiText("Relaciones");}, detail: 'Vínculos de la historia' },
    { get label(){return uiText("Tags");}, detail: 'Notas del universo alterno' },
  ],
  MANGA: [
    { get label(){return uiText("Viñeta");}, detail: 'Página y composición' },
    { get label(){return uiText("Diálogo");}, detail: 'Bocadillo y lectura' },
    { get label(){return uiText("Narración");}, detail: 'Cartela de apoyo' },
    { label: 'SFX', detail: 'Efectos de sonido' },
    { get label(){return uiText("Fondo");}, detail: 'Lugar y ambiente' },
    { get label(){return uiText("Personajes");}, detail: 'Presencia en la viñeta' },
  ],
  COMIC: [
    { get label(){return uiText("Viñeta");}, detail: 'Orden LTR de página' },
    { get label(){return uiText("Bocadillo");}, detail: 'Texto del personaje' },
    { get label(){return uiText("Cartela");}, detail: 'Voz editorial' },
    { label: 'SFX', detail: 'Efecto visual y sonoro' },
    { get label(){return uiText("Personajes");}, detail: 'Reparto de la viñeta' },
    { get label(){return uiText("Fondo");}, detail: 'Lugar y ambiente' },
  ],
  WEBTOON: [
    { get label(){return uiText("Panel");}, detail: 'Bloque de la secuencia' },
    { get label(){return uiText("Espaciado");}, detail: 'Pausa entre paneles' },
    { get label(){return uiText("Cliffhanger");}, detail: 'Cierre del episodio' },
  ],
  SCREENPLAY: [
    { get label(){return uiText("Encabezado");}, detail: 'Interior, exterior, lugar y momento' },
    { get label(){return uiText("Acción");}, detail: 'Descripción filmable' },
    { get label(){return uiText("Personaje");}, detail: 'Nombre de quien habla' },
    { get label(){return uiText("Paréntesis");}, detail: 'Indicación breve de interpretación' },
    { get label(){return uiText("Diálogo");}, detail: 'Voz del personaje' },
    { get label(){return uiText("Transición");}, detail: 'Corte y ritmo' },
    { get label(){return uiText("Nota");}, detail: 'Apunte que no forma parte del guion' },
  ],
  STAGE_PLAY: [
    { get label(){return uiText("Acto");}, detail: 'División principal de la obra' },
    { get label(){return uiText("Escena");}, detail: 'Unidad escénica del acto' },
    { get label(){return uiText("Parlamento");}, detail: 'Texto del personaje' },
    { get label(){return uiText("Acotación");}, detail: 'Acción escénica' },
    { get label(){return uiText("Personaje");}, detail: 'Entrada y presencia' },
  ],
  AUDIO_FICTION: [
    { get label(){return uiText("Cue de audio");}, detail: 'Adjunto y punto de entrada' },
    { get label(){return uiText("Música");}, detail: 'Cama y transición' },
    { get label(){return uiText("Efecto de sonido");}, detail: 'Sonido puntual de la escena' },
    { get label(){return uiText("Nota de producción");}, detail: 'Indicación para la grabación' },
    { get label(){return uiText("Transición");}, detail: 'Paso entre segmentos' },
  ],
  NON_FICTION: [
    { get label(){return uiText("Referencia");}, detail: 'Fuente vinculada al texto' },
    { get label(){return uiText("Cita");}, detail: 'Pasaje respaldado' },
    { get label(){return uiText("Nota");}, detail: 'Apunte de investigación' },
    { get label(){return uiText("Idea");}, detail: 'Hipótesis por desarrollar' },
  ],
  MEMOIR: [
    { get label(){return uiText("Etapa");}, detail: 'Momento de la línea de vida' },
    { get label(){return uiText("Evento");}, detail: 'Recuerdo vinculado' },
    { get label(){return uiText("Persona");}, detail: 'Entidad relacionada' },
  ],
  ESSAY: [
    { get label(){return uiText("Argumento");}, detail: 'Tesis y desarrollo' },
    { get label(){return uiText("Referencia");}, detail: 'Fuente vinculada al texto' },
    { get label(){return uiText("Cita");}, detail: 'Fuente que sostiene la idea' },
    { get label(){return uiText("Nota");}, detail: 'Apunte de investigación' },
    { get label(){return uiText("Idea");}, detail: 'Hipótesis por desarrollar' },
  ],
  POETRY: [
    { get label(){return uiText("Verso");}, detail: 'Línea y respiración' },
    { get label(){return uiText("Estrofa");}, detail: 'Agrupación del poema' },
    { get label(){return uiText("Ritmo");}, detail: 'Medida y cadencia' },
  ],
  LYRICS: [
    { get label(){return uiText("Verso");}, detail: 'Línea de la canción' },
    { get label(){return uiText("Coro");}, detail: 'Estribillo recurrente' },
    { get label(){return uiText("Puente");}, detail: 'Cambio de sección' },
    { get label(){return uiText("Estrofa");}, detail: 'Grupo de versos' },
  ],
  DEFAULT: [
    { get label(){return uiText("Nota");}, detail: 'Apunte del documento' },
    { get label(){return uiText("Contexto");}, detail: 'Lo que necesitas recordar' },
    { get label(){return uiText("Idea");}, detail: 'Siguiente posibilidad' },
  ],
};

const LABELS: Readonly<Record<EditorExperienceKey, { readonly kicker: string; readonly subtitle: string; readonly tabs: readonly string[] }>> = {
  NOVEL: { get kicker(){return uiText("Editor de novela");}, get subtitle(){return uiText("Capítulos que cobran vida.");}, tabs: ['Capítulo', 'Escena', 'Contexto'] },
  FANFICTION: { get kicker(){return uiText("Editor de fanfiction");}, get subtitle(){return uiText("Tu historia dentro del canon.");}, tabs: ['Capítulo', 'Escena', 'Canon'] },
  MANGA: { get kicker(){return uiText("Editor de manga");}, get subtitle(){return uiText("Viñetas que cuentan historias.");}, tabs: ['Página', 'Viñeta', 'Capas'] },
  COMIC: { get kicker(){return uiText("Editor de cómic");}, get subtitle(){return uiText("Páginas que explotan imaginación.");}, tabs: ['Número', 'Página', 'Viñeta'] },
  WEBTOON: { get kicker(){return uiText("Editor de webtoon");}, get subtitle(){return uiText("Historias verticales, gran impacto.");}, tabs: ['Episodio', 'Secuencia', 'Panel'] },
  SCREENPLAY: { get kicker(){return uiText("Editor de guion audiovisual");}, get subtitle(){return uiText("Del guion a la pantalla.");}, tabs: ['Acto I', 'Acto II', 'Acto III'] },
  STAGE_PLAY: { get kicker(){return uiText("Editor de obra de teatro");}, get subtitle(){return uiText("Escenas que cobran presencia.");}, tabs: ['Acto I', 'Acto II', 'Acto III'] },
  AUDIO_FICTION: { get kicker(){return uiText("Editor de podcast narrativo");}, get subtitle(){return uiText("Voces que crean mundos.");}, tabs: ['Temporada', 'Episodio', 'Audio'] },
  NON_FICTION: { get kicker(){return uiText("Editor de no ficción");}, get subtitle(){return uiText("Ideas con fundamentos.");}, tabs: ['Capítulo', 'Sección', 'Fuentes'] },
  MEMOIR: { get kicker(){return uiText("Editor de memorias");}, get subtitle(){return uiText("Tu historia también importa.");}, tabs: ['Línea de vida', 'Eventos', 'Personas'] },
  ESSAY: { get kicker(){return uiText("Editor de ensayos");}, get subtitle(){return uiText("Argumentos con dirección.");}, tabs: ['Ensayo', 'Argumento', 'Fuentes'] },
  POETRY: { get kicker(){return uiText("Editor de poesía");}, get subtitle(){return uiText("Palabras que respiran.");}, tabs: ['Poema', 'Verso', 'Estrofa'] },
  LYRICS: { get kicker(){return uiText("Editor de canción");}, get subtitle(){return uiText("Palabras que suenan.");}, tabs: ['Verso', 'Coro', 'Puente'] },
  DEFAULT: { get kicker(){return uiText("Editor de escritura");}, get subtitle(){return uiText("Una página para empezar.");}, tabs: ['Documento', 'Contexto', 'Notas'] },
};

@Component({
  standalone: true,
  selector: 'app-specialized-editor-surface',
  imports: [AdvancedSectionComponent, CommonModule, SpecializedEditorIconComponent],
  styleUrls: ['./specialized-editor-premium.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="specialized-surface" [class.embedded]="embedded" [class.focused]="focusMode" [attr.data-experience]="experience.key">
      <header class="surface-heading">
        <div class="surface-mark" aria-hidden="true"><app-editor-mark [experienceKey]="experience.key" /></div>
        <div class="surface-title">
          <p class="surface-kicker">Scriptoria</p>
          <h2>{{ labels().kicker }}</h2>
          <p>{{ labels().subtitle }}</p>
        </div>
        <div class="surface-status">
          <span>{{ experience.primaryUnit }}</span>
          <strong>{{ metricPrimary() }}</strong>
          <small [attr.data-save-state]="saveState">{{ saveHint() }}</small>
        </div>
      </header>

      <nav class="surface-tabs" [attr.aria-label]="tr('Navegación del formato')">
        @for (tab of labels().tabs; track tab) {
          <button type="button" [class.active]="activeTab() === tab" [attr.aria-pressed]="activeTab() === tab" (click)="selectTab(tab)">
            {{ tab }}
          </button>
        }
      </nav>

      <div class="surface-unit-bar">
        <button type="button" class="surface-unit-name" (click)="continueWriting.emit()">
          {{ document?.title || experience.primaryUnit }}
        </button>
        <span class="surface-unit-kind">{{ activeTab() || experience.primaryUnit }}</span>
        <strong>{{ metricPrimary() }}</strong>
      </div>

      @switch (experience.key) {
        @case ('NOVEL') { <ng-container [ngTemplateOutlet]="proseSurface" /> }
        @case ('FANFICTION') { <ng-container [ngTemplateOutlet]="proseSurface" /> }
        @case ('WEBTOON') { <ng-container [ngTemplateOutlet]="webtoonSurface" /> }
        @case ('SCREENPLAY') { <ng-container [ngTemplateOutlet]="scriptSurface" /> }
        @case ('STAGE_PLAY') { <ng-container [ngTemplateOutlet]="theatreSurface" /> }
        @case ('AUDIO_FICTION') { <ng-container [ngTemplateOutlet]="audioSurface" /> }
        @case ('NON_FICTION') { <ng-container [ngTemplateOutlet]="researchSurface" /> }
        @case ('ESSAY') { <ng-container [ngTemplateOutlet]="researchSurface" /> }
        @case ('MEMOIR') { <ng-container [ngTemplateOutlet]="memoirSurface" /> }
        @case ('POETRY') { <ng-container [ngTemplateOutlet]="poetrySurface" /> }
        @case ('LYRICS') { <ng-container [ngTemplateOutlet]="lyricsSurface" /> }
        @default { <ng-container [ngTemplateOutlet]="proseSurface" /> }
      }

      <div class="live-manuscript"><ng-content /></div>

      <footer class="surface-footer">
        <scr-advanced-section [label]="tr('Herramientas del formato')" [initiallyCollapsed]="embedded"><div class="surface-tools" role="toolbar" [attr.aria-label]="tr('Herramientas del formato')">
          @for (tool of tools(); track tool.label) {
            <button type="button" [class.active]="activeTool() === tool.label" [title]="tool.detail" (click)="selectTool(tool)">
              <span aria-hidden="true">{{ toolGlyph(tool.label) }}</span>{{ tool.label }}
            </button>
          }
        </div></scr-advanced-section>
        <div class="surface-actions">
          <button type="button" class="musa-button" (click)="requestAssistant()">La Musa</button>
          <button type="button" class="continue-button" (click)="continueWriting.emit()">{{ tr('Continuar') }} <span aria-hidden="true">-&gt;</span></button>
        </div>
      </footer>
    </section>

    <ng-template #proseSurface>
      <div class="surface-body prose-body">
        <scr-advanced-section [label]="tr('Lugar y momento de la escena')" [initiallyCollapsed]="embedded"><div class="editor-context-fields">
          <label>{{ tr('Punto de vista') }}
            <input [value]="formatState().pov || ''" [placeholder]="tr('Sin declarar')" (change)="updateText('pov', $event)" />
          </label>
          <label>{{ tr('Escena') }}
            <select [value]="document?.id || ''" (change)="navigateSelection($event)">
              @for (choice of sceneChoices(); track choice.id) { <option [value]="choice.id" [selected]="choice.id === document?.id">{{ choice.title }}</option> }
              @if (!sceneChoices().length) { <option [value]="document?.id || ''">{{ document?.title || tr('Escena actual') }}</option> }
            </select>
          </label>
          <label>{{ tr('Lugar') }}
            <input [value]="formatState().location || ''" [placeholder]="tr('Lugar')" (change)="updateText('location', $event)" />
          </label>
          <label>{{ tr('Momento') }}
            <input [value]="formatState().moment || ''" [placeholder]="tr('Momento')" (change)="updateText('moment', $event)" />
          </label>
        </div></scr-advanced-section>
        <div class="excerpt-panel prose-excerpt">
          <div><span class="panel-label">{{ tr('Prosa en curso') }}</span><span class="excerpt-count">{{ tr('{p0} palabras', {p0: (wordCount)}) }}</span></div>
          <p>{{ excerpt() || tr('El manuscrito esta listo para recibir la primera linea.') }}</p>
        </div>
      </div>
    </ng-template>

    <ng-template #webtoonSurface>
      <div class="surface-body vertical-body">
        <div class="vertical-sequence" [attr.data-spacing]="formatState().panelSpacing || 'NORMAL'">
          @for (panel of webtoonPanels(); track panel.id; let panelIndex = $index) {
            <article class="sequence-panel" [class.current]="selectedPanel() === panelIndex">
              <button type="button" class="panel-select" (click)="selectPanel(panelIndex)">
                <span>{{ panel.kind === 'CLIFFHANGER' ? tr('Cliffhanger') : 'Panel ' + (panelIndex + 1) }}</span>
                <small>{{ panelDuration(panelIndex) }}</small>
              </button>
              <input
                [value]="panel.title"
                [attr.aria-label]="tr('Título del panel {p0}', {p0: ((panelIndex + 1))})"
                (change)="updateSequenceItem(panelIndex, 'title', $event)"
              />
              <textarea
                rows="2"
                [value]="panel.detail"
                [attr.aria-label]="tr('Descripción del panel {p0}', {p0: ((panelIndex + 1))})"
                [placeholder]="tr('Acción, diálogo o intención visual')"
                (change)="updateSequenceItem(panelIndex, 'detail', $event)"
              ></textarea>
              <div class="sequence-actions">
                <button type="button" [disabled]="panelIndex === 0" [attr.aria-label]="tr('Subir panel {p0}', {p0: ((panelIndex + 1))})" (click)="moveSequenceItem(panelIndex, -1)">↑</button>
                <button type="button" [disabled]="panelIndex === webtoonPanels().length - 1" [attr.aria-label]="tr('Bajar panel {p0}', {p0: ((panelIndex + 1))})" (click)="moveSequenceItem(panelIndex, 1)">↓</button>
                <button type="button" [attr.aria-label]="tr('Quitar panel {p0}', {p0: ((panelIndex + 1))})" (click)="removeSequenceItem(panelIndex)">{{ tr('Quitar') }}</button>
              </div>
            </article>
          } @empty { <div class="empty-surface">{{ tr('Sin paneles. Inserta un panel y escribe su secuencia en el editor.') }}</div> }
        </div>
        <aside class="rhythm-rail">
          <div class="panel-markers">
            @for (panel of webtoonPanels(); track panel.id; let panelIndex = $index) {
              <button type="button" [class.active]="selectedPanel() === panelIndex" (click)="selectPanel(panelIndex)">
                <i aria-hidden="true"></i><span>{{ panel.kind === 'CLIFFHANGER' ? tr('Cierre') : 'Panel ' + (panelIndex + 1) }}</span><small>{{ panelDuration(panelIndex) }}</small>
              </button>
            }
          </div>
          <span>{{ tr('Ritmo de lectura') }}</span><strong>{{ tr('{p0} paneles', {p0: (webtoonPanels().length)}) }}</strong>
          <label>{{ tr('Espaciado') }}
            <select [value]="formatState().panelSpacing || 'NORMAL'" (change)="updateSpacing($event)">
              <option value="TIGHT">{{ tr('Cerrado') }}</option><option value="NORMAL">{{ tr('Normal') }}</option><option value="AIRY">{{ tr('Amplio') }}</option>
            </select>
          </label>
          <i [style.height.%]="rhythmHeight()"></i><small>{{ tr('{p0} min estimados', {p0: (readingMinutes || 0)}) }}</small>
        </aside>
      </div>
    </ng-template>

    <ng-template #scriptSurface>
      <div class="surface-body script-body">
        <div class="script-meta">
          <label>{{ tr('Escena') }}
            <select [value]="document?.id || ''" (change)="navigateSelection($event)">
              @for (choice of sceneChoices(); track choice.id) { <option [value]="choice.id" [selected]="choice.id === document?.id">{{ choice.title }}</option> }
              @if (!sceneChoices().length) { <option [value]="document?.id || ''">{{ tr('Escena actual') }}</option> }
            </select>
          </label>
          <span>{{ tr('{p0} págs.', {p0: (pageEstimate())}) }}</span><span>{{ tr('{p0} min', {p0: (readingMinutes || 0)}) }}</span>
        </div>
        <div class="script-preview">
          @for (block of scriptBlocks(); track $index) { <p [class]="'script-' + block.kind">{{ block.text }}</p> }
          @empty { <p class="empty-surface">{{ tr('Escribe un encabezado de escena para empezar: INT. / EXT.') }}</p> }
        </div>
      </div>
    </ng-template>

    <ng-template #theatreSurface>
      <div class="surface-body theatre-body">
        <div class="scene-list">
          @for (choice of sceneChoices().slice(0, 4); track choice.id) {
            <button type="button" [class.scene-selected]="choice.id === document?.id" (click)="documentRequested.emit(choice.id)">{{ choice.title }}</button>
          } @empty { <span class="scene-selected">{{ tr('Escena actual') }}</span> }
          <span>{{ tr('Reparto en contexto') }}</span>
          @for (name of characterNames; track $index) { <small>{{name}}</small> }
          @empty { <small>{{ tr('Sin personajes registrados en este contexto') }}</small> }
          <span>{{ tr('Acotaciones') }}</span>
        </div>
        <div class="theatre-preview">
          @for (block of theatreBlocks(); track $index) { <p [class]="'theatre-' + block.kind">{{ block.text }}</p> }
          @empty { <p class="empty-surface">{{ tr('El escenario está vacío. Añade un parlamento o una acotación.') }}</p> }
        </div>
      </div>
    </ng-template>

    <ng-template #audioSurface>
      <div class="surface-body audio-body">
        <div class="audio-player">
          <span class="audio-play" aria-hidden="true">&#9654;</span>
          @if (audioSource(); as audioUrl) {
            <audio controls preload="metadata" [src]="audioUrl" [attr.aria-label]="tr('Audio del documento')"></audio>
          } @else {
            <span class="waveform" aria-hidden="true">
              @for (height of audioWaveform; track $index) { <i [style.height.%]="height"></i> }
            </span>
            <span class="audio-empty">{{ tr('Sin audio adjunto') }}</span>
          }
          <small>{{ audioLabel() }}</small>
        </div>
        <label class="audio-source">{{ tr('Fuente de audio') }}
          <input type="url" [value]="audioSource()" placeholder="https://..." (change)="updateText('audioUrl', $event)" />
        </label>
        <div class="cue-list"><span>{{ tr('Cues {p0}', {p0: (audioCues().length)}) }}</span><span>{{ tr('Audio adjunto {p0}', {p0: (hasAudio() ? tr('disponible') : tr('pendiente'))}) }}</span><span>{{ tr('Producción {p0} entidades', {p0: (entityCount)}) }}</span></div>
        <div class="audio-workbench">
          <div class="cue-list">
            @for (cue of audioCues(); track cue.id; let cueIndex = $index) {
              <article class="cue-item">
                <input [value]="cue.title" [attr.aria-label]="tr('Título del cue {p0}', {p0: ((cueIndex + 1))})" (change)="updateSequenceItem(cueIndex, 'title', $event)" />
                <input class="cue-time" [value]="cue.timing" placeholder="00:00" [attr.aria-label]="tr('Tiempo del cue {p0}', {p0: ((cueIndex + 1))})" (change)="updateSequenceItem(cueIndex, 'timing', $event)" />
                <input [value]="cue.detail" [placeholder]="tr('Descripción o indicación')" [attr.aria-label]="tr('Detalle del cue {p0}', {p0: ((cueIndex + 1))})" (change)="updateSequenceItem(cueIndex, 'detail', $event)" />
                <div class="sequence-actions">
                  <button type="button" [disabled]="cueIndex === 0" [attr.aria-label]="tr('Subir cue {p0}', {p0: ((cueIndex + 1))})" (click)="moveSequenceItem(cueIndex, -1)">↑</button>
                  <button type="button" [disabled]="cueIndex === audioCues().length - 1" [attr.aria-label]="tr('Bajar cue {p0}', {p0: ((cueIndex + 1))})" (click)="moveSequenceItem(cueIndex, 1)">↓</button>
                  <button type="button" [attr.aria-label]="tr('Quitar cue {p0}', {p0: ((cueIndex + 1))})" (click)="removeSequenceItem(cueIndex)">{{ tr('Quitar') }}</button>
                </div>
              </article>
            } @empty {
              <p class="empty-surface">{{ tr('Añade un cue para ordenar las entradas del episodio.') }}</p>
            }
          </div>
          <aside class="audio-tool-rail">
            <button type="button" (click)="selectToolByLabel('Cue de audio')">{{ tr('Cue de audio') }}</button>
            <button type="button" (click)="selectToolByLabel('Música')">{{ tr('Música') }}</button>
            <button type="button" (click)="selectToolByLabel('Efecto de sonido')">{{ tr('Efecto de sonido') }}</button>
            <button type="button" (click)="selectToolByLabel('Nota de producción')">{{ tr('Nota de producción') }}</button>
            <button type="button" (click)="selectToolByLabel('Transición')">{{ tr('Transición') }}</button>
            <label class="audio-source">{{ tr('Fuente') }}
              <input type="url" [value]="audioSource()" placeholder="https://..." (change)="updateText('audioUrl', $event)" />
            </label>
          </aside>
        </div>
      </div>
    </ng-template>

    <ng-template #researchSurface>
      <div class="surface-body research-body">
        <h3 class="research-heading">{{ document?.title || tr('Texto en curso') }}</h3>
        <div class="research-copy"><span class="panel-label">{{ tr('Apertura del texto') }}</span><p>{{ excerpt() || tr('Las referencias vinculadas aparecerán junto al argumento.') }}</p></div>
        <div class="research-stats"><strong>{{ referenceCount }}</strong><span>{{ tr('referencias vinculadas') }}</span><strong>{{ entityCount }}</strong><span>{{ tr('entidades en contexto') }}</span></div>
        <button type="button" class="research-quote" (click)="selectToolByLabel('Cita')"><span>{{ tr('Una idea respaldada encuentra mejor su lugar en el argumento.') }}</span><small>{{ tr('{p0} fuentes vinculadas', {p0: (referenceCount)}) }}</small></button>
      </div>
    </ng-template>

    <ng-template #memoirSurface>
      <div class="surface-body memoir-body">
        <div class="timeline-line"></div>
        <div class="timeline-items">
          @if (activeTab() === 'Personas') {
            @for (name of characterNames; track $index) { <div class="timeline-person">{{name}}</div> }
            @empty { <p class="empty-surface">{{ tr('Sin personas registradas en este contexto.') }}</p> }
          } @else {
          @for (event of timelineEvents.slice(0, 4); track event.id) {
            <div class="timeline-item" [class.current]="event.documentId === document?.id">
              <b>{{ event.displayDate || tr('Sin fecha') }}</b>
              <span><strong>{{ event.title }}</strong><small>{{ event.description || tr('Sin descripción') }}</small></span>
            </div>
          } @empty {
            <p class="empty-surface">{{ tr('Todavía no hay eventos en la línea de vida de este proyecto.') }}</p>
          }
          }
        </div>
        <form class="timeline-create" (submit)="requestTimelineEvent($event)">
          <input [value]="eventTitle()" [placeholder]="tr('Nueva etapa')" (input)="setEventTitle($event)" [attr.aria-label]="tr('Nueva etapa')" />
          <input type="text" [value]="eventDate()" [placeholder]="tr('Fecha o año')" (input)="setEventDate($event)" [attr.aria-label]="tr('Fecha o año')" />
          <button type="submit" [disabled]="timelineBusy || !eventTitle().trim()">{{ tr('Añadir etapa') }}</button>
        </form>
      </div>
    </ng-template>

    <ng-template #poetrySurface>
      <div class="surface-body poetry-body"><div class="verse-preview">@for (line of verseLines(); track $index) { <span>{{ line }}</span> } @empty { <span class="empty-surface">{{ tr('Cada verso conservará aquí su respiración.') }}</span> }</div><div class="verse-stats"><strong>{{ verseCount() }}</strong><span>{{ tr('versos') }}</span><strong>{{ stanzaCount() }}</strong><span>{{ tr('estrofas') }}</span></div></div>
    </ng-template>

    <ng-template #lyricsSurface>
      <div class="surface-body lyrics-body">
        <div class="lyrics-sections">
          @for (section of ['Verso', 'Coro', 'Puente', 'Estrofa']; track section) {
            <button type="button" [class.active]="formatState().activeTab === section" (click)="insertSongSection(section)">{{ section }}</button>
          }
        </div>
        <div class="lyrics-copy">{{ excerpt() || tr('Escribe una linea y organiza despues la estructura de la cancion.') }}</div>
        <div class="song-meta song-controls">
          <label>{{ tr('BPM') }} <input type="number" min="1" max="400" [value]="formatState().bpm ?? ''" (change)="updateBpm($event)" /></label>
          <label>{{ tr('Tono') }} <input [value]="formatState().songKey || ''" [placeholder]="tr('Am')" (change)="updateText('songKey', $event)" /></label>
          <button type="button" [class.active]="formatState().songMood === 'Melancolica'" (click)="setSongMood('Melancolica')">{{ tr('Melancolica') }}</button>
          <button type="button" [class.active]="formatState().songMood === 'Esperanzadora'" (click)="setSongMood('Esperanzadora')">{{ tr('Esperanzadora') }}</button>
          <button type="button" [class.active]="formatState().songMood === 'Intima'" (click)="setSongMood('Intima')">{{ tr('Intima') }}</button>
        </div>
        <button type="button" class="song-suggestion" (click)="requestAssistant()"><strong>{{ tr('Sugerencia') }}</strong><span>{{ tr('Prueba con una imagen mas visual en el coro.') }}</span></button>
      </div>
    </ng-template>
  `,
  styles: [`
    :host { display: block; margin: 0 0 18px; color: var(--scr-text-primary, #f5efe8); }
    .specialized-surface { overflow: hidden; border: 1px solid color-mix(in srgb, var(--scr-accent, #c8753e) 58%, transparent); border-radius: 8px; background: var(--scr-panel-bg); box-shadow: var(--scr-contact-shadow); }
    .surface-heading { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 13px; padding: 14px 16px 12px; border-bottom: 1px solid var(--scr-border-strong); background: var(--scr-surface-raised); }
    .surface-mark { display: grid; place-items: center; width: 42px; aspect-ratio: 1; border: 1px solid var(--scr-accent, #c8753e); border-radius: 7px; color: var(--scr-accent, #c8753e); font: 700 18px/1 Georgia, serif; }
    .surface-kicker, .panel-label { margin: 0 0 2px; color: var(--scr-accent, #c8753e); font-size: 11px; font-weight: 700; letter-spacing: 0; text-transform: uppercase; }
    .surface-title h2 { margin: 0; font: 700 clamp(18px, 2vw, 24px)/1.05 Georgia, serif; }
    .surface-title p:last-child { margin: 4px 0 0; color: var(--scr-text-muted, #aaa); font-size: 12px; }
    .surface-status { display: grid; gap: 2px; min-width: 128px; text-align: right; color: var(--scr-text-muted, #aaa); font-size: 11px; }
    .surface-status strong { color: var(--scr-text-primary, #f5efe8); font-size: 15px; }
    .surface-status small { color: var(--scr-success, #8dbc82); }
    .surface-status small[data-save-state='idle'], .surface-status small[data-save-state='saving'] { color: var(--scr-accent, #e69a60); }
    .surface-status small[data-save-state='error'] { color: var(--scr-danger, #e78372); }
    .surface-tabs, .surface-tools, .lyrics-sections { display: flex; flex-wrap: wrap; gap: 6px; }
    .surface-tabs { padding: 10px 16px 0; }
    button { min-height: 32px; border: 1px solid var(--scr-border-subtle, rgba(255,255,255,.13)); border-radius: 5px; background: var(--scr-panel-inset); color: var(--scr-text-secondary, #d7cec7); font: inherit; font-size: 12px; cursor: pointer; }
    button:hover, button.active { border-color: var(--scr-accent, #c8753e); color: var(--scr-text-primary, #fff); background: var(--scr-violet-soft); }
    .surface-unit-bar { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; gap: 10px; min-height: 40px; margin: 10px 16px 0; padding: 0 8px 0 0; border: 1px solid var(--scr-violet-glow); border-left: 2px solid var(--scr-accent, #c8753e); border-radius: 5px; background: var(--scr-panel-inset); }
    .surface-unit-name { min-width: 0; justify-self: stretch; overflow: hidden; padding: 0 12px; border: 0; border-radius: 0; background: transparent; color: var(--scr-text-primary, #f5efe8); font: 700 13px/1 Georgia, serif; text-align: left; text-overflow: ellipsis; white-space: nowrap; }
    .surface-unit-kind { color: var(--scr-text-muted, #aaa); font-size: 11px; }
    .surface-unit-bar strong { color: var(--scr-accent, #e69a60); font-size: 12px; white-space: nowrap; }
    .surface-body { min-height: 252px; margin: 10px 16px 0; padding: 12px; border: 1px solid var(--scr-border-subtle); border-radius: 5px; background: var(--scr-bg-sunken); }
    .prose-body { display: grid; grid-template-columns: minmax(235px, .85fr) minmax(0, 1.7fr); gap: 12px; align-items: stretch; }
    .editor-context-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; align-content: start; }
    .editor-context-fields label, .audio-source, .rhythm-rail label, .song-controls label { display: grid; gap: 4px; color: var(--scr-text-muted, #aaa); font-size: 11px; letter-spacing: 0; text-transform: uppercase; }
    input, select, textarea { box-sizing: border-box; width: 100%; min-height: 32px; border: 1px solid var(--scr-border-subtle, rgba(255,255,255,.13)); border-radius: 5px; outline: 0; background: var(--scr-panel-inset); color: var(--scr-text-primary, #f5efe8); font: 12px/1.2 Georgia, serif; }
    input, textarea { padding: 6px 8px; }
    textarea { resize: vertical; }
    select { padding: 0 7px; }
    input:focus, select:focus, textarea:focus { border-color: var(--scr-accent, #c8753e); box-shadow: 0 0 0 2px color-mix(in srgb, var(--scr-accent, #c8753e) 18%, transparent); }
    .prose-excerpt { display: grid; align-content: start; min-height: 224px; padding: 16px 17px; border-left: 2px solid var(--scr-accent, #c8753e); background: linear-gradient(90deg, var(--scr-violet-soft), transparent 40%); }
    .prose-excerpt > div { display: flex; justify-content: space-between; gap: 8px; }
    .excerpt-count { color: var(--scr-text-muted, #aaa); font-size: 11px; }
    .prose-context { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 7px; }
    .prose-context div, .research-stats { display: grid; align-content: center; gap: 3px; padding: 9px; border: 1px solid var(--scr-border-subtle, rgba(255,255,255,.12)); border-radius: 6px; }
    small, .prose-context small, .research-stats span { color: var(--scr-text-muted, #aaa); font-size: 11px; }
    .prose-context strong { font-size: 13px; }
    .excerpt-panel p, .research-copy p, .lyrics-copy { margin: 7px 0 0; color: var(--scr-text-secondary, #d7cec7); font: 14px/1.5 Georgia, serif; white-space: pre-line; }
    .vertical-body { display: grid; grid-template-columns: minmax(0, 1fr) 178px; gap: 12px; min-height: 350px; }
    .vertical-sequence { display: grid; gap: 20px; max-height: 348px; overflow: auto; padding: 10px 14%; scrollbar-color: var(--scr-accent, #c8753e) transparent; }
    .vertical-sequence[data-spacing='TIGHT'] { gap: 8px; }
    .vertical-sequence[data-spacing='AIRY'] { gap: 42px; }
    .sequence-panel { position: relative; display: grid; gap: 7px; min-height: 128px; padding: 10px; text-align: left; border: 1px solid var(--scr-border-subtle, rgba(255,255,255,.12)); border-radius: 4px; background: linear-gradient(160deg, var(--scr-violet-glow), var(--scr-bg-sunken)); }
    .sequence-panel.current { border-color: var(--scr-accent, #c8753e); }
    .panel-select { display: flex; justify-content: space-between; min-height: 27px; padding: 3px 5px; border: 0; background: transparent; text-align: left; }
    .panel-select span, .panel-select small { display: block; color: var(--scr-accent, #c8753e); font-size: 11px; }
    .panel-select small { color: var(--scr-text-muted, #aaa); }
    .sequence-panel input, .sequence-panel textarea { background: var(--scr-panel-inset); }
    .sequence-actions { display: flex; justify-content: flex-end; gap: 5px; }
    .sequence-actions button { min-width: 30px; min-height: 28px; padding: 3px 7px; }
    button:disabled { cursor: not-allowed; opacity: .42; }
    .rhythm-rail { display: grid; align-content: center; gap: 9px; padding-left: 13px; border-left: 1px solid var(--scr-accent, #c8753e); color: var(--scr-text-muted, #aaa); font-size: 11px; }
    .rhythm-rail strong { color: var(--scr-text-primary, #fff); font-size: 14px; }
    .rhythm-rail > i { display: block; width: 4px; max-height: 45px; border-radius: 4px; background: var(--scr-accent, #c8753e); }
    .panel-markers { display: grid; gap: 8px; }
    .panel-markers button { position: relative; display: grid; grid-template-columns: 12px 1fr; column-gap: 6px; min-height: 0; padding: 0; border: 0; border-radius: 0; background: transparent; color: var(--scr-text-muted, #aaa); font-size: 11px; text-align: left; }
    .panel-markers button i { grid-row: 1 / span 2; align-self: center; width: 7px; height: 7px; border: 2px solid var(--scr-border-strong); border-radius: 50%; background: var(--scr-panel-inset); }
    .panel-markers button.active { color: var(--scr-text-primary, #fff); }
    .panel-markers button.active i { border-color: var(--scr-accent, #e69a60); background: var(--scr-accent, #e69a60); }
    .panel-markers small { color: var(--scr-text-muted, #aaa); font-size: 11px; }
    .script-meta { display: flex; justify-content: space-between; gap: 10px; color: var(--scr-text-muted, #aaa); font-size: 11px; }
    .script-meta label { display: flex; align-items: center; gap: 6px; }
    .script-meta select { width: auto; min-width: 110px; min-height: 27px; }
    .script-preview, .theatre-preview { min-height: 214px; margin-top: 10px; padding: 15px 18px; border-left: 2px solid var(--scr-accent, #c8753e); background: var(--scr-panel-inset); }
    .script-preview p, .theatre-preview p { margin: 4px 0; color: var(--scr-text-secondary, #d7cec7); font: 12px/1.45 'Courier New', monospace; }
    .script-preview .script-heading { color: var(--scr-accent, #e69a60) !important; font-weight: 700; }
    .script-preview .script-character { margin-left: 24%; color: var(--scr-text-primary, #fff) !important; font-weight: 700; }
    .script-preview .script-parenthetical { margin-left: 18%; color: var(--scr-text-muted, #aaa) !important; }
    .script-preview .script-dialogue { margin-left: 12%; max-width: 62%; }
    .script-preview .script-transition { text-align: right; color: var(--scr-accent, #e69a60) !important; }
    .script-preview .script-note { color: var(--scr-accent, #e69a60) !important; }
    .theatre-body { display: grid; grid-template-columns: 165px minmax(0, 1fr); gap: 12px; min-height: 294px; }
    .scene-list { display: grid; align-content: start; gap: 5px; }
    .scene-list span, .scene-list button { min-height: 0; padding: 8px; text-align: left; border: 1px solid var(--scr-border-subtle, rgba(255,255,255,.12)); border-radius: 5px; color: var(--scr-text-muted, #aaa); font-size: 11px; }
    .scene-list .scene-selected { border-left: 2px solid var(--scr-accent, #c8753e); color: var(--scr-accent, #e69a60); }
    .theatre-preview p { font-family: Georgia, serif; }
    .theatre-preview .theatre-heading { padding-block: 4px; border-bottom: 1px solid var(--scr-violet-glow); color: var(--scr-accent, #e69a60) !important; font-weight: 700 !important; text-transform: uppercase; }
    .theatre-preview .theatre-character { text-align: center; color: var(--scr-text-primary, #fff) !important; font-weight: 700; }
    .theatre-preview .theatre-parenthetical { color: var(--scr-accent, #e69a60) !important; font-style: italic; }
    .theatre-preview .theatre-action { color: var(--scr-text-muted, #aaa) !important; font-style: italic !important; }
    .audio-body { min-height: 294px; }
    .audio-player { display: grid; grid-template-columns: 32px minmax(0, 1fr) auto; gap: 12px; align-items: center; min-height: 54px; padding: 6px 0 10px; border-bottom: 1px solid var(--scr-divider); }
    .audio-play { display: grid; place-items: center; width: 30px; height: 30px; border: 1px solid var(--scr-accent, #c8753e); border-radius: 50%; background: var(--scr-accent, #c8753e); color: var(--scr-text-on-accent); font-size: 11px; }
    .audio-source { margin-top: 10px; }
    audio { width: 100%; min-height: 38px; accent-color: var(--scr-accent, #c8753e); }
    .audio-empty { display: none; }
    .waveform { display: flex; align-items: center; gap: 2px; min-height: 38px; overflow: hidden; }
    .waveform i { display: block; width: 2px; min-height: 5px; border-radius: 2px; background: var(--scr-text-muted); }
    .audio-body > .audio-source, .audio-body > .cue-list { display: none; }
    .audio-workbench { display: grid; grid-template-columns: minmax(0, 1fr) 166px; gap: 12px; margin-top: 12px; }
    .cue-list { display: grid; gap: 7px; }
    .cue-item { display: grid; grid-template-columns: minmax(0, 1fr) 72px; gap: 6px; padding: 8px; border: 1px solid var(--scr-border-subtle, rgba(255,255,255,.12)); border-radius: 5px; background: var(--scr-panel-inset); }
    .cue-item > input:nth-child(3), .cue-item .sequence-actions { grid-column: 1 / -1; }
    .cue-item input { min-height: 29px; }
    .audio-workbench > .cue-list { max-height: 350px; overflow: auto; padding-right: 3px; scrollbar-color: var(--scr-accent, #c8753e) transparent; }
    .audio-tool-rail { display: grid; align-content: start; gap: 7px; }
    .audio-tool-rail button { min-height: 35px; padding: 7px 9px; text-align: left; }
    .audio-tool-rail .audio-source { margin-top: 3px; }
    .audio-tool-rail input { min-height: 30px; }
    .research-body { display: grid; grid-template-columns: minmax(0, 1fr) 180px; grid-template-rows: auto minmax(0, 1fr) auto; gap: 12px; min-height: 270px; }
    .research-heading { grid-column: 1 / -1; margin: 0; color: var(--scr-text-primary, #f5efe8); font: 700 19px/1.1 Georgia, serif; }
    .research-copy { grid-column: 1; grid-row: 2; }
    .research-stats { grid-template-columns: auto 1fr; align-items: center; gap: 2px 8px; }
    .research-stats { grid-column: 2; grid-row: 2; }
    .research-stats strong { color: var(--scr-accent, #e69a60); font-size: 19px; }
    .research-quote { grid-column: 1; grid-row: 3; display: grid; gap: 4px; padding: 10px 12px; border-color: var(--scr-violet-glow); background: var(--scr-violet-soft); color: var(--scr-text-secondary, #d7cec7); font: 12px/1.42 Georgia, serif; text-align: left; }
    .research-quote small { color: var(--scr-text-muted, #aaa); font: 11px/1.2 Georgia, serif; }
    .memoir-body { display: grid; grid-template-columns: 16px minmax(0, 1fr) minmax(170px, .42fr); gap: 12px; min-height: 296px; }
    .timeline-line { position: relative; width: 1px; margin-left: 7px; background: var(--scr-accent, #c8753e); }
    .timeline-line::before, .timeline-line::after { position: absolute; left: -5px; width: 9px; height: 9px; border: 2px solid var(--scr-accent, #c8753e); border-radius: 50%; background: var(--scr-panel-bg, #171311); content: ''; }
    .timeline-line::before { top: 3px; } .timeline-line::after { bottom: 3px; }
    .timeline-items { display: grid; gap: 9px; }
    .timeline-item { display: grid; grid-template-columns: 90px 1fr; gap: 12px; padding: 5px 0; color: var(--scr-text-secondary, #d7cec7); font-size: 12px; }
    .timeline-item span { display: grid; gap: 3px; }
    .timeline-item span small { color: var(--scr-text-muted, #aaa); font-size: 11px; }
    .timeline-item b { color: var(--scr-accent, #e69a60); font-weight: 500; }
    .timeline-item.current span { color: var(--scr-text-primary, #fff); }
    .timeline-create { display: grid; align-content: end; gap: 7px; padding-left: 12px; border-left: 1px solid var(--scr-border-subtle, rgba(255,255,255,.12)); }
    .timeline-create button { border-color: var(--scr-accent, #c8753e); color: var(--scr-accent, #e69a60); }
    .poetry-body { display: grid; grid-template-columns: minmax(0, 1fr) 130px; gap: 15px; min-height: 252px; }
    .verse-preview { display: grid; align-content: center; gap: 4px; min-height: 210px; padding: 10px 18px; color: var(--scr-text-secondary, #d7cec7); font: 16px/1.45 Georgia, serif; }
    .verse-preview span:nth-child(even) { padding-left: 18px; }
    .verse-stats { display: grid; align-content: center; grid-template-columns: auto 1fr; gap: 4px 9px; border-left: 1px solid var(--scr-border-subtle, rgba(255,255,255,.12)); padding-left: 15px; color: var(--scr-text-muted, #aaa); font-size: 11px; }
    .verse-stats strong { color: var(--scr-accent, #e69a60); font-size: 19px; }
    .lyrics-body { min-height: 272px; }
    .lyrics-sections { margin-bottom: 9px; }
    .lyrics-sections button { min-height: 28px; padding: 2px 10px; }
    .song-meta { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 12px; }
    .song-controls label { min-width: 78px; text-transform: none; letter-spacing: 0; }
    .song-controls input { min-height: 28px; }
    .song-meta strong { color: var(--scr-text-primary, #fff); }
    .song-suggestion { display: grid; gap: 3px; width: 100%; margin-top: 13px; padding: 10px 12px; border-color: var(--scr-violet-glow); background: var(--scr-violet-soft); color: var(--scr-text-secondary, #d7cec7); text-align: left; }
    .song-suggestion strong { color: var(--scr-accent, #e69a60); font-size: 12px; }
    .song-suggestion span { color: var(--scr-text-muted, #aaa); font-size: 11px; }
    .empty-surface { margin: 0; color: var(--scr-text-muted, #aaa); font-style: italic; }
    .surface-footer { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 11px 16px 14px; }
    .surface-actions { display: flex; flex-wrap: wrap; justify-content: end; gap: 7px; }
    .surface-tools button { min-height: 30px; padding: 4px 9px; }
    .surface-tools button span { margin-right: 5px; color: var(--scr-accent, #c8753e); }
    .continue-button { padding-inline: 14px; border-color: var(--scr-accent, #c8753e); color: var(--scr-accent, #e69a60); }
    @media (max-width: 760px) {
      .surface-heading { grid-template-columns: auto minmax(0, 1fr); }
      .surface-status { grid-column: 2; grid-template-columns: auto 1fr; text-align: left; }
      .surface-status strong { justify-self: end; }
      .surface-unit-bar { grid-template-columns: minmax(0, 1fr) auto; }
      .surface-unit-kind { display: none; }
      .prose-body, .research-body, .poetry-body { grid-template-columns: 1fr; }
      .research-copy, .research-stats, .research-quote { grid-column: 1; grid-row: auto; }
      .vertical-body, .theatre-body, .memoir-body, .audio-workbench { grid-template-columns: 1fr; }
      .vertical-sequence { padding-inline: 9%; }
      .rhythm-rail { grid-template-columns: auto 1fr auto; align-items: center; padding: 9px 0 0; border-top: 1px solid var(--scr-accent, #c8753e); border-left: 0; }
      .rhythm-rail > i { width: 100%; height: 4px !important; max-height: none; }
      .audio-tool-rail { grid-template-columns: repeat(3, minmax(0, 1fr)); }
      .audio-tool-rail .audio-source { grid-column: 1 / -1; }
      .surface-footer { align-items: stretch; flex-direction: column; }
      .surface-actions, .continue-button { width: 100%; }
      .surface-actions { justify-content: stretch; }
      .surface-actions button { flex: 1; }
      .sequence-actions button { min-height: 44px; }
    }
    @media (max-width: 430px) {
      .surface-heading, .surface-tabs, .surface-footer { padding-inline: 11px; }
      .surface-body { margin-inline: 11px; }
      .surface-title h2 { font-size: 16px; }
      .surface-title p:last-child { font-size: 11px; }
      .editor-context-fields { grid-template-columns: 1fr; }
      .vertical-sequence { padding-inline: 0; }
      .script-preview .script-character, .script-preview .script-parenthetical, .script-preview .script-dialogue { margin-left: 0; max-width: none; }
      .timeline-item { grid-template-columns: 70px 1fr; }
    }
    @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-duration: .01ms !important; transition-duration: .01ms !important; } }
  `],
})
export class SpecializedEditorSurfaceComponent {
  readonly tr = uiText;

  private readonly experienceState = signal<EditorExperienceConfig>(EDITOR_EXPERIENCE_REGISTRY.DEFAULT);
  private _experience = EDITOR_EXPERIENCE_REGISTRY.DEFAULT;
  @Input({ required: true }) set experience(value: EditorExperienceConfig) {
    this._experience = value;
    this.experienceState.set(value);
  }
  get experience(): EditorExperienceConfig { return this._experience; }
  @Input() document: NarrativeDocument | null = null;
  private readonly textState = signal('');
  @Input() set plainText(value: string) { this.textState.set(value ?? ''); }
  get plainText(): string { return this.textState(); }
  @Input() embedded = false;
  @Input() focusMode = false;
  @Input() characterNames: readonly string[] = [];
  @Input() wordCount = 0;
  @Input() readingMinutes = 0;
  @Input() entityCount = 0;
  @Input() referenceCount = 0;
  @Input() timelineEvents: readonly TimelineEvent[] = [];
  @Input() documents: readonly NarrativeDocument[] = [];
  @Input() saveState = 'saved';
  @Input() timelineBusy = false;
  @Input() set editorState(value: SpecializedEditorState | null | undefined) {
    this.formatState.set(value ?? {});
  }
  @Output() readonly continueWriting = new EventEmitter<void>();
  @Output() readonly assistantRequested = new EventEmitter<WritingAssistantAction>();
  @Output() readonly editorStateChange = new EventEmitter<SpecializedEditorState>();
  @Output() readonly insertRequested = new EventEmitter<string>();
  @Output() readonly documentRequested = new EventEmitter<string>();
  @Output() readonly timelineEventRequested = new EventEmitter<TimelineEventRequest>();

  readonly activeTab = signal('');
  readonly activeTool = signal('');
  readonly formatState = signal<SpecializedEditorState>({});
  readonly eventTitle = signal('');
  readonly eventDate = signal('');
  readonly labels = computed(() => LABELS[this.experienceState().key]);
  readonly tools = computed(() => TOOLS[this.experienceState().key]);
  readonly lines = computed(() => this.textState().split(/\r?\n/).map(line => line.trim()).filter(Boolean));
  readonly sequenceLines = computed(() => this.lines().slice(0, 8));
  readonly webtoonPanels = computed<readonly SpecializedStructureItem[]>(() => {
    const stored = this.formatState().sequenceItems ?? [];
    if (stored.length || this.formatState().sequenceInitialized) return stored;
    return this.sequenceLines().map((line, index) => ({
      id: `panel-existing-${index + 1}`,
      kind: 'PANEL',
      title: `Panel ${index + 1}`,
      detail: line,
      timing: '',
    }));
  });
  readonly audioCues = computed<readonly SpecializedStructureItem[]>(() => {
    const stored = this.formatState().sequenceItems ?? [];
    if (stored.length || this.formatState().sequenceInitialized) return stored;
    return this.sequenceLines().map((line, index) => ({
      id: `audio-existing-${index + 1}`,
      kind: 'AUDIO_CUE',
      title: `Escena ${index + 1}`,
      detail: line,
      timing: this.audioTimestamp(index),
    }));
  });
  readonly verseLines = computed(() => this.lines().slice(0, 8));
  readonly scriptBlocks = computed(() => this.toScriptBlocks(this.lines()));
  readonly theatreBlocks = computed(() => this.toTheatreBlocks(this.lines()));
  readonly audioWaveform = [38, 62, 29, 78, 46, 92, 55, 31, 68, 84, 44, 73, 35, 88, 52, 66, 40, 76, 58, 30, 90, 48, 70, 37, 81, 57, 43, 75, 33, 86, 51, 64];

  ngOnChanges(): void {
    const nextTab = this.labels().tabs[0] ?? '';
    const savedTab = this.formatState().activeTab;
    if (!this.activeTab() || !this.labels().tabs.includes(this.activeTab())) {
      this.activeTab.set(savedTab && this.labels().tabs.includes(savedTab) ? savedTab : nextTab);
    }
    const savedTool = this.formatState().activeTool;
    if (!this.activeTool() || !this.tools().some(tool => tool.label === this.activeTool())) {
      this.activeTool.set(savedTool && this.tools().some(tool => tool.label === savedTool)
        ? savedTool
        : this.tools()[0]?.label ?? '');
    }
  }

  mark(): string {
    const marks: Readonly<Record<EditorExperienceKey, string>> = { NOVEL: 'N', FANFICTION: 'F', MANGA: 'M', COMIC: 'C', WEBTOON: 'W', SCREENPLAY: 'S', STAGE_PLAY: 'T', AUDIO_FICTION: 'A', NON_FICTION: 'R', MEMOIR: 'M', ESSAY: 'E', POETRY: 'P', LYRICS: '♪', DEFAULT: '•' };
    return marks[this.experience?.key ?? 'DEFAULT'];
  }

  /**
   * La cifra que este formato quiere ver.
   *
   * Un guionista no cuenta palabras: cuenta minutos de pantalla. Un autor de
   * manga cuenta páginas. Decirles a todos «1.240 palabras» es correcto y es
   * inútil. La traducción vive en `specialized-editor-metrics.ts`.
   */
  metricPrimary(): string {
    return primaryMetric({
      key: this.experience?.key ?? 'DEFAULT',
      writingProfile: this.experience?.writingProfile,
      wordCount: this.wordCount,
      verseCount: this.verseCount(),
      panelCount: this.webtoonPanels().length,
      cueTexts: this.experience?.key === 'AUDIO_FICTION' ? this.cueTexts() : undefined,
    });
  }

  /** Textos de la escaleta, para estimar tiempos sin releer el manuscrito. */
  private cueTexts(): readonly string[] {
    const stored = this.formatState().sequenceItems;
    return stored?.length
      ? stored.map(item => `${item.title ?? ''} ${item.detail ?? ''}`.trim())
      : this.sequenceLines();
  }

  saveHint(): string {
    const labels: Readonly<Record<string, string>> = {
      idle: 'Cambios por guardar', saving: 'Guardando...', saved: 'Guardado',
      offline: 'Guardado localmente', error: 'No se pudo guardar',
    };
    return this.document ? labels[this.saveState] ?? 'Esperando guardado' : 'Esperando documento';
  }
  excerpt(): string { return this.plainText.trim().slice(0, 420); }
  verseCount(): number { return this.lines().length; }
  stanzaCount(): number { return this.plainText.trim() ? this.plainText.trim().split(/\r?\n\s*\r?\n/).filter(Boolean).length : 0; }
  panelDuration(index: number): string {
    const panel = this.webtoonPanels()[index];
    const length = `${panel?.title ?? ''} ${panel?.detail ?? ''}`.trim().length;
    return `${Math.max(1.5, Math.min(12, 2.4 + length / 70 || 2.4)).toFixed(1)} s`;
  }
  /**
   * El momento en que empieza un cue. **Solo el primero, y a propósito.**
   *
   * La imagen comercial del editor muestra una escaleta con `00:00`, `04:32` y
   * `12:10`, y parece un hueco que aquí solo se siembre el primero. No lo es:
   * la prueba «does not invent timestamps for new audio cues after the first
   * start cue» defiende esta decisión.
   *
   * El motivo es bueno. Un `04:32` estimado a partir de palabras por minuto se
   * lee igual que un `04:32` medido sobre el audio real, y quien monta el
   * episodio no tiene forma de distinguirlos. Un hueco vacío pide que lo
   * rellenen; un número inventado pide que lo crean.
   *
   * La duración **agregada** sí se estima —ver `metricPrimary()`— porque va
   * rotulada como «estimados» y nadie la confunde con una medición.
   */
  audioTimestamp(index: number): string { return index === 0 ? '00:00' : ''; }
  rhythmHeight(): number { return Math.min(100, 24 + this.webtoonPanels().length * 9); }
  pageEstimate(): number { return Math.max(1, Math.ceil(this.wordCount / 250)); }
  audioSource(): string { return this.formatState().audioUrl || this.metadataText('audioUrl') || this.metadataText('audioPath'); }
  hasAudio(): boolean { return Boolean(this.audioSource() || this.document?.metadata['audio']); }
  audioLabel(): string { return this.hasAudio() ? 'Audio adjunto' : 'Sin audio adjunto'; }
  metadataText(key: string): string { const value = this.document?.metadata[key]; return typeof value === 'string' ? value : ''; }
  metadataNumber(key: string): number { const value = this.document?.metadata[key]; return typeof value === 'number' && Number.isFinite(value) ? value : 0; }

  toolGlyph(label: string): string {
    if (label.includes('Diálogo') || label.includes('Parlamento') || label.includes('Coro')) return '◌';
    if (label.includes('Referencia') || label.includes('Canon')) return '⌘';
    if (label.includes('Audio') || label.includes('Música')) return '◖';
    if (label.includes('Ritmo') || label.includes('Espaciado')) return '▥';
    return '◇';
  }

  selectTab(tab: string): void {
    this.activeTab.set(tab);
    this.patchState({ activeTab: tab, ...(tab.startsWith('Acto') ? { act: tab } : {}) });
  }

  selectTool(tool: SurfaceTool): void {
    this.activeTool.set(tool.label);
    this.patchState({ activeTool: tool.label });
    if (this.experience.key === 'WEBTOON' && tool.label === 'Espaciado') {
      const spacing = this.formatState().panelSpacing ?? 'NORMAL';
      this.patchState({ panelSpacing: spacing === 'TIGHT' ? 'NORMAL' : spacing === 'NORMAL' ? 'AIRY' : 'TIGHT' });
      return;
    }
    const structureKind = this.structureKindForTool(tool.label);
    if (structureKind) {
      this.addSequenceItem(structureKind);
      return;
    }
    if (this.experience.key === 'MEMOIR') {
      const tab = tool.label === 'Etapa' ? 'Línea de vida' : tool.label === 'Evento' ? 'Eventos' : 'Personas';
      this.selectTab(tab);
      return;
    }
    if ((this.experience.key === 'NOVEL' || this.experience.key === 'FANFICTION') && tool.label !== 'Escena') {
      this.selectTab(tool.label === 'POV' ? 'Escena' : 'Contexto');
      return;
    }
    const insertion = this.templateForTool(tool.label);
    if (insertion) this.insertRequested.emit(insertion);
  }

  selectToolByLabel(label: string): void {
    const normalized = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const tool = this.tools().find(item => normalized(item.label) === normalized(label));
    if (tool) this.selectTool(tool);
  }

  requestAssistant(): void {
    const action = this.assistantActionFor(this.activeTool() || this.tools()[0]?.label || 'Idea');
    if (action) this.assistantRequested.emit(action);
  }

  updateText(
    key: 'pov' | 'location' | 'moment' | 'dateContext' | 'audioUrl' | 'songKey',
    event: Event,
  ): void {
    const value = (event.target as HTMLInputElement | HTMLSelectElement | null)?.value.trim() ?? '';
    this.patchState({ [key]: value });
  }

  updateSpacing(event: Event): void {
    const value = (event.target as HTMLSelectElement | null)?.value;
    if (value === 'TIGHT' || value === 'NORMAL' || value === 'AIRY') this.patchState({ panelSpacing: value });
  }

  selectPanel(index: number): void {
    this.patchState({ selectedPanel: Math.max(0, index) });
  }

  selectedPanel(): number {
    return Math.min(Math.max(0, this.formatState().selectedPanel ?? 0), Math.max(0, this.webtoonPanels().length - 1));
  }

  updateSequenceItem(index: number, key: 'title' | 'detail' | 'timing', event: Event): void {
    const value = (event.target as HTMLInputElement | HTMLTextAreaElement | null)?.value ?? '';
    const items = updateSpecializedStructureItem(this.currentSequenceItems(), index, { [key]: value });
    this.patchState({ sequenceItems: items, sequenceInitialized: true });
  }

  moveSequenceItem(index: number, offset: -1 | 1): void {
    const items = moveSpecializedStructureItem(this.currentSequenceItems(), index, offset);
    this.patchState({ sequenceItems: items, sequenceInitialized: true, selectedPanel: Math.max(0, index + offset) });
  }

  removeSequenceItem(index: number): void {
    const items = removeSpecializedStructureItem(this.currentSequenceItems(), index);
    this.patchState({ sequenceItems: items, sequenceInitialized: true, selectedPanel: Math.min(index, Math.max(0, items.length - 1)) });
  }

  sceneChoices(): readonly NarrativeDocument[] {
    const scenes = this.documents.filter(item => item.documentType === 'SCENE');
    return scenes.length ? scenes : this.documents.filter(item => item.documentType === 'CHAPTER');
  }

  navigateSelection(event: Event): void {
    const documentId = (event.target as HTMLSelectElement | null)?.value;
    if (documentId && documentId !== this.document?.id) this.documentRequested.emit(documentId);
  }

  setEventTitle(event: Event): void {
    this.eventTitle.set((event.target as HTMLInputElement | null)?.value ?? '');
  }

  setEventDate(event: Event): void {
    this.eventDate.set((event.target as HTMLInputElement | null)?.value ?? '');
  }

  requestTimelineEvent(event: SubmitEvent): void {
    event.preventDefault();
    const title = this.eventTitle().trim();
    if (!title || this.timelineBusy) return;
    this.timelineEventRequested.emit({ title, displayDate: this.eventDate().trim(), description: '' });
  }

  insertSongSection(section: string): void {
    this.selectTab(section);
    this.insertRequested.emit(`\n[${section.toUpperCase()}]\n`);
  }

  updateBpm(event: Event): void {
    const parsed = Number((event.target as HTMLInputElement | null)?.value);
    this.patchState({ bpm: Number.isFinite(parsed) ? Math.max(1, Math.min(400, parsed)) : undefined });
  }

  setSongMood(songMood: string): void {
    this.patchState({ songMood });
  }

  private patchState(patch: Partial<SpecializedEditorState>): void {
    const next = { ...this.formatState(), ...patch };
    this.formatState.set(next);
    this.editorStateChange.emit(next);
  }

  private addSequenceItem(kind: SpecializedStructureKind): void {
    const items = this.currentSequenceItems();
    const number = items.length + 1;
    const labels: Readonly<Record<SpecializedStructureKind, string>> = {
      PANEL: `Panel ${number}`,
      CLIFFHANGER: 'Cliffhanger',
      AUDIO_CUE: `Cue ${number}`,
      MUSIC: `Música ${number}`,
      SFX: `Efecto ${number}`,
      PRODUCTION_NOTE: `Nota de producción ${number}`,
      TRANSITION: `Transición ${number}`,
    };
    const created = createSpecializedStructureItem(
      items,
      this.formatState().nextSequence,
      kind,
      {
        title: labels[kind],
        timing: this.experience.key === 'AUDIO_FICTION' ? this.audioTimestamp(items.length) : '',
      },
    );
    this.patchState({
      sequenceItems: [...items, created.item],
      nextSequence: created.nextSequence,
      sequenceInitialized: true,
      selectedPanel: items.length,
    });
  }

  private currentSequenceItems(): readonly SpecializedStructureItem[] {
    return this.experience.key === 'WEBTOON' ? this.webtoonPanels() : this.audioCues();
  }

  private structureKindForTool(label: string): SpecializedStructureKind | null {
    if (this.experience.key === 'WEBTOON') {
      if (label === 'Panel') return 'PANEL';
      if (label === 'Cliffhanger') return 'CLIFFHANGER';
      return null;
    }
    if (this.experience.key !== 'AUDIO_FICTION') return null;
    const kinds: Readonly<Record<string, SpecializedStructureKind>> = {
      'Cue de audio': 'AUDIO_CUE',
      'Música': 'MUSIC',
      'Efecto de sonido': 'SFX',
      'Nota de producción': 'PRODUCTION_NOTE',
      'Transición': 'TRANSITION',
    };
    return kinds[label] ?? null;
  }

  private templateForTool(label: string): string {
    // Los parlamentos usan los personajes que la obra tiene de verdad. El
    // marcador `PERSONAJE` tiene la costumbre peligrosa de sobrevivir a la
    // revisión y acabar publicado; un nombre real, no.
    if (label === 'Diálogo' || label === 'Parlamento' || label === 'Personaje' || label === 'Bocadillo') {
      const speaker = dialogueInsertion(this.experience?.key ?? 'DEFAULT', this.characterNames);
      return label === 'Bocadillo' ? `\n[BOCADILLO${speaker.trim() === 'PERSONAJE' ? '' : ` ${speaker.trim()}`}: ]\n` : speaker;
    }
    const templates: Readonly<Record<string, string>> = {
      Escena: '\n[ESCENA]\n',
      'Viñeta': '\n[VIÑETA]\n',
      'Diálogo': '\nPERSONAJE\n\n',
      'Narración': '\n[NARRACIÓN: ]\n',
      SFX: '\n[SFX: ]\n',
      Fondo: '\n[FONDO: ]\n',
      Personajes: '\n[PERSONAJES: ]\n',
      Bocadillo: '\n[BOCADILLO: ]\n',
      Cartela: '\n[CARTELA: ]\n',
      Panel: '\n[PANEL]\n',
      Cliffhanger: '\n[CLIFFHANGER]\n',
      Encabezado: '\nINT. LUGAR - DÍA\n',
      Acción: '\nACCIÓN\n',
      Paréntesis: '\n(indicación)\n',
      Transición: '\nCORTE A:\n',
      Acto: '\nACTO I\n',
      Parlamento: '\nPERSONAJE\n\n',
      Acotación: '\n(ACOTACIÓN)\n',
      Personaje: '\nPERSONAJE\n',
      'Cue de audio': '\n[CUE AUDIO: ]\n',
      Música: '\n[MÚSICA: ]\n',
      'Efecto de sonido': '\n[SFX: ]\n',
      'Nota de producción': '\n[NOTA DE PRODUCCIÓN: ]\n',
      Referencia: '\n[REFERENCIA: ]\n',
      Cita: '\n“”\n',
      Idea: '\n[IDEA: ]\n',
      Argumento: '\n[ARGUMENTO: ]\n',
      Nota: '\n[NOTA: ]\n',
      Verso: '\n',
      Estrofa: '\n\n',
      Coro: '\n[CORO]\n',
      Puente: '\n[PUENTE]\n',
    };
    return templates[label] ?? '';
  }

  private assistantActionFor(label: string): WritingAssistantAction | null {
    if (label.includes('Diálogo') || label.includes('Bocadillo') || label.includes('Parlamento')) return 'DIALOGUE';
    if (label.includes('Ritmo') || label.includes('Espaciado') || label.includes('Estructura')) return 'IDEAS';
    if (label.includes('Referencia') || label.includes('Afirmación') || label.includes('Canon')) return 'REVIEW';
    if (label.includes('Verso') || label.includes('Rima')) return 'POETIC';
    if (label.includes('Acción') || label.includes('Contexto') || label.includes('Etapa')) return 'CONTINUE';
    return 'IDEAS';
  }

  private toScriptBlocks(lines: readonly string[]): ScriptBlock[] {
    const blocks: ScriptBlock[] = [];
    for (const text of lines.slice(0, 12)) {
      const previous = blocks.at(-1)?.kind;
      const classified = this.scriptKind(text);
      const kind = classified === 'action' && (previous === 'character' || previous === 'parenthetical')
        ? 'dialogue'
        : classified;
      blocks.push({ kind, text });
    }
    return blocks;
  }

  private toTheatreBlocks(lines: readonly string[]): ScriptBlock[] {
    const blocks: ScriptBlock[] = [];
    for (const text of lines.slice(0, 12)) {
      const previous = blocks.at(-1)?.kind;
      let kind: ScriptBlock['kind'];
      if (/^(ACTO|ESCENA)\b/i.test(text)) kind = 'heading';
      else if (/^\(.+\)$/.test(text)) kind = 'parenthetical';
      else if (/^[A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ .'-]{2,}$/.test(text) && text.length < 42) kind = 'character';
      else kind = previous === 'character' || previous === 'parenthetical' ? 'dialogue' : 'action';
      blocks.push({ kind, text });
    }
    return blocks;
  }

  private scriptKind(text: string): ScriptBlock['kind'] {
    if (/^(INT\.|EXT\.|INT\/EXT|I\/E)/i.test(text)) return 'heading';
    if (/^(FADE OUT|FADE IN|CUT TO|DISSOLVE TO|CORTE A|FUNDIDO A|ENCADENADO A)/i.test(text)) return 'transition';
    if (/^\(.+\)$/.test(text)) return 'parenthetical';
    if (/^[A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ .'-]{2,}$/.test(text) && text.length < 42) return 'character';
    if (/^\[.+\]$/.test(text)) return 'note';
    return 'action';
  }
}
