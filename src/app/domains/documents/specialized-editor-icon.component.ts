import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { EditorExperienceKey } from '../writing-engine/editor-experience.models';

/** Local vector marks: no raster dependency, font glyph or global icon expansion. */
export const EDITOR_MARKS: Readonly<Record<EditorExperienceKey, string>> = {
  NOVEL: 'M12 5v16M12 5C9 3 5 3 2 4v15c4-1 7-1 10 2 3-3 6-3 10-2V4c-3-1-7-1-10 1Z',
  FANFICTION: 'M3 6h6l3 2 3-2h6v14h-6l-3 2-3-2H3ZM12 8v14M16 2v4M14 4h4',
  MANGA: 'M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z',
  COMIC: 'M3 3h18v18H3ZM3 10h18M12 10v11M6 14h3v3H8l-2 2Z',
  WEBTOON: 'M6 2h12v20H6ZM10 5h4M9 8h6v3H9ZM9 13h6v3H9ZM11 19h2',
  SCREENPLAY: 'M3 3h18v18H3ZM7 3v18M17 3v18M3 7h4M3 12h4M3 17h4M17 7h4M17 12h4M17 17h4',
  STAGE_PLAY: 'M3 3c3 2 6 2 9 0v6c0 5-5 7-9 2ZM5 6h1M9 6h1M6 9c1 1 2 1 3 0M13 10c3 2 6 2 9 0v6c0 5-5 7-9 2ZM15 13h1M19 13h1M16 18c1-1 2-1 3 0',
  AUDIO_FICTION: 'M9 3a3 3 0 0 1 6 0v8a3 3 0 0 1-6 0ZM6 9v2a6 6 0 0 0 12 0V9M12 17v5M8 22h8',
  NON_FICTION: 'M5 2h10l4 4v16H5ZM15 2v5h4M8 11h8M8 15h8M8 19h5',
  MEMOIR: 'M12 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM6 17v-2c0-5 12-5 12 0v2M3 11v11M2 12h2M2 17h2M2 22h2M7 22h14',
  ESSAY: 'M5 2h10l4 4v16H5ZM15 2v5h4M8 11v3h3v-3ZM13 11v3h3v-3ZM8 18h8',
  POETRY: 'M4 21l13-17c4-4 6-1 4 3L9 18l-5 3ZM8 16l-1-6M12 12l-1-6M9 17h6',
  LYRICS: 'M10 18V5l10-3v13M10 8l10-3M10 18c0-4-7-4-7 0s7 4 7 0ZM20 15c0-4-7-4-7 0s7 4 7 0Z',
  DEFAULT: 'M4 20l2-6L17 3l4 4L10 18ZM14 6l4 4M4 20h16',
};

@Component({
  selector: 'app-editor-mark', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path [attr.d]="marks[experienceKey]" /></svg>`,
  styles: [':host{display:inline-flex;width:30px;height:30px;flex:none}svg{width:100%;height:100%}'],
})
export class SpecializedEditorIconComponent {
  @Input() experienceKey: EditorExperienceKey = 'DEFAULT';
  readonly marks = EDITOR_MARKS;
}
