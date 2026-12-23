import '@angular/compiler';
import { signal } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { MascotService } from './mascot.service';
import { MascotProfile } from './mascot.models';

const pet = (userId: string): MascotProfile => ({ userId, mascotKey: 'LUMA', nickname: null, state: 'HATCHED', stage: 1,
  affinity: 0, equippedAccessories: [], equippedAccessoryId: null, unlockedAt: null, updatedAt: '2026-10-12' });
function setup() {
  let id = 'a', finish!: (value: MascotProfile) => void;
  const controller = Object.create(MascotService.prototype) as MascotService;
  const repository = { equipEquipment: vi.fn(() => new Promise<MascotProfile>(done => finish = done)), list: vi.fn(async () => [pet('b')]) };
  Object.assign(controller, { sessions: { user: () => ({ id }) }, boundUserId: 'a', accountRevision: 1, hatchQueue: [],
    repository, localTest: { active: () => false, decorateMascots: (value: MascotProfile[]) => value },
    profiles: signal([pet('a')]), loading: signal(false), saving: signal(false), hatching: signal(null), error: signal(null),
    pendingHatch: signal(null), visualVariants: signal({ LUMA: 'idle-front', FOLIO: 'idle-front' }),
    react: vi.fn(), clearReactionTimers: vi.fn(), queueUnseenHatches: vi.fn() });
  return { controller, repository, change: () => { id = 'b'; }, finish: (value: MascotProfile) => finish(value) };
}
describe('mascot equipment uses the current account', () => {
  it('hides old equipment immediately and discards late equip responses', async () => {
    const s = setup();const task = s.controller.equipAccessory('LUMA', 'stars', 'AURA');
    s.change();expect(s.controller.profile('LUMA')).toBeNull();
    await s.controller.initialize();s.finish({ ...pet('a'), equippedAccessories: [{ slot: 'AURA', rewardId: 'stars' }] });
    expect(await task).toBe(false);expect(s.controller.profiles()[0].userId).toBe('b');expect(s.controller.isAccessoryEquipped('stars')).toBe(false);
  });
  it('allows the new account to initialize while the previous account was loading', async () => {
    const s = setup();s.controller.loading.set(true);s.change();await s.controller.initialize();
    expect(s.repository.list).toHaveBeenCalledOnce();expect(s.controller.profiles()[0].userId).toBe('b');expect(s.controller.loading()).toBe(false);
  });
});
