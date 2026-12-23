/** PNG artwork for the actual BADGE reward definitions, keyed by reward key. */
export interface BadgeAssetDefinition {
  readonly key: string;
  readonly label: string;
  readonly motif: string;
  readonly src: string;
  readonly alt: string;
}

const ROOT = '/assets/scriptoria/badges';

const definitions: readonly [string, string, string][] = [
  ['badge_first_chapter', 'Capítulo Cerrado', 'open-book-check'],
  ['badge_revisionist', 'Revisionista', 'quill-check'],
  ['badge_century', 'Centuria de Tinta', 'ink-crown'],
  ['badge_first_words', 'Primeras Palabras', 'first-lines'],
  ['badge_night_owl', 'Ave Nocturna', 'owl-moon'],
  ['badge_world_builder', 'Constructor de Mundos', 'globe-architect'],
  ['badge_streak_keeper', 'Guardián de la Racha', 'steady-flame'],
  ['badge_chapter_closer', 'Cerrador de Capítulos', 'closed-book'],
  ['badge_reviser', 'Revisor', 'edit-quill'],
  ['badge_cartographer', 'Cartógrafo', 'compass-map'],
  ['badge_archivist', 'Archivista', 'archive-key'],
  ['badge_dialogue_smith', 'Forjador de Diálogo', 'dialogue-quotes'],
  ['badge_metric_poet', 'Poeta Métrico', 'meter-stars'],
  ['badge_panel_master', 'Maestro de Viñeta', 'panel-grid'],
  ['badge_continuity_hawk', 'Ojo de Continuidad', 'watchful-eye'],
  ['badge_marathoner', 'Maratonista', 'long-ribbon'],
  ['badge_early_riser', 'Madrugador', 'sunrise-page'],
  ['badge_finisher', 'Rematador', 'finish-crown'],
  ['badge_beta_host', 'Anfitrión', 'open-library'],
  ['badge_namer', 'Nomenclador', 'name-scroll'],
  ['badge_gardener', 'Jardinero', 'story-branch'],
  ['badge_cartomancer', 'Cartomante', 'timeline-orbit'],
  ['badge_ink_stained', 'Manos Manchadas', 'ink-drop'],
  ['badge_lighthouse', 'Faro', 'guiding-lighthouse'],
  ['badge_keeper_of_canon', 'Custodio', 'canon-shield'],
  ['badge_first_reader', 'Primer Lector', 'reading-lamp'],
  ['badge_cartel', 'Rotulista', 'lettering-brush'],
];

export const BADGE_ASSETS: readonly BadgeAssetDefinition[] = definitions.map(([key, label, motif]) => ({
  key,
  label,
  motif,
  src: `${ROOT}/${key}.png`,
  alt: `Insignia: ${label}`,
}));

const BY_KEY = new Map(BADGE_ASSETS.map(asset => [asset.key, asset] as const));

export function badgeAssetForKey(key: string | null | undefined): BadgeAssetDefinition | null {
  return key ? BY_KEY.get(key) ?? null : null;
}
