import '@angular/compiler';
import { DestroyRef, Injector, runInInjectionContext, signal, SimpleChange } from '@angular/core';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { RewardsVaultPage } from './rewards-vault.page';
import { RewardVaultComponent } from './reward-vault.component';
import { RewardPersonalizationService } from './reward-personalization.service';

// Node cannot resolve Ionic's directory import. Routing is tested independently;
// the real Ionic surface is exercised by the isolated browser regression.
vi.mock('@ionic/angular/standalone', () => ({ IonContent: class {} }));

function setup(vista: string | null = null) {
  const params = new BehaviorSubject(convertToParamMap(vista ? { vista } : {}));
  const route = { snapshot: { queryParamMap: params.value }, queryParamMap: params.asObservable() };
  const navigate = vi.fn().mockResolvedValue(true);
  const injector = Injector.create({ providers: [
    { provide: ActivatedRoute, useValue: route },
    { provide: Router, useValue: { navigate } },
    { provide: RewardPersonalizationService, useValue: { library: signal(null) } },
    { provide: DestroyRef, useValue: { onDestroy: vi.fn(() => () => {}) } },
  ] });
  const page = runInInjectionContext(injector, () => new RewardsVaultPage());
  return { page, params, route, navigate };
}

describe('store navigation without recreating the vault', () => {
  it('opens the store directly, including reload from its URL', () => {
    expect(setup('tienda').page.activeView()).toBe('STORE');
    expect(setup().page.activeView()).toBe('COLLECTION');
    expect(setup('niveles').page.activeView()).toBe('LEVELS');
  });

  it('switches Collection → Store → Levels → Collection on the reused page', () => {
    const { page, params } = setup();
    params.next(convertToParamMap({ vista: 'tienda' }));
    expect(page.activeView()).toBe('STORE');
    params.next(convertToParamMap({ vista: 'niveles' }));
    expect(page.activeView()).toBe('LEVELS');
    params.next(convertToParamMap({}));
    expect(page.activeView()).toBe('COLLECTION');
  });

  it('updates the URL on tabs so history and sidebar agree', () => {
    const { page, navigate, route } = setup();
    page.changeView('STORE');
    expect(navigate).toHaveBeenLastCalledWith([], { relativeTo: route, queryParams: { vista: 'tienda' }, queryParamsHandling: 'merge' });
    page.changeView('LEVELS');
    expect(navigate).toHaveBeenLastCalledWith([], { relativeTo: route, queryParams: { vista: 'niveles' }, queryParamsHandling: 'merge' });
    page.changeView('COLLECTION');
    expect(navigate).toHaveBeenLastCalledWith([], { relativeTo: route, queryParams: { vista: null }, queryParamsHandling: 'merge' });
  });

  it('refreshes the existing child view without loading or mutating inventory again', () => {
    const component = Object.create(RewardVaultComponent.prototype) as RewardVaultComponent;
    let requested = 'STORE';
    Object.assign(component, { initialView: () => requested, view: signal('COLLECTION'), rewardPage:signal(3) });
    component.ngOnChanges({ initialView: new SimpleChange('COLLECTION', 'STORE', false) });
    expect(component.view()).toBe('STORE');
    requested = 'COLLECTION';
    component.ngOnChanges({ initialView: new SimpleChange('STORE', 'COLLECTION', false) });
    expect(component.view()).toBe('COLLECTION');
  });
});
