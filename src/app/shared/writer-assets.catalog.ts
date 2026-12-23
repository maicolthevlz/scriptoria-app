export type WriterAssetRarity = 'COMMON' | 'UNCOMMON' | 'RARE' | 'EPIC' | 'LEGENDARY' | 'MYTHIC';

export interface WriterAssetDefinition {
  readonly key: string;
  readonly label: string;
  readonly rarity: WriterAssetRarity;
  readonly src: string;
  readonly alt: string;
}

const ROOT = '/assets/scriptoria/writers';

/** Illustrated fallback for writer titles added before their dedicated art exists. */
export const WRITER_FALLBACK_ASSET = `${ROOT}/writer-emblem.png`;

const definitions: readonly [string, string, WriterAssetRarity][] = [
  ['the_creator', 'The Creator', 'LEGENDARY'],
  ['the_last_writer', 'The Last Writer', 'EPIC'],
  ['world_builder', 'World Builder', 'EPIC'],
  ['legendary_mangaka', 'Legendary Mangaka', 'LEGENDARY'],
  ['king_of_fantasy', 'King of Fantasy', 'MYTHIC'],
  ['master_of_horror', 'Master of Horror', 'RARE'],
  ['god_of_stories', 'God of Stories', 'MYTHIC'],
  ['novice_writer', 'Novice Writer', 'COMMON'],
  ['character_master', 'Character Master', 'RARE'],
  ['lore_keeper', 'Lore Keeper', 'UNCOMMON'],
  ['streak_warrior', 'Streak Warrior', 'UNCOMMON'],
  ['project_completer', 'Project Completer', 'UNCOMMON'],
  ['writer_legendary', 'Writer Legendary', 'MYTHIC'],
  ['writer_focus_void', 'Writer: Vacío de Enfoque', 'COMMON'],
  ['writer_typewriter_lavender', 'Writer: Máquina Lavanda', 'UNCOMMON'],
  ['writer_first_draft_ember', 'Writer: Primer Borrador Ámbar', 'COMMON'],
  ['writer_minimal_void', 'Writer: Mínimo', 'COMMON'],
  ['writer_ocean_drift', 'Writer: Deriva Oceánica', 'UNCOMMON'],
  ['writer_ember_glow', 'Writer: Brasa', 'UNCOMMON'],
  ['writer_pergamino_ancho', 'Writer: Pergamino Ancho', 'RARE'],
  ['writer_columna_estrecha', 'Writer: Columna Estrecha', 'COMMON'],
  ['writer_noche_cerrada', 'Writer: Noche Cerrada', 'RARE'],
  ['writer_papel_crudo', 'Writer: Papel Crudo', 'UNCOMMON'],
  ['writer_tinta_azul', 'Writer: Tinta Azul', 'COMMON'],
  ['writer_bosque_bajo', 'Writer: Bosque Bajo', 'UNCOMMON'],
  ['writer_sala_de_lectura', 'Writer: Sala de Lectura', 'RARE'],
  ['writer_vidriera', 'Writer: Vidriera', 'RARE'],
  ['writer_hoja_tecnica', 'Writer: Hoja Técnica', 'UNCOMMON'],
  ['writer_manuscrito', 'Writer: Manuscrito', 'RARE'],
  ['writer_neblina', 'Writer: Neblina', 'COMMON'],
  ['writer_brasa_baja', 'Writer: Brasa Baja', 'UNCOMMON'],
  ['writer_marfil', 'Writer: Marfil', 'COMMON'],
  ['writer_cinta_roja', 'Writer: Cinta Roja', 'RARE'],
  ['writer_observatorio', 'Writer: Observatorio', 'EPIC'],
  ['writer_taller', 'Writer: Taller', 'UNCOMMON'],
  ['writer_ink_scholar', 'Writer: Erudito de la Tinta', 'UNCOMMON'],
  ['writer_quill_guardian', 'Writer: Guardián de la Pluma', 'RARE'],
  ['writer_moonlit_author', 'Writer: Autor de la Luna', 'EPIC'],
  ['writer_story_architect', 'Writer: Arquitecto de Historias', 'EPIC'],
  ['writer_silver_narrator', 'Writer: Narrador de Plata', 'RARE'],
  ['writer_garden_of_words', 'Writer: Jardín de Palabras', 'UNCOMMON'],
  ['writer_constellation', 'Writer: Cartógrafo de Estrellas', 'LEGENDARY'],
  ['writer_crimson_revision', 'Writer: Revisor Carmesí', 'RARE'],
  ['writer_mint_chronicler', 'Writer: Cronista de Menta', 'UNCOMMON'],
  ['writer_ember_tale', 'Writer: Relato de Ascua', 'EPIC'],
  ['writer_lavender_dreamer', 'Writer: Soñador Lavanda', 'UNCOMMON'],
  ['writer_compass_of_lore', 'Writer: Brújula del Lore', 'LEGENDARY'],
];

export const WRITER_ASSETS: readonly WriterAssetDefinition[] = definitions.map(([key, label, rarity]) => ({
  key,
  label,
  rarity,
  src: `${ROOT}/${key}.png`,
  alt: `Emblema de Writer: ${label}`,
}));

const BY_KEY = new Map(WRITER_ASSETS.map(asset => [asset.key, asset]));

export function writerAssetForKey(key: string | null | undefined): WriterAssetDefinition | null {
  return key ? BY_KEY.get(key) ?? null : null;
}
