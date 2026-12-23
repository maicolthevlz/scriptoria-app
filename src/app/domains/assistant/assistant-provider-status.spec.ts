import { describe, expect, it } from 'vitest';
import { parseAssistantProviderStatus, providerCapacityLabel, quotaBarValue, quotaRemaining } from './assistant-provider-status';
import { WRITING_ASSISTANT_ACTIONS } from './writing-assistant.models';

function fixture() {
  const budget = { used: 1, limit: 5 };
  return { quotaVersion:2, checkedAt: new Date().toISOString(), plan: 'FREE', enabled: true,
    userDaily: budget, userMonthly: budget, userRequests: budget, userMinute: budget, userHour: budget,
    globalDaily: budget, globalMonthly: budget, actionCosts: Object.fromEntries(WRITING_ASSISTANT_ACTIONS.map(action => [action.id, 1])),
    providers: ['GEMINI', 'GROQ', 'CLOUDFLARE_AI'].map(provider => ({ provider, model: 'free-model', premium_model: 'premium-model',
      configured: true, retryAt: null, daily: budget, monthly: budget, minute: budget,
      dailyTokens: budget, minuteTokens: budget, concurrent: budget, secret: 'must-not-survive' })),
  };
}
describe('provider usage projection', () => {
  it('uses real counters and selects the entitled model, discarding unknown fields', () => {
    const raw = fixture();
    const status = parseAssistantProviderStatus(raw)!;
    expect(status.providers).toHaveLength(3);
    expect(status.providers[0].daily).toEqual({ used: 1, limit: 5 });
    expect(JSON.stringify(status)).not.toContain('must-not-survive');
    expect(parseAssistantProviderStatus({ ...raw, plan: 'PREMIUM' })?.providers[0].model).toBe('premium-model');
  });
  it.each(['missing-provider', 'duplicate-provider', 'missing-counter', 'invalid-counter', 'bad-date', 'missing-cost'])('rejects incomplete or misleading data: %s', scenario => {
    const raw: any = fixture();
    if (scenario === 'missing-provider') raw.providers.pop();
    if (scenario === 'duplicate-provider') raw.providers[1] = raw.providers[0];
    if (scenario === 'missing-counter') delete raw.userDaily;
    if (scenario === 'invalid-counter') raw.providers[0].daily = { used: -1, limit: 0 };
    if (scenario === 'bad-date') raw.checkedAt = 'not-a-date';
    if (scenario === 'missing-cost') delete raw.actionCosts.REVIEW;
    expect(parseAssistantProviderStatus(raw)).toBeNull();
  });
  it('clamps rendering but preserves over-budget server counters', () => {
    expect(quotaRemaining({ used: 9, limit: 5 })).toBe(0);
    expect(quotaBarValue({ used: 9, limit: 5 })).toBe(5);
  });
  it('distinguishes configuration, circuit, daily/monthly/token limits and congestion', () => {
    const capacity = parseAssistantProviderStatus(fixture())!.providers[0];
    expect(providerCapacityLabel(capacity)).toBe('Disponible');
    expect(providerCapacityLabel({ ...capacity, configured: false })).toBe('No habilitado');
    expect(providerCapacityLabel({ ...capacity, retryAt: new Date(Date.now() + 10000).toISOString() })).toContain('Pausado');
    expect(providerCapacityLabel({ ...capacity, daily: { used: 5, limit: 5 } })).toContain('diario');
    expect(providerCapacityLabel({ ...capacity, monthly: { used: 5, limit: 5 } })).toContain('mensual');
    expect(providerCapacityLabel({ ...capacity, dailyTokens: { used: 5, limit: 5 } })).toContain('tokens');
    expect(providerCapacityLabel({ ...capacity, minute: { used: 5, limit: 5 } })).toContain('Ocupado');
    expect(providerCapacityLabel({ ...capacity, concurrent: { used: 5, limit: 5 } })).toContain('Ocupado');
  });
});
