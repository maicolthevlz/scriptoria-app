import {uiText} from '../../shared/i18n/ui-locale';
import type { RewardDefinition, RewardLibrary } from '../gamification/gamification.models';
import type { MascotEquipmentSlot, MascotKey } from './mascot.models';

export const MASCOT_EQUIPMENT_CATEGORIES = ['head', 'face', 'neck', 'body', 'hand', 'special'] as const;

export type MascotEquipmentCategory = (typeof MASCOT_EQUIPMENT_CATEGORIES)[number];
export type MascotEquipmentCompatibility = MascotKey | 'BOTH';
export type MascotEquipmentLayer = 'behind' | 'front';

type EquipmentFrame = readonly [x: number, y: number, width: number, height: number];

/** Fine-tuning applies after a pet-specific slot anchor and its asset frame. */
export interface MascotEquipmentAdjustment {
  readonly offsetX?: number;
  readonly offsetY?: number;
  readonly scale?: number;
  readonly rotation?: number;
  readonly zIndex?: number;
}

export interface MascotEquipmentPlacement {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly rotation: number;
  readonly zIndex: number;
}

export interface MascotEquipmentAsset {
  readonly token: string;
  readonly category: MascotEquipmentCategory;
  readonly compatibility: MascotEquipmentCompatibility;
  readonly slot: MascotEquipmentSlot;
  readonly layer: MascotEquipmentLayer;
  readonly src: string;
  /** Alpha bounds from the 1254px transparent canvas; keeps every overlay proportional. */
  readonly frame: EquipmentFrame;
  /** Optional exceptions for a long prop, a monocle or a particularly tall hat. */
  readonly adjustments?: Readonly<Partial<Record<MascotKey, MascotEquipmentAdjustment>>>;
  /** Too large or expressive for the deliberately restrained sticker variant. */
  readonly complex: boolean;
}

const ROOT = '/assets/scriptoria/mascots/equipment';
const CANVAS_SIZE = 1254;

interface SlotAnchor {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly zIndex: number;
}

/** Luma and Folio have deliberately different anchors: cat silhouette vs. turtle silhouette. */
const SLOT_ANCHORS: Readonly<Record<MascotKey, Readonly<Record<MascotEquipmentSlot, SlotAnchor>>>> = {
  LUMA: {
    HEAD: { x: 29, y: 0, width: 43, zIndex: 9 },
    FACE: { x: 31, y: 31, width: 40, zIndex: 10 },
    NECK: { x: 29, y: 51, width: 42, zIndex: 9 },
    BODY: { x: 23, y: 53, width: 53, zIndex: 7 },
    BACK: { x: 14, y: 49, width: 72, zIndex: 2 },
    HAND: { x: 55, y: 50, width: 29, zIndex: 10 },
    AURA: { x: 4, y: 2, width: 92, zIndex: 1 },
  },
  FOLIO: {
    HEAD: { x: 21, y: 1, width: 55, zIndex: 9 },
    FACE: { x: 20, y: 30, width: 59, zIndex: 10 },
    NECK: { x: 30, y: 54, width: 40, zIndex: 9 },
    BODY: { x: 14, y: 52, width: 72, zIndex: 7 },
    BACK: { x: 9, y: 48, width: 82, zIndex: 2 },
    HAND: { x: 38, y: 58, width: 42, zIndex: 10 },
    AURA: { x: 2, y: 1, width: 96, zIndex: 1 },
  },
};

function equipment(
  token: string,
  category: MascotEquipmentCategory,
  compatibility: MascotEquipmentCompatibility,
  filename: string,
  frame: EquipmentFrame,
  options: {
    slot?: MascotEquipmentSlot;
    layer?: MascotEquipmentLayer;
    adjustments?: MascotEquipmentAsset['adjustments'];
    complex?: boolean;
  } = {},
): MascotEquipmentAsset {
  const slot = options.slot ?? (
    category === 'head' ? 'HEAD'
      : category === 'face' ? 'FACE'
        : category === 'neck' ? 'NECK'
          : category === 'hand' ? 'HAND'
            : category === 'special' ? 'AURA'
              : 'BODY'
  );
  return {
    token,
    category,
    compatibility,
    slot,
    layer: options.layer ?? (slot === 'BACK' || slot === 'AURA' ? 'behind' : 'front'),
    src: `${ROOT}/${category}/${compatibility.toLowerCase()}/${filename}.webp`,
    frame,
    adjustments: options.adjustments,
    complex: options.complex ?? false,
  };
}

/** Runtime catalog for every generated cosmetic. Tokens are stable reward-config values. */
export const MASCOT_EQUIPMENT: readonly MascotEquipmentAsset[] = [
  equipment('crown_rare', 'head', 'LUMA', 'crown-rare', [200, 374, 848, 448], { complex: true }),
  equipment('writers_cap_common', 'head', 'FOLIO', 'writers-cap-common', [124, 262, 1008, 674]),
  equipment('beret_rare', 'head', 'BOTH', 'beret-rare', [50, 294, 1160, 630]),
  equipment('magic_hat_epic', 'head', 'LUMA', 'magic-hat-epic', [206, 268, 842, 662], { complex: true }),
  equipment('winter_hat_common', 'head', 'FOLIO', 'winter-hat-common', [206, 196, 844, 854], {
    adjustments: { FOLIO: { scale: .76, offsetX: 7 } },
  }),
  equipment('star_headband_epic', 'head', 'BOTH', 'star-headband-epic', [116, 298, 1022, 658]),
  equipment('halo_epic', 'head', 'BOTH', 'halo-epic', [144, 298, 968, 576], {
    adjustments: { LUMA: { offsetY: -7 }, FOLIO: { offsetY: -4 } }, complex: true,
  }),
  equipment('fantasy_horns_legendary', 'head', 'LUMA', 'fantasy-horns-legendary', [106, 298, 1044, 592], { complex: true }),

  equipment('round_glasses_common', 'face', 'FOLIO', 'round-glasses-common', [22, 402, 1210, 456]),
  equipment('gold_glasses_rare', 'face', 'LUMA', 'gold-glasses-rare', [54, 416, 1148, 408]),
  equipment('monocle_rare', 'face', 'FOLIO', 'monocle-rare', [308, 198, 668, 828], {
    adjustments: { FOLIO: { scale: .54, offsetX: 32 } },
  }),
  equipment('sunglasses_epic', 'face', 'BOTH', 'sunglasses-epic', [76, 428, 1102, 380]),
  equipment('mask_epic', 'face', 'LUMA', 'mask-epic', [48, 406, 1160, 448]),
  equipment('magic_lenses_legendary', 'face', 'BOTH', 'magic-lenses-legendary', [38, 408, 1180, 416]),

  equipment('scarf_common', 'neck', 'BOTH', 'scarf-common', [254, 332, 748, 606], {
    adjustments: { LUMA: { scale: .84 }, FOLIO: { scale: .78 } },
  }),
  equipment('bow_tie_rare', 'neck', 'FOLIO', 'bow-tie-rare', [152, 390, 952, 480]),
  equipment('collar_common', 'neck', 'LUMA', 'collar-common', [188, 436, 878, 338]),
  equipment('medallion_rare', 'neck', 'FOLIO', 'medallion-rare', [112, 234, 1032, 788], {
    adjustments: { FOLIO: { scale: .66, offsetX: 7 } },
  }),
  equipment('feather_collar_epic', 'neck', 'LUMA', 'feather-collar-epic', [260, 230, 736, 808], {
    adjustments: { LUMA: { scale: .68, offsetX: 7 } }, complex: true,
  }),
  equipment('star_collar_epic', 'neck', 'BOTH', 'star-collar-epic', [162, 382, 932, 510]),
  equipment('ink_amulet_legendary', 'neck', 'LUMA', 'ink-amulet-legendary', [190, 166, 876, 942], {
    adjustments: { LUMA: { scale: .6, offsetX: 8 } }, complex: true,
  }),

  equipment('cape_common', 'body', 'LUMA', 'cape-common', [86, 250, 1084, 684], { slot: 'BACK' }),
  equipment('premium_cape_epic', 'body', 'LUMA', 'premium-cape-epic', [92, 228, 1070, 682], { slot: 'BACK' }),
  equipment('backpack_common', 'body', 'FOLIO', 'backpack-common', [248, 228, 760, 774]),
  equipment('writer_bag_rare', 'body', 'FOLIO', 'writer-bag-rare', [180, 316, 900, 616], {
    slot: 'BACK', adjustments: { FOLIO: { scale: .82, offsetY: 5 } },
  }),
  equipment('vest_rare', 'body', 'BOTH', 'vest-rare', [120, 216, 1014, 776]),
  equipment('tunic_epic', 'body', 'LUMA', 'tunic-epic', [112, 188, 1030, 858]),
  equipment('coat_epic', 'body', 'FOLIO', 'coat-epic', [90, 238, 1076, 726]),
  equipment('legendary_cape_legendary', 'body', 'LUMA', 'legendary-cape-legendary', [84, 204, 1088, 742], { slot: 'BACK' }),

  equipment('quill_rare', 'hand', 'LUMA', 'quill-rare', [286, 84, 852, 1050], {
    adjustments: { LUMA: { scale: .82, offsetX: 4, offsetY: -5, rotation: -8 } },
  }),
  equipment('pencil_common', 'hand', 'FOLIO', 'pencil-common', [244, 322, 824, 640], {
    adjustments: { FOLIO: { scale: .72, offsetX: 23, offsetY: -2, rotation: -10 } },
  }),
  equipment('book_rare', 'hand', 'FOLIO', 'book-rare', [168, 290, 916, 666]),
  equipment('scroll_rare', 'hand', 'BOTH', 'scroll-rare', [114, 224, 1062, 808], {
    adjustments: { LUMA: { scale: .88 }, FOLIO: { scale: .88 } },
  }),
  equipment('mug_common', 'hand', 'BOTH', 'mug-common', [316, 180, 750, 840], {
    adjustments: { LUMA: { scale: .76, offsetX: 6 }, FOLIO: { scale: .82, offsetX: 12 } },
  }),
  equipment('lantern_epic', 'hand', 'FOLIO', 'lantern-epic', [378, 128, 596, 966], {
    adjustments: { FOLIO: { scale: .5, offsetX: 29, offsetY: -5 } },
  }),
  equipment('wand_legendary', 'hand', 'LUMA', 'wand-legendary', [296, 128, 808, 974], {
    adjustments: { LUMA: { scale: .8, offsetX: 5, offsetY: -3, rotation: 7 } },
  }),
  equipment('brush_epic', 'hand', 'LUMA', 'brush-epic', [298, 258, 788, 740], {
    adjustments: { LUMA: { scale: .86, offsetX: 4, rotation: -12 } },
  }),
  equipment('notebook_common', 'hand', 'BOTH', 'notebook-common', [248, 210, 790, 850], {
    adjustments: { LUMA: { scale: .72, offsetX: 6 }, FOLIO: { scale: .8, offsetX: 10 } },
  }),

  equipment('small_wings_rare', 'special', 'LUMA', 'small-wings-rare', [38, 268, 1180, 636], { slot: 'BACK' }),
  equipment('aura_epic', 'special', 'BOTH', 'aura-epic', [70, 58, 1132, 1130]),
  equipment('orbiting_stars_epic', 'special', 'LUMA', 'orbiting-stars-epic', [60, 170, 1122, 890]),
  equipment('ink_particles_rare', 'special', 'LUMA', 'ink-particles-rare', [72, 84, 1114, 1082]),
  equipment('floating_leaves_rare', 'special', 'FOLIO', 'floating-leaves-rare', [54, 80, 1152, 1068]),
  equipment('legendary_shine_legendary', 'special', 'BOTH', 'legendary-shine-legendary', [52, 24, 1150, 1172]),
  equipment('premium_frame_aura_epic', 'special', 'BOTH', 'premium-frame-aura-epic', [42, 42, 1170, 1160]),
];

const LEGACY_TOKEN_ALIASES: Readonly<Record<string, string>> = {
  quill_ribbon: 'feather_collar_epic',
  starmap_scarf: 'scarf_common',
  aurora_coat: 'premium_cape_epic',
  session_quill: 'quill_rare',
  bookmark_harness: 'backpack_common',
  editor_vest: 'vest_rare',
  brass_archive: 'coat_epic',
  revision_lens: 'round_glasses_common',
};

const LOCAL_TEST_NAMES: Readonly<Record<string, string>> = {
  crown_rare: 'Corona de cuento',
  writers_cap_common: 'Gorra de archivo',
  beret_rare: 'Boina de autora',
  magic_hat_epic: 'Sombrero de tinta',
  winter_hat_common: 'Gorro de invierno',
  star_headband_epic: 'Diadema de estrellas',
  halo_epic: 'Aureola de manuscrito',
  fantasy_horns_legendary: 'Cuernos de constelacion',
  round_glasses_common: 'Gafas redondas',
  gold_glasses_rare: 'Gafas de oro',
  monocle_rare: 'Monoculo de archivo',
  sunglasses_epic: 'Gafas nocturnas',
  mask_epic: 'Antifaz de medianoche',
  magic_lenses_legendary: 'Lentes magicos',
  scarf_common: 'Bufanda de taller',
  bow_tie_rare: 'Corbatin editorial',
  collar_common: 'Collar de chispa',
  medallion_rare: 'Medalla de pagina',
  feather_collar_epic: 'Collar con pluma',
  star_collar_epic: 'Collar de estrella',
  ink_amulet_legendary: 'Amuleto de tinta',
  cape_common: 'Capa de cuento',
  premium_cape_epic: 'Capa premium',
  backpack_common: 'Mochila de paginas',
  writer_bag_rare: 'Bolso de escritor',
  vest_rare: 'Chaleco de notas',
  tunic_epic: 'Tunic del taller',
  coat_epic: 'Abrigo editorial',
  legendary_cape_legendary: 'Capa de leyenda',
  quill_rare: 'Pluma de tinta',
  pencil_common: 'Lapiz de margen',
  book_rare: 'Libro abierto',
  scroll_rare: 'Pergamino cerrado',
  mug_common: 'Taza de pausa',
  lantern_epic: 'Linterna de trama',
  wand_legendary: 'Varita estelar',
  brush_epic: 'Pincel de tinta',
  notebook_common: 'Cuaderno de bolsillo',
  small_wings_rare: 'Alas de papel',
  aura_epic: 'Aura de aurora',
  orbiting_stars_epic: 'Estrellas en orbita',
  ink_particles_rare: 'Particulas de tinta',
  floating_leaves_rare: 'Hojas flotantes',
  legendary_shine_legendary: 'Brillo legendario',
  premium_frame_aura_epic: 'Marco de autora',
};

const BY_TOKEN: ReadonlyMap<string, MascotEquipmentAsset> = new Map(
  MASCOT_EQUIPMENT.map((asset) => [asset.token, asset]),
);

/** Resolves both current reward tokens and old reward rows to a compatible PNG overlay. */
export function mascotEquipmentFor(mascot: MascotKey, token: string | null | undefined): MascotEquipmentAsset | null {
  if (!token) return null;
  const asset = BY_TOKEN.get(canonicalMascotEquipmentToken(token)) ?? null;
  return asset && (asset.compatibility === 'BOTH' || asset.compatibility === mascot) ? asset : null;
}

/** Maps an old reward row to the generated overlay it now represents. */
export function canonicalMascotEquipmentToken(token: string): string {
  return LEGACY_TOKEN_ALIASES[token] ?? token;
}

/**
 * The local test lab is deliberately self-contained: it can exercise every
 * generated renderer while a remote development database is catching up with
 * a catalog migration. Production never calls this helper.
 */
export function completeLocalTestMascotCatalog(library: RewardLibrary): RewardLibrary {
  const present = new Set(library.definitions
    .map(localMascotEquipmentKey)
    .filter((key): key is string => key !== null));
  const missing = localTestMascotEquipmentDefinitions()
    .filter(reward => !present.has(localMascotEquipmentKey(reward)!));
  if (missing.length === 0) return library;
  return {
    ...library,
    definitions: [...library.definitions, ...missing]
      .sort((left, right) => left.sortOrder - right.sortOrder || left.key.localeCompare(right.key)),
  };
}

/** True once a persisted sandbox has a definition for every rendered overlay. */
export function hasCompleteLocalTestMascotCatalog(definitions: readonly RewardDefinition[]): boolean {
  const available = new Set(definitions
    .map(localMascotEquipmentKey)
    .filter((key): key is string => key !== null));
  return localTestMascotEquipmentDefinitions().every(reward => available.has(localMascotEquipmentKey(reward)!));
}

export function localTestMascotEquipmentDefinitions(): readonly RewardDefinition[] {
  return MASCOT_EQUIPMENT.flatMap((asset, index) => compatibleMascots(asset).map((mascot) => ({
    id: `local-test-mascot-${mascot.toLowerCase()}-${asset.token}`,
    key: `local_test_mascot_${mascot.toLowerCase()}_${asset.token}`,
    kind: 'MASCOT_ACCESSORY' as const,
    name: LOCAL_TEST_NAMES[asset.token] ?? asset.token,
    get description(){return uiText("Disponible para probar en el laboratorio local.");},
    icon: iconForEquipment(asset),
    rarity: rarityForEquipment(asset.token),
    unlockRule: 'TINTA' as const,
    unlockValue: 0,
    unlockAchievementKey: null,
    config: { mascot, slot: asset.slot, token: asset.token, ink_price: 0 },
    previewAssetKey: null,
    sortOrder: 1_000 + index * 2 + (mascot === 'FOLIO' ? 1 : 0),
    origin: 'EVENT' as const,
    requirement: null,
    isPermanent: true,
    availableFrom: null,
    availableUntil: null,
  })));
}

function compatibleMascots(asset: MascotEquipmentAsset): readonly MascotKey[] {
  return asset.compatibility === 'BOTH' ? ['LUMA', 'FOLIO'] : [asset.compatibility];
}

function localMascotEquipmentKey(reward: RewardDefinition): string | null {
  const mascot = reward.config['mascot'];
  const token = reward.config['token'];
  return (mascot === 'LUMA' || mascot === 'FOLIO') && typeof token === 'string'
    ? `${mascot}:${canonicalMascotEquipmentToken(token)}`
    : null;
}

function rarityForEquipment(token: string): RewardDefinition['rarity'] {
  const rarity = token.split('_').at(-1)?.toUpperCase();
  return rarity === 'COMMON' || rarity === 'RARE' || rarity === 'EPIC' || rarity === 'LEGENDARY'
    ? rarity
    : 'COMMON';
}

function iconForEquipment(asset: MascotEquipmentAsset): string {
  if (asset.category === 'head') return 'crown';
  if (asset.category === 'face') return 'glasses';
  if (asset.category === 'neck') return 'circle';
  if (asset.category === 'body') return 'shirt';
  if (asset.category === 'hand') return 'pen-tool';
  return 'sparkles';
}

/** Returns the measured, pet-aware CSS transform for a single transparent overlay. */
export function mascotEquipmentPlacement(
  mascot: MascotKey,
  asset: MascotEquipmentAsset,
): MascotEquipmentPlacement {
  const anchor = SLOT_ANCHORS[mascot][asset.slot];
  const adjustment = asset.adjustments?.[mascot];
  const [x, y, sourceWidth] = asset.frame;
  const baseWidth = anchor.width / (sourceWidth / CANVAS_SIZE);
  const width = baseWidth * (adjustment?.scale ?? 1);
  return {
    width,
    left: anchor.x - width * (x / CANVAS_SIZE) + (adjustment?.offsetX ?? 0),
    top: anchor.y - width * (y / CANVAS_SIZE) + (adjustment?.offsetY ?? 0),
    rotation: adjustment?.rotation ?? 0,
    zIndex: adjustment?.zIndex ?? anchor.zIndex,
  };
}
