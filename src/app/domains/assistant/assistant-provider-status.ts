import {uiText} from '../../shared/i18n/ui-locale';
import { WRITING_ASSISTANT_ACTIONS, type WritingAssistantAction } from './writing-assistant.models';

export const ASSISTANT_PROVIDERS = [
  { id: 'GEMINI', get label(){return uiText("Gemini");} }, { id: 'GROQ', get label(){return uiText("Groq");} }, { id: 'CLOUDFLARE_AI', get label(){return uiText("Cloudflare AI");} },
] as const;
export type AssistantProviderId = typeof ASSISTANT_PROVIDERS[number]['id'];
export type AssistantProviderPreference = 'AUTO' | AssistantProviderId;
export interface AssistantQuota { readonly used: number; readonly limit: number }
export interface AssistantProviderCapacity {
  readonly provider: AssistantProviderId;
  readonly model?: string;
  readonly quotaScope?: 'PROVIDER' | 'ACCOUNT';
  readonly available?: boolean;
  readonly configured: boolean;
  readonly progressionUnlocked?: boolean;
  readonly retryAt?: string | null;
  readonly daily: AssistantQuota;
  readonly monthly: AssistantQuota;
  readonly minute?: AssistantQuota;
  readonly dailyTokens?: AssistantQuota;
  readonly minuteTokens?: AssistantQuota;
  readonly concurrent?: AssistantQuota;
}
export interface AssistantProviderStatus {
  readonly checkedAt: string;
  readonly plan: 'FREE' | 'PREMIUM';
  readonly enabled: boolean;
  readonly userDaily: AssistantQuota;
  readonly userMonthly: AssistantQuota;
  readonly userRequests: AssistantQuota;
  readonly userMinute: AssistantQuota;
  readonly userHour: AssistantQuota;
  readonly globalDaily?: AssistantQuota;
  readonly globalMonthly?: AssistantQuota;
  readonly actionCosts: Readonly<Record<WritingAssistantAction, number>>;
  readonly providers: readonly AssistantProviderCapacity[];
}

/** No optimistic zero counters: an incomplete response is unavailable. */
export function parseAssistantProviderStatus(raw: unknown): AssistantProviderStatus | null {
  if (!record(raw) || raw['quotaVersion'] !== 2 || !date(raw['checkedAt']) || !['FREE', 'PREMIUM'].includes(String(raw['plan']))
    || typeof raw['enabled'] !== 'boolean' || !record(raw['actionCosts']) || !Array.isArray(raw['providers'])) return null;
  const quotas = ['userDaily', 'userMonthly', 'userRequests', 'userMinute', 'userHour'] as const;
  if (quotas.some(key => !quota(raw[key]))) return null;
  if (WRITING_ASSISTANT_ACTIONS.some(action => !positiveInteger(raw['actionCosts'][action.id]))) return null;
  const providers: AssistantProviderCapacity[] = [];
  for (const item of raw['providers']) {
    if (!record(item) || !ASSISTANT_PROVIDERS.some(provider => provider.id === item['provider'])
      || providers.some(provider => provider.provider === item['provider'])
      || typeof item['configured'] !== 'boolean' || (item['progressionUnlocked'] !== undefined && typeof item['progressionUnlocked'] !== 'boolean')
      || !['daily', 'monthly'].every(key => quota(item[key]))
      || (item['available'] !== undefined && typeof item['available'] !== 'boolean')
      || (item['retryAt'] !== undefined && item['retryAt'] !== null && !date(item['retryAt']))) return null;
    const model = raw['plan'] === 'PREMIUM' ? item['premium_model'] : item['model'];
    if (model !== undefined && (typeof model !== 'string' || model.length < 1 || model.length > 150)) return null;
    providers.push({ provider: item['provider'] as AssistantProviderId, model,
      configured: item['configured'], retryAt: item['retryAt'] as string | null,
      progressionUnlocked: item['progressionUnlocked'],
      quotaScope: item['quotaScope'], available:item['available'],
      ...Object.fromEntries(['daily', 'monthly', 'minute', 'dailyTokens', 'minuteTokens', 'concurrent'].filter(key=>quota(item[key])).map(key => [key, quota(item[key])!])),
    } as AssistantProviderCapacity);
  }
  if (providers.length !== ASSISTANT_PROVIDERS.length) return null;
  const personalQuotas = Object.fromEntries(quotas.map(key => [key, quota(raw[key])!])) as Record<typeof quotas[number], AssistantQuota>;
  return { checkedAt: raw['checkedAt'] as string, plan: raw['plan'] as 'FREE' | 'PREMIUM', enabled: raw['enabled'],
    ...personalQuotas, providers,
    actionCosts: Object.fromEntries(WRITING_ASSISTANT_ACTIONS.map(action => [action.id, raw['actionCosts'][action.id]])) as Record<WritingAssistantAction, number>,
  };
}
export function quotaRemaining(value: AssistantQuota): number { return Math.max(0, value.limit - value.used); }
export function quotaBarValue(value: AssistantQuota): number { return Math.min(value.limit, value.used); }
export function providerCapacityLabel(value: AssistantProviderCapacity, now = Date.now()): string {
  if (value.progressionUnlocked === false) return uiText("Nivel 40 requerido");
  if (!value.configured) return uiText("No habilitado");
  if (value.retryAt && Date.parse(value.retryAt) > now) return uiText("Pausado temporalmente");
  if (!quotaRemaining(value.daily)) return uiText("Límite diario alcanzado");
  if (!quotaRemaining(value.monthly)) return uiText("Límite mensual alcanzado");
  if (value.dailyTokens && !quotaRemaining(value.dailyTokens)) return uiText("Presupuesto de tokens agotado");
  if ([value.minute,value.minuteTokens,value.concurrent].some(q=>q&&!quotaRemaining(q))) return uiText("Ocupado; espera un momento");
  if (value.available === false) return uiText("Temporalmente no disponible");
  return uiText("Disponible");
}
function record(value: unknown): value is Record<string, any> { return Boolean(value) && typeof value === 'object' && !Array.isArray(value); }
function positiveInteger(value: unknown): value is number { return Number.isSafeInteger(value) && (value as number) > 0; }
function date(value: unknown): boolean { return typeof value === 'string' && Number.isFinite(Date.parse(value)); }
function quota(value: unknown): AssistantQuota | null {
  return record(value) && positiveInteger(value['limit']) && Number.isSafeInteger(value['used']) && value['used'] >= 0
    ? { used: value['used'], limit: value['limit'] } : null;
}
