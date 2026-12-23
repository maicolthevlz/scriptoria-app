import {uiText} from './i18n/ui-locale';
import type { WritingProfile } from '../domains/writing-engine/writing-engine.models';
import type { EditorExperienceKey } from '../domains/writing-engine/editor-experience.models';
import type { WritingLocale } from './i18n/scriptoria-i18n.models';

export type ProjectType = 'BOOK' | 'MANGA' | 'COMIC' | 'SCRIPT' | 'OC_COLLECTION' | 'WORLDBUILDING' | 'CUSTOM';
export type TemplateMode = 'RECOMMENDED_TEMPLATE' | 'EMPTY_PROJECT';
export type ProjectStatus = 'ACTIVE' | 'ARCHIVED' | 'TRASHED';
export type ModuleViewMode = 'GRID' | 'LIST';
export type ModuleCardSize = 'SMALL' | 'MEDIUM' | 'LARGE';

export type FormatKey =
  | 'NOVEL'
  | 'NOVELETTE'
  | 'SHORT_STORY'
  | 'STORY_COLLECTION'
  | 'FANFICTION'
  | 'WEBNOVEL'
  | 'WEBTOON'
  | 'MANGA'
  | 'COMIC'
  | 'SCRIPT'
  | 'STAGE_PLAY'
  | 'PODCAST'
  | 'POEM'
  | 'POETRY_COLLECTION'
  | 'SONG_LYRICS'
  | 'CHILDRENS_BOOK'
  | 'INTERACTIVE_FICTION'
  | 'NON_FICTION'
  | 'MEMOIR'
  | 'ESSAYS'
  | 'OC_COLLECTION'
  | 'WORLDBUILDING'
  | 'CUSTOM_EMPTY';

export type FormatCategory = 'NARRATIVE' | 'POETRY_LYRICS' | 'SCRIPT_VISUAL' | 'INTERACTIVE' | 'NON_FICTION' | 'FREE_CREATION';

export type FormatScope = 'INDIVIDUAL' | 'COLLECTION' | 'SERIES' | 'INSTALLMENTS' | 'UNIVERSE';
export type WorkStage = 'IDEA' | 'PLANNING' | 'DRAFT' | 'REVISION' | 'PUBLISHING' | 'UNDEFINED';
export type WorkStyle = 'PLANNER' | 'DISCOVERY' | 'HYBRID' | 'UNDEFINED';

export interface FormatDefinition {
  key: FormatKey;
  name: string;
  description: string;
  icon: string;
  category: FormatCategory;
  projectType: ProjectType;
  suggestedColors: readonly [string, string, string];
  badge: string;
  features: readonly string[];
}

export interface ModuleDefinition { key: string; name: string; icon: string; }
export interface ProjectTypeDefinition { id: ProjectType; title: string; description: string; icon: string; }
export interface ProjectDraft {
  experienceMode?: import('../core/project-experience.models').ProjectExperienceMode;
  creationKey: string;
  /** Chosen independently from the interface locale. Null means use the user's UI-language suggestion. */
  writingLocale: WritingLocale | null;
  projectType: ProjectType | null;
  writingProfile: WritingProfile | null;
  editorExperience: EditorExperienceKey | null;
  editorSelectionCustomized?: boolean;
  formatKey: FormatKey | null;
  primaryGenre: string | null;
  secondaryGenres: string[];
  customGenre: string;
  templateMode: TemplateMode | null;
  title: string;
  description: string;
  coverColor: string;
  scope: FormatScope | null;
  workStage: WorkStage | null;
  workStyle: WorkStyle | null;
  tone: string;
  audience: string;
  objectiveType: string;
  wordGoal: number | null;
  chapterGoal: number | null;
  pageGoal: number | null;
  poemGoal: number | null;
  episodeGoal: number | null;
  deadline: string;
  tagline: string;
  icon: string;
  acceptedStructure: boolean;
  selectedOptionalModules: string[];
  /** Distinguishes an intentional empty selection from legacy/unconfigured drafts. */
  moduleSelectionCustomized?: boolean;
}
export interface Project {
  /** Local workspace snapshot; never remote authorization. */
  config?: Record<string, unknown>;
  localRevision?: string;
  experienceMode?: import('../core/project-experience.models').ProjectExperienceMode;
  id: string; userId: string; title: string; description: string | null; projectType: ProjectType;
  /** Always resolved by repositories; optional only for legacy fixtures. */
  writingLocale?: WritingLocale;
  /** Resolved from config.writingProfile; absent only in older test fixtures. */
  writingProfile?: WritingProfile;
  /** Resolved from config.editorExperience with a format-aware legacy fallback. */
  editorExperience?: EditorExperienceKey;
  /** Persisted in config.formatKey; optional for legacy fixtures and projects. */
  formatKey?: FormatKey;
  scope?: FormatScope;
  primaryGenre: string | null; secondaryGenres: string[]; customGenre: string | null;
  templateMode: TemplateMode; templateId: string | null; coverConfig: Record<string, unknown> | null;
  coverMediaId: string | null; representativeMediaId: string | null; coverUrl: string | null;
  representativeImageUrl: string | null; primaryColor: string; icon: string; tagline: string | null;
  status: ProjectStatus; progress: number; isFavorite: boolean; lastOpenedAt: Date | null;
  /** Set while the project is in the trash; restoring clears the retention clock. */
  deletedAt?: Date | null;
  /** Exact database timestamp, without Date's loss of microseconds. */
  revisionToken?: string;
  updatedAt: Date; createdAt: Date;
}
export interface ProjectModule {
  revisionToken?: string;
  localRevision?: string;
  id: string; projectId: string; key: string; name: string; icon: string; position: number;
  description: string | null; color: string; viewMode: ModuleViewMode; cardSize: ModuleCardSize;
  isHidden: boolean; isFavorite: boolean; isCustom: boolean; templateKey: string | null;
  entityTypeId: string | null; isEnabled: boolean; config: Record<string, unknown>;
  createdAt: Date; updatedAt: Date;
}

export const EMPTY_DRAFT: ProjectDraft = {
  creationKey: '',
  writingLocale: null,
  projectType: null, writingProfile: null, editorExperience: null, editorSelectionCustomized: false, formatKey: null,
  primaryGenre: null, secondaryGenres: [], customGenre: '', templateMode: null,
  title: '', description: '', coverColor: '#b85c34',
  scope: null, workStage: null, workStyle: null,
  tone: '', audience: '', objectiveType: '',
  wordGoal: null, chapterGoal: null, pageGoal: null, poemGoal: null, episodeGoal: null,
  deadline: '', tagline: '', icon: '', acceptedStructure: true, selectedOptionalModules: [], moduleSelectionCustomized: false,
};

export const PROJECT_TYPES: readonly ProjectTypeDefinition[] = [
  { id: 'BOOK', get title(){return uiText("Libro o novela");}, get description(){return uiText("Capítulos, escenas, personajes y lugares.");}, icon: 'book-outline' },
  { id: 'MANGA', get title(){return uiText("Manga");}, get description(){return uiText("Volúmenes, capítulos, páginas y paneles.");}, icon: 'albums-outline' },
  { id: 'COMIC', get title(){return uiText("Cómic");}, get description(){return uiText("Arcos, páginas, viñetas y personajes.");}, icon: 'panels-outline' },
  { id: 'SCRIPT', get title(){return uiText("Guion");}, get description(){return uiText("Actos, secuencias, escenas y diálogos.");}, icon: 'film-outline' },
  { id: 'OC_COLLECTION', get title(){return uiText("Personajes originales");}, get description(){return uiText("Personajes, relaciones y habilidades.");}, icon: 'people-outline' },
  { id: 'WORLDBUILDING', get title(){return uiText("Mundo ficticio");}, get description(){return uiText("Lugares, culturas y cronologías.");}, icon: 'globe-outline' },
  { id: 'CUSTOM', get title(){return uiText("Proyecto personalizado");}, get description(){return uiText("Un espacio flexible hecho a tu manera.");}, icon: 'create-outline' },
];

export const GENRES = ['Fantasía', 'Ciencia ficción', 'Romance', 'Acción', 'Aventura', 'Misterio', 'Suspenso', 'Terror', 'Drama', 'Comedia', 'Histórico', 'Vida cotidiana', 'Juvenil', 'Fanfiction', 'Otro'] as const;

export const FORMAT_CATEGORIES: { key: FormatCategory; name: string; description: string }[] = [
  { key: 'NARRATIVE', get name(){return uiText('Narrativa');}, get description(){return uiText("Novelas, cuentos y relatos de ficción.");} },
  { key: 'POETRY_LYRICS', get name(){return uiText('Poesía y letras');}, get description(){return uiText("Poemas, cancioneros y verso.");} },
  { key: 'SCRIPT_VISUAL', get name(){return uiText('Guiones y narrativa visual');}, get description(){return uiText("Cine, teatro, cómic y audio.");} },
  { key: 'INTERACTIVE', get name(){return uiText('Interactivo');}, get description(){return uiText("Ficción interactiva y narrativa ramificada.");} },
  { key: 'NON_FICTION', get name(){return uiText('No ficción');}, get description(){return uiText("Investigación, ensayo y memorias.");} },
  { key: 'FREE_CREATION', get name(){return uiText('Creación libre');}, get description(){return uiText("Espacios abiertos para cualquier idea.");} },
];

const fmt = (key: FormatKey, name: string, description: string, icon: string, category: FormatCategory, projectType: ProjectType, badge: string, features: readonly string[], colors?: readonly [string, string, string]): FormatDefinition => ({
  key, get name(){return uiText(name);}, get description(){return uiText(description);}, icon, category, projectType, get badge(){return uiText(badge);}, get features(){return features.map(value=>uiText(value));},
  suggestedColors: colors ?? ['#b85c34', '#506dff', '#2f9f84'],
});

export const FORMAT_DEFINITIONS: readonly FormatDefinition[] = [
  fmt('NOVEL', 'Libro o novela', 'Capítulos, escenas, personajes y una trama con continuidad.', 'book-open', 'NARRATIVE', 'BOOK', 'Narrativa extensa', ['Capítulos', 'Escenas', 'Personajes'], ['#7257B8', '#445F82', '#8A5E62']),
  fmt('NOVELETTE', 'Novela corta', 'Una historia más breve, con capítulos y personajes definidos.', 'book-text', 'NARRATIVE', 'BOOK', 'Narrativa media', ['Capítulos', 'Personajes', 'Trama'], ['#5D7A9A', '#556F6F', '#8A6E5E']),
  fmt('SHORT_STORY', 'Cuento', 'Un relato autónomo. Texto continuo con escenas opcionales.', 'file-text', 'NARRATIVE', 'BOOK', 'Relato breve', ['Texto continuo', 'Escenas', 'Personajes'], ['#6B8C7A', '#5A7B8C', '#8C7A6B']),
  fmt('STORY_COLLECTION', 'Colección de cuentos', 'Varios cuentos organizados como una antología.', 'layers', 'NARRATIVE', 'BOOK', 'Antología', ['Cuentos', 'Secciones', 'Notas'], ['#7A6B8C', '#5A8C7B', '#8C6B5A']),
  fmt('FANFICTION', 'Fanfiction', 'Historias basadas en mundos y personajes existentes.', 'book-marked', 'NARRATIVE', 'BOOK', 'Narrativa derivada', ['Capítulos', 'Personajes', 'Fandom'], ['#8C5A6B', '#6B7A8C', '#5A8C6B']),
  fmt('WEBNOVEL', 'Webnovel o novela por entregas', 'Publicación seriada con episodios y frecuencia.', 'radio', 'NARRATIVE', 'BOOK', 'Publicación seriada', ['Volúmenes', 'Episodios', 'Personajes'], ['#5A6B8C', '#8C6B5A', '#6B8C5A']),
  fmt('WEBTOON', 'Webtoon', 'Narrativa vertical con episodios, paneles y ritmo de desplazamiento.', 'panels-top-left', 'SCRIPT_VISUAL', 'COMIC', 'Vertical', ['Episodios', 'Paneles', 'Ritmo'], ['#594A84', '#875776', '#4E7A77']),
  fmt('MANGA', 'Manga', 'Narrativa ilustrada con viñetas, páginas y capítulos.', 'albums-outline', 'SCRIPT_VISUAL', 'MANGA', 'Narrativa ilustrada', ['Volúmenes', 'Capítulos', 'Páginas'], ['#545B72', '#8C4F62', '#3D6D71']),
  fmt('COMIC', 'Cómic', 'Historieta secuencial con números y planificación visual.', 'panels-outline', 'SCRIPT_VISUAL', 'COMIC', 'Historieta secuencial', ['Arcos', 'Páginas', 'Viñetas'], ['#4F6685', '#9A5B45', '#657546']),
  fmt('SCRIPT', 'Guion audiovisual', 'Actos, secuencias, escenas y diálogos para cine o TV.', 'film-outline', 'SCRIPT_VISUAL', 'SCRIPT', 'Guion audiovisual', ['Actos', 'Secuencias', 'Escenas'], ['#4D6675', '#75608F', '#8C624C']),
  fmt('STAGE_PLAY', 'Obra de teatro', 'Actos, escenas y personajes pensados para las tablas.', 'clapperboard', 'SCRIPT_VISUAL', 'SCRIPT', 'Teatro', ['Actos', 'Escenas', 'Personajes'], ['#6B5A8C', '#8C5A6B', '#5A7A8C']),
  fmt('PODCAST', 'Podcast narrativo o audioficción', 'Temporadas, episodios y producción de audio.', 'mic', 'SCRIPT_VISUAL', 'CUSTOM', 'Audioficción', ['Temporadas', 'Episodios', 'Audio'], ['#5A7A8C', '#6B8C5A', '#8C6B5A']),
  fmt('POEM', 'Poema', 'Una pieza lírica individual con notas y métrica.', 'feather', 'POETRY_LYRICS', 'CUSTOM', 'Poesía', ['Documento', 'Notas', 'Métrica'], ['#8C7A6B', '#6B8C7A', '#7A6B8C']),
  fmt('POETRY_COLLECTION', 'Poemario', 'Una colección de poemas organizada en secciones.', 'book-marked', 'POETRY_LYRICS', 'CUSTOM', 'Colección poética', ['Secciones', 'Poemas', 'Notas'], ['#7A6B8C', '#8C6B7A', '#6B8C7A']),
  fmt('SONG_LYRICS', 'Letras de canciones', 'Composición lírica con estructura de canción.', 'mic', 'POETRY_LYRICS', 'CUSTOM', 'Composición musical', ['Letras', 'Notas', 'Estructura'], ['#8C5A6B', '#5A7A8C', '#6B8C5A']),
  fmt('CHILDRENS_BOOK', 'Libro infantil ilustrado', 'Páginas ilustradas con texto y escenas.', 'book-open', 'SCRIPT_VISUAL', 'BOOK', 'Infantil ilustrado', ['Páginas', 'Escenas', 'Ilustraciones'], ['#5A8C7A', '#7A8C5A', '#8C6B5A']),
  fmt('INTERACTIVE_FICTION', 'Ficción interactiva', 'Narrativa ramificada con elecciones y rutas.', 'blocks', 'INTERACTIVE', 'CUSTOM', 'Narrativa interactiva', ['Escenas', 'Ramas', 'Personajes'], ['#5A6B8C', '#8C5A6B', '#6B8C5A']),
  fmt('NON_FICTION', 'Libro de no ficción', 'Investigación, capítulos, referencias y fuentes.', 'book-text', 'NON_FICTION', 'BOOK', 'No ficción', ['Capítulos', 'Investigación', 'Referencias'], ['#5A6B6B', '#6B5A6B', '#6B6B5A']),
  fmt('MEMOIR', 'Memorias o autobiografía', 'Etapas de vida, eventos, personas y cronología.', 'book-marked', 'NON_FICTION', 'BOOK', 'Autobiografía', ['#6B5A7A', '#5A7A6B', '#7A6B5A']),
  fmt('ESSAYS', 'Ensayos y artículos', 'Textos argumentativos organizados en capítulos.', 'scroll-text', 'NON_FICTION', 'BOOK', 'Ensayo', ['Capítulos', 'Ideas', 'Referencias'], ['#5A6B7A', '#7A5A6B', '#6B7A5A']),
  fmt('OC_COLLECTION', 'Personajes originales', 'Perfiles de personajes, relaciones y referencias visuales.', 'people-outline', 'FREE_CREATION', 'OC_COLLECTION', 'Diseño de personajes', ['Personajes', 'Relaciones', 'Habilidades'], ['#76579A', '#A05C6A', '#3F7772']),
  fmt('WORLDBUILDING', 'Mundo ficticio', 'Lugares, culturas, especies y cronologías de un mundo propio.', 'globe-outline', 'FREE_CREATION', 'WORLDBUILDING', 'Construcción de mundos', ['Lugares', 'Culturas', 'Cronología'], ['#3E756F', '#526C92', '#80654A']),
  fmt('CUSTOM_EMPTY', 'Proyecto personalizado', 'Un espacio flexible, sin estructura impuesta.', 'create-outline', 'FREE_CREATION', 'CUSTOM', 'Configuración libre', ['Módulos libres', 'Ideas', 'Flexible'], ['#6E6384', '#4F7375', '#7D6759']),
];

export const FORMAT_BY_KEY: Readonly<Record<FormatKey, FormatDefinition>> =
  Object.fromEntries(FORMAT_DEFINITIONS.map(f => [f.key, f])) as unknown as Readonly<Record<FormatKey, FormatDefinition>>;

export function formatForProjectType(type: ProjectType): FormatDefinition | undefined {
  return FORMAT_DEFINITIONS.find(f => f.projectType === type && f.key !== 'CUSTOM_EMPTY');
}

const mod = (key: string, name: string, icon = 'document-text-outline'): ModuleDefinition => ({ key, name, icon });
export const EMPTY_MODULES = [mod('SUMMARY', 'Resumen'), mod('IDEAS', 'Ideas', 'bulb-outline')];
export const TEMPLATE_MODULES: Record<ProjectType, readonly ModuleDefinition[]> = {
  BOOK: [mod('SUMMARY','Resumen'),mod('CHAPTERS','Capítulos'),mod('SCENES','Escenas'),mod('CHARACTERS','Personajes'),mod('LOCATIONS','Lugares'),mod('IDEAS','Ideas','bulb-outline')],
  MANGA: [mod('SUMMARY','Resumen'),mod('ARCS','Arcos'),mod('CHAPTERS','Capítulos'),mod('PAGES','Páginas'),mod('PANELS','Paneles'),mod('CHARACTERS','Personajes'),mod('LOCATIONS','Lugares'),mod('GALLERY','Galería'),mod('IDEAS','Ideas','bulb-outline')],
  COMIC: [mod('SUMMARY','Resumen'),mod('ARCS','Arcos'),mod('CHAPTERS','Capítulos'),mod('PAGES','Páginas'),mod('PANELS','Paneles'),mod('CHARACTERS','Personajes'),mod('LOCATIONS','Lugares'),mod('REFERENCES','Referencias'),mod('IDEAS','Ideas','bulb-outline')],
  SCRIPT: [mod('SUMMARY','Resumen'),mod('ACTS','Actos'),mod('SEQUENCES','Secuencias'),mod('SCENES','Escenas'),mod('CHARACTERS','Personajes'),mod('LOCATIONS','Locaciones'),mod('DIALOGUES','Diálogos'),mod('IDEAS','Ideas','bulb-outline')],
  OC_COLLECTION: [mod('SUMMARY','Resumen'),mod('CHARACTERS','Personajes'),mod('RELATIONSHIPS','Relaciones'),mod('ABILITIES','Habilidades'),mod('GALLERY','Galería'),mod('IDEAS','Ideas','bulb-outline')],
  WORLDBUILDING: [mod('SUMMARY','Resumen'),mod('CHARACTERS','Personajes'),mod('LOCATIONS','Lugares'),mod('ORGANIZATIONS','Organizaciones'),mod('CULTURES','Culturas'),mod('SPECIES','Especies'),mod('POWERS','Poderes'),mod('TIMELINE','Cronología'),mod('IDEAS','Ideas','bulb-outline')],
  CUSTOM: [mod('SUMMARY','Resumen'),mod('NOTES','Notas'),mod('IDEAS','Ideas','bulb-outline')],
};

export function modulesFor(draft: ProjectDraft): readonly ModuleDefinition[] {
  if (draft.templateMode === 'EMPTY_PROJECT' || !draft.projectType) return EMPTY_MODULES;
  if (draft.formatKey) {
    const fmt = FORMAT_BY_KEY[draft.formatKey];
    if (fmt && fmt.key === 'NOVEL') {
      return [mod('SUMMARY','Resumen'),mod('CHAPTERS','Capítulos'),mod('SCENES','Escenas'),mod('CHARACTERS','Personajes'),mod('LOCATIONS','Lugares'),mod('PLOT','Trama','git-branch'),mod('IDEAS','Ideas','bulb-outline'),mod('NOTES','Notas','notebook-pen')];
    }
    if (fmt && fmt.key === 'FANFICTION') {
      return [mod('SUMMARY','Resumen'),mod('CHAPTERS','Capítulos'),mod('CHARACTERS','Personajes'),mod('LOCATIONS','Lugares'),mod('PLOT','Trama','git-branch'),mod('TIMELINE','Cronología','clock'),mod('IDEAS','Ideas','bulb-outline'),mod('NOTES','Notas','notebook-pen')];
    }
    if (fmt && fmt.key === 'SHORT_STORY') {
      return [mod('SUMMARY','Resumen'),mod('SCENES','Escenas'),mod('CHARACTERS','Personajes'),mod('LOCATIONS','Lugares'),mod('IDEAS','Ideas','bulb-outline')];
    }
    if (fmt && fmt.key === 'STORY_COLLECTION') {
      return [mod('SUMMARY','Resumen'),mod('CHAPTERS','Cuentos'),mod('CHARACTERS','Personajes'),mod('LOCATIONS','Lugares'),mod('IDEAS','Ideas','bulb-outline')];
    }
    if (fmt && fmt.key === 'WEBNOVEL') {
      return [mod('SUMMARY','Resumen'),mod('CHAPTERS','Episodios'),mod('SCENES','Escenas'),mod('CHARACTERS','Personajes'),mod('LOCATIONS','Lugares'),mod('PLOT','Trama','git-branch'),mod('IDEAS','Ideas','bulb-outline')];
    }
    if (fmt && (fmt.key === 'POEM' || fmt.key === 'SONG_LYRICS')) {
      return [mod('SUMMARY','Resumen'),mod('NOTES','Notas','notebook-pen'),mod('IDEAS','Ideas','bulb-outline')];
    }
    if (fmt && fmt.key === 'POETRY_COLLECTION') {
      return [mod('SUMMARY','Resumen'),mod('CHAPTERS','Secciones'),mod('NOTES','Notas','notebook-pen'),mod('IDEAS','Ideas','bulb-outline')];
    }
    if (fmt && fmt.key === 'STAGE_PLAY') {
      return [mod('SUMMARY','Resumen'),mod('SCENES','Escenas'),mod('CHARACTERS','Personajes'),mod('LOCATIONS','Locaciones'),mod('NOTES','Notas','notebook-pen')];
    }
    if (fmt && fmt.key === 'PODCAST') {
      return [mod('SUMMARY','Resumen'),mod('CHAPTERS','Episodios'),mod('SCENES','Escenas'),mod('CHARACTERS','Personajes'),mod('NOTES','Notas','notebook-pen'),mod('GALLERY','Galería','image')];
    }
    if (fmt && fmt.key === 'CHILDRENS_BOOK') {
      return [mod('SUMMARY','Resumen'),mod('SCENES','Escenas'),mod('CHARACTERS','Personajes'),mod('LOCATIONS','Lugares'),mod('GALLERY','Galería','image'),mod('NOTES','Notas','notebook-pen')];
    }
    if (fmt && fmt.key === 'INTERACTIVE_FICTION') {
      return [mod('SUMMARY','Resumen'),mod('SCENES','Escenas'),mod('CHARACTERS','Personajes'),mod('LOCATIONS','Lugares'),mod('NOTES','Notas','notebook-pen'),mod('IDEAS','Ideas','bulb-outline')];
    }
    if (fmt && (fmt.key === 'NON_FICTION' || fmt.key === 'ESSAYS')) {
      return [mod('SUMMARY','Resumen'),mod('CHAPTERS','Capítulos'),mod('NOTES','Notas','notebook-pen'),mod('IDEAS','Ideas','bulb-outline')];
    }
    if (fmt && fmt.key === 'MEMOIR') {
      return [mod('SUMMARY','Resumen'),mod('CHAPTERS','Capítulos'),mod('CHARACTERS','Personajes'),mod('LOCATIONS','Lugares'),mod('TIMELINE','Cronología','clock'),mod('NOTES','Notas','notebook-pen')];
    }
  }
  return TEMPLATE_MODULES[draft.projectType];
}
export function typeTitle(type: ProjectType): string { return PROJECT_TYPES.find(item => item.id === type)?.title ?? type; }
export function formatTitle(key: FormatKey): string { return FORMAT_BY_KEY[key]?.name ?? key; }
export function formatCategoryName(cat: FormatCategory): string { return FORMAT_CATEGORIES.find(c => c.key === cat)?.name ?? cat; }
