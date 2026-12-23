export type CardBackgroundRarity = 'COMMON' | 'RARE' | 'EPIC' | 'LEGENDARY' | 'MYTHIC';

export interface CardBackgroundAsset {
  readonly id: string;
  readonly name: string;
  readonly rarity: CardBackgroundRarity;
  readonly src: string;
  readonly aliases: readonly string[];
  readonly event?: string;
}

const ROOT = '/assets/scriptoria/card-backgrounds';

export const CARD_BACKGROUND_ASSETS: readonly CardBackgroundAsset[] = [
  background('pixel-nocturno', 'Pixel art nocturno', 'RARE', '01-pixel-nocturno.webp', ['nocturno', 'ferrovia_bg']),
  background('pixel-fantasy', 'Pixel art fantasy', 'EPIC', '02-pixel-fantasy.webp', ['pixel_fantasy']),
  background('comic-neo-noir', 'Comic neo-noir', 'EPIC', '03-comic-neo-noir.webp', ['crimson', 'noir_bg', 'volcan_bg', 'brasa_bg']),
  background('comic-sci-fi', 'Comic sci-fi', 'LEGENDARY', '04-comic-sci-fi.webp', ['neon', 'cyberpunk', 'vhs_bg', 'cyber_scriptorium']),
  background('kawaii-pastel', 'Kawaii pastel', 'COMMON', '05-kawaii-pastel.webp', ['invierno_bg']),
  background('kawaii-magico', 'Kawaii magico', 'RARE', '06-kawaii-magico.webp', ['jardin_bg']),
  background('cosmico-mistico', 'Cosmico mistico', 'MYTHIC', '07-cosmico-mistico.webp', ['void', 'vacio_cosmico', 'oraculo_bg']),
  background('cosmico-etereo', 'Cosmico etereo', 'EPIC', '08-cosmico-etereo.webp', ['nebula', 'osario_bg']),
  background('biblioteca-encantada', 'Biblioteca encantada', 'LEGENDARY', '09-biblioteca-encantada.webp', ['library', 'biblioteca_eterna', 'gotico_bg']),
  background('dark-academia', 'Dark academia fantastica', 'RARE', '10-dark-academia.webp', ['parchment', 'medieval_bg', 'desierto_bg', 'taberna_bg']),
  background('bosque-de-tinta', 'Bosque de tinta', 'LEGENDARY', '11-bosque-de-tinta.webp', ['forest', 'bosque_arcano']),
  background('mar-de-suenos', 'Mar de suenos', 'RARE', '12-mar-de-suenos.webp', ['abisal_bg', 'marea_de_tinta']),
  background('cristales-aurora', 'Cristales y aurora', 'EPIC', '13-cristales-aurora.webp', ['celestial', 'santuario_celestial', 'toxico_bg']),
  background('abstracto-elegante', 'Abstracto elegante', 'LEGENDARY', '14-abstracto-elegante.webp', ['abstracto_elegante']),
  background('epico-legendario', 'Epico legendario', 'MYTHIC', '15-epico-legendario.webp', ['estelar_bg']),
  eventBackground('halloween-moonlit-archive', 'Archivo lunar de Halloween', 'EPIC', 'moonlit-archive.webp', ['halloween', 'moonlit_archive']),
  eventBackground('halloween-violet-pumpkin-garden', 'Jardin violeta de calabazas', 'RARE', 'violet-pumpkin-garden.webp', ['pumpkin_garden']),
  eventBackground('halloween-eclipse-manuscript', 'Manuscrito del eclipse', 'LEGENDARY', 'eclipse-manuscript.webp', ['eclipse_manuscript']),
  eventBackground('halloween-neon-haunted-alley', 'Callejon neon encantado', 'MYTHIC', 'neon-haunted-alley.webp', ['haunted_alley', 'neon_halloween']),
];

const BY_ID = new Map(CARD_BACKGROUND_ASSETS.map(asset => [asset.id, asset]));
const BY_ALIAS = new Map<string, CardBackgroundAsset>(
  CARD_BACKGROUND_ASSETS.flatMap(asset => [asset.id, ...asset.aliases].map(alias => [normalize(alias), asset] as const)),
);

export function cardBackgroundAssetById(id: string | null | undefined): CardBackgroundAsset | null {
  return id ? BY_ID.get(id) ?? null : null;
}

export function cardBackgroundAssetForReward(
  token: string | null | undefined,
  key = '',
  name = '',
): CardBackgroundAsset | null {
  const candidates = [token, key, name].filter((value): value is string => Boolean(value?.trim()));
  for (const candidate of candidates) {
    const exact = BY_ALIAS.get(normalize(candidate));
    if (exact) return exact;
    const partial = CARD_BACKGROUND_ASSETS.find(asset =>
      [asset.id, ...asset.aliases].some(alias => normalize(candidate).includes(normalize(alias))),
    );
    if (partial) return partial;
  }
  return null;
}

function background(
  id: string,
  name: string,
  rarity: CardBackgroundRarity,
  fileName: string,
  aliases: readonly string[],
): CardBackgroundAsset {
  return { id, name, rarity, src: `${ROOT}/${fileName}`, aliases };
}

function eventBackground(
  id: string,
  name: string,
  rarity: CardBackgroundRarity,
  fileName: string,
  aliases: readonly string[],
): CardBackgroundAsset {
  return { id, name, rarity, src: `/assets/scriptoria/halloween/card-backgrounds/${fileName}`, aliases, event: 'HALLOWEEN' };
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}
