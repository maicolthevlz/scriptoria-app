import {uiText} from '../../shared/i18n/ui-locale';
export type InkDirection = 'EARN' | 'SPEND';

export interface InkWallet {
  readonly userId: string;
  readonly balance: number;
  readonly lifetimeEarned: number;
  readonly lifetimeSpent: number;
  readonly updatedAt: string;
}

export interface InkLedgerEntry {
  readonly id: string;
  readonly direction: InkDirection;
  readonly amount: number;
  readonly reason: string;
  readonly balanceAfter: number;
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly createdAt: string;
}

export const EMPTY_INK_WALLET: Readonly<InkWallet> = {
  userId: '',
  balance: 0,
  lifetimeEarned: 0,
  lifetimeSpent: 0,
  updatedAt: '',
};

export const INK_REASON_LABELS: Readonly<Record<string, string>> = {
  get WRITING_SESSION(){return uiText("Sesión significativa");},
  get WRITING_GOAL(){return uiText("Meta de escritura");},
  get ACHIEVEMENT(){return uiText("Logro desbloqueado");},
  get LEVEL_MILESTONE(){return uiText("Hito de nivel");},
  get LEVEL_REWARD(){return uiText("Recompensa de nivel");},
  get REWARD_PURCHASE(){return uiText("Canje de recompensa");},
  get REWARDED_AD(){return uiText("Anuncio recompensado");},
  get MASCOT_ACCESSORY(){return uiText("Accesorio de mascota");},
  get CATALOGO_PRUEBAS(){return uiText("Catálogo local de pruebas");},
};

export function inkReasonLabel(reason: string): string {
  return INK_REASON_LABELS[reason] ?? reason.replaceAll('_', ' ').toLocaleLowerCase('es');
}
