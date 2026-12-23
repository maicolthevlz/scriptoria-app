import '@angular/compiler';
import { signal } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { RewardPersonalizationService } from './reward-personalization.service';
import { EquippedRewards, RewardDefinition, RewardKind, RewardLibrary } from './gamification.models';

function theme(id: string, kind: RewardKind = 'THEME'): RewardDefinition {
  return { id, key: id, name: id, description: '', icon: 'star', rarity: 'RARE', kind,
    unlockRule: 'LEVEL', unlockValue: 8, config: { token: id }, origin: 'LEVEL', requirement: null,
    isPermanent: true, availableFrom: null, availableUntil: null, sortOrder: 1, previewAssetKey: null, unlockAchievementKey: null };
}
function loadout(userId = 'a'): EquippedRewards {
  return { userId, themeId: null, writerStyleId: null, profileFrameId: null, profileBackgroundId: null,
    badgeId: null, iconId: null, fontId: null, updatedAt: '2026-10-12' };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => resolve = done);
  return { promise, resolve };
}
function setup() {
  let userId = 'a';
  const definitions = [theme('forest'), theme('parchment')];
  const library: RewardLibrary = { definitions, equipped: loadout(), unlocked: definitions.map(r => ({ userId, rewardId: r.id, unlockedAt: '2026-10-12', expiresAt: null })) };
  const service = Object.create(RewardPersonalizationService.prototype) as RewardPersonalizationService;
  const repository = { equipReward: vi.fn(async (_id: string, _kind: RewardKind, id: string | null) => ({ ...loadout(), themeId: id })),
    getRewardLibrary: vi.fn(async () => library), refreshStats: vi.fn() };
  const apply = vi.fn();
  Object.assign(service, { sessions: { user: () => ({ id: userId }) }, boundUserId: 'a', bindRevision: 1,
    loadoutRevision: 0, readRevision: 0, repository, localTest: { active: () => false, cachedLibrary: () => null, decorateLibrary: (value: RewardLibrary) => value },
    library: signal(library), loading: signal(false), savingKind: signal(null), error: signal(null), avatarOverrideId: signal(null),
    isUnlocked: (id: string) => service.library()?.unlocked.some(r => r.rewardId === id) ?? false,
    applyEquippedRewards: apply, writeAvatarOverride: vi.fn(), randomThemeOn: () => false });
  return { service, definitions, library, repository, apply, account: (id: string) => { userId = id; } };
}
describe('real shared reward loadout', () => {
  it('equips, switches, reloads and clears a theme without changing ownership', async () => {
    const { service, definitions, repository, apply } = setup();
    await service.equip(definitions[0]);expect(service.isEquipped(definitions[0])).toBe(true);
    await service.equip(definitions[1]);expect(service.isEquipped(definitions[0])).toBe(false);
    expect(service.isEquipped(definitions[1])).toBe(true);
    repository.getRewardLibrary.mockResolvedValue(service.library()!);
    await service.reload({ syncStats: false });expect(service.isEquipped(definitions[1])).toBe(true);
    await service.equip(definitions[1]);expect(service.library()!.equipped.themeId).toBeNull();
    expect(service.library()!.unlocked).toHaveLength(2);expect(apply).toHaveBeenCalledTimes(3);
    expect(repository.equipReward.mock.calls.map(call => call[2])).toEqual(['forest', 'parchment', null]);
  });
  it('blocks locked rewards and duplicate pending equip calls', async () => {
    const { service, definitions, repository } = setup();const pending = deferred<EquippedRewards>();
    await service.equip(theme('locked'));expect(repository.equipReward).not.toHaveBeenCalled();
    repository.equipReward.mockReturnValue(pending.promise);const task = service.equip(definitions[0]);
    await service.equip(definitions[1]);expect(repository.equipReward).toHaveBeenCalledOnce();
    pending.resolve({ ...loadout(), themeId: 'forest' });await task;
  });
  it('does not replace a new equip with a catalog read started before it', async () => {
    const { service, definitions, repository, library } = setup();const pending = deferred<RewardLibrary>();
    repository.getRewardLibrary.mockReturnValue(pending.promise);const read = service.reload({ syncStats: false });
    await service.equip(definitions[0]);pending.resolve(library);await read;
    expect(service.library()!.equipped.themeId).toBe('forest');expect(service.loading()).toBe(false);
  });
  it('rejects an equip response and error after account change', async () => {
    const { service, definitions, repository, account, apply } = setup();const pending = deferred<EquippedRewards>();
    repository.equipReward.mockReturnValue(pending.promise);const task = service.equip(definitions[0]);
    account('b');const b = { definitions: [], unlocked: [], equipped: loadout('b') };service.library.set(b);service.savingKind.set('FONT');
    pending.resolve({ ...loadout(), themeId: 'forest' });await task;
    expect(service.library()).toBe(b);expect(service.savingKind()).toBe('FONT');expect(apply).not.toHaveBeenCalled();
    expect(service.isEquipped(definitions[0])).toBe(false);
  });
  it('preserves the active theme on persistence failure', async () => {
    const { service, definitions, repository } = setup();await service.equip(definitions[0]);
    repository.equipReward.mockRejectedValue(new Error('offline'));await service.equip(definitions[1]);
    expect(service.isEquipped(definitions[0])).toBe(true);expect(service.error()).toBeTruthy();expect(service.savingKind()).toBeNull();
  });
  it('adopts a successful equip without reverting catalog updates received during the save', async () => {
    const { service, definitions, repository } = setup();const pending = deferred<EquippedRewards>();
    repository.equipReward.mockReturnValue(pending.promise);const task = service.equip(definitions[0]);
    service.library.update(value => ({ ...value!, definitions: [...value!.definitions, theme('new-theme')] }));
    pending.resolve({ ...loadout(), themeId: 'forest' });await task;
    expect(service.library()!.definitions).toHaveLength(3);expect(service.isEquipped(definitions[0])).toBe(true);
  });
  it('keeps the latest same-account catalog when two reloads finish out of order', async () => {
    const {service,repository,library}=setup();const old=deferred<RewardLibrary>(),fresh=deferred<RewardLibrary>();
    repository.getRewardLibrary.mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise);
    const a=service.reload({syncStats:false}),b=service.reload({syncStats:false});
    const latest={...library,definitions:[...library.definitions,theme('new-theme')]};fresh.resolve(latest);await b;
    old.resolve(library);await a;expect(service.library()).toBe(latest);
  });
  it('persists reward-backed gallery avatars through the same loadout RPC', async () => {
    const { service, repository } = setup();const avatar = theme('avatar', 'ICON');
    service.library.update(value => ({ ...value!, definitions: [avatar], unlocked: [{ userId: 'a', rewardId: avatar.id, unlockedAt: '2026-10-12', expiresAt: null }] }));
    Object.assign(service, { avatarAssetReward: () => avatar, isAvatarAssetUnlocked: () => true });
    repository.equipReward.mockResolvedValue({ ...loadout(), iconId: avatar.id });
    await service.equipAvatarAsset('avatar-07-viajero');
    expect(repository.equipReward).toHaveBeenCalledWith('a', 'ICON', avatar.id);
    expect(service.library()!.equipped.iconId).toBe(avatar.id);
    // Null selection is the shared clear path, not an independent gallery inventory.
    repository.equipReward.mockResolvedValue(loadout());await service.equipAvatarAsset(null);
    expect(repository.equipReward).toHaveBeenCalledWith('a', 'ICON', null);expect(service.library()!.equipped.iconId).toBeNull();
  });
  it('stops the existing rotation before applying a fixed theme', async () => {
    const {service,definitions,repository}=setup();let active=true;
    const stop=vi.fn(async()=>{active=false;});Object.assign(service,{randomThemeOn:()=>active,stopRandomTheme:stop});
    await service.equip(definitions[0]);expect(stop).toHaveBeenCalledOnce();expect(repository.equipReward).toHaveBeenCalledWith('a','THEME','forest');
  });
});
