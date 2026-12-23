import {uiText} from '../../shared/i18n/ui-locale';
/** Server-authoritative rewarded wheel contract. */

export type WheelPrizeType =
  | 'XP'
  | 'TEMPORARY_THEME'
  | 'TEMPORARY_BACKGROUND'
  | 'PERMANENT_FRAME'
  | 'PREMIUM_PASS'
  | 'EVENT_REWARD';

export interface WheelPrize {
  readonly key: string;
  readonly type: WheelPrizeType;
  readonly chance: number;
  readonly label: string;
  readonly detail: string;
}

/** Must remain equivalent in probability to the SQL draw. */
export const WHEEL_PRIZES: readonly WheelPrize[] = [
  { key: 'XP_50', type: 'XP', chance: 0.45, get label(){return uiText("50 XP");}, detail: 'Experiencia de ruleta' },
  { key: 'XP_120', type: 'XP', chance: 0.23, get label(){return uiText("120 XP");}, detail: 'Experiencia de ruleta' },
  { key: 'THEME_12H', type: 'TEMPORARY_THEME', chance: 0.12, get label(){return uiText("Tema por 12 h");}, detail: 'Reemplaza únicamente otro tema temporal' },
  { key: 'BACKGROUND_12H', type: 'TEMPORARY_BACKGROUND', chance: 0.09, get label(){return uiText("Fondo por 12 h");}, detail: 'Tu fondo permanente queda guardado' },
  { key: 'FRAME_PERMANENT', type: 'PERMANENT_FRAME', chance: 0.06, get label(){return uiText("Marco permanente");}, detail: 'Duplicado: compensación de 150 XP' },
  { key: 'PREMIUM_12H', type: 'PREMIUM_PASS', chance: 0.04, get label(){return uiText("Pase Premium por 12 h");}, detail: 'Funciones creativas Premium seleccionadas' },
  { key: 'EVENT_REWARD', type: 'EVENT_REWARD', chance: 0.01, get label(){return uiText("Sello del Oráculo");}, detail: 'Recompensa permanente de evento' },
];

export interface RewardedWheelResult {
  readonly spinId: string;
  readonly prizeKey: string;
  readonly prizeType: WheelPrizeType;
  readonly label: string;
  readonly amount: number;
  readonly rewardId: string | null;
  readonly expiresAt: string | null;
  readonly duplicateCompensationXp: number;
}

export function prizeByKey(key: string | null): WheelPrize | null {
  if (!key) return null;
  return WHEEL_PRIZES.find(prize => prize.key === key) ?? null;
}

export function drawPrize(roll: number): WheelPrize {
  const value = Number.isFinite(roll) ? Math.min(0.999999, Math.max(0, roll)) : 0;
  let cumulative = 0;
  for (const prize of WHEEL_PRIZES) {
    cumulative += prize.chance;
    if (value < cumulative) return prize;
  }
  return WHEEL_PRIZES[0]!;
}

export function chanceLabel(prize: WheelPrize): string {
  const percent = Math.round(prize.chance * 1000) / 10;
  return uiText("{p0} %", {p0: (Number.isInteger(percent) ? percent : percent.toFixed(1))});
}

