/**
 * Stable profile vocabulary for the adaptive writing engine. Profiles are
 * deliberately separate from the older project_type: the latter remains a
 * broad library/category concept while this tells Writer how to work.
 */
export type WritingProfile =
  | 'NOVEL'
  | 'FANFICTION'
  | 'COMIC_MANGA'
  | 'WEBTOON'
  | 'SCREENPLAY'
  | 'NONFICTION'
  | 'POETRY'
  | 'LYRICS';

export type WritingWorkspaceKind =
  | 'PROSE'
  | 'FANFIC'
  | 'PANEL_SCRIPT'
  | 'VERTICAL_SEQUENCE'
  | 'SCREENPLAY'
  | 'RESEARCH_DRAFT'
  | 'VERSE'
  | 'SONG';

export type WritingCapability =
  | 'AUTOSAVE' | 'OFFLINE_SYNC' | 'VERSION_HISTORY' | 'SEARCH' | 'NOTES'
  | 'ATTACHMENTS' | 'REFERENCES' | 'GOALS' | 'REVIEW' | 'WRITING_INTELLIGENCE'
  | 'FOCUS_MODE' | 'SESSION_STATS' | 'SHORTCUTS' | 'CHAPTERS' | 'SCENES'
  | 'CHARACTERS' | 'WORLD' | 'PLOT' | 'TIMELINE' | 'CANON' | 'RELATIONSHIPS'
  | 'PAGES' | 'PANELS' | 'STORYBOARD' | 'VERTICAL_SEQUENCE' | 'BEATS'
  | 'SCREENPLAY_BLOCKS' | 'RESEARCH' | 'SOURCES' | 'CITATIONS' | 'CLAIMS'
  | 'METRE' | 'RHYME' | 'STANZAS' | 'SECTIONS' | 'SYLLABLE_COUNT';

export interface WritingWorkspaceConfig {
  readonly profile: WritingProfile;
  readonly workspace: WritingWorkspaceKind;
  readonly label: string;
  readonly primaryUnit: string;
  readonly navigation: readonly string[];
  readonly context: readonly string[];
  readonly capabilities: readonly WritingCapability[];
  readonly intelligenceFocus: readonly string[];
}

const COMMON: readonly WritingCapability[] = [
  'AUTOSAVE', 'OFFLINE_SYNC', 'VERSION_HISTORY', 'SEARCH', 'NOTES',
  'ATTACHMENTS', 'REFERENCES', 'GOALS', 'REVIEW', 'WRITING_INTELLIGENCE',
  'FOCUS_MODE', 'SESSION_STATS', 'SHORTCUTS',
];

export const WRITING_WORKSPACES: Readonly<Record<WritingProfile, WritingWorkspaceConfig>> = {
  NOVEL: { profile: 'NOVEL', workspace: 'PROSE', label: 'Espacio de novela', primaryUnit: 'Capítulo / escena', navigation: ['Capítulos', 'Escenas'], context: ['POV', 'Personajes', 'Lugar', 'Trama', 'Timeline'], capabilities: [...COMMON, 'CHAPTERS', 'SCENES', 'CHARACTERS', 'WORLD', 'PLOT', 'TIMELINE'], intelligenceFocus: ['Repetición', 'Legibilidad', 'Diálogo', 'Continuidad'] },
  FANFICTION: { profile: 'FANFICTION', workspace: 'FANFIC', label: 'Espacio de fanfiction', primaryUnit: 'Capítulo / escena', navigation: ['Capítulos', 'Escenas', 'Canon'], context: ['Canon', 'Tu historia', 'Relaciones', 'AU', 'Tags'], capabilities: [...COMMON, 'CHAPTERS', 'SCENES', 'CHARACTERS', 'CANON', 'RELATIONSHIPS'], intelligenceFocus: ['Reglas registradas', 'Relaciones', 'Notas AU'] },
  COMIC_MANGA: { profile: 'COMIC_MANGA', workspace: 'PANEL_SCRIPT', label: 'Guion de páginas y viñetas', primaryUnit: 'Página / viñeta', navigation: ['Capítulos', 'Páginas', 'Viñetas'], context: ['Personajes', 'Lugar', 'Referencias', 'Notas de arte'], capabilities: [...COMMON, 'PAGES', 'PANELS', 'STORYBOARD', 'CHARACTERS', 'WORLD'], intelligenceFocus: ['Densidad de diálogo', 'Descripción visual', 'SFX'] },
  WEBTOON: { profile: 'WEBTOON', workspace: 'VERTICAL_SEQUENCE', label: 'Secuencia vertical', primaryUnit: 'Episodio / panel', navigation: ['Episodios', 'Secuencias', 'Paneles'], context: ['Ritmo', 'Espaciado', 'Cliffhanger', 'Referencias'], capabilities: [...COMMON, 'PANELS', 'VERTICAL_SEQUENCE', 'STORYBOARD'], intelligenceFocus: ['Ritmo vertical', 'Bloques largos', 'Densidad de diálogo'] },
  SCREENPLAY: { profile: 'SCREENPLAY', workspace: 'SCREENPLAY', label: 'Guion estructurado', primaryUnit: 'Escena / beat', navigation: ['Escenas', 'Beats'], context: ['Personajes', 'Lugares', 'Notas', 'Referencias'], capabilities: [...COMMON, 'SCENES', 'BEATS', 'SCREENPLAY_BLOCKS', 'CHARACTERS', 'WORLD'], intelligenceFocus: ['Formato', 'Estructura de escena', 'Diálogo'] },
  NONFICTION: { profile: 'NONFICTION', workspace: 'RESEARCH_DRAFT', label: 'Escritura con investigación', primaryUnit: 'Sección / afirmación', navigation: ['Esquema', 'Secciones', 'Fuentes'], context: ['Fuentes', 'Citas', 'Afirmaciones', 'Notas'], capabilities: [...COMMON, 'CHAPTERS', 'RESEARCH', 'SOURCES', 'CITATIONS', 'CLAIMS'], intelligenceFocus: ['Afirmaciones sin fuente', 'Marcadores de verificación', 'Legibilidad'] },

  // Poesía y letras se separan del resto porque no se miden igual. Un poema no
  // tiene palabras ni minutos de lectura: tiene versos, metro y rima, y esas
  // tres se calculan. Hasta ahora los dos caían en NOVEL y recibían el espacio
  // de novela entero, contador de palabras incluido.
  POETRY: { profile: 'POETRY', workspace: 'VERSE', label: 'Espacio de poesía', primaryUnit: 'Poema / verso', navigation: ['Poemas', 'Secciones'], context: ['Metro', 'Rima', 'Estrofa', 'Imágenes'], capabilities: [...COMMON, 'METRE', 'RHYME', 'STANZAS'], intelligenceFocus: ['Medida del verso', 'Esquema de rima', 'Versos fuera de metro'] },
  LYRICS: { profile: 'LYRICS', workspace: 'SONG', label: 'Espacio de letras', primaryUnit: 'Canción / verso', navigation: ['Canciones', 'Secciones'], context: ['Estructura', 'Métrica', 'Rima', 'Estribillo'], capabilities: [...COMMON, 'METRE', 'RHYME', 'SECTIONS', 'SYLLABLE_COUNT'], intelligenceFocus: ['Sílabas por línea', 'Esquema de rima', 'Estructura de la canción'] },
};

export function resolveWritingProfile(input: { projectType: string; formatKey?: string | null; storedProfile?: unknown }): WritingProfile {
  if (typeof input.storedProfile === 'string' && input.storedProfile in WRITING_WORKSPACES) return input.storedProfile as WritingProfile;
  if (input.formatKey === 'FANFICTION') return 'FANFICTION';
  if (input.formatKey === 'NON_FICTION' || input.formatKey === 'MEMOIR' || input.formatKey === 'ESSAYS') return 'NONFICTION';
  if (input.formatKey === 'WEBTOON') return 'WEBTOON';
  if (input.formatKey === 'POEM' || input.formatKey === 'POETRY_COLLECTION') return 'POETRY';
  if (input.formatKey === 'SONG_LYRICS') return 'LYRICS';
  if (input.projectType === 'MANGA' || input.projectType === 'COMIC') return 'COMIC_MANGA';
  if (input.projectType === 'SCRIPT') return 'SCREENPLAY';
  return 'NOVEL';
}

export function workspaceFor(profile: WritingProfile): WritingWorkspaceConfig {
  return WRITING_WORKSPACES[profile];
}
