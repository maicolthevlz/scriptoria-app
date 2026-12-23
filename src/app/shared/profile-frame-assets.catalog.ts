export type ProfileFrameRarity = 'COMMON' | 'RARE' | 'EPIC' | 'LEGENDARY' | 'MYTHIC' | 'EXCLUSIVE';

export interface ProfileFrameAsset {
  readonly id: string;
  readonly name: string;
  readonly rarity: ProfileFrameRarity;
  readonly src: string;
  readonly aliases: readonly string[];
  readonly event?: string;
}

const ROOT = '/assets/scriptoria/profile-frames';

export const PROFILE_FRAME_ASSETS: readonly ProfileFrameAsset[] = [
  frame('aro-de-tinta', 'Aro de Tinta', 'COMMON', 'common', ['ink', 'frame_ink']),
  frame('bronce-del-escritor', 'Bronce del Escritor', 'COMMON', 'common', ['bronze', 'bronce', 'cobre', 'frame_cobre']),
  frame('papel-envejecido', 'Papel Envejecido', 'COMMON', 'common', ['paper', 'aged_paper', 'silver', 'marfil_frame', 'hueso', 'frame_hueso']),
  frame('pluma-lunar', 'Pluma Lunar', 'RARE', 'rare', ['moon_quill', 'laurel', 'frame_laurel']),
  frame('constelacion-de-archivo', 'Constelacion de Archivo', 'RARE', 'rare', ['constellation', 'frame_constellation', 'zafiro', 'frame_zafiro', 'estelar']),
  frame('vides-de-medianoche', 'Vides de Medianoche', 'RARE', 'rare', ['midnight_vines', 'lacre', 'frame_lacre', 'wheel_frame_lacquer']),
  frame('aurora-vellum', 'Aurora Vellum', 'EPIC', 'epic', ['aurora', 'esmeralda', 'frame_esmeralda', 'vidriera_frame', 'frame_vidriera_frame']),
  frame('codigo-del-eclipse', 'Codigo del Eclipse', 'EPIC', 'epic', ['eclipse_codex', 'eclipse', 'neon_cian', 'frame_neon_cian']),
  frame('metropolis-nocturna', 'Metropolis Nocturna', 'EPIC', 'epic', ['metropolis_nocturne', 'neon_rosa', 'frame_neon_rosa']),
  frame('cronica-celeste', 'Cronica Celeste', 'EPIC', 'epic', ['celestial_chronicle']),
  frame('archivo-viviente', 'Archivo Viviente', 'LEGENDARY', 'legendary', ['living_archive', 'archive', 'legendary_frame', 'ultimo_escritor']),
  frame('corona-del-manuscrito', 'Corona del Manuscrito', 'LEGENDARY', 'legendary', ['manuscript_crown', 'gold']),
  frame('orbita-de-la-musa', 'Orbita de la Musa', 'LEGENDARY', 'legendary', ['muse_orbit', 'estelar_frame', 'frame_estelar']),
  frame('forja-de-estrellas', 'Forja de Estrellas', 'LEGENDARY', 'legendary', ['star_forge', 'brasa_frame', 'frame_brasa_frame']),
  frame('trono-de-tinta', 'Trono de Tinta', 'MYTHIC', 'mythic', ['ink_throne', 'onyx', 'frame_onyx', 'obsidiana', 'frame_obsidiana']),
  frame('grimorio-astral', 'Grimorio Astral', 'MYTHIC', 'mythic', ['astral_grimoire', 'amatista', 'frame_amatista', 'rubi', 'frame_rubi']),
  frame('portal-del-autor', 'Portal del Autor', 'MYTHIC', 'mythic', ['author_portal']),
  frame('santuario-del-relato', 'Santuario del Relato', 'MYTHIC', 'mythic', ['story_sanctuary']),
  frame('fundador', 'Fundador', 'EXCLUSIVE', 'exclusive', ['founder', 'fundador']),
  frame('beta-pioneer', 'Beta Pioneer', 'EXCLUSIVE', 'exclusive', ['beta_pioneer', 'beta']),
  frame('primer-capitulo', 'Primer Capitulo', 'EXCLUSIVE', 'exclusive', ['first_chapter']),
  frame('maestro-de-vineta', 'Maestro de Vineta', 'EXCLUSIVE', 'exclusive', ['panel_master']),
  frame('leyenda-scriptoria', 'Leyenda Scriptoria', 'EXCLUSIVE', 'exclusive', ['scriptoria_legend', 'legendary']),
  frame('desarrollador', 'Desarrollador', 'EXCLUSIVE', 'exclusive', ['developer']),
  eventFrame('halloween-cobweb-ink', 'Telarana de tinta', 'RARE', 'cobweb-ink.webp', ['halloween_frame', 'cobweb_frame']),
  eventFrame('halloween-moon-vine', 'Enredadera lunar', 'EPIC', 'moon-vine.webp', ['moon_vine_frame']),
  eventFrame('halloween-pumpkin-filigree', 'Filigrana de calabaza', 'LEGENDARY', 'pumpkin-filigree.webp', ['pumpkin_frame']),
  eventFrame('halloween-eclipse-halo', 'Halo del eclipse', 'MYTHIC', 'eclipse-halo.webp', ['eclipse_frame']),
];

const BY_ALIAS = new Map<string, ProfileFrameAsset>(
  PROFILE_FRAME_ASSETS.flatMap(asset => [asset.id, ...asset.aliases].map(alias => [normalize(alias), asset] as const)),
);

export function profileFrameAssetForReward(
  token: string | null | undefined,
  key = '',
  name = '',
): ProfileFrameAsset | null {
  const candidates = [token, key, name].filter((value): value is string => Boolean(value?.trim()));
  for (const candidate of candidates) {
    const exact = BY_ALIAS.get(normalize(candidate));
    if (exact) return exact;
    const partial = PROFILE_FRAME_ASSETS.find(asset =>
      [asset.id, ...asset.aliases].some(alias => normalize(candidate).includes(normalize(alias))),
    );
    if (partial) return partial;
  }
  return null;
}

function frame(
  id: string,
  name: string,
  rarity: ProfileFrameRarity,
  folder: string,
  aliases: readonly string[],
): ProfileFrameAsset {
  return { id, name, rarity, src: `${ROOT}/${folder}/${id}.webp`, aliases };
}

function eventFrame(
  id: string,
  name: string,
  rarity: ProfileFrameRarity,
  fileName: string,
  aliases: readonly string[],
): ProfileFrameAsset {
  return { id, name, rarity, src: `/assets/scriptoria/halloween/frames/${fileName}`, aliases, event: 'HALLOWEEN' };
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}
