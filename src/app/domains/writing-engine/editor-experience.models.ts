import {
  WRITING_WORKSPACES,
  WritingProfile,
  WritingWorkspaceConfig,
} from './writing-engine.models';
import type { FormatKey } from '../../shared/models';

export type EditorExperienceKey =
  | 'NOVEL'
  | 'FANFICTION'
  | 'MANGA'
  | 'COMIC'
  | 'WEBTOON'
  | 'SCREENPLAY'
  | 'STAGE_PLAY'
  | 'AUDIO_FICTION'
  | 'NON_FICTION'
  | 'MEMOIR'
  | 'ESSAY'
  | 'POETRY'
  | 'LYRICS'
  | 'DEFAULT';

export interface EditorExperienceConfig {
  readonly key: EditorExperienceKey;
  readonly writingProfile: WritingProfile;
  readonly label: string;
  readonly routeSegment: string;
  readonly primaryUnit: string;
  readonly readingDirection?: 'LTR' | 'RTL' | 'VERTICAL';
  readonly workspace: WritingWorkspaceConfig;
}

/** Format recommendations; a valid explicit editor is independent of format. */
export interface EditorExperienceSelection {
  readonly allowedEditorExperiences: readonly EditorExperienceKey[];
  readonly defaultEditorExperience: EditorExperienceKey;
}

export type EditorExperienceInput = {
  readonly formatKey?: string | null;
  readonly templateId?: string | null;
  readonly projectType?: string | null;
  readonly writingProfile?: unknown;
  readonly editorExperience?: unknown;
};

const CONFIG = (
  key: EditorExperienceKey,
  writingProfile: WritingProfile,
  label: string,
  routeSegment: string,
  primaryUnit: string,
  readingDirection?: EditorExperienceConfig['readingDirection'],
): EditorExperienceConfig => ({
  key,
  writingProfile,
  label: `Editor de ${label}`,
  routeSegment,
  primaryUnit,
  readingDirection,
  workspace: WRITING_WORKSPACES[writingProfile],
});

export const EDITOR_EXPERIENCE_REGISTRY: Readonly<Record<EditorExperienceKey, EditorExperienceConfig>> = {
  NOVEL: CONFIG('NOVEL', 'NOVEL', 'novela', 'novel', 'Capitulo / escena'),
  FANFICTION: CONFIG('FANFICTION', 'FANFICTION', 'fanfiction', 'fanfiction', 'Capitulo / escena'),
  MANGA: CONFIG('MANGA', 'COMIC_MANGA', 'manga', 'manga', 'Pagina / vineta', 'RTL'),
  COMIC: CONFIG('COMIC', 'COMIC_MANGA', 'comic', 'comic', 'Numero / pagina', 'LTR'),
  WEBTOON: CONFIG('WEBTOON', 'WEBTOON', 'webtoon', 'webtoon', 'Episodio / panel', 'VERTICAL'),
  SCREENPLAY: CONFIG('SCREENPLAY', 'SCREENPLAY', 'guion audiovisual', 'screenplay', 'Escena / beat'),
  STAGE_PLAY: CONFIG('STAGE_PLAY', 'SCREENPLAY', 'obra de teatro', 'stage-play', 'Acto / escena'),
  AUDIO_FICTION: CONFIG('AUDIO_FICTION', 'SCREENPLAY', 'audioficcion', 'audio-fiction', 'Episodio / cue'),
  NON_FICTION: CONFIG('NON_FICTION', 'NONFICTION', 'no ficcion', 'non-fiction', 'Seccion / afirmacion'),
  MEMOIR: CONFIG('MEMOIR', 'NONFICTION', 'memorias', 'memoir', 'Evento / etapa'),
  ESSAY: CONFIG('ESSAY', 'NONFICTION', 'ensayos', 'essay', 'Ensayo / argumento'),
  POETRY: CONFIG('POETRY', 'POETRY', 'poesia', 'poetry', 'Poema / verso'),
  LYRICS: CONFIG('LYRICS', 'LYRICS', 'cancion', 'lyrics', 'Cancion / seccion'),
  DEFAULT: CONFIG('DEFAULT', 'NOVEL', 'escritura', 'default', 'Documento'),
};

const selection = (
  defaultEditorExperience: EditorExperienceKey,
  allowedEditorExperiences: readonly EditorExperienceKey[] = Object.keys(EDITOR_EXPERIENCE_REGISTRY) as EditorExperienceKey[],
): EditorExperienceSelection => ({ defaultEditorExperience, allowedEditorExperiences });

export const FORMAT_EDITOR_EXPERIENCES: Readonly<Record<FormatKey, EditorExperienceSelection>> = {
  NOVEL: selection('NOVEL'),
  NOVELETTE: selection('NOVEL'),
  SHORT_STORY: selection('NOVEL'),
  STORY_COLLECTION: selection('NOVEL'),
  FANFICTION: selection('FANFICTION'),
  WEBNOVEL: selection('NOVEL'),
  WEBTOON: selection('WEBTOON'),
  MANGA: selection('MANGA'),
  COMIC: selection('COMIC'),
  SCRIPT: selection('SCREENPLAY'),
  STAGE_PLAY: selection('STAGE_PLAY'),
  PODCAST: selection('AUDIO_FICTION'),
  POEM: selection('POETRY'),
  POETRY_COLLECTION: selection('POETRY'),
  SONG_LYRICS: selection('LYRICS'),
  CHILDRENS_BOOK: selection('NOVEL'),
  INTERACTIVE_FICTION: selection('NOVEL'),
  NON_FICTION: selection('NON_FICTION'),
  MEMOIR: selection('MEMOIR'),
  ESSAYS: selection('ESSAY'),
  OC_COLLECTION: selection('DEFAULT'),
  WORLDBUILDING: selection('DEFAULT'),
  CUSTOM_EMPTY: selection('DEFAULT'),
};

const PROJECT_TYPE_EXPERIENCE: Readonly<Record<string, EditorExperienceKey>> = {
  MANGA: 'MANGA',
  COMIC: 'COMIC',
  SCRIPT: 'SCREENPLAY',
  BOOK: 'NOVEL',
};

const PROFILE_EXPERIENCE: Readonly<Record<WritingProfile, EditorExperienceKey>> = {
  NOVEL: 'NOVEL',
  FANFICTION: 'FANFICTION',
  COMIC_MANGA: 'MANGA',
  WEBTOON: 'WEBTOON',
  SCREENPLAY: 'SCREENPLAY',
  NONFICTION: 'NON_FICTION',
  POETRY: 'POETRY',
  LYRICS: 'LYRICS',
};

export function resolveEditorExperience(input: EditorExperienceInput): EditorExperienceConfig {
  const formatKey = input.formatKey ?? input.templateId ?? null;
  const formatSelection = editorExperienceSelectionForFormat(formatKey)
    ?? editorExperienceSelectionForFormat(input.templateId);
  const persisted = asEditorExperienceKey(input.editorExperience);
  if (persisted) return EDITOR_EXPERIENCE_REGISTRY[persisted];
  if (formatSelection) {
    return EDITOR_EXPERIENCE_REGISTRY[formatSelection.defaultEditorExperience];
  }

  const projectTypeExperience = input.projectType && Object.hasOwn(PROJECT_TYPE_EXPERIENCE, input.projectType) ? PROJECT_TYPE_EXPERIENCE[input.projectType] : undefined;
  const profile = typeof input.writingProfile === 'string' && Object.hasOwn(PROFILE_EXPERIENCE, input.writingProfile)
    ? PROFILE_EXPERIENCE[input.writingProfile as WritingProfile] : undefined;
  // Older clients stored only a profile. Generic novel/sequential profiles
  // still need the coarse type to distinguish comic from manga.
  if (profile && input.writingProfile !== 'NOVEL' && input.writingProfile !== 'COMIC_MANGA') return EDITOR_EXPERIENCE_REGISTRY[profile];
  return EDITOR_EXPERIENCE_REGISTRY[projectTypeExperience ?? profile ?? 'NOVEL'];
}

export function editorExperienceFor(key: EditorExperienceKey): EditorExperienceConfig {
  return EDITOR_EXPERIENCE_REGISTRY[key];
}

export function editorExperienceSelectionForFormat(
  formatKey: FormatKey | string | null | undefined,
): EditorExperienceSelection | null {
  return formatKey && Object.hasOwn(FORMAT_EDITOR_EXPERIENCES, formatKey) ? FORMAT_EDITOR_EXPERIENCES[formatKey as FormatKey] : null;
}

export function defaultEditorExperienceForFormat(
  formatKey: FormatKey | string | null | undefined,
  projectType?: string | null,
): EditorExperienceConfig {
  return resolveEditorExperience({ formatKey, projectType });
}

export function asEditorExperienceKey(value: unknown): EditorExperienceKey | null {
  return typeof value === 'string' && Object.hasOwn(EDITOR_EXPERIENCE_REGISTRY, value)
    ? value as EditorExperienceKey
    : null;
}
