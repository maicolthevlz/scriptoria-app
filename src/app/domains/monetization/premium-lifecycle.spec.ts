import '@angular/compiler';
import { Injector, computed, runInInjectionContext } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SessionService } from '../../core/services';
import { LocalEcosystemTestService } from '../../core/local-ecosystem-test.service';
import { EntitlementsRepository } from '../../data/repositories/entitlements.repository';
import { PurchaseVerificationRepository } from '../../data/repositories/purchase-verification.repository';
import { BrandOrchestratorService } from '../../shared/motion/brand/brand-orchestrator.service';
import { BillingPort } from './billing.port';
import { BillingIdentityService } from './billing-identity.service';
import { EntitlementsService } from './entitlements.service';
import { PurchaseService } from './purchase.service';
import { resolveEntitlements } from './entitlements.models';

// Exercise actual service methods and Angular signals. Only the automatic
// session effect is suppressed; these tests explicitly trigger each refresh.
vi.mock('@angular/core', async original => ({ ...await original<typeof import('@angular/core')>(),
  effect: () => ({ destroy: () => {} }),
}));
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
}
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('actual Premium lifecycle services', () => {
  it('waits for an existing refresh before reporting purchase/restore entitlements as resolved', async () => {
    const gate = deferred();
    const repository = { load: vi.fn(async () => { await gate.promise; return { entitlements: new Set(['ADS_FREE']), subscription: null }; }) };
    const injector = Injector.create({ providers: [
      { provide: EntitlementsRepository, useValue: repository },
      { provide: SessionService, useValue: { user: () => ({ id: 'fixture' }) } },
      { provide: BillingIdentityService, useValue: {} },
      { provide: LocalEcosystemTestService, useValue: { active: () => false } },
    ] });
    const service = runInInjectionContext(injector, () => new EntitlementsService());
    const first = service.refresh(); let completed = false;
    const second = service.refresh().then(() => { completed = true; });
    await Promise.resolve(); expect(completed).toBe(false);
    gate.resolve(); await Promise.all([first, second]);
    expect(service.has('ADS_FREE')).toBe(true); expect(repository.load).toHaveBeenCalledOnce();
    injector.destroy();
  });
  it.each(['ACTIVE', 'GRACE_PERIOD'] as const)('does not derive %s access beyond the verified period', status => {
    expect(resolveEntitlements({ status, currentPeriodEnd: Date.now() - 1 }).size).toBe(0);
    expect(resolveEntitlements({ status, currentPeriodEnd: null }).size).toBe(0);
  });

  it('expires a temporary server grant without navigation or another user action', async () => {
    vi.useFakeTimers(); vi.setSystemTime(1_800_000_000_000);
    const end = Date.now() + 1000;
    const repository = { load: vi.fn().mockResolvedValue({ entitlements: new Set(['ADS_FREE']),
      subscription: null, entitlementExpiresAt: { ADS_FREE: end } }) };
    const injector = Injector.create({ providers: [
      { provide: EntitlementsRepository, useValue: repository },
      { provide: SessionService, useValue: { user: () => ({ id: 'fixture' }) } },
      { provide: BillingIdentityService, useValue: {} },
      { provide: LocalEcosystemTestService, useValue: { active: () => false } },
    ] });
    const service = runInInjectionContext(injector, () => new EntitlementsService());
    const premium = computed(() => service.has('ADS_FREE'));
    await service.refresh(); expect(premium()).toBe(true);
    repository.load.mockRejectedValue(new Error('offline'));
    await vi.advanceTimersByTimeAsync(1001);
    expect(premium()).toBe(false);
    expect(repository.load).toHaveBeenCalledTimes(2);
  });

  it('cannot finish an old billing identify after logout and bind it back', async () => {
    const first = deferred();
    const adapter = { identify: vi.fn(() => first.promise), logout: vi.fn().mockResolvedValue(undefined) };
    const injector = Injector.create({ providers: [{ provide: BillingPort, useValue: adapter }] });
    const service = runInInjectionContext(injector, () => new BillingIdentityService());
    const bind = service.bind('a'); await Promise.resolve();
    const logout = service.unbind();
    first.resolve(); await Promise.all([bind, logout]);
    expect(service.currentBinding()).toBeNull();
    expect(adapter.logout).toHaveBeenCalledOnce();
  });

  it('serializes two account identifies and logs out before the next identity', async () => {
    const first = deferred(); const calls: string[] = [];
    const adapter = { identify: vi.fn(async (id: string) => { calls.push(id); if (id === 'a') await first.promise; }),
      logout: vi.fn(async () => { calls.push('logout'); }) };
    const injector = Injector.create({ providers: [{ provide: BillingPort, useValue: adapter }] });
    const service = runInInjectionContext(injector, () => new BillingIdentityService());
    const a = service.bind('a'); await Promise.resolve(); const b = service.bind('b');
    first.resolve(); await Promise.all([a, b]);
    expect(calls).toEqual(['a', 'logout', 'b']); expect(service.currentBinding()).toBe('b');
  });

  it('restores receipts sequentially so their per-user revision fences do not supersede each other', async () => {
    const first = deferred(); const started: string[] = [];
    const verify = vi.fn(async (token: string) => { started.push(token); if (token === 'old') await first.promise; return true; });
    const injector = Injector.create({ providers: [
      { provide: BillingPort, useValue: { isAvailable: async () => true, restore: async () => ['old', 'new'] } },
      { provide: EntitlementsService, useValue: { refresh: vi.fn(), unavailable: () => false } },
      { provide: PurchaseVerificationRepository, useValue: { verifyGooglePlayPurchase: verify } },
      { provide: BrandOrchestratorService, useValue: {} },
    ] });
    const service = runInInjectionContext(injector, () => new PurchaseService());
    const restoring = service.restore();
    for (let i = 0; i < 5; i++) await Promise.resolve();
    expect(started).toEqual(['old']); first.resolve(); await restoring;
    expect(started).toEqual(['old', 'new']); expect(service.phase()).toBe('DONE');
  });
});
