import {localizedNumberFormat} from '../../shared/i18n/ui-locale';
import {uiText} from '../../shared/i18n/ui-locale';
import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { SessionService, logSupabaseError } from '../../core/services';
import { GamificationRepository, TestCatalogUnlockResult } from '../../data/repositories/gamification.repository';
import { ProjectThemeRepository } from '../../data/repositories/project-theme.repository';
import { GlobalSettingsService } from '../settings/global-settings.service';
import {
  msUntilNextRotation,
  pickRandomTheme,
  randomThemeActive,
  remainingLabel,
  remainingMs,
} from './random-theme';
import {
  AmbientEffect,
  EMPTY_EQUIPPED_REWARDS,
  RewardDefinition,
  RewardKind,
  RewardLibrary,
} from './gamification.models';
import { rewardDefinitionIsAvailable, rewardIsActive } from './reward-state';
import { isHalloweenEventActive, readHalloweenQaOverride, writeHalloweenQaOverride } from '../../shared/events/halloween-event';
import { RewardedWheelResult } from './daily-wheel';
import { EntitlementsService } from '../monetization/entitlements.service';
import { LocalEcosystemTestService } from '../../core/local-ecosystem-test.service';
import { environment } from '../../../environments/environment';
import { profileFrameAssetForReward } from '../../shared/profile-frame-assets.catalog';
import { PROFILE_AVATAR_ASSETS, profileAvatarAssetForReward, canonicalAvatarRewards } from '../../shared/profile-avatar-assets.catalog';
import { fontCosmeticForToken, loadFontCosmetic } from './font-cosmetics.catalog';
import { OfflineProfileCache } from './offline-profile-cache';
import {
  premiumThemeAssetFor,
  type PremiumThemeAssetBundle,
} from '../../shared/premium-theme-assets.catalog';

type RewardSlot = Exclude<keyof RewardLibrary['equipped'], 'userId' | 'updatedAt'>;
type LoadoutRewardKind = Exclude<RewardKind, 'MASCOT_ACCESSORY' | 'FEATURE'>;

const SLOT_BY_KIND: Readonly<Record<LoadoutRewardKind, RewardSlot>> = {
  THEME: 'themeId',
  WRITER_STYLE: 'writerStyleId',
  PROFILE_FRAME: 'profileFrameId',
  PROFILE_BACKGROUND: 'profileBackgroundId',
  BADGE: 'badgeId',
  ICON: 'iconId',
  FONT: 'fontId',
};

/**
 * Reward palettes live in `src/theme/tokens.scss` under
 * `html[data-reward-theme='…']`. They were a 16-entry table here, applied as
 * inline custom properties that outranked every themed rule.
 */
/** Read by the pre-paint script in index.html. Keep both spellings in sync. */
export const REWARD_THEME_STORAGE_KEY = 'scriptoria.reward-theme.v1';
const PROFILE_AVATAR_STORAGE_PREFIX = 'scriptoria.profile-avatar.v1';

const REWARD_INLINE_PROPERTIES: readonly string[] = [
  '--scr-writer-surface',
  '--scr-writer-glow',
  '--scr-font-ui',
  '--scr-font-editorial',
  '--scr-heading-font',
  '--scr-font-heading',
  '--scr-interface-font',
  '--scr-reading-width',
  '--scr-editor-line-height',
  '--scr-profile-frame',
  '--scr-profile-frame-glow',
  '--scr-profile-frame-image',
  '--scr-profile-background',
  '--scr-profile-background-image',
  '--scr-profile-background-surface',
  '--scr-profile-background-mobile-surface',
  '--scr-profile-background-overlay',
  '--scr-profile-background-mobile-overlay',
  '--scr-background-chrome-alpha',
  '--scr-profile-particle-density',
  '--scr-profile-particle-speed',
  '--scr-profile-particle-opacity',
  '--scr-profile-particle-scale',
  '--scr-profile-particle-blend-mode',
  '--scr-profile-avatar-image',
  '--scr-theme-wallpaper',
  '--scr-theme-wallpaper-mobile',
  '--scr-theme-wallpaper-overlay',
];

const FRAME_TOKENS: Readonly<Record<string, readonly [string, string]>> = {
  ink: ['#7c5cff', 'rgba(124, 92, 255, .28)'],
  constellation: ['#ad8cff', 'rgba(173, 140, 255, .48)'],
  gold: ['#f2c263', 'rgba(242, 194, 99, .42)'],
  silver: ['#c0c0c0', 'rgba(192, 192, 192, .30)'],
  onyx: ['#3a3a3a', 'rgba(58, 58, 58, .40)'],
  aurora: ['#6fcf97', 'rgba(111, 207, 151, .35)'],
  cobre: ['#b87333', 'rgba(184, 115, 51, .36)'],
  hierro: ['#6e7278', 'rgba(110, 114, 120, .32)'],
  esmeralda: ['#2fa46e', 'rgba(47, 164, 110, .40)'],
  rubi: ['#c0392b', 'rgba(192, 57, 43, .42)'],
  zafiro: ['#2f6fc0', 'rgba(47, 111, 192, .40)'],
  amatista: ['#8e5fc0', 'rgba(142, 95, 192, .44)'],
  marfil_frame: ['#e8dfc8', 'rgba(232, 223, 200, .26)'],
  obsidiana: ['#1a1a1e', 'rgba(26, 26, 30, .50)'],
  neon_rosa: ['#ff2e88', 'rgba(255, 46, 136, .52)'],
  neon_cian: ['#1ee1ec', 'rgba(30, 225, 236, .52)'],
  toxico_frame: ['#9ef01a', 'rgba(158, 240, 26, .55)'],
  laurel: ['#8a9a5b', 'rgba(138, 154, 91, .30)'],
  lacre: ['#8c2f39', 'rgba(140, 47, 57, .38)'],
  bronce: ['#a67c3d', 'rgba(166, 124, 61, .34)'],
  hueso: ['#c4bda8', 'rgba(196, 189, 168, .28)'],
  vidriera_frame: ['#a04fd0', 'rgba(160, 79, 208, .46)'],
  brasa_frame: ['#e2542a', 'rgba(226, 84, 42, .44)'],
  estelar: ['#c9d6ff', 'rgba(201, 214, 255, .50)'],
};

export type AmbientKind =
  | 'motes' | 'dust' | 'rain' | 'snow' | 'embers' | 'fireflies'
  | 'stars' | 'petals' | 'ash' | 'bubbles' | 'sand' | 'grid';

/** Visual language interpreted by the lightweight ambient renderer. */
export type BackgroundParticlePreset =
  | 'light-rain'
  | 'light-orbs-rain'
  | 'light-streak-rain'
  | 'night-rain'
  | 'shooting-stars'
  | 'ink-dust'
  | 'ash-fall'
  | 'living-leaves'
  | 'stardust'
  | 'paper-fibers'
  | 'fireflies'
  | 'floating-lights'
  | 'neon-rain'
  | 'neon-traces'
  | 'library-dust'
  | 'ambient';

/** A background reward is a live scene layered over the selected theme. */
export type BackgroundScenePreset =
  | 'light-rain'
  | 'light-orbs-rain'
  | 'light-streak-rain'
  | 'night-rain'
  | 'shooting-stars'
  | 'nebula'
  | 'archive'
  | 'sanctuary'
  | 'neon-city'
  | 'parchment'
  | 'ambient';

/**
 * Ambient scenes that have a real reward row and can therefore be equipped.
 *
 * The catalogue used to collapse the historic backgrounds into six previews.
 * Their render profiles never disappeared, but users could no longer select
 * them. Keep reward tokens distinct and only alias equivalent spellings.
 */
export const CANONICAL_AMBIENT_BACKGROUND_TOKENS = [
  'nebula',
  'library',
  'forest',
  'neon',
  'parchment',
  'noir_bg',
  'estelar_bg',
  'crimson',
  'void',
  'celestial',
  'jardin_bg',
  'osario_bg',
  'brasa_bg',
  'taberna_bg',
  'medieval_bg',
  'gotico_bg',
  'abisal_bg',
  'volcan_bg',
  'invierno_bg',
  'desierto_bg',
  'toxico_bg',
  'vhs_bg',
  'ferrovia_bg',
  'oraculo_bg',
] as const;

export type CanonicalAmbientBackgroundToken = (typeof CANONICAL_AMBIENT_BACKGROUND_TOKENS)[number];

const AMBIENT_BACKGROUND_ALIASES: Readonly<Record<string, CanonicalAmbientBackgroundToken>> = {
  nebula: 'nebula',
  library: 'library',
  forest: 'forest',
  neon: 'neon',
  parchment: 'parchment',
  noir_bg: 'noir_bg',
  'light-rain': 'noir_bg',
  lluvia_luces: 'noir_bg',
  estelar_bg: 'estelar_bg',
  crimson: 'crimson',
  void: 'void',
  celestial: 'celestial',
  jardin_bg: 'jardin_bg',
  osario_bg: 'osario_bg',
  brasa_bg: 'brasa_bg',
  taberna_bg: 'taberna_bg',
  medieval_bg: 'medieval_bg',
  gotico_bg: 'gotico_bg',
  abisal_bg: 'abisal_bg',
  volcan_bg: 'volcan_bg',
  invierno_bg: 'invierno_bg',
  desierto_bg: 'desierto_bg',
  toxico_bg: 'toxico_bg',
  vhs_bg: 'vhs_bg',
  ferrovia_bg: 'ferrovia_bg',
  oraculo_bg: 'oraculo_bg',
};

/**
 * Keeps stored cosmetic IDs valid while preserving every genuinely distinct
 * scene in the visible catalogue.
 */
export function canonicalAmbientBackgroundToken(
  token: string | null | undefined,
): CanonicalAmbientBackgroundToken | null {
  return token ? AMBIENT_BACKGROUND_ALIASES[token] ?? null : null;
}

export function isCanonicalAmbientBackgroundToken(token: string | null | undefined): boolean {
  return canonicalAmbientBackgroundToken(token) !== null;
}

const CANONICAL_BACKGROUND_REWARD_KEYS: Readonly<Record<CanonicalAmbientBackgroundToken, readonly string[]>> = {
  nebula: ['background_nebula', 'bg_nebula'],
  library: ['bg_library'],
  forest: ['background_forest', 'bg_forest'],
  neon: ['background_neon', 'bg_neon'],
  parchment: ['background_parchment', 'bg_parchment'],
  noir_bg: ['bg_noir_bg', 'wheel_background_noir_12h'],
  estelar_bg: ['bg_estelar_bg'],
  crimson: ['bg_crimson'],
  void: ['bg_void'],
  celestial: ['bg_celestial'],
  jardin_bg: ['bg_jardin_bg'],
  osario_bg: ['bg_osario_bg'],
  brasa_bg: ['bg_brasa_bg'],
  taberna_bg: ['bg_taberna_bg'],
  medieval_bg: ['bg_medieval_bg'],
  gotico_bg: ['bg_gotico_bg'],
  abisal_bg: ['bg_abisal_bg'],
  volcan_bg: ['bg_volcan_bg'],
  invierno_bg: ['bg_invierno_bg'],
  desierto_bg: ['bg_desierto_bg'],
  toxico_bg: ['bg_toxico_bg'],
  vhs_bg: ['bg_vhs_bg'],
  ferrovia_bg: ['bg_ferrovia_bg'],
  oraculo_bg: ['legendary_background', 'bg_oraculo_bg'],
};

const CANONICAL_BACKGROUND_LABELS: Readonly<Record<CanonicalAmbientBackgroundToken, string>> = {
  get nebula(){return uiText("Nebulosa");},
  get library(){return uiText("Archivo Antiguo");},
  get forest(){return uiText("Santuario Verde");},
  get neon(){return uiText("Ciudad de Neón");},
  get parchment(){return uiText("Pergamino");},
  get noir_bg(){return uiText("Lluvia de luz · Trazos");},
  get estelar_bg(){return uiText("Estrellas fugaces");},
  get crimson(){return uiText("Polvo de tinta");},
  get void(){return uiText("Eclipse vacío");},
  get celestial(){return uiText("Lluvia de luz · Orbes");},
  get jardin_bg(){return uiText("Archivo viviente");},
  get osario_bg(){return uiText("Lluvia de ceniza");},
  get brasa_bg(){return uiText("Rescoldo");},
  get taberna_bg(){return uiText("Fuego bajo");},
  get medieval_bg(){return uiText("Claustro");},
  get gotico_bg(){return uiText("Nave gótica");},
  get abisal_bg(){return uiText("Océano abisal");},
  get volcan_bg(){return uiText("Corteza volcánica");},
  get invierno_bg(){return uiText("Nieve silenciosa");},
  get desierto_bg(){return uiText("Desierto alto");},
  get toxico_bg(){return uiText("Laboratorio residual");},
  get vhs_bg(){return uiText("Señal analógica");},
  get ferrovia_bg(){return uiText("Vagón nocturno");},
  get oraculo_bg(){return uiText("Cámara del Oráculo");},
};

export function canonicalAmbientBackgroundLabel(token: CanonicalAmbientBackgroundToken): string {
  return CANONICAL_BACKGROUND_LABELS[token];
}

/** One user-facing reward per live scene, while historic rows remain equipable. */
export function canonicalAmbientBackgroundRewards(
  rewards: readonly RewardDefinition[],
  preferredRewardId: string | null = null,
): readonly RewardDefinition[] {
  const winners = new Map<CanonicalAmbientBackgroundToken, RewardDefinition>();
  for (const reward of rewards) {
    const token = typeof reward.config['token'] === 'string' ? reward.config['token'] : '';
    const canonicalToken = canonicalAmbientBackgroundToken(token);
    if (!canonicalToken) continue;
    const existing = winners.get(canonicalToken);
    if (
      !existing
      || reward.id === preferredRewardId
      || (existing.id !== preferredRewardId
        && backgroundRewardPriority(reward, canonicalToken) < backgroundRewardPriority(existing, canonicalToken))
    ) {
      winners.set(canonicalToken, reward);
    }
  }
  return CANONICAL_AMBIENT_BACKGROUND_TOKENS.flatMap(token => {
    const reward = winners.get(token);
    return reward ? [reward] : [];
  });
}

function backgroundRewardPriority(
  reward: RewardDefinition,
  canonicalToken: CanonicalAmbientBackgroundToken,
): number {
  const rank = CANONICAL_BACKGROUND_REWARD_KEYS[canonicalToken].indexOf(reward.key);
  return rank === -1 ? Number.MAX_SAFE_INTEGER : rank;
}

export type BackgroundTaxonomy = 'SUTIL' | 'AMBIENTAL' | 'EXPRESIVO';

export interface BackgroundVisualProfile {
  readonly scenePreset: BackgroundScenePreset;
  readonly particlePreset: BackgroundParticlePreset;
  readonly density: number;
  readonly speed: number;
  readonly opacity: number;
  readonly scale: number;
  readonly blendMode: string;
  readonly chromeAlpha: string;
  readonly reducedMotion: boolean;
}

export interface BackgroundCatalogEntry {
  readonly concept: string;
  readonly signature: string;
  readonly motion: string;
  readonly rarity: RewardDefinition['rarity'];
  readonly ambient: AmbientKind;
  /** Intensidad conceptual; no depende de la rareza ni autoriza peor contraste. */
  readonly taxonomy: BackgroundTaxonomy;
  readonly surface: string;
}

type BackgroundVisualOverride = Partial<BackgroundVisualProfile>;

/**
 * The overrides describe an ambient scene only. They never replace the active
 * theme's canvas, palette, typography, or component surfaces.
 */
export const BACKGROUND_VISUAL_OVERRIDES: Readonly<Record<string, BackgroundVisualOverride>> = {
  'light-rain': {
    scenePreset: 'light-streak-rain',
    particlePreset: 'light-streak-rain', density: .54, speed: .9, opacity: .82, scale: 1.04, blendMode: 'screen',
  },
  noir_bg: {
    scenePreset: 'light-streak-rain',
    particlePreset: 'light-streak-rain', density: .54, speed: .9, opacity: .82, scale: 1, blendMode: 'screen',
  },
  nebula: {
    scenePreset: 'nebula',
    particlePreset: 'stardust', density: .84, speed: .34, opacity: .98, scale: 1.08, blendMode: 'screen',
  },
  parchment: {
    scenePreset: 'parchment',
    particlePreset: 'paper-fibers', density: .68, speed: .32, opacity: .86, scale: .92, blendMode: 'multiply',
  },
  forest: {
    scenePreset: 'sanctuary',
    particlePreset: 'fireflies', density: .72, speed: .48, opacity: .96, scale: 1.06, blendMode: 'screen',
  },
  neon: {
    scenePreset: 'neon-city',
    particlePreset: 'neon-rain', density: .7, speed: .64, opacity: .98, scale: 1, blendMode: 'screen',
  },
  library: {
    scenePreset: 'archive',
    particlePreset: 'library-dust', density: .68, speed: .36, opacity: .9, scale: .96, blendMode: 'screen',
  },
  estelar_bg: {
    scenePreset: 'shooting-stars',
    particlePreset: 'shooting-stars', density: .58, speed: .34, opacity: .88, scale: 1.02, blendMode: 'screen',
  },
  crimson: {
    scenePreset: 'ambient',
    particlePreset: 'ink-dust', density: .48, speed: .3, opacity: .76, scale: .9, blendMode: 'normal',
  },
  celestial: {
    scenePreset: 'light-orbs-rain',
    particlePreset: 'light-orbs-rain', density: .48, speed: .72, opacity: .8, scale: 1.06, blendMode: 'screen',
  },
  osario_bg: {
    scenePreset: 'ambient',
    particlePreset: 'ash-fall', density: .36, speed: .36, opacity: .66, scale: .88, blendMode: 'normal',
  },
  jardin_bg: {
    scenePreset: 'ambient',
    particlePreset: 'living-leaves', density: .3, speed: .3, opacity: .62, scale: .9, blendMode: 'normal',
  },
  taberna_bg: {
    scenePreset: 'ambient',
    particlePreset: 'floating-lights', density: .62, speed: .5, opacity: .9, scale: 1.04, blendMode: 'screen',
  },
};

export function backgroundVisualProfile(entry: BackgroundCatalogEntry, token = ''): BackgroundVisualProfile {
  const densityByPreset: Readonly<Record<AmbientKind, number>> = {
    motes: .52,
    dust: .34,
    rain: .42,
    snow: .38,
    embers: .34,
    fireflies: .3,
    stars: .46,
    petals: .24,
    ash: .2,
    bubbles: .24,
    sand: .2,
    grid: .2,
  };
  const speedByPreset: Readonly<Record<AmbientKind, number>> = {
    motes: .72,
    dust: .48,
    rain: 1.2,
    snow: .78,
    embers: .9,
    fireflies: .58,
    stars: .38,
    petals: .5,
    ash: .38,
    bubbles: .44,
    sand: .36,
    grid: .64,
  };
  const base: BackgroundVisualProfile = {
    scenePreset: 'ambient',
    particlePreset: 'ambient',
    density: densityByPreset[entry.ambient],
    speed: speedByPreset[entry.ambient],
    opacity: entry.taxonomy === 'EXPRESIVO' ? .84 : .68,
    scale: entry.taxonomy === 'EXPRESIVO' ? 1.08 : 1,
    blendMode: entry.ambient === 'rain' || entry.ambient === 'grid' ? 'screen' : 'normal',
    chromeAlpha: entry.taxonomy === 'EXPRESIVO' ? '94%' : '96%',
    reducedMotion: false,
  };
  return { ...base, ...(BACKGROUND_VISUAL_OVERRIDES[token] ?? {}) };
}

/**
 * Un fondo no es un color ni una clase de partícula: es una escena completa.
 * Esta es la única fuente de verdad para su superficie, rareza, concepto y
 * movimiento. `AmbientLayerComponent` interpreta la firma sin atarla al tema.
 */
export const BACKGROUND_CATALOG: Readonly<Record<string, BackgroundCatalogEntry>> = {
  nebula: { concept: 'Niebla cósmica', signature: 'Nubes de gas en profundidad', motion: 'Deriva orbital', rarity: 'COMMON', ambient: 'motes', taxonomy: 'AMBIENTAL', surface: 'radial-gradient(circle at 8% 8%,rgba(124,92,255,.28),transparent 34%),linear-gradient(135deg,#110b24,#080810)' },
  'light-rain': { concept: 'Lluvia de luces', signature: 'Luces doradas y violetas cruzan la noche', motion: 'Caida lenta con deriva', rarity: 'RARE', ambient: 'rain', taxonomy: 'EXPRESIVO', surface: 'radial-gradient(ellipse at 8% 8%,rgba(178,121,255,.16),transparent 30%),radial-gradient(ellipse at 92% 86%,rgba(246,185,88,.12),transparent 28%),linear-gradient(145deg,#110f1b,#050509)' },
  parchment: { concept: 'Papel artesanal', signature: 'Fibras, pliegue y luz lateral', motion: 'Respiración de luz', rarity: 'COMMON', ambient: 'dust', taxonomy: 'SUTIL', surface: 'linear-gradient(105deg,rgba(120,82,35,.11),transparent 18% 82%,rgba(120,82,35,.08)),linear-gradient(135deg,#ead4a9,#f8efd9)' },
  forest: { concept: 'Bosque profundo', signature: 'Siluetas, claros y capas de niebla', motion: 'Parallax vegetal', rarity: 'UNCOMMON', ambient: 'fireflies', taxonomy: 'AMBIENTAL', surface: 'radial-gradient(circle at 88% 10%,rgba(113,163,82,.22),transparent 28%),linear-gradient(145deg,#132318,#07100a)' },
  neon: { concept: 'Ciudad de neón', signature: 'Horizonte, reflejos y perspectiva', motion: 'Pulso urbano', rarity: 'RARE', ambient: 'grid', taxonomy: 'EXPRESIVO', surface: 'radial-gradient(ellipse at 0 92%,rgba(255,45,191,.14),transparent 31%),radial-gradient(ellipse at 100% 8%,rgba(20,225,235,.15),transparent 32%),#06131a' },
  library: { concept: 'Biblioteca silenciosa', signature: 'Estantes, lámpara y mesa de roble', motion: 'Luz de lectura', rarity: 'RARE', ambient: 'dust', taxonomy: 'SUTIL', surface: 'radial-gradient(circle at 8% 24%,rgba(200,168,112,.18),transparent 30%),linear-gradient(135deg,#221c16,#0e0c0a)' },
  crimson: { concept: 'Tinta carmesí', signature: 'Veladuras líquidas sobre papel oscuro', motion: 'Onda de tinta', rarity: 'RARE', ambient: 'embers', taxonomy: 'AMBIENTAL', surface: 'radial-gradient(circle at 82% 6%,rgba(200,70,60,.18),transparent 30%),linear-gradient(145deg,#1e0c0e,#080406)' },
  void: { concept: 'Eclipse vacío', signature: 'Disco negro y corona gravitacional', motion: 'Órbita lenta', rarity: 'EPIC', ambient: 'stars', taxonomy: 'EXPRESIVO', surface: 'radial-gradient(circle at 94% 8%,#020104 0 5%,rgba(140,100,230,.18) 6%,transparent 18%),linear-gradient(135deg,#100c1c,#030206)' },
  celestial: { concept: 'Lluvia de luz', signature: 'Orbes luminosos descienden por los bordes', motion: 'Caída progresiva de orbes', rarity: 'EPIC', ambient: 'stars', taxonomy: 'AMBIENTAL', surface: 'radial-gradient(ellipse at 2% 0,rgba(118,174,225,.13),transparent 28%),radial-gradient(ellipse at 98% 100%,rgba(235,194,116,.14),transparent 30%),linear-gradient(145deg,#f8f4f0,#e8e0dc)' },
  toxico_bg: { concept: 'Laboratorio residual', signature: 'Vidrio, goteo y reflejo ácido', motion: 'Flujo viscoso', rarity: 'EPIC', ambient: 'bubbles', taxonomy: 'EXPRESIVO', surface: 'radial-gradient(circle at 8% 8%,rgba(158,240,26,.16),transparent 28%),linear-gradient(150deg,#0d1405,#050802)' },
  medieval_bg: { concept: 'Claustro medieval', signature: 'Arco de piedra y una sola vela', motion: 'Parpadeo de llama', rarity: 'RARE', ambient: 'embers', taxonomy: 'AMBIENTAL', surface: 'radial-gradient(circle at 92% 12%,rgba(166,124,61,.18),transparent 29%),linear-gradient(140deg,#1e1913,#0b0906)' },
  gotico_bg: { concept: 'Nave gótica', signature: 'Ojivas, altura y vitral distante', motion: 'Ascenso de sombra', rarity: 'EPIC', ambient: 'ash', taxonomy: 'EXPRESIVO', surface: 'radial-gradient(ellipse at 6% 0,rgba(138,79,176,.18),transparent 29%),radial-gradient(ellipse at 94% 0,rgba(82,58,118,.12),transparent 27%),linear-gradient(160deg,#130d18,#050308)' },
  abisal_bg: { concept: 'Océano abisal', signature: 'Caústicas, profundidad y bioluminiscencia', motion: 'Oleaje vertical', rarity: 'EPIC', ambient: 'bubbles', taxonomy: 'AMBIENTAL', surface: 'radial-gradient(circle at 8% 82%,rgba(46,196,201,.16),transparent 32%),linear-gradient(150deg,#041823,#010508)' },
  volcan_bg: { concept: 'Corteza volcánica', signature: 'Grieta viva bajo roca estratificada', motion: 'Latido térmico', rarity: 'EPIC', ambient: 'embers', taxonomy: 'EXPRESIVO', surface: 'radial-gradient(circle at 90% 100%,rgba(226,84,42,.19),transparent 31%),linear-gradient(145deg,#170a07,#050202)' },
  invierno_bg: { concept: 'Ventana de invierno', signature: 'Cristal empañado y horizonte de nieve', motion: 'Ventisca leve', rarity: 'UNCOMMON', ambient: 'snow', taxonomy: 'SUTIL', surface: 'radial-gradient(circle at 8% 16%,rgba(61,107,143,.12),transparent 32%),linear-gradient(150deg,#f2f6fa,#dde7ef)' },
  desierto_bg: { concept: 'Desierto alto', signature: 'Dunas superpuestas y espejismo', motion: 'Onda de calor', rarity: 'UNCOMMON', ambient: 'sand', taxonomy: 'SUTIL', surface: 'radial-gradient(circle at 92% 10%,rgba(168,90,50,.14),transparent 30%),linear-gradient(145deg,#f7f0e4,#e8d9c2)' },
  noir_bg: { concept: 'Lluvia de luz', signature: 'Trazos luminosos caen por los bordes', motion: 'Caída progresiva de trazos', rarity: 'RARE', ambient: 'rain', taxonomy: 'AMBIENTAL', surface: 'radial-gradient(ellipse at 98% 12%,rgba(216,162,74,.1),transparent 28%),linear-gradient(315deg,#0e0e10,#050506)' },
  vhs_bg: { concept: 'Señal analógica', signature: 'Aberración cromática periférica', motion: 'Deriva analógica', rarity: 'EPIC', ambient: 'grid', taxonomy: 'EXPRESIVO', surface: 'radial-gradient(ellipse at 0 24%,rgba(255,46,136,.12),transparent 28%),radial-gradient(ellipse at 100% 76%,rgba(46,230,200,.12),transparent 30%),#0d0716' },
  oraculo_bg: { concept: 'Cámara del oráculo', signature: 'Pan de oro y luz ritual asimétrica', motion: 'Respiración ritual', rarity: 'LEGENDARY', ambient: 'stars', taxonomy: 'EXPRESIVO', surface: 'radial-gradient(circle at 94% 8%,rgba(212,178,84,.16),transparent 24%),radial-gradient(circle at 4% 92%,rgba(112,88,177,.11),transparent 28%),linear-gradient(150deg,#100d24,#04030c)' },
  taberna_bg: { concept: 'Rincón de taberna', signature: 'Chimenea, madera y sombras próximas', motion: 'Fuego bajo', rarity: 'UNCOMMON', ambient: 'motes', taxonomy: 'AMBIENTAL', surface: 'radial-gradient(circle at 6% 94%,rgba(200,133,60,.18),transparent 30%),linear-gradient(140deg,#1b120a,#080503)' },
  jardin_bg: { concept: 'Invernadero', signature: 'Cristal, hojas y reflejos húmedos', motion: 'Sombra botánica', rarity: 'UNCOMMON', ambient: 'petals', taxonomy: 'SUTIL', surface: 'radial-gradient(circle at 92% 12%,rgba(74,124,63,.13),transparent 30%),linear-gradient(150deg,#f5f8f1,#e2ebdd)' },
  ferrovia_bg: { concept: 'Vagón nocturno', signature: 'Ventana, latón y paisaje desplazándose', motion: 'Viaje lateral', rarity: 'RARE', ambient: 'rain', taxonomy: 'AMBIENTAL', surface: 'radial-gradient(circle at 96% 42%,rgba(201,169,97,.14),transparent 28%),linear-gradient(140deg,#141b17,#060a08)' },
  osario_bg: { concept: 'Osario mineral', signature: 'Nichos, cal y relieve fósil', motion: 'Polvo descendente', rarity: 'RARE', ambient: 'ash', taxonomy: 'SUTIL', surface: 'radial-gradient(circle at 8% 24%,rgba(196,189,168,.11),transparent 30%),linear-gradient(150deg,#191713,#070605)' },
  estelar_bg: { concept: 'Firmamento total', signature: 'Cielo profundo con paralaje de constelaciones', motion: 'Deriva estelar multicapa', rarity: 'LEGENDARY', ambient: 'stars', taxonomy: 'AMBIENTAL', surface: 'radial-gradient(circle at 92% 6%,rgba(201,214,255,.16),transparent 27%),linear-gradient(160deg,#080b16,#020308)' },
  brasa_bg: { concept: 'Rescoldo', signature: 'Carbón, humo y calor remanente', motion: 'Ascenso térmico', rarity: 'RARE', ambient: 'embers', taxonomy: 'AMBIENTAL', surface: 'radial-gradient(circle at 8% 100%,rgba(230,110,40,.17),transparent 30%),linear-gradient(150deg,#150a05,#050202)' },
};

export const AMBIENT_BY_BACKGROUND: Readonly<Record<string, AmbientKind>> = Object.fromEntries(
  Object.entries(BACKGROUND_CATALOG).map(([token, entry]) => [token, entry.ambient]),
);


/**
 * Emblemas de perfil.
 *
 * Antes se escribía `data-profile-icon` en el <html> y no lo leía nadie: los
 * tres emblemas que existían no pintaban nada. Ahora cada uno aporta su color
 * y el perfil lo usa para el aro del avatar.
 */
const ICON_TOKENS: Readonly<Record<string, string>> = {
  quill: '#c9a961',
  inkpot: '#7c5cff',
  candle: '#e0a54a',
  compass_i: '#5f9ac4',
  key: '#c0a060',
  moon: '#8fa0e0',
  sun_i: '#e2b04a',
  leaf_i: '#5fd0a0',
  gem_i: '#8e5fc0',
  crown_i: '#d4af37',
  star_i: '#c9d6ff',
  orbit_i: '#8b6ff0',
  flame_i: '#e2542a',
  scroll_i: '#c4a06a',
  library_i: '#c8a870',
  cpu_i: '#3ef08a',
  target_i: '#dd6b6b',
  clock_i: '#9a9a9e',
  archive_i: '#c4bda8',
  layers_i: '#6fb6ff',
  shield_i: '#6fc98a',
  radio_i: '#ff2e88',
  gem_dark: '#2fa46e',
  seed_i: '#9ef01a',
};

interface ThemeCatalogEntry {
  name: string;
  description: string;
  icon: string;
  rarity: string;
  ambient: AmbientEffect;
  lightTheme: boolean;
  sortOrder: number;
  premium?: boolean;
  signature?: string;
  /** Typography signature used when the theme has no explicit FONT reward. */
  fontToken?: string;
  /** Declarative wallpaper/icon package. Missing packages stay on fallback UI. */
  premiumAssets?: PremiumThemeAssetBundle;
}

const THEME_CATALOG: Readonly<Record<string, ThemeCatalogEntry>> = {
  violet: { name: 'Violeta Arcano', get description(){return uiText("Un espacio púrpura profundo para la concentración mágica.");}, icon: 'crystal', rarity: 'COMMON', ambient: 'particles', lightTheme: false, sortOrder: 1 },
  parchment: { name: 'Pergamino Antiguo', get description(){return uiText("El cálido tono del papel añejo para escribir como los clásicos.");}, icon: 'scroll-text', rarity: 'COMMON', ambient: 'none', lightTheme: true, sortOrder: 2 },
  sine: { name: 'Synthwave Sine', get description(){return uiText("Neón rosa y ritmos de los 80s para sesiones intensas.");}, icon: 'radio', rarity: 'UNCOMMON', ambient: 'grid', lightTheme: false, sortOrder: 3 },
  cyberpunk: { name: 'Ciberpunk', get description(){return uiText("Cian y sombras digitales en una distopía narrativa.");}, icon: 'monitor', rarity: 'RARE', ambient: 'rain', lightTheme: false, sortOrder: 4 },
  forest: { name: 'Bosque Primigenio', get description(){return uiText("Verde oscuro del bosque antiguo donde nacen las leyendas.");}, icon: 'trees', rarity: 'UNCOMMON', ambient: 'fireflies', lightTheme: false, sortOrder: 5 },
  biblioteca_eterna: { name: 'Biblioteca Eterna', get description(){return uiText("Estanterías infinitas y el aroma del saber antiguo.");}, icon: 'library', rarity: 'RARE', ambient: 'particles', lightTheme: false, sortOrder: 6 },
  nocturno: { name: 'Nocturno', get description(){return uiText("El cielo estrellado guía tu escritura en la noche eterna.");}, icon: 'moon-star', rarity: 'RARE', ambient: 'stars', lightTheme: false, sortOrder: 7 },
  archivo_real: { name: 'Archivo Real', get description(){return uiText("Documentos reales bajo la luz dorada de la corona.");}, icon: 'crown', rarity: 'EPIC', ambient: 'embers', lightTheme: false, sortOrder: 8 },
  vacio_cosmico: { name: 'Vacío Cósmico', get description(){return uiText("Escribes en el espacio donde nacen las galaxias.");}, icon: 'orbit', rarity: 'EPIC', ambient: 'cosmic', lightTheme: false, sortOrder: 9 },
  bosque_arcano: { name: 'Bosque Arcano', get description(){return uiText("Árboles milenarios que guardan secretos mágicos.");}, icon: 'sparkles', rarity: 'RARE', ambient: 'fireflies', lightTheme: false, sortOrder: 10 },
  cyber_scriptorium: { name: 'Cyber Scriptorium', get description(){return uiText("El scriptorium del futuro, verde neón y terminales.");}, icon: 'cpu', rarity: 'RARE', ambient: 'rain', lightTheme: false, sortOrder: 11 },
  santuario_celestial: { name: 'Santuario Celestial', get description(){return uiText("La luz divina ilumina cada palabra que escribes.");}, icon: 'sun', rarity: 'LEGENDARY', ambient: 'particles', lightTheme: true, sortOrder: 12, signature: 'catedral-luminosa' },
  tinta_carmesi: { name: 'Tinta Carmesí', get description(){return uiText("Sangre y tinta se mezclan en las páginas del destino.");}, icon: 'droplet', rarity: 'EPIC', ambient: 'ink_drop', lightTheme: false, sortOrder: 13 },
  manga_studio: { name: 'Manga Studio', get description(){return uiText("El estudio del mangaka, minimalista y preciso.");}, icon: 'palette', rarity: 'UNCOMMON', ambient: 'none', lightTheme: true, sortOrder: 14 },
  the_last_writer: { name: 'The Last Writer', get description(){return uiText("El último escriba en un mundo que se desvanece.");}, icon: 'type', rarity: 'LEGENDARY', ambient: 'embers', lightTheme: false, sortOrder: 15, signature: 'ultimo-manuscrito' },
  eterno_tinta: { name: 'Eterno de la Tinta', get description(){return uiText("La forma definitiva: tinta eterna sobre papel infinito.");}, icon: 'infinity', rarity: 'MYTHIC', ambient: 'particles', lightTheme: false, sortOrder: 16, signature: 'tinta-infinita' },
  // Desbloqueables con créditos de anuncio, no escribiendo. Van al final del
  // orden para que la bóveda siga encabezada por lo que se gana.
  cafe_medianoche: { name: 'Café de Medianoche', get description(){return uiText("Ámbar sobre madera tostada: el escritorio de las dos de la mañana.");}, icon: 'coffee', rarity: 'UNCOMMON', ambient: 'none', lightTheme: false, sortOrder: 90 },
  marea_de_tinta: { name: 'Marea de Tinta', get description(){return uiText("Añil que se extiende como tinta sobre papel húmedo.");}, icon: 'droplet', rarity: 'UNCOMMON', ambient: 'none', lightTheme: false, sortOrder: 91 },
  toxico: { name: 'Residuo Tóxico', get description(){return uiText("Verde radiactivo sobre hormigón. Para lo que no debería salir de aquí.");}, icon: 'droplet', rarity: 'EPIC', ambient: 'particles', lightTheme: false, sortOrder: 20 },
  medieval: { name: 'Scriptorium Medieval', get description(){return uiText("Piedra fría, hierro y la única vela del monasterio.");}, icon: 'scroll-text', rarity: 'RARE', ambient: 'embers', lightTheme: false, sortOrder: 21 },
  gotico: { name: 'Catedral Gótica', get description(){return uiText("Vitral morado y bóvedas que no se alcanzan a ver.");}, icon: 'library', rarity: 'EPIC', ambient: 'embers', lightTheme: false, sortOrder: 22 },
  noir: { name: 'Noir', get description(){return uiText("Blanco, negro y un solo ámbar: la lámpara de las tres de la mañana.");}, icon: 'moon-star', rarity: 'RARE', ambient: 'rain', lightTheme: false, sortOrder: 23 },
  abisal: { name: 'Fosa Abisal', get description(){return uiText("Mil metros bajo el agua, donde lo que brilla lo hace por dentro.");}, icon: 'droplet', rarity: 'EPIC', ambient: 'particles', lightTheme: false, sortOrder: 24 },
  volcanico: { name: 'Obsidiana', get description(){return uiText("Roca negra recién enfriada con la grieta todavía encendida.");}, icon: 'flame', rarity: 'EPIC', ambient: 'embers', lightTheme: false, sortOrder: 25 },
  taberna: { name: 'Taberna del Camino', get description(){return uiText("Madera, fuego bajo y una historia por cada silla.");}, icon: 'flame', rarity: 'UNCOMMON', ambient: 'embers', lightTheme: false, sortOrder: 26 },
  invierno: { name: 'Invierno Blanco', get description(){return uiText("Luz de nieve por la ventana. Todo callado.");}, icon: 'star', rarity: 'RARE', ambient: 'particles', lightTheme: true, sortOrder: 27 },
  desierto: { name: 'Desierto Alto', get description(){return uiText("Arena, terracota y un cielo blanqueado por el sol.");}, icon: 'sun', rarity: 'UNCOMMON', ambient: 'none', lightTheme: true, sortOrder: 28 },
  maquina: { name: 'Máquina de Escribir', get description(){return uiText("Acero gris y cinta roja. El ruido que ya no hace.");}, icon: 'pen-line', rarity: 'RARE', ambient: 'none', lightTheme: false, sortOrder: 29 },
  vhs: { name: 'Cinta Gastada', get description(){return uiText("Magenta y verde desalineados en una grabación que nadie recuerda.");}, icon: 'radio', rarity: 'EPIC', ambient: 'grid', lightTheme: false, sortOrder: 30 },
  oraculo: { name: 'Oráculo', get description(){return uiText("Pan de oro sobre índigo. Lo que escribas ya estaba escrito.");}, icon: 'orbit', rarity: 'LEGENDARY', ambient: 'cosmic', lightTheme: false, sortOrder: 31, signature: 'geometria-oracular' },
  jardin: { name: 'Jardín Botánico', get description(){return uiText("Invernadero al mediodía, verde y cristal.");}, icon: 'leaf', rarity: 'UNCOMMON', ambient: 'fireflies', lightTheme: true, sortOrder: 32 },
  ferrovia: { name: 'Vagón Nocturno', get description(){return uiText("Verde inglés y latón mientras el mundo pasa por la ventana.");}, icon: 'compass', rarity: 'RARE', ambient: 'rain', lightTheme: false, sortOrder: 33 },
  osario: { name: 'Osario', get description(){return uiText("Hueso, ceniza y la calma de lo que ya no tiene prisa.");}, icon: 'archive', rarity: 'RARE', ambient: 'none', lightTheme: false, sortOrder: 34 },
  aurora_vellum: { name: 'Aurora Vellum', get description(){return uiText("Cristal editorial atravesado por una aurora de tinta.");}, icon: 'sparkles', rarity: 'EPIC', ambient: 'cosmic', lightTheme: false, sortOrder: 100, premium: true, signature: 'aurora-cristal', fontToken: 'spectral', premiumAssets: premiumThemeAssetFor('aurora_vellum') ?? undefined },
  eclipse_codex: { name: 'Códice del Eclipse', get description(){return uiText("Una corona oscura organiza la interfaz alrededor del manuscrito.");}, icon: 'orbit', rarity: 'LEGENDARY', ambient: 'cosmic', lightTheme: false, sortOrder: 101, premium: true, signature: 'eclipse-editorial', fontToken: 'cinzel', premiumAssets: premiumThemeAssetFor('eclipse_codex') ?? undefined },
  metropolis_nocturne: { name: 'Metrópolis Nocturna', get description(){return uiText("Arquitectura de tinta, vidrio y luz en una ciudad que nunca duerme.");}, icon: 'building', rarity: 'LEGENDARY', ambient: 'grid', lightTheme: false, sortOrder: 102, premium: true, signature: 'ciudad-tipografica', fontToken: 'space_grotesk', premiumAssets: premiumThemeAssetFor('metropolis_nocturne') ?? undefined },
  archivo_viviente: { name: 'Archivo Viviente', get description(){return uiText("El archivo mítico: papel, raíces y conocimiento en movimiento.");}, icon: 'infinity', rarity: 'MYTHIC', ambient: 'fireflies', lightTheme: false, sortOrder: 103, premium: true, signature: 'archivo-organico', fontToken: 'marcellus_sc', premiumAssets: premiumThemeAssetFor('archivo_viviente') ?? undefined },
  halloween_coven: { name: 'Aquelarre de Tinta', get description(){return uiText("Una noche de velas, tinta y magia editorial.");}, icon: 'moon-star', rarity: 'EPIC', ambient: 'embers', lightTheme: false, sortOrder: 110, signature: 'halloween-coven' },
  halloween_moonlit: { name: 'Manuscrito de Medianoche', get description(){return uiText("El archivo se abre bajo un eclipse violeta.");}, icon: 'sparkles', rarity: 'LEGENDARY', ambient: 'cosmic', lightTheme: false, sortOrder: 111, signature: 'halloween-moonlit' },
};
@Injectable({ providedIn: 'root' })
export class RewardPersonalizationService {
  readonly contextualAdProgress=signal<ReadonlyMap<string,number>>(new Map());
  private readonly sessions = inject(SessionService);
  private readonly repository = inject(GamificationRepository);
  private readonly projectThemes = inject(ProjectThemeRepository);
  private readonly settings = inject(GlobalSettingsService);
  private readonly entitlements = inject(EntitlementsService);
  private readonly localTest = inject(LocalEcosystemTestService);
  /**
   * Copia local del catálogo para que los temas existan sin conexión (Bug-2).
   *
   * **Opcional a propósito.** Es una pista de presentación, no una fuente de
   * verdad: sin ella la bóveda debe cargar exactamente igual mientras haya red.
   * Hacerla obligatoria rompió tres pruebas de integración que construyen este
   * servicio con sus dependencias explícitas, y tenían razón en romperse —una
   * caché de adorno no puede ser requisito para ver las recompensas propias.
   */
  private readonly profileCache = inject(OfflineProfileCache, { optional: true });
  private boundUserId: string | null | undefined;
  private bindRevision = 0;
  private loadoutRevision = 0;
  private readRevision = 0;

  readonly library = signal<RewardLibrary | null>(null);
  readonly localTestMode = this.localTest.active;
  readonly loading = signal(false);
  readonly savingKind = signal<RewardKind | null>(null);
  readonly error = signal<string | null>(null);
  readonly unlockedIds = computed(() => {
    const now = this.clock();
    if (this.library()?.equipped.userId !== this.sessions.user()?.id) return new Set<string>();
    const definitions = new Map((this.library()?.definitions ?? []).map(definition => [definition.id, definition]));
    return new Set(this.library()?.unlocked
      .filter(item => {
        const definition = definitions.get(item.rewardId);
        if (!definition) return false;
        const progress=this.library()?.unlockProgress?.[item.rewardId];
        if(progress && !progress.owned)return false;
        return rewardIsActive(item, now) && rewardDefinitionIsAvailable(definition, now, item);
      })
      .map(item => item.rewardId) ?? []);
  });

  /** Local-only switch used to inspect the seasonal surfaces before October 20. */
  readonly halloweenQaMode = signal(readHalloweenQaOverride());
  readonly halloweenEventActive = computed(() => isHalloweenEventActive(new Date(this.clock()), this.halloweenQaMode()));

  readonly wheelCredits = signal(0);
  readonly wheelBusy = signal(false);
  readonly wheelResult = signal<RewardedWheelResult | null>(null);
  readonly wheelError = signal<string | null>(null);

  /* ── Modo aleatorio de temas ──────────────────────────────────── */

  /** Fin de la ventana, tal y como lo dijo el servidor. Nulo = apagado. */
  readonly randomThemeUntil = signal<string | null>(null);
  readonly randomThemeBusy = signal(false);
  readonly randomThemeError = signal<string | null>(null);
  /** Se relee cada minuto para que la ventana se apague sola al vencer. */
  private readonly clock = signal(Date.now());
  /** Keeps calendar-gated event cosmetics reactive while the app stays open. */
  private readonly calendarTimer = typeof window === 'undefined'
    ? undefined
    : setInterval(() => this.clock.set(Date.now()), 60_000);
  private rotationTimer: ReturnType<typeof setTimeout> | undefined;
  private expiryTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly avatarOverrideId = signal<string | null>(null);

  readonly randomThemeOn = computed(() =>
    randomThemeActive(this.randomThemeUntil(), new Date(this.clock())));
  readonly randomThemeLeft = computed(() =>
    remainingLabel(this.randomThemeUntil(), new Date(this.clock())));

  /**
   * Las paletas entre las que sortear.
   *
   * Solo las que el escritor ya tiene. Enseñarle una que no ha desbloqueado
   * sería regalarle por un anuncio lo que otros ganaron escribiendo, y el
   * cofre dejaría de significar nada.
   */
  readonly randomThemePool = computed(() => {
    const library = this.library();
    if (!library) return [] as string[];
    const unlocked = this.unlockedIds();
    return library.definitions
      .filter(reward => reward.kind === 'THEME' && unlocked.has(reward.id))
      .map(reward => configToken(reward))
      .filter(token => token.length > 0);
  });

  readonly collectionStats = computed(() => {
    const lib = this.library();
    if (!lib) return null;
    const total = lib.definitions.length;
    const unlocked = this.unlockedIds().size;
    const byRarity: Record<string, number> = {};
    for (const d of lib.definitions) {
      byRarity[d.rarity] = (byRarity[d.rarity] ?? 0) + 1;
    }
    const unlockedByRarity: Record<string, number> = {};
    const unlockedSet = this.unlockedIds();
    for (const d of lib.definitions) {
      if (unlockedSet.has(d.id)) {
        unlockedByRarity[d.rarity] = (unlockedByRarity[d.rarity] ?? 0) + 1;
      }
    }
    return {
      total,
      unlocked,
      percent: total > 0 ? Math.round((unlocked / total) * 100) : 0,
      byRarity,
      unlockedByRarity,
    };
  });

  readonly equippedThemeInfo = computed(() => {
    const reward = this.equippedReward('THEME');
    const token = configToken(reward);
    return token ? (THEME_CATALOG[token] ?? null) : null;
  });

  /** Stable token consumed by lightweight themed navigation icons. */
  readonly equippedThemeToken = computed(() => configToken(this.equippedReward('THEME')) || null);
  readonly activeThemeToken = computed(() => this.randomThemeOn()
    ? pickRandomTheme(this.randomThemePool(), new Date(this.clock())) ?? this.equippedThemeToken()
    : this.equippedThemeToken());

  readonly equippedThemeAmbient = computed((): AmbientEffect => {
    return this.equippedThemeInfo()?.ambient ?? 'none';
  });

  /**
   * La atmósfera que toca, y de dónde sale.
   *
   * Sale del **fondo equipado**, no del tema. Antes la ponía el tema y por eso
   * los veintiocho fondos no hacían nada visible: la atmósfera ya venía dada y
   * cambiar de fondo no cambiaba nada. Separarlos es lo que permite combinar
   * los 33 temas con los 28 fondos en vez de venir atados de dos en dos: el
   * tema pone la paleta, el fondo pone lo que se mueve.
   *
   * Nulo si el escritor apagó los efectos ambientales: la preferencia manda
   * sobre cualquier recompensa equipada.
   */
  readonly equippedBackgroundAmbient = computed<AmbientKind | null>(() => {
    if (!this.settings.settings().ambientEffects) return null;
    return this.equippedBackgroundInfo()?.ambient ?? null;
  });

  /**
   * El token del fondo equipado, como señal.
   *
   * La capa de ambiente lo leía del `dataset` del `<html>` y así no era
   * reactiva: cambiar de fondo no la despertaba, y las partículas se quedaban
   * con la atmósfera anterior hasta que se equipaba cualquier otra cosa.
   */
  readonly equippedBackgroundToken = computed(
    () => configToken(this.equippedReward('PROFILE_BACKGROUND')) || null,
  );

  readonly equippedBackgroundInfo = computed(() => {
    const token = this.equippedBackgroundToken();
    const canonicalToken = canonicalAmbientBackgroundToken(token);
    const visualToken = token && BACKGROUND_CATALOG[token] ? token : canonicalToken;
    const entry = visualToken ? BACKGROUND_CATALOG[visualToken] : null;
    return token && canonicalToken && visualToken && entry
      ? { token, canonicalToken, visualToken, ...entry, visualProfile: backgroundVisualProfile(entry, visualToken) }
      : null;
  });

  readonly equippedAvatarAsset = computed(() => {
    const overrideId = this.avatarOverrideId();
    if (overrideId && this.isAvatarAssetUnlocked(overrideId)) return PROFILE_AVATAR_ASSETS.find(asset => asset.id === overrideId) ?? null;
    const reward = this.equippedReward('ICON');
    return profileAvatarAssetForReward(configToken(reward), reward?.key ?? '', reward?.name ?? '');
  });

  readonly equippedThemeName = computed(() => {
    return this.equippedThemeInfo()?.name ?? (this.equippedReward('THEME')?.name ?? 'Tema base');
  });

  constructor() {
    effect(() => {
      if (!this.sessions.ready()) return;
      const userId = this.sessions.user()?.id ?? null;
      if (userId === this.boundUserId) return;
      queueMicrotask(() => { void this.bindUser(userId); });
    });
    effect(() => {
      this.settings.settings();
      this.library();
      queueMicrotask(() => {
        this.applyEquippedRewards();
        this.scheduleExpiryReconciliation();
      });
    });
  }

  async initialize(): Promise<void> {
    if (!this.sessions.ready()) await this.sessions.restore();
    await this.bindUser(this.sessions.user()?.id ?? null);
  }

  setHalloweenQaMode(enabled: boolean): void {
    if (environment.production) return;
    writeHalloweenQaOverride(enabled);
    this.halloweenQaMode.set(enabled);
    this.applyEquippedRewards();
  }

  async reload(options: { syncStats?: boolean } = {}): Promise<void> {
    const userId = this.sessions.user()?.id;
    if (!userId) return;
    const revision = this.bindRevision;
    const mutation = this.loadoutRevision;
    const read = this.readRevision = (this.readRevision ?? 0) + 1;
    const currentAccount = () => revision === this.bindRevision && this.sessions.user()?.id === userId;
    const current = () => currentAccount() && mutation === this.loadoutRevision && read === this.readRevision;
    const cached = this.localTest.cachedLibrary(userId);
    // An active test sandbox grants ownership locally but must never pin an
    // earlier catalog snapshot. Fetch the definitions so newly shipped mascot
    // equipment becomes visible; keep the cache only as an offline fallback.
    if (cached && !this.localTest.active()) {
      this.library.set(cached);
      this.error.set(null);
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    this.error.set(null);
    try {
      // Sincronizar antes de leer.
      //
      // `user_rewards` no se rellena solo: lo hace `refresh_my_gamification`,
      // que hasta ahora únicamente corría al cerrar una sesión de escritura. El
      // resultado era que una recompensa recién habilitada —o el catálogo
      // entero recién ampliado— no aparecía en la bóveda hasta que el escritor
      // terminara de escribir algo, sin ninguna explicación en pantalla.
      //
      // Si falla, se sigue adelante con lo que hubiera: es una puesta al día,
      // no un requisito para ver la colección que ya se tiene.
      if (options.syncStats !== false) {
        try {
          await this.repository.refreshStats(userId);
        } catch {
          // Sin red o sin permiso: la biblioteca de abajo sigue siendo válida.
        }
      }
      if (!current()) return;
      const library = await this.repository.getRewardLibrary(userId);
      if (current()) this.library.set(this.localTest.decorateLibrary(library, userId));
      // Se recuerda el catálogo del SERVIDOR, sin decorar: lo que añade el
      // sandbox de pruebas no puede quedar persistido como propiedad real.
      // Sin esta línea, abrir sin conexión no mostraba ningún tema ni cosmético
      // —el Bug-2— porque nada se guardaba nunca.
      if (current()) void this.profileCache?.write(userId, 'library', library);
    } catch {
      if (!current()) return;
      const cached = this.localTest.cachedLibrary(userId);
      if (cached) this.library.set(cached);
      else {
        // Antes de rendirse, la copia local de la última lectura con red. Es
        // una pista de presentación: deja ver los temas que el escritor ya
        // tenía, y su validador exige que cada desbloqueo sea de su cuenta.
        const remembered = await (this.profileCache?.read(userId, 'library') ?? Promise.resolve(null));
        if (remembered && current()) this.library.set(remembered.value);
        else if (current()) this.error.set(uiText("No fue posible cargar tus recompensas."));
      }
    } finally {
      if (currentAccount() && read === this.readRevision) this.loading.set(false);
    }
  }

  readonly testUnlocking = signal(false);
  readonly testUnlockError = signal<string | null>(null);
  readonly testUnlockResult = signal<TestCatalogUnlockResult | null>(null);

  async unlockTestCatalog(): Promise<TestCatalogUnlockResult | null> {
    if (this.testUnlocking()) return null;
    this.testUnlocking.set(true);
    this.testUnlockError.set(null);
    try {
      if (!environment.production) {
        // The test panel can be the first thing a user taps after a cold
        // navigation. Ensure the auth session has settled before reading the
        // user id; otherwise `reload()` returns early and the UI reports a
        // misleading "catalog unavailable" error even with a valid session.
        if (!this.sessions.ready()) await this.sessions.restore();
        const userId = this.sessions.user()?.id ?? null;
        if (!userId) throw new Error('local_test_requires_session');
        // Refresh even when a sandbox library exists: it may predate a catalog
        // migration and contain only the original accessory set.
        await this.reload();
        const library = this.library();
        if (!library?.definitions.length) throw new Error('local_test_catalog_unavailable');

        this.localTest.activate(userId, library);
        this.library.set(this.localTest.decorateLibrary(library, userId));
        const result: TestCatalogUnlockResult = {
          rewardsUnlocked: library.definitions.length,
          mascotEggsReady: 2,
          inkBalance: 50_000,
          premiumUntil: new Date(Date.now() + 30 * 24 * 60 * 60_000).toISOString(),
        };
        this.testUnlockResult.set(result);
        return result;
      }
      const result = await this.repository.unlockTestCatalog();
      this.testUnlockResult.set(result);
      await this.reload();
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.testUnlockError.set(/local_test_requires_session/iu.test(message)
        ? 'Inicia sesión para preparar el ecosistema de pruebas.'
        : /local_test_catalog_unavailable/iu.test(message)
          ? 'No fue posible cargar el catálogo base. Revisa la conexión y vuelve a intentarlo.'
          : /test_catalog_requires_super_admin|test_catalog_disabled|permission denied|42501/iu.test(message)
        ? 'El modo de catálogo completo no está habilitado en este entorno.'
        : 'No fue posible activar el catálogo de pruebas.');
      return null;
    } finally {
      this.testUnlocking.set(false);
    }
  }

  adoptLibrary(library: RewardLibrary): void {
    const userId = this.sessions.user()?.id;
    if (!userId || library.equipped.userId !== userId) return;
    this.bindRevision++;
    this.boundUserId = userId;
    this.library.set(this.localTest.decorateLibrary(library, userId));
    this.loading.set(false);
    this.error.set(null);
  }

  isUnlocked(rewardId: string): boolean {
    return this.unlockedIds().has(rewardId);
  }

  isEquipped(reward: RewardDefinition): boolean {
    if (reward.kind === 'MASCOT_ACCESSORY' || reward.kind === 'FEATURE') return false;
    const equipped = this.library()?.equipped;
    if (equipped?.userId !== this.sessions.user()?.id) return false;
    if (reward.kind === 'ICON' && this.avatarOverrideId()) {
      return this.isUnlocked(reward.id)
        && profileAvatarAssetForReward(configToken(reward), reward.key, reward.name)?.id === this.avatarOverrideId();
    }
    return this.isUnlocked(reward.id)
      && Boolean(equipped && equipped[SLOT_BY_KIND[reward.kind]] === reward.id);
  }

  equippedReward(kind: LoadoutRewardKind): RewardDefinition | null {
    const library = this.library();
    if (!library || library.equipped.userId !== this.sessions.user()?.id) return null;
    const id = library.equipped[SLOT_BY_KIND[kind]];
    if (!id || !this.isUnlocked(id)) return null;
    return library.definitions.find(reward => reward.id === id) ?? null;
  }

  themeCatalogInfo(token: string): ThemeCatalogEntry | null {
    return THEME_CATALOG[token] ?? null;
  }

  allThemeCatalog(): ReadonlyArray<{ token: string } & ThemeCatalogEntry> {
    return Object.entries(THEME_CATALOG).map(([token, entry]) => ({ token, ...entry }));
  }

  backgroundCatalogInfo(token: string): BackgroundCatalogEntry | null {
    return BACKGROUND_CATALOG[token] ?? null;
  }

  allBackgroundCatalog(): ReadonlyArray<{ token: string } & BackgroundCatalogEntry> {
    return CANONICAL_AMBIENT_BACKGROUND_TOKENS.map(token => ({ token, ...BACKGROUND_CATALOG[token] }));
  }

  async setProjectTheme(projectId: string, themeToken: string | null): Promise<void> {
    if (!this.sessions.user()?.id) return;
    try {
      await this.projectThemes.setRewardTheme(projectId, themeToken);
    } catch (error) {
      logSupabaseError('setProjectTheme', error);
    }
  }

  async getProjectTheme(projectId: string): Promise<string | null> {
    try {
      return await this.projectThemes.getRewardTheme(projectId);
    } catch {
      return null;
    }
  }

  async equip(reward: RewardDefinition): Promise<void> {
    if (reward.kind === 'MASCOT_ACCESSORY' || reward.kind === 'FEATURE') return;
    if (!this.isUnlocked(reward.id) || this.savingKind()) return;
    if (reward.kind === 'THEME' && this.randomThemeOn()) {
      const userId = this.sessions.user()?.id;
      await this.stopRandomTheme();
      if (userId !== this.sessions.user()?.id || this.randomThemeOn()) return;
    }
    await this.setLoadout(reward.kind, this.isEquipped(reward) ? null : reward.id);
  }

  private async setLoadout(kind: LoadoutRewardKind, rewardId: string | null): Promise<void> {
    const userId = this.sessions.user()?.id;
    const library = this.library();
    if (!userId || !library || library.equipped.userId !== userId || this.savingKind()) return;
    if (rewardId && (!this.isUnlocked(rewardId) || !library.definitions.some(r => r.id === rewardId && r.kind === kind))) return;
    const revision = this.bindRevision;
    this.loadoutRevision = (this.loadoutRevision ?? 0) + 1;
    const current = () => this.sessions.user()?.id === userId && this.bindRevision === revision;
    this.savingKind.set(kind);
    this.error.set(null);
    try {
      const equipped = this.localTest.active()
        ? this.localTest.equipReward(kind, rewardId, library.equipped)
        : await this.repository.equipReward(userId, kind, rewardId);
      if (!current() || equipped.userId !== userId) return;
      this.loadoutRevision++;
      const latest = this.library();
      if (!latest || latest.equipped.userId !== userId) return;
      this.library.set({ ...latest, equipped });
      if (kind === 'ICON') {
        this.avatarOverrideId.set(null);
        this.writeAvatarOverride(null);
      }
      this.applyEquippedRewards();
      if(rewardId&&!this.localTest.active())void import('../../data/supabase/contextual-rewards.repository').then(({recordMonetizationEvent})=>recordMonetizationEvent('reward_equipped','REWARD_UNLOCK',rewardId)).catch(()=>{});
    } catch {
      if (current()) this.error.set(uiText("No fue posible equipar esta recompensa."));
    } finally {
      if (current()) this.savingKind.set(null);
    }
  }

  async equipAvatarAsset(assetId: string | null): Promise<void> {
    if (assetId !== null && !PROFILE_AVATAR_ASSETS.some(asset => asset.id === assetId)) return;
    // Some gallery art is a selectable profile asset without a RewardDefinition.
    // When an asset does have a reward, however, the reward's unlock is authoritative.
    if (assetId !== null && !this.isAvatarAssetUnlocked(assetId)) return;
    const reward = assetId ? this.avatarAssetReward(assetId) : null;
    if (reward || (assetId === null && this.equippedReward('ICON'))) {
      await this.setLoadout('ICON', reward?.id ?? null);
      return;
    }
    this.avatarOverrideId.set(assetId);
    this.writeAvatarOverride(assetId);
    this.applyEquippedRewards();
  }

  avatarAssetReward(assetId: string): RewardDefinition | null {
    const library = this.library();
    if (!library) return null;
    const owned = new Set(library.definitions.filter(reward => this.isUnlocked(reward.id)).map(reward => reward.id));
    return canonicalAvatarRewards(library.definitions, owned, this.equippedReward('ICON')?.id ?? null).find(reward =>
      reward.kind === 'ICON'
      && profileAvatarAssetForReward(configToken(reward), reward.key, reward.name)?.id === assetId,
    ) ?? null;
  }

  isAvatarAssetUnlocked(assetId: string): boolean {
    const reward = this.avatarAssetReward(assetId);
    return reward ? this.isUnlocked(reward.id) : false;
  }

  isAvatarAssetEquipped(assetId: string): boolean {
    return this.equippedAvatarAsset()?.id === assetId;
  }

  /* ── Cosméticos por anuncio ─────────────────────────────────────── */

  /** Créditos sin gastar. Un anuncio completado vale uno. */
  readonly cosmeticCredits = signal(0);
  readonly claimingRewardId = signal<string | null>(null);
  /**
   * Aparte de `error`, que la bóveda pinta como «necesita conexión». Que
   * falten anuncios no es un fallo de red y no debe leerse como tal.
   */
  readonly claimError = signal<string | null>(null);

  /** Cuántos anuncios faltan para poder reclamar esta pieza. */
  adsRemainingFor(reward: RewardDefinition): number {
    if(this.isUnlocked(reward.id)||this.cosmeticCredits()>=reward.unlockValue)return 0;
    return Math.max(0,2-(this.contextualAdProgress().get(reward.id)??0));
  }

  canClaim(reward: RewardDefinition): boolean {
    return reward.unlockRule === 'REWARDED_ADS'
      && !this.isUnlocked(reward.id)
      && this.cosmeticCredits()>=reward.unlockValue;
  }

  /* ── Modo aleatorio: leer, abrir y cerrar la ventana ──────────── */

  /** Relee la ventana del servidor. Un fallo se lee como «apagado». */
  async refreshRandomTheme(): Promise<void> {
    const userId = this.sessions.user()?.id;
    try {
      const until = await this.repository.getRandomThemeWindow();
      if (userId !== this.sessions.user()?.id) return;
      this.randomThemeUntil.set(until);
    } catch {
      if (userId !== this.sessions.user()?.id) return;
      // Sin red no se puede saber si sigue viva. Apagado es la respuesta
      // honesta: encender algo que quizá caducó sería fingir una recompensa.
      this.randomThemeUntil.set(null);
    }
    this.scheduleRotation();
    this.applyEquippedRewards();
  }

  /**
   * Abre las doce horas con el crédito de un anuncio.
   *
   * Devuelve `false` cuando el servidor dice que no hay crédito, que no es
   * una avería sino un «ve un anuncio primero» — y quien llama lo cuenta así.
   */
  async startRandomTheme(): Promise<boolean> {
    if (this.randomThemeBusy()) return false;
    this.randomThemeBusy.set(true);
    this.randomThemeError.set(null);
    try {
      this.randomThemeUntil.set(await this.repository.startRandomThemeWindow());
      this.scheduleRotation();
      this.applyEquippedRewards();
      return this.randomThemeOn();
    } catch (error) {
      const message = error instanceof Error ? error.message : JSON.stringify(error ?? '');
      this.randomThemeError.set(/insufficient_credits/u.test(message)
        ? 'Te falta un anuncio para abrir el modo aleatorio.'
        : 'No se pudo abrir el modo aleatorio. Inténtalo de nuevo.');
      return false;
    } finally {
      this.randomThemeBusy.set(false);
    }
  }

  /** Vuelve al tema equipado antes de tiempo. El crédito no se devuelve. */
  async stopRandomTheme(): Promise<void> {
    if (this.randomThemeBusy()) return;
    const userId = this.sessions.user()?.id;
    this.randomThemeBusy.set(true);
    this.randomThemeError.set(null);
    try {
      await this.repository.stopRandomThemeWindow();
      if (userId !== this.sessions.user()?.id) return;
      this.randomThemeUntil.set(null);
      this.scheduleRotation();
      this.applyEquippedRewards();
    } catch {
      if (userId === this.sessions.user()?.id) this.randomThemeError.set(uiText("No se pudo apagar el modo aleatorio. Inténtalo de nuevo."));
    } finally {
      if (userId === this.sessions.user()?.id) this.randomThemeBusy.set(false);
    }
  }

  /**
   * Programa el siguiente cambio de paleta, y solo el siguiente.
   *
   * Un temporizador por rotación en vez de un intervalo fijo: así el cambio
   * cae en la hora en punto —cuando el escritor lo espera— y no doce minutos
   * después de haber abierto la aplicación.
   */
  private scheduleRotation(): void {
    clearTimeout(this.rotationTimer);
    if (typeof window === 'undefined' || !this.randomThemeOn()) return;
    // Lo que ocurra antes: el cambio de hora o el final de la ventana. Sin lo
    // segundo, una ventana que vence a y cuarto seguiría pintando su paleta
    // hasta la hora en punto siguiente.
    const espera = Math.min(msUntilNextRotation(), Math.max(1000, remainingMs(this.randomThemeUntil())));
    this.rotationTimer = setTimeout(() => {
      this.clock.set(Date.now());
      this.applyEquippedRewards();
      this.scheduleRotation();
    }, espera);
  }

  async refreshCosmeticCredits(): Promise<void> {
    try {
      this.cosmeticCredits.set(await this.repository.getCosmeticCredits());
    } catch {
      // Un saldo que no se pudo leer se muestra como cero: es preferible pedir
      // un anuncio de más a prometer un desbloqueo que el servidor rechazará.
      this.cosmeticCredits.set(0);
    }
  }

  async refreshWheelCredits(): Promise<number> {
    try {
      const balance = await this.repository.rewardedWheelBalance();
      this.wheelCredits.set(balance);
      return balance;
    } catch {
      this.wheelCredits.set(0);
      return 0;
    }
  }

  async spinRewardedWheel(): Promise<RewardedWheelResult | null> {
    if (this.wheelBusy() || this.wheelCredits() < 1) return null;
    this.wheelBusy.set(true);
    this.wheelError.set(null);
    try {
      const result = await this.repository.spinRewardedWheel();
      this.wheelResult.set(result);
      await Promise.all([this.reload(), this.refreshWheelCredits(), this.entitlements.refresh()]);
      return result;
    } catch (error) {
      const message = String((error as { message?: string })?.message ?? error ?? '');
      this.wheelError.set(message.includes('no_validated_spin')
        ? 'El servidor todavía no recibió la validación del anuncio.'
        : 'No fue posible completar el giro. Tu crédito no se pierde si el servidor falló.');
      await this.refreshWheelCredits();
      return null;
    } finally {
      this.wheelBusy.set(false);
    }
  }

  /**
   * Gasta los créditos y desbloquea la pieza.
   *
   * El servidor decide si el precio se cumplió; aquí sólo se refleja lo que
   * responda. Reclamar algo que ya se posee no cuesta créditos.
   */
  async claimWithCredits(reward: RewardDefinition): Promise<void> {
    if (this.claimingRewardId() || !this.canClaim(reward)) return;
    this.claimingRewardId.set(reward.id);
    this.claimError.set(null);
    try {
      this.cosmeticCredits.set(await this.repository.claimRewardedCosmetic(reward.id));
      const userId = this.sessions.user()?.id ?? null;
      if (userId) this.library.set(await this.repository.getRewardLibrary(userId));
    } catch (error) {
      logSupabaseError('rewards.claimWithCredits', error);
      // El servidor es el que cuenta; si dice que no alcanza, el saldo local
      // estaba desfasado y se vuelve a leer en lugar de insistir.
      if (String((error as { message?: string })?.message ?? '').includes('insufficient_credits')) {
        await this.refreshCosmeticCredits();
        this.claimError.set(uiText("Te faltan anuncios por ver para desbloquear este estilo."));
      } else {
        this.claimError.set(uiText("No fue posible desbloquear este estilo. Vuelve a intentarlo."));
      }
    } finally {
      this.claimingRewardId.set(null);
    }
  }

  unlockHint(reward: RewardDefinition): string {
    if (reward.unlockRule === 'FOUNDER') return uiText("Exclusivo Fundador");
    if (reward.unlockRule === 'PREMIUM') return uiText("Incluido con Premium");
    if (reward.unlockRule === 'REWARDED_ADS') {
      const remaining = this.adsRemainingFor(reward);
      if (this.isUnlocked(reward.id)) return uiText("Desbloqueado");
      return remaining === 0
        ? 'Listo para desbloquear'
        : `Mira ${remaining} ${remaining === 1 ? 'anuncio' : 'anuncios'} para desbloquearlo`;
    }
    if (reward.unlockRule === 'DEFAULT') return uiText("Disponible desde el inicio");
    if (reward.unlockRule === 'LEVEL') return uiText("Alcanza el nivel {p0}", {p0: (reward.unlockValue)});
    if (reward.unlockRule === 'STREAK_DAYS') return uiText("Mantén una racha de {p0} días", {p0: (reward.unlockValue)});
    if (reward.unlockRule === 'TOTAL_WORDS') return uiText("Escribe {p0} palabras", {p0: (formatNumber(reward.unlockValue))});
    if (reward.unlockRule === 'SESSIONS_COMPLETED') return uiText("Completa {p0} sesiones", {p0: (reward.unlockValue)});
    if (reward.unlockRule === 'CHAPTERS_COMPLETED') return uiText("Termina {p0} capítulos", {p0: (reward.unlockValue)});
    if (reward.unlockRule === 'REVISIONS_RESOLVED') return uiText("Resuelve {p0} revisiones", {p0: (reward.unlockValue)});
    return uiText("Desbloquea el logro requerido");
  }

  private async bindUser(userId: string | null): Promise<void> {
    if (userId !== (this.sessions.user()?.id ?? null)) return;
    if (userId === this.boundUserId && this.library() && !this.localTest.active()) return;
    if (userId === this.boundUserId && this.loading()) return;
    const changed = userId !== this.boundUserId;
    this.boundUserId = userId;
    const revision = ++this.bindRevision;
    const current = () => revision === this.bindRevision && this.sessions.user()?.id === userId;
    if (changed) {
      this.library.set(null);
      this.savingKind.set(null);
      this.loading.set(false);
      this.error.set(null);
      this.randomThemeUntil.set(null);
      this.cosmeticCredits.set(0);
    }
    if (!userId) {
      this.library.set(null);
      this.cosmeticCredits.set(0);
      this.avatarOverrideId.set(null);
      this.randomThemeUntil.set(null);
      clearTimeout(this.rotationTimer);
      clearTimeout(this.expiryTimer);
      this.applyEquippedRewards();
      return;
    }
    this.avatarOverrideId.set(this.readAvatarOverride(userId));
    const cached = this.localTest.cachedLibrary(userId);
    if (cached && !this.localTest.active()) {
      this.library.set(cached);
      this.error.set(null);
      this.loading.set(false);
      return;
    }
    if (cached) this.library.set(cached);
    this.loading.set(true);
    this.error.set(null);
    try {
      const library = this.localTest.decorateLibrary(
        await this.repository.getRewardLibrary(userId),
        userId,
      );
      if (current()) this.library.set(library);
      // La ventana del modo aleatorio, después de la biblioteca: sin saber qué
      // paletas tiene el escritor no hay entre qué sortear.
      if (current()) await this.refreshRandomTheme();
    } catch {
      if (current()) {
        const cached = this.localTest.cachedLibrary(userId);
        if (cached) this.library.set(cached);
        else this.error.set(uiText("Tus recompensas se aplicarán cuando vuelva la conexión."));
      }
    } finally {
      if (current()) this.loading.set(false);
    }
  }

  private styleApplyRevision=0;
  private applyEquippedRewards(): void {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.dataset['halloweenEvent'] = this.halloweenEventActive() ? 'true' : 'false';
    // Every inline property this service can write is cleared on each pass.
    // The old reset removed four of them, so unequipping left the previous
    // frame, background and font pinned inline until a full reload.
    for (const property of REWARD_INLINE_PROPERTIES) root.style.removeProperty(property);
    this.settings.reapplyToDocument();
    const definition = (kind: LoadoutRewardKind) => this.equippedReward(kind);

    // The palette itself lives in tokens.scss under `html[data-reward-theme]`.
    // Writing it from here used to set inline custom properties that outranked
    // every themed rule: it missed --scr-bg, --scr-accent and
    // --scr-border-subtle (so the page background and accent never changed),
    // it left the previous palette pinned after unequipping, and it clobbered
    // the user's own light/dark/violet preference. One attribute replaces all
    // of that; `color-scheme` now comes from the CSS block too.
    /*
     * Con el modo aleatorio abierto manda el sorteo, no lo equipado.
     *
     * Lo equipado **no se toca**: sigue guardado tal cual y vuelve solo en
     * cuanto la ventana vence. Cambiarlo en la base por doce horas le borraría
     * al escritor una elección que sí tomó.
     */
    const equippedTheme = configToken(definition('THEME'));
    const themeToken = this.randomThemeOn()
      ? pickRandomTheme(this.randomThemePool(), new Date(this.clock())) ?? equippedTheme
      : equippedTheme;
    const themeInfo = THEME_CATALOG[themeToken];
    if (themeToken) {
      root.dataset['rewardTheme'] = themeToken;
      root.dataset['rewardThemeRarity'] = themeInfo?.rarity ?? 'COMMON';
      root.dataset['rewardThemePremium'] = themeInfo?.premium ? 'true' : 'false';
      const themeAssets = themeInfo?.premiumAssets;
      if (themeAssets?.wallpaper.available) {
        root.style.setProperty('--scr-theme-wallpaper', `url("${themeAssets.wallpaper.src}")`);
        root.style.setProperty('--scr-theme-wallpaper-mobile', `url("${themeAssets.wallpaper.mobileSrc}")`);
        root.style.setProperty('--scr-theme-wallpaper-overlay', 'rgba(4, 6, 12, .42)');
      } else {
        root.style.setProperty('--scr-theme-wallpaper', 'none');
        root.style.setProperty('--scr-theme-wallpaper-mobile', 'none');
        root.style.setProperty('--scr-theme-wallpaper-overlay', 'transparent');
      }
      root.dataset['rewardThemeAssetStatus'] = themeAssets?.status ?? 'none';
      root.dataset['rewardThemeIconSet'] = themeAssets?.icons.id ?? 'default';
      if (themeInfo?.signature) root.dataset['rewardThemeSignature'] = themeInfo.signature;
      else delete root.dataset['rewardThemeSignature'];
    } else {
      delete root.dataset['rewardTheme'];
      delete root.dataset['rewardThemeRarity'];
      delete root.dataset['rewardThemePremium'];
      delete root.dataset['rewardThemeSignature'];
      delete root.dataset['rewardThemeAssetStatus'];
      delete root.dataset['rewardThemeIconSet'];
      root.style.setProperty('--scr-theme-wallpaper', 'none');
      root.style.setProperty('--scr-theme-wallpaper-mobile', 'none');
      root.style.setProperty('--scr-theme-wallpaper-overlay', 'transparent');
    }
    this.persistRewardTheme(themeToken);

    const writerToken = configToken(definition('WRITER_STYLE'));
    const styleRevision=(this.styleApplyRevision??0)+1;this.styleApplyRevision=styleRevision;
    if(writerToken)void import('./writer-style-tokens').then(({WRITER_STYLE_TOKENS})=>{
      if(this.styleApplyRevision!==styleRevision)return;
      for(const [property,value] of Object.entries(WRITER_STYLE_TOKENS[writerToken]??{}))root.style.setProperty(property,value);
    }).catch(()=>{});
    root.dataset['writerStyle'] = writerToken || 'default';

    // Premium themes carry a typographic signature. An explicit FONT reward
    // still wins, so writers can personalize the theme without losing the
    // sensible default when no font cosmetic is equipped.
    const fontToken = configToken(definition('FONT')) || themeInfo?.fontToken || '';
    const font = fontCosmeticForToken(fontToken);
    if (font) {
      root.style.setProperty('--scr-font-ui', font.stack);
      root.style.setProperty('--scr-font-editorial', font.stack);
      root.style.setProperty('--scr-heading-font', font.stack);
      root.style.setProperty('--scr-font-heading', font.stack);
      root.style.setProperty('--scr-interface-font', font.stack);
      void loadFontCosmetic(font.token);
    }
    root.dataset['rewardFont'] = fontToken || 'default';

    const frameToken = configToken(definition('PROFILE_FRAME'));
    const frame = FRAME_TOKENS[frameToken];
    const frameReward = definition('PROFILE_FRAME');
    const frameAsset = profileFrameAssetForReward(frameToken, frameReward?.key ?? '', frameReward?.name ?? '');
    root.style.setProperty('--scr-profile-frame', frame?.[0] ?? 'var(--scr-primary)');
    root.style.setProperty('--scr-profile-frame-glow', frame?.[1] ?? 'transparent');
    root.style.setProperty('--scr-profile-frame-image', frameAsset ? `url("${frameAsset.src}")` : 'none');
    root.dataset['profileFrame'] = frameToken || 'default';
    if (frameAsset) root.dataset['profileFrameAsset'] = frameAsset.id;
    else delete root.dataset['profileFrameAsset'];

    const backgroundToken = configToken(definition('PROFILE_BACKGROUND'));
    const equippedBackground = this.equippedBackgroundInfo();
    const visualProfile = equippedBackground?.visualProfile ?? null;
    root.style.setProperty('--scr-profile-background', 'var(--scr-panel-bg)');
    root.style.setProperty('--scr-profile-background-image', 'none');
    root.style.setProperty('--scr-profile-background-surface', 'none');
    root.style.setProperty('--scr-profile-background-mobile-surface', 'none');
    root.style.setProperty('--scr-profile-background-overlay', 'none');
    root.style.setProperty('--scr-profile-background-mobile-overlay', 'none');
    root.style.setProperty('--scr-background-chrome-alpha', visualProfile?.chromeAlpha ?? '100%');
    root.style.setProperty('--scr-profile-particle-density', String(visualProfile?.density ?? 0));
    root.style.setProperty('--scr-profile-particle-speed', String(visualProfile?.speed ?? 1));
    root.style.setProperty('--scr-profile-particle-opacity', String(visualProfile?.opacity ?? 0));
    root.style.setProperty('--scr-profile-particle-scale', String(visualProfile?.scale ?? 1));
    root.style.setProperty('--scr-profile-particle-blend-mode', visualProfile?.blendMode ?? 'normal');
    root.dataset['profileBackground'] = (equippedBackground?.visualToken ?? backgroundToken) || 'default';
    delete root.dataset['profileBackgroundAsset'];
    root.dataset['profileBadge'] = definition('BADGE')?.key ?? 'none';
    const iconToken = configToken(definition('ICON'));
    root.dataset['profileIcon'] = iconToken || 'default';
    root.style.setProperty('--scr-profile-icon', ICON_TOKENS[iconToken] ?? 'var(--scr-accent)');
    const iconReward = definition('ICON');
    const avatarAsset = this.equippedAvatarAsset()
      ?? profileAvatarAssetForReward(iconToken, iconReward?.key ?? '', iconReward?.name ?? '');
    root.style.setProperty('--scr-profile-avatar-image', avatarAsset ? `url("${avatarAsset.src}")` : 'none');
    if (avatarAsset) root.dataset['profileAvatarAsset'] = avatarAsset.id;
    else delete root.dataset['profileAvatarAsset'];

    this.applyAmbientEffect();
  }

  /**
   * Reconciles the nearest timed cosmetic exactly when it expires. Only one
   * timer exists regardless of collection size, so a large Vault has no
   * recurring background cost.
   */
  private scheduleExpiryReconciliation(): void {
    clearTimeout(this.expiryTimer);
    const now = Date.now();
    const expiries = (this.library()?.unlocked ?? [])
      .map(item => item.expiresAt ? Date.parse(item.expiresAt) : Number.NaN)
      .filter(expiry => Number.isFinite(expiry) && expiry > now);
    if (expiries.length === 0) return;

    const wait = Math.min(Math.min(...expiries) - now + 50, 2_147_000_000);
    this.expiryTimer = setTimeout(() => {
      this.clock.set(Date.now());
      void this.reload();
    }, Math.max(100, wait));
  }

  private applyAmbientEffect(): void {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const background = this.equippedBackgroundInfo();
    if (!this.settings.settings().ambientEffects || !background) {
      delete root.dataset['ambient'];
      delete root.dataset['backgroundConcept'];
      delete root.dataset['backgroundRarity'];
      delete root.dataset['backgroundTaxonomy'];
      return;
    }
    root.dataset['ambient'] = background.ambient;
    root.dataset['backgroundConcept'] = background.visualToken;
    root.dataset['backgroundRarity'] = background.rarity;
    root.dataset['backgroundTaxonomy'] = background.taxonomy;
    root.style.setProperty('--scr-profile-particle-density', String(background.visualProfile.density));
    root.style.setProperty('--scr-profile-particle-speed', String(background.visualProfile.speed));
    root.style.setProperty('--scr-profile-particle-opacity', String(background.visualProfile.opacity));
    root.style.setProperty('--scr-profile-particle-scale', String(background.visualProfile.scale));
    root.style.setProperty('--scr-profile-particle-blend-mode', background.visualProfile.blendMode);
  }

  /**
   * Mirrors the equipped theme into localStorage so the pre-paint script in
   * index.html can set `data-reward-theme` before Angular boots. Without it the
   * base palette paints first and the reward theme snaps in a moment later.
   */
  private persistRewardTheme(token: string): void {
    try {
      if (token) localStorage.setItem(REWARD_THEME_STORAGE_KEY, token);
      else localStorage.removeItem(REWARD_THEME_STORAGE_KEY);
    } catch {
      // Private browsing or a full quota: the theme still applies this session.
    }
  }

  private avatarStorageKey(): string | null {
    return this.boundUserId ? `${PROFILE_AVATAR_STORAGE_PREFIX}.${this.boundUserId}` : null;
  }

  private readAvatarOverride(userId: string): string | null {
    try {
      const value = localStorage.getItem(`${PROFILE_AVATAR_STORAGE_PREFIX}.${userId}`);
      return value && PROFILE_AVATAR_ASSETS.some(asset => asset.id === value) ? value : null;
    } catch {
      return null;
    }
  }

  private writeAvatarOverride(assetId: string | null): void {
    const key = this.avatarStorageKey();
    if (!key) return;
    try {
      if (assetId) localStorage.setItem(key, assetId);
      else localStorage.removeItem(key);
    } catch {
      // The visual selection still applies for this session when storage is unavailable.
    }
  }

}

function configToken(reward: RewardDefinition | null): string {
  return typeof reward?.config['token'] === 'string' ? reward.config['token'] : '';
}

function formatNumber(value: number): string {
  return localizedNumberFormat().format(value);
}
