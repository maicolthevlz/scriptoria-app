import '@angular/compiler';
import { signal } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { GlobalSettingsService } from './global-settings.service';
import { DEFAULT_GLOBAL_SETTINGS } from './global-settings.models';

describe('ambience preference account isolation', () => {
  function setup() {
    let userId = 'a', finish!: (value: Record<string, unknown>) => void;
    const service = Object.create(GlobalSettingsService.prototype) as GlobalSettingsService;
    const profileSettings = { getPreferences: vi.fn(() => new Promise<Record<string, unknown>>(done => finish = done)), updatePreferences: vi.fn() };
    const pushPreferences = { publish: vi.fn() }, apply = vi.fn(), write = vi.fn();
    Object.assign(service, { sessions: { user: () => ({ id: userId }) }, bindGeneration: 1, boundUserId: 'a',
      currentSnapshot: { version: 1, updatedAt: '2026-10-12', settings: { ...DEFAULT_GLOBAL_SETTINGS, ambienceEnabled: true } },
      profileSettings, pushPreferences, settings: signal(DEFAULT_GLOBAL_SETTINGS), persistenceState: signal('local'), persistenceMessage: signal(''),
      applyToDocument: apply, writeLocal: write, persistInFlight: false, persistQueued: false });
    const change = () => { userId = 'b';Object.assign(service, { bindGeneration: 2, boundUserId: 'b' }); };
    return { service, profileSettings, pushPreferences, apply, write, change, finish: (value: Record<string, unknown>) => finish(value) };
  }
  it('discards old remote settings rather than writing them into a new account', async () => {
    const s = setup();const task = (s.service as any).loadRemote('a', 1, null);
    s.change();s.finish({ theme: 'LIGHT', ambienceEnabled: true });await task;
    expect(s.apply).not.toHaveBeenCalled();expect(s.write).not.toHaveBeenCalled();expect(s.service.settings().ambienceEnabled).toBe(false);
  });
  it('does not write or mirror old preferences after the account changes during a read', async () => {
    const s = setup();const task = s.service.flush();s.change();s.finish({ theme: 'dark' });await task;
    expect(s.profileSettings.updatePreferences).not.toHaveBeenCalled();expect(s.pushPreferences.publish).not.toHaveBeenCalled();
  });
  it('does not publish or mark the new account synced when an old write completes', async () => {
    const s=setup();let finish!:()=>void;
    s.profileSettings.getPreferences.mockResolvedValue({theme:'dark'});
    s.profileSettings.updatePreferences.mockImplementation(()=>new Promise<void>(done=>finish=done));
    const task=s.service.flush();await vi.waitFor(()=>expect(s.profileSettings.updatePreferences).toHaveBeenCalledOnce());
    s.change();s.service.persistenceState.set('loading');finish();await task;
    expect(s.pushPreferences.publish).not.toHaveBeenCalled();expect(s.service.persistenceState()).toBe('loading');
  });
});
