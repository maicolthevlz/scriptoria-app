import '@angular/compiler';
import { Injector, runInInjectionContext, signal } from '@angular/core';
import { afterEach, expect, it, vi } from 'vitest';
import { PremiumThemeService } from './premium-theme.service';
import { GlobalSettingsService } from '../settings/global-settings.service';
import { EntitlementsService } from '../monetization/entitlements.service';
import { RewardPersonalizationService } from '../gamification/reward-personalization.service';
import { SessionService } from '../../core/services';
import { SoundService } from '../../shared/sound/sound.service';
const m = vi.hoisted(() => ({ effects: [] as (() => void)[] }));
vi.mock('@angular/core', async original => ({ ...await original<typeof import('@angular/core')>(),
  effect: (callback: () => void) => { m.effects.push(callback); return { destroy: () => {} }; },
}));
afterEach(() => { vi.unstubAllGlobals(); m.effects = []; });
it('suspends the palette at expiry without deleting saved colors or preset selection; renewal reapplies it', () => {
  const items = new Map<string, string>(), properties = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => items.set(key, value), removeItem: (key: string) => items.delete(key) });
  vi.stubGlobal('document', { documentElement: { dataset: {}, style: {
    setProperty: (key: string, value: string) => properties.set(key, value), removeProperty: (key: string) => properties.delete(key),
  } } });
  let supporter = true;
  const settings = signal<Record<string, unknown>>({});
  const update = vi.fn((patch: Record<string, unknown>) => settings.update(previous => ({ ...previous, ...patch })));
  const injector = Injector.create({ providers: [
    { provide: GlobalSettingsService, useValue: { settings, update, reapplyToDocument: vi.fn() } },
    { provide: EntitlementsService, useValue: { resolved: () => true, isSupporter: () => supporter } },
    { provide: RewardPersonalizationService, useValue: {} },
    { provide: SessionService, useValue: { user: () => ({ id: 'fixture' }) } },
    { provide: SoundService, useValue: {} },
  ] });
  const service = runInInjectionContext(injector, () => new PremiumThemeService());
  const preset = service.create('My preserved colors'); service.apply(preset);
  const saved = new Map(items), palette = settings()['customTheme']; update.mockClear();
  supporter = false; m.effects.forEach(callback => callback());
  expect(service.activePresetId()).toBe(preset.id);
  expect(service.presets()).toHaveLength(1); expect(new Map(items)).toEqual(saved);
  expect(settings()['customTheme']).toEqual(palette); expect(update).not.toHaveBeenCalled();
  expect(properties.has('--scr-bg')).toBe(false);
  supporter = true; m.effects.forEach(callback => callback());
  expect(properties.get('--scr-accent')).toBe(preset.colors.accent);
});
