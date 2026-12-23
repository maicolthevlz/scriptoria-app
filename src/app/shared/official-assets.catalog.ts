import {uiText} from './i18n/ui-locale';
import type { RewardDefinition } from '../domains/gamification/gamification.models';

export const OFFICIAL_ITEM_ASSET_KEYS = [
  'ink-coin',
  'ink-drop',
  'ink-bottle',
  'quill',
  'scroll',
  'book',
  'page',
  'bookmark',
  'rewarded-ad-ticket',
  'roulette-token',
  'founder-badge',
  'writer-legendary-badge',
  'achievement-medal',
  'xp-star',
  'theme-capsule',
  'background-capsule',
  'frame-token',
  'mascot-egg',
  'mystery-chest',
  'temporary-premium-key',
] as const;

export type OfficialItemAssetKey = (typeof OFFICIAL_ITEM_ASSET_KEYS)[number];
export type OfficialAssetMotion = 'float' | 'pulse' | 'shine' | 'tilt' | 'spin-slow' | 'none';

export interface OfficialItemAsset {
  readonly key: OfficialItemAssetKey;
  readonly label: string;
  readonly alt: string;
  readonly src: string;
  readonly srcset: string;
  readonly width: number;
  readonly height: number;
  readonly motion: OfficialAssetMotion;
  readonly contexts: readonly string[];
}

const definitions: Readonly<Record<OfficialItemAssetKey, Omit<OfficialItemAsset, 'key' | 'src' | 'srcset' | 'width' | 'height'>>> = {
  'ink-coin': { get label(){return uiText("Moneda Tinta");}, alt: 'Moneda Tinta de Scriptoria', motion: 'shine', contexts: ['economía', 'recompensas'] },
  'ink-drop': { get label(){return uiText("Gota de Tinta");}, alt: 'Gota de Tinta', motion: 'float', contexts: ['saldo', 'mascotas'] },
  'ink-bottle': { get label(){return uiText("Frasco de Tinta");}, alt: 'Frasco de Tinta', motion: 'tilt', contexts: ['economía', 'tienda'] },
  quill: { get label(){return uiText("Pluma");}, alt: 'Pluma de escritura', motion: 'tilt', contexts: ['escritura', 'accesorios'] },
  scroll: { get label(){return uiText("Pergamino");}, alt: 'Pergamino literario', motion: 'float', contexts: ['misiones', 'logros'] },
  book: { get label(){return uiText("Libro");}, alt: 'Libro abierto', motion: 'float', contexts: ['biblioteca', 'historias'] },
  page: { get label(){return uiText("Página");}, alt: 'Página escrita', motion: 'float', contexts: ['capítulos', 'progreso'] },
  bookmark: { get label(){return uiText("Marcador");}, alt: 'Marcador de lectura', motion: 'tilt', contexts: ['biblioteca', 'accesorios'] },
  'rewarded-ad-ticket': { get label(){return uiText("Ticket recompensado");}, alt: 'Ticket de anuncio recompensado', motion: 'shine', contexts: ['anuncios', 'recompensas'] },
  'roulette-token': { get label(){return uiText("Token de ruleta");}, alt: 'Token de la ruleta', motion: 'spin-slow', contexts: ['ruleta'] },
  'founder-badge': { get label(){return uiText("Insignia Fundador");}, alt: 'Insignia exclusiva Fundador', motion: 'shine', contexts: ['perfil', 'colección'] },
  'writer-legendary-badge': { get label(){return uiText("Writer Legendary");}, alt: 'Insignia Writer Legendary', motion: 'pulse', contexts: ['perfil', 'progreso'] },
  'achievement-medal': { get label(){return uiText("Medalla de logro");}, alt: 'Medalla de logro', motion: 'shine', contexts: ['logros'] },
  'xp-star': { get label(){return uiText("Estrella XP");}, alt: 'Estrella de experiencia', motion: 'pulse', contexts: ['progreso', 'nivel'] },
  'theme-capsule': { get label(){return uiText("Cápsula de tema");}, alt: 'Cápsula de tema', motion: 'float', contexts: ['temas', 'recompensas'] },
  'background-capsule': { get label(){return uiText("Cápsula de fondo");}, alt: 'Cápsula de fondo', motion: 'float', contexts: ['fondos', 'recompensas'] },
  'frame-token': { get label(){return uiText("Token de marco");}, alt: 'Token de marco de perfil', motion: 'shine', contexts: ['marcos', 'perfil'] },
  'mascot-egg': { get label(){return uiText("Huevo de mascota");}, alt: 'Huevo de mascota', motion: 'tilt', contexts: ['mascotas', 'onboarding'] },
  'mystery-chest': { get label(){return uiText("Cofre misterioso");}, alt: 'Cofre de recompensa misteriosa', motion: 'pulse', contexts: ['recompensas', 'eventos'] },
  'temporary-premium-key': { get label(){return uiText("Llave Premium temporal");}, alt: 'Llave de acceso Premium temporal', motion: 'shine', contexts: ['premium', 'ruleta'] },
};

export const OFFICIAL_ITEM_ASSETS: Readonly<Record<OfficialItemAssetKey, OfficialItemAsset>> =
  Object.fromEntries(OFFICIAL_ITEM_ASSET_KEYS.map((key) => {
    const base = `/assets/scriptoria/official/items`;
    return [key, {
      key,
      ...definitions[key],
      src: `${base}/96/${key}.webp`,
      srcset: `${base}/96/${key}.webp 96w, ${base}/192/${key}.webp 192w`,
      width: 192,
      height: 192,
    } satisfies OfficialItemAsset];
  })) as unknown as Readonly<Record<OfficialItemAssetKey, OfficialItemAsset>>;

/** Selects the actual collectible type; origin is rendered separately in the vault. */
export function officialAssetForReward(reward: RewardDefinition): OfficialItemAssetKey {
  if (reward.origin === 'FOUNDER' || reward.unlockRule === 'FOUNDER') return 'founder-badge';
  if (reward.unlockRule === 'LEGENDARY' || /legendary/i.test(`${reward.key} ${reward.name}`)) {
    return 'writer-legendary-badge';
  }
  switch (reward.kind) {
    case 'THEME': return 'theme-capsule';
    case 'PROFILE_BACKGROUND': return 'background-capsule';
    case 'PROFILE_FRAME': return 'frame-token';
    case 'BADGE': return 'achievement-medal';
    case 'ICON': return 'xp-star';
    case 'WRITER_STYLE': return 'quill';
    case 'FONT': return 'page';
    case 'FEATURE': return 'book';
    case 'MASCOT_ACCESSORY':
      return /folio|bookmark|revision|archive|lens/i.test(`${reward.key} ${reward.name}`) ? 'bookmark' : 'quill';
  }
}
