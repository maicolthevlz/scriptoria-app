import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import {
  EDITOR_EXPERIENCE_REGISTRY,
  EditorExperienceConfig,
  EditorExperienceKey,
} from '../writing-engine/editor-experience.models';
import { TimelineEvent } from '../timeline/timeline.models';
import { NarrativeDocument } from './document.models';
import { SpecializedEditorSurfaceComponent } from './specialized-editor-surface.component';
import { SpecializedEditorState } from './specialized-editor-state';
import { MangaSpreadBoardComponent } from '../manga/manga-spread-board.component';
import { CraftPage, ReadingDirection } from '../manga/manga-craft';
import { MangaPanelMetadata } from '../manga/manga.models';

const PREVIEW_KEYS: readonly EditorExperienceKey[] = [
  'NOVEL', 'MANGA', 'WEBTOON', 'COMIC', 'SCREENPLAY', 'STAGE_PLAY',
  'AUDIO_FICTION', 'NON_FICTION', 'MEMOIR', 'LYRICS', 'POETRY',
];

const PREVIEW_TEXT: Readonly<Record<EditorExperienceKey, string>> = {
  NOVEL: 'El suelo aun guardaba el calor de la ceniza cuando desperto.\nNo habia sol, solo una lluvia gris y pesada.\nEl bosque descendia hacia las ruinas como un manto humedo.',
  FANFICTION: 'Un rumor nuevo atraveso el canon. Nadie supo quien lo habia escrito.',
  MANGA: '[VIÑETA]\nLa ciudad despierta bajo la lluvia.',
  COMIC: '[VIÑETA]\nUna luz corta la calle.',
  WEBTOON: 'A veces, los nuevos comienzos llegan en silencio.\nLa ciudad respira debajo de las nubes.\nY esta vez no todo tiene que ser un estreno.',
  SCREENPLAY: 'INT. HOSPITAL - NOCHE\n\nLa luz parpadea. El corredor esta casi vacio.\n\nMARA\n(en voz baja)\nNo puede ser...\n\nCORTE A:',
  STAGE_PLAY: 'LUCIA\nNo era esto lo que imaginaba.\n\n(Se sienta, cansada.)\n\nTOMAS\nA veces, lo inesperado tambien es un camino.',
  AUDIO_FICTION: '[CUE AUDIO: puerta abriendose]\nEscena 1: El encuentro.\n[MÚSICA: entrada suave]\nEscena 2: La llamada.',
  NON_FICTION: 'La creatividad no es un misterio, sino un proceso que puede estudiarse, comprenderse y cultivarse. Diversos estudios han mostrado que las ideas surgen de conexiones inesperadas.',
  MEMOIR: 'Recuerdo el primer dia en que la casa dejo de sentirse igual.',
  ESSAY: 'La creatividad no es un misterio, sino una practica. Una afirmacion necesita una fuente que la acompañe.',
  POETRY: 'Tal vez la distancia\nnos hizo mas claros,\ncomo una luz que aprende\na quedarse.',
  LYRICS: '[VERSO]\nTal vez la distancia\nnos hizo mas claros,\ntambien hubo algo bello.',
  DEFAULT: 'Una pagina real para empezar.',
};

const PREVIEW_TITLES: Readonly<Record<EditorExperienceKey, string>> = {
  NOVEL: 'Capitulo 1', FANFICTION: 'Capitulo 1', MANGA: 'Pagina 3', COMIC: 'Pagina 5',
  WEBTOON: 'Episodio 1', SCREENPLAY: 'Escena 3', STAGE_PLAY: 'Escena 1',
  AUDIO_FICTION: 'Episodio 2', NON_FICTION: 'Capitulo 2', MEMOIR: 'Linea de vida',
  ESSAY: 'La ciencia de la creatividad', POETRY: 'Poema sin titulo', LYRICS: 'Cancion sin titulo',
  DEFAULT: 'Documento',
};

@Component({
  standalone: true,
  imports: [MangaSpreadBoardComponent, SpecializedEditorSurfaceComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="visual-preview" [attr.data-experience]="key()">
      <nav [attr.aria-label]="tr('Formatos de vista previa')">
        @for (item of keys; track item) {
          <a [href]="'?kind=' + item" [class.active]="item === key()">{{ labelFor(item) }}</a>
        }
      </nav>
      @if (isSequential()) {
        <section class="sequential-preview" [class.rtl]="readingDirection() === 'RTL'">
          <header>
            <span class="sequential-mark">{{ key() === 'MANGA' ? 'M' : 'C' }}</span>
            <div><small>Scriptoria</small><h1>{{ experience().label }}</h1><p>{{ sequentialSubtitle() }}</p></div>
            <strong>{{ readingDirection() === 'RTL' ? tr('Derecha a izquierda') : tr('Izquierda a derecha') }}</strong>
          </header>
          <nav class="sequential-tabs" [attr.aria-label]="tr('Navegacion de pagina')"><button type="button">{{ document().title }}</button><button type="button">{{ tr('Pagina 2') }}</button><button type="button">{{ tr('Pagina 4') }}</button><button type="button">&gt;</button></nav>
          <div class="sequential-unit"><strong>{{ key() === 'MANGA' ? tr('Pagina manga') : tr('Pagina comic') }}</strong><span>{{ document().title }}</span></div>
          <div class="sequential-body">
            <section class="sequential-canvas"><app-manga-spread-board [pages]="sequentialPages" [direction]="readingDirection()" /></section>
            <aside class="sequential-tools"><button type="button">{{ tr('Vineta') }}</button><button type="button">{{ key() === 'MANGA' ? tr('Dialogo') : tr('Bocadillo') }}</button><button type="button">{{ key() === 'MANGA' ? tr('Narracion') : tr('Cartela') }}</button><button type="button">{{ tr('SFX') }}</button><button type="button">{{ tr('Personajes') }}</button><button type="button">{{ tr('Fondo') }}</button></aside>
          </div>
        </section>
      } @else {
        <app-specialized-editor-surface
          [experience]="experience()"
          [document]="document()"
          [documents]="documents()"
          [plainText]="text()"
          [wordCount]="wordCount()"
          [readingMinutes]="readingMinutes()"
          [entityCount]="3"
          [referenceCount]="2"
          [timelineEvents]="timelineEvents"
          [editorState]="editorState()"
          saveState="saved"
          (editorStateChange)="editorState.set($event)"
        />
      }
    </div>
  `,
  styles: [`
    :host { display: block; min-height: 100dvh; background: #110f0d; }
    .visual-preview { position: relative; z-index: 901; box-sizing: border-box; width: min(100%, 1020px); min-height: 100dvh; margin: 0 auto; padding: 22px; background: #110f0d; }
    .visual-preview > nav { display: none; }
    a { min-height: 30px; box-sizing: border-box; padding: 7px 10px; border: 1px solid rgba(202, 112, 51, .34); border-radius: 5px; color: #c9b8aa; font: 12px/1 Georgia, serif; text-decoration: none; }
    a.active { border-color: #d8773b; color: #fff0df; background: rgba(208, 111, 49, .14); }
    .sequential-preview { overflow: hidden; border: 1px solid rgba(207, 123, 62, .58); border-radius: 8px; background: #171310; color: #f5efe8; box-shadow: 0 16px 38px rgba(0, 0, 0, .18); }
    .sequential-preview header { display: grid; grid-template-columns: 42px minmax(0, 1fr) auto; gap: 13px; align-items: center; padding: 14px 16px 12px; border-bottom: 1px solid rgba(207, 123, 62, .22); background: linear-gradient(90deg, rgba(45, 29, 19, .56), rgba(22, 18, 15, .18)); }
    .sequential-mark { display: grid; place-items: center; width: 40px; aspect-ratio: 1; border: 1px solid #c8753e; border-radius: 7px; color: #e69a60; font: 700 18px/1 Georgia, serif; }
    .sequential-preview header small { color: #c8753e; font: 700 11px/1 Georgia, serif; letter-spacing: .12em; text-transform: uppercase; }
    .sequential-preview h1 { margin: 4px 0 0; font: 700 23px/1.05 Georgia, serif; }
    .sequential-preview header p { margin: 4px 0 0; color: #aaa; font: 12px/1.2 Georgia, serif; }
    .sequential-preview header > strong { color: #c9b8aa; font: 11px/1 Georgia, serif; }
    .sequential-tabs { padding: 10px 16px 0; }
    .sequential-tabs button, .sequential-tools button { min-height: 32px; padding: 6px 10px; border: 1px solid rgba(255,255,255,.13); border-radius: 5px; background: #15110f; color: #d7cec7; font: 12px/1 Georgia, serif; }
    .sequential-tabs button:first-child, .sequential-tools button:first-child { border-color: #c8753e; color: #fff; background: rgba(171, 80, 32, .16); }
    .sequential-unit { display: flex; justify-content: space-between; gap: 12px; min-height: 40px; align-items: center; margin: 10px 16px 0; padding: 0 10px; border: 1px solid rgba(207, 123, 62, .24); border-left: 2px solid #c8753e; border-radius: 5px; background: #120f0d; font: 12px/1 Georgia, serif; }
    .sequential-unit strong { color: #f5efe8; font-size: 13px; }
    .sequential-unit span { color: #c8753e; }
    .sequential-body { display: grid; grid-template-columns: minmax(0, 1fr) 152px; gap: 12px; min-height: 440px; margin: 10px 16px 16px; padding: 12px; border: 1px solid rgba(255,255,255,.11); border-radius: 5px; background: #100e0c; }
    .sequential-canvas { display: grid; place-items: center; min-width: 0; overflow: auto; padding: 10px; background: #16110e; }
    .sequential-canvas > app-manga-spread-board { display: block; width: 280px; max-width: 100%; }
    .sequential-tools { display: grid; align-content: center; gap: 7px; padding-left: 12px; border-left: 1px solid #c8753e; }
    .sequential-tools button { text-align: left; }
    @media (max-width: 760px) { .sequential-preview header { grid-template-columns: 40px minmax(0, 1fr); } .sequential-preview header > strong { grid-column: 2; } .sequential-body { grid-template-columns: 1fr; } .sequential-tools { grid-template-columns: repeat(3, minmax(0, 1fr)); padding: 12px 0 0; border-top: 1px solid #c8753e; border-left: 0; } .sequential-tools button { min-width: 0; padding-inline: 7px; } }
    @media (max-width: 480px) { .visual-preview { padding: 10px; } }
  `],
})
export class SpecializedEditorVisualPreviewPage {
  readonly tr = uiText;

  readonly keys = PREVIEW_KEYS;
  readonly key = signal<EditorExperienceKey>('NOVEL');
  readonly editorState = signal<SpecializedEditorState>({
    pov: 'Tercera persona', location: 'Bosque', moment: 'Atardecer',
    panelSpacing: 'AIRY', bpm: 120, songKey: 'Am', songMood: 'Melancolica',
  });
  readonly experience = computed<EditorExperienceConfig>(() => EDITOR_EXPERIENCE_REGISTRY[this.key()]);
  readonly text = computed(() => PREVIEW_TEXT[this.key()]);
  readonly document = computed(() => this.fixture(this.key()));
  readonly documents = computed(() => [this.fixture(this.key()), this.fixture('SCREENPLAY', 'scene-2', 'Escena 2'), this.fixture('STAGE_PLAY', 'scene-3', 'Escena 3')]);
  readonly wordCount = computed(() => this.text().trim().split(/\s+/).length);
  readonly readingMinutes = computed(() => Math.max(1, Math.ceil(this.wordCount() / 220)));
  readonly isSequential = computed(() => this.key() === 'MANGA' || this.key() === 'COMIC');
  readonly readingDirection = computed<ReadingDirection>(() => this.key() === 'MANGA' ? 'RTL' : 'LTR');
  readonly sequentialPages: readonly CraftPage[] = [{
    id: 'visual-page', get title(){return uiText("Pagina de prueba");}, pageNumber: 3,
    panels: [
      this.panel('La lluvia divide la ciudad en dos silencios.', 'La ciudad despierta bajo la lluvia.'),
      this.panel('No podemos volver atras.', 'Dos miradas sostienen el conflicto.'),
      this.panel('Un paso cambia el rumbo.', 'La silueta queda frente a la torre.'),
      this.panel('Y aun asi hay esperanza.', 'El horizonte abre la ultima vineta.'),
    ],
  }];
  readonly timelineEvents: readonly TimelineEvent[] = [
    this.timelineEvent('1995', 'Infancia', 'Un hogar lleno de historias.'),
    this.timelineEvent('2008', 'Adolescencia', 'Descubrimientos y dudas.'),
    this.timelineEvent('2015', 'El cambio', 'Un antes y un despues.'),
    this.timelineEvent('2020', 'Nuevos horizontes', 'Aprender a soltar.'),
  ];

  constructor() {
    const route = inject(ActivatedRoute);
    route.queryParamMap.subscribe(params => {
      const kind = params.get('kind') as EditorExperienceKey | null;
      this.key.set(kind && PREVIEW_KEYS.includes(kind) ? kind : 'NOVEL');
    });
  }

  labelFor(key: EditorExperienceKey): string {
    return EDITOR_EXPERIENCE_REGISTRY[key].label.replace('Editor de ', '');
  }

  sequentialSubtitle(): string {
    return this.key() === 'MANGA' ? 'Vinetas que cuentan historias.' : 'Paginas que explotan imaginacion.';
  }

  private panel(dialogue: string, visualDescription: string): MangaPanelMetadata {
    return { visualDescription, dialogue, characterIds: [], placeId: null, action: '', shot: '', angle: '', thought: '', narration: '', soundEffects: '', background: '', lighting: '' };
  }

  private fixture(
    key: EditorExperienceKey,
    id = `visual-${key.toLowerCase()}`,
    title = PREVIEW_TITLES[key],
  ): NarrativeDocument {
    const text = PREVIEW_TEXT[key];
    return {
      id, projectId: 'visual-preview', parentId: null,
      documentType: key === 'SCREENPLAY' || key === 'STAGE_PLAY' ? 'SCENE' : 'CHAPTER',
      title, summary: null, contentJson: { type: 'doc', content: [{ type: 'paragraph' }] },
      plainText: text, status: 'DRAFT', writingStatus: 'DRAFT', position: 0,
      wordCount: text.trim().split(/\s+/).length, estimatedReadingMinutes: 1,
      metadata: {}, version: 1, createdAt: new Date(0), updatedAt: new Date(0),
    };
  }

  private timelineEvent(displayDate: string, title: string, description: string): TimelineEvent {
    return {
      id: `visual-${displayDate}`, projectId: 'visual-preview', title, description, displayDate,
      sortValue: Number(displayDate), durationValue: null, durationUnit: null, importance: 'NORMAL',
      locationEntityId: null, documentId: null, metadata: {}, createdAt: new Date(0), updatedAt: new Date(0),
    };
  }
}
