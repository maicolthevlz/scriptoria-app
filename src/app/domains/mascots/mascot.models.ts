import {uiText} from '../../shared/i18n/ui-locale';
import type { RewardDefinition } from '../gamification/gamification.models';

export type MascotKey = 'LUMA' | 'FOLIO';
export type MascotState = 'EGG' | 'HATCHED';

/** Visual loadout slots. One companion may wear one cosmetic from each slot. */
export const MASCOT_EQUIPMENT_SLOTS = [
  'HEAD',
  'FACE',
  'NECK',
  'BODY',
  'BACK',
  'HAND',
  'AURA',
] as const;

export type MascotEquipmentSlot = (typeof MASCOT_EQUIPMENT_SLOTS)[number];

export interface MascotEquippedItem {
  readonly slot: MascotEquipmentSlot;
  readonly rewardId: string;
}

/** Replaces only one loadout slot, preserving every other equipped cosmetic. */
export function withMascotEquipmentSlot(
  equipped: readonly MascotEquippedItem[],
  slot: MascotEquipmentSlot,
  rewardId: string | null,
): readonly MascotEquippedItem[] {
  const next = equipped.filter(item => item.slot !== slot);
  return rewardId ? [...next, { slot, rewardId }] : next;
}

export interface MascotProfile {
  readonly userId: string;
  readonly mascotKey: MascotKey;
  readonly nickname: string | null;
  readonly state: MascotState;
  readonly stage: number;
  readonly affinity: number;
  /** Source of truth for the visual loadout, persisted one item per slot. */
  readonly equippedAccessories: readonly MascotEquippedItem[];
  /** Legacy last-equipped id, retained while older clients finish migrating. */
  readonly equippedAccessoryId: string | null;
  readonly unlockedAt: string | null;
  readonly updatedAt: string;
}

export interface MascotIdentity {
  readonly key: MascotKey;
  readonly name: string;
  readonly species: string;
  readonly role: string;
  readonly personality: string;
  readonly eggName: string;
  readonly unlockRequirement: string;
  readonly tip: string;
}

export const MASCOT_IDENTITIES: Readonly<Record<MascotKey, MascotIdentity>> = {
  LUMA: {
    key: 'LUMA',
    name: 'Luma',
    species: 'Gata-cometa de tinta',
    role: 'Inspiración y creatividad',
    personality: 'Curiosa, valiente y un poco imprevisible. Encuentra puertas donde parecía haber pared.',
    eggName: 'Huevo de Chispa',
    unlockRequirement: 'Completa tu primera sesión significativa.',
    tip: 'Si una escena no avanza, cambia lo que el personaje cree que va a ocurrir.',
  },
  FOLIO: {
    key: 'FOLIO',
    name: 'Folio',
    species: 'Tortuga de páginas',
    role: 'Orden, revisión y progreso',
    personality: 'Sereno, meticuloso y amable. Su caparazón de páginas guarda las pistas importantes.',
    eggName: 'Huevo de Archivo',
    unlockRequirement: 'Resuelve una revisión o completa una meta de sesión.',
    tip: 'Una buena revisión empieza preguntando qué promete la escena y si lo cumple.',
  },
};

export function mascotForReward(reward: RewardDefinition): MascotKey | null {
  const value = reward.config['mascot'];
  return value === 'LUMA' || value === 'FOLIO' ? value : null;
}

export function accessoryToken(reward: RewardDefinition | null | undefined): string | null {
  const value = reward?.config['token'];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export function accessoryInkPrice(reward: RewardDefinition): number | null {
  const value = reward.config['ink_price'];
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.trunc(value)
    : reward.unlockRule === 'TINTA' && reward.unlockValue > 0 ? reward.unlockValue : null;
}

export function mascotStageLabel(profile: MascotProfile): string {
  if (profile.state === 'EGG') return uiText("En su huevo");
  if (profile.stage >= 3) return uiText("Guardián del Taller");
  if (profile.stage >= 2) return uiText("Compañero");
  return uiText("Recién nacido");
}
