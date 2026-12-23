import {uiText} from '../../shared/i18n/ui-locale';
import {localizedNumberFormat} from '../../shared/i18n/ui-locale';
import { RewardDefinition, RewardOrigin, RewardUnlockRule, UserReward } from './gamification.models';
const ACQUISITION_LABELS:Readonly<Record<string,string>>={get INK(){return uiText("Comprada con Tinta");},get LEVEL(){return uiText("Obtenida por nivel");},get ACHIEVEMENT(){return uiText("Obtenida por logro");},get ADS(){return uiText("Obtenida con anuncios");},get SUPPORTER(){return uiText("Beneficio Supporter");},get SUPPORTER_REDEEMED(){return uiText("Obtenida con Supporter");},get LEGACY_EARNED(){return uiText("Progreso anterior acreditado");},get FOUNDER(){return uiText("Recompensa de fundador");},get WHEEL(){return uiText("Premio de la ruleta");},get TEMPORARY(){return uiText("Recompensa temporal");},get STARTER(){return uiText("Elemento inicial");}};
export function rewardAcquisitionLabel(owned:UserReward|null):string{return owned?.acquisition?.method==='TINTA'?'Comprada con Tinta':ACQUISITION_LABELS[owned?.acquisitionSource??'']??'Obtenida';}

export const REWARD_ORIGINS: readonly RewardOrigin[] = [
  'LEVEL',
  'ACHIEVEMENT',
  'REWARDED_AD',
  'ROULETTE',
  'PREMIUM',
  'FOUNDER',
  'EVENT',
];

export const REWARD_ORIGIN_LABELS: Readonly<Record<RewardOrigin, string>> = {
  get LEVEL(){return uiText("Nivel");},
  get ACHIEVEMENT(){return uiText("Logro");},
  get REWARDED_AD(){return uiText("Anuncio recompensado");},
  get ROULETTE(){return uiText("Ruleta");},
  get PREMIUM(){return uiText("Premium");},
  get FOUNDER(){return uiText("Fundador");},
  get EVENT(){return uiText("Evento / catálogo");},
};

export function isRewardOrigin(value: unknown): value is RewardOrigin {
  return typeof value === 'string' && REWARD_ORIGINS.includes(value as RewardOrigin);
}

/** Compatibilidad con bases que todavía no recibieron la migración de origen. */
export function inferRewardOrigin(input: {
  readonly origin?: unknown;
  readonly key?: string;
  readonly unlockRule: RewardUnlockRule;
}): RewardOrigin {
  if (isRewardOrigin(input.origin)) return input.origin;
  const key = input.key?.toLowerCase() ?? '';
  if (key.includes('founder') || key.includes('fundador')) return 'FOUNDER';
  if (key.includes('premium') || key.includes('supporter')) return 'PREMIUM';
  if (key.includes('roulette') || key.includes('wheel') || key.includes('ruleta')) return 'ROULETTE';
  if (input.unlockRule === 'REWARDED_ADS') return 'REWARDED_AD';
  if (input.unlockRule === 'FOUNDER') return 'FOUNDER';
  if (input.unlockRule === 'LEVEL') return 'LEVEL';
  if (input.unlockRule !== 'DEFAULT') return 'ACHIEVEMENT';
  return 'EVENT';
}

export function rewardRequirement(reward: RewardDefinition): string {
  if (reward.requirement?.trim()) return uiText(reward.requirement.trim());
  const value = localizedNumberFormat().format(Math.max(0, reward.unlockValue));
  switch (reward.unlockRule) {
    case 'LEVEL': return `Nivel ${value} requerido`;
    case 'ACHIEVEMENT': return 'Completa el logro requerido';
    case 'STREAK_DAYS': return `Mantén una racha de ${value} días`;
    case 'TOTAL_WORDS': return `Escribe ${value} palabras`;
    case 'SESSIONS_COMPLETED': return `Completa ${value} sesiones`;
    case 'CHAPTERS_COMPLETED': return `Termina ${value} capítulos`;
    case 'REVISIONS_RESOLVED': return `Resuelve ${value} revisiones`;
    case 'TINTA': return `${value} Tinta`;
    case 'REWARDED_ADS': return `Canjea ${value} créditos cosméticos`;
    case 'FOUNDER': return 'Exclusivo Fundador';
    case 'ROULETTE': return 'Disponible en ruleta';
    case 'LEGENDARY': return 'Nivel máximo y logros de maestría';
    default:
      if (reward.origin === 'PREMIUM') return 'Premium';
      if (reward.origin === 'FOUNDER') return 'Exclusivo Fundador';
      if (reward.origin === 'ROULETTE') return 'Disponible en ruleta';
      return 'Disponible en el catálogo';
  }
}

export function rewardDuration(reward: RewardDefinition, owned?: UserReward | null): string {
  if (owned?.expiresAt) return `Temporal · hasta ${owned.expiresAt}`;
  return reward.isPermanent ? 'Permanente' : 'Temporal';
}
