export type AchievementAssetCategory =
  | 'WRITING'
  | 'CHARACTERS'
  | 'WORLDBUILDING'
  | 'CONSISTENCY'
  | 'PRODUCTIVITY'
  | 'PROJECTS'
  | 'SECRET'
  | 'SPECIAL';

export interface AchievementAssetDefinition {
  readonly key: string;
  readonly category: AchievementAssetCategory;
  readonly label: string;
  readonly src: string;
  readonly alt: string;
}

const ROOT = '/assets/scriptoria/achievements';

/** Illustrated fallback for achievement keys added before their dedicated art exists. */
export const ACHIEVEMENT_FALLBACK_ASSET = `${ROOT}/achievement-insignia.png`;

const definitions: readonly [string, AchievementAssetCategory, string][] = [
  ['words_100', 'WRITING', 'Primeras palabras'],
  ['words_1000', 'WRITING', 'Aprendiz de escritor'],
  ['words_10000', 'WRITING', 'Novelista en progreso'],
  ['words_50000', 'WRITING', 'Escritor dedicado'],
  ['words_100000', 'WRITING', 'Autor consagrado'],
  ['words_500000', 'WRITING', 'Maestro de la pluma'],
  ['words_1000000', 'WRITING', 'Leyenda literaria'],
  ['character_1', 'CHARACTERS', 'Creador de personajes'],
  ['character_10', 'CHARACTERS', 'Guionista de reparto'],
  ['character_50', 'CHARACTERS', 'Poblador de mundos'],
  ['character_100', 'CHARACTERS', 'Creador de universos'],
  ['location_1', 'WORLDBUILDING', 'Cartógrafo'],
  ['location_10', 'WORLDBUILDING', 'Explorador'],
  ['location_50', 'WORLDBUILDING', 'Geógrafo'],
  ['worldbuilding_1', 'WORLDBUILDING', 'Arquitecto de mundos'],
  ['lore_50', 'WORLDBUILDING', 'Bibliotecario del lore'],
  ['streak_3', 'CONSISTENCY', 'Tres días seguidos'],
  ['streak_7', 'CONSISTENCY', 'Semana completa'],
  ['streak_30', 'CONSISTENCY', 'Mes dedicado'],
  ['streak_100', 'CONSISTENCY', 'Centuria narrativa'],
  ['streak_365', 'CONSISTENCY', 'Año completo'],
  ['chapters_1', 'PRODUCTIVITY', 'Primer capítulo'],
  ['chapters_10', 'PRODUCTIVITY', 'Estructurando la historia'],
  ['chapters_50', 'PRODUCTIVITY', 'Novela estructurada'],
  ['scenes_1', 'PRODUCTIVITY', 'Escenógrafo'],
  ['scenes_20', 'PRODUCTIVITY', 'Director de escena'],
  ['ideas_10', 'PRODUCTIVITY', 'Generador de ideas'],
  ['project_1', 'PROJECTS', 'Primer proyecto'],
  ['project_5', 'PROJECTS', 'Multi-proyecto'],
  ['project_complete_1', 'PROJECTS', 'Proyecto completado'],
  ['project_complete_3', 'PROJECTS', 'Trilogía'],
  ['secret_midnight', 'SECRET', 'Escritor nocturno'],
  ['secret_dawn', 'SECRET', 'Madrugador'],
  ['secret_1000_day', 'SECRET', 'Palabras rápidas'],
  ['secret_all_types', 'SECRET', 'Versátil'],
  ['special_story_master', 'SPECIAL', 'Story Master'],
  ['special_god_of_stories', 'SPECIAL', 'Dios de las historias'],
  ['session_1', 'WRITING', 'Primera sesión'],
  ['session_10', 'CONSISTENCY', 'Ritual de escritura'],
  ['session_50', 'CONSISTENCY', 'Disciplina narrativa'],
  ['session_goals_10', 'PRODUCTIVITY', 'Objetivo cumplido'],
  ['active_minutes_600', 'CONSISTENCY', 'Diez horas de enfoque'],
  ['chapter_finished_1', 'PRODUCTIVITY', 'Final de capítulo'],
  ['chapter_finished_10', 'PRODUCTIVITY', 'Diez finales'],
  ['revision_resolved_1', 'PRODUCTIVITY', 'Primera revisión'],
  ['revision_resolved_10', 'PRODUCTIVITY', 'Pulidor de historias'],
  ['badge_first_words', 'WRITING', 'Primera chispa'],
  ['badge_wordsmith', 'WRITING', 'Forjador de palabras'],
  ['badge_thousand_pages', 'WRITING', 'Mil páginas'],
  ['badge_character_spark', 'CHARACTERS', 'Chispa de personaje'],
  ['badge_world_cartographer', 'WORLDBUILDING', 'Cartógrafo de mundos'],
  ['badge_streak_flame', 'CONSISTENCY', 'Llama constante'],
  ['badge_chapter_complete', 'PRODUCTIVITY', 'Capítulo concluido'],
  ['badge_focus_hour', 'CONSISTENCY', 'Hora de enfoque'],
  ['badge_revision_master', 'PRODUCTIVITY', 'Maestro de la revisión'],
  ['badge_story_master', 'SPECIAL', 'Maestro de historias'],
  ['badge_founder_constellation', 'SPECIAL', 'Constelación Fundador'],
  ['badge_legendary_writer', 'SPECIAL', 'Insignia Writer Legendary'],
];

export const ACHIEVEMENT_ASSETS: readonly AchievementAssetDefinition[] = definitions.map(
  ([key, category, label]) => ({
    key,
    category,
    label,
    src: `${ROOT}/${key}.png`,
    alt: `Emblema de logro: ${label}`,
  }),
);

const BY_KEY = new Map(ACHIEVEMENT_ASSETS.map(asset => [asset.key, asset]));

export function achievementAssetForKey(key: string | null | undefined): AchievementAssetDefinition | null {
  return key ? BY_KEY.get(key) ?? null : null;
}
