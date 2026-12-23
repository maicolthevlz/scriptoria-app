import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';

import { environment } from '../../environments/environment';
import { SessionService } from './services';
import {
  EMPTY_EQUIPPED_REWARDS,
  EquippedRewards,
  RewardKind,
  RewardLibrary,
} from '../domains/gamification/gamification.models';
import { InkLedgerEntry, InkWallet } from '../domains/economy/ink.models';
import {
  MascotEquippedItem,
  MascotEquipmentSlot,
  MascotKey,
  MascotProfile,
  withMascotEquipmentSlot,
} from '../domains/mascots/mascot.models';
import {
  completeLocalTestMascotCatalog,
  hasCompleteLocalTestMascotCatalog,
} from '../domains/mascots/mascot-equipment.catalog';

const STORAGE_PREFIX = 'scriptoria.local-ecosystem-test.v1';
const TEST_INK_BALANCE = 50_000;
const LOCAL_TEST_STATE_VERSION = 3;

type LoadoutKind = Exclude<RewardKind, 'MASCOT_ACCESSORY' | 'FEATURE'>;
type RewardSlot = Exclude<keyof EquippedRewards, 'userId' | 'updatedAt'>;

const SLOT_BY_KIND: Readonly<Record<LoadoutKind, RewardSlot>> = {
  THEME: 'themeId',
  WRITER_STYLE: 'writerStyleId',
  PROFILE_FRAME: 'profileFrameId',
  PROFILE_BACKGROUND: 'profileBackgroundId',
  BADGE: 'badgeId',
  ICON: 'iconId',
  FONT: 'fontId',
};

interface LocalTestMascot {
  readonly state: MascotProfile['state'];
  readonly nickname: string | null;
  readonly equippedAccessories: readonly MascotEquippedItem[];
  readonly equippedAccessoryId: string | null;
  readonly unlockedAt: string | null;
}

interface LocalEcosystemTestState {
  /** Storage version is intentionally numeric so an in-memory older sandbox can self-heal. */
  readonly version: number;
  readonly userId: string;
  readonly active: true;
  readonly activatedAt: string;
  readonly inkBalance: number;
  readonly definitions: RewardLibrary['definitions'];
  readonly equipped: EquippedRewards;
  readonly mascots: Readonly<Record<MascotKey, LocalTestMascot>>;
}

/**
 * Device-local sandbox used only by non-production builds.
 *
 * It never grants a server entitlement or writes protected Supabase rows. It
 * overlays the real catalog so QA can exercise every renderer, loadout slot,
 * companion and birth flow even when manager-only RPCs are not deployed.
 */
@Injectable({ providedIn: 'root' })
export class LocalEcosystemTestService {
  private readonly sessions = inject(SessionService);
  private readonly state = signal<LocalEcosystemTestState | null>(null);
  private boundUserId: string | null | undefined;

  readonly active = computed(() => {
    const userId = this.sessions.user()?.id ?? null;
    const current = this.state();
    return !environment.production && Boolean(userId && current?.active && current.userId === userId);
  });

  constructor() {
    effect(() => {
      if (!this.sessions.ready()) return;
      const userId = this.sessions.user()?.id ?? null;
      untracked(() => this.bind(userId));
    });
  }

  activate(userId: string, library: RewardLibrary): LocalEcosystemTestState {
    if (environment.production) throw new Error('local_test_mode_disabled');
    this.bind(userId);
    const previous = this.state() ?? readStored(userId);
    const now = new Date().toISOString();
    const equipped = normalizeEquipped(
      previous?.userId === userId ? previous.equipped : library.equipped,
      userId,
      now,
    );
    const next: LocalEcosystemTestState = {
      version: LOCAL_TEST_STATE_VERSION,
      userId,
      active: true,
      activatedAt: now,
      inkBalance: TEST_INK_BALANCE,
      definitions: library.definitions,
      equipped,
      // Preparing the laboratory restores the birth flows and removes prior
      // loadouts. Otherwise a legacy overlay can appear on a newly hatched pet.
      mascots: {
        LUMA: resetLocalMascot(previous?.mascots.LUMA),
        FOLIO: resetLocalMascot(previous?.mascots.FOLIO),
      },
    };
    this.commit(next);
    return next;
  }

  decorateLibrary(library: RewardLibrary, userId: string): RewardLibrary {
    this.bind(userId);
    let current = this.state();
    if (!this.isStateActive(current, userId)) return library;

    const source = completeLocalTestMascotCatalog(library);
    const savedCatalogWasIncomplete = !hasCompleteLocalTestMascotCatalog(current.definitions);

    // The sandbox is a local entitlement overlay, not a catalog snapshot.
    // Refresh the saved definitions whenever the server sends a newer catalog.
    // Version 1/2 state used a single accessory id and must not restore an old
    // composite visual after the slot-based equipment migration.
    if (source.definitions.length && (
      current.version !== LOCAL_TEST_STATE_VERSION
      || !catalogMatches(current.definitions, source.definitions)
    )) {
      current = {
        ...current,
        version: LOCAL_TEST_STATE_VERSION,
        definitions: source.definitions,
        mascots: current.version === LOCAL_TEST_STATE_VERSION && !savedCatalogWasIncomplete
          ? current.mascots
          : clearLegacyMascotEquipment(current.mascots),
      };
      this.commit(current);
    }
    const resolved = source.definitions.length
      ? source
      : { ...source, definitions: [...current.definitions] };
    return unlockCompleteLocalCatalog(resolved, userId, current.activatedAt, current.equipped);
  }

  cachedLibrary(userId: string): RewardLibrary | null {
    this.bind(userId);
    const current = this.state();
    if (!this.isStateActive(current, userId) || !current.definitions.length) return null;
    return unlockCompleteLocalCatalog({
      definitions: [...current.definitions],
      unlocked: [],
      equipped: current.equipped,
    }, userId, current.activatedAt, current.equipped);
  }

  equipReward(kind: LoadoutKind, rewardId: string | null, fallback: EquippedRewards): EquippedRewards {
    const userId = this.sessions.user()?.id ?? fallback.userId;
    const current = this.state();
    if (!this.isStateActive(current, userId)) return fallback;
    const now = new Date().toISOString();
    const equipped = withLocalTestRewardEquipped(current.equipped, kind, rewardId, userId, now);
    this.commit({ ...current, equipped });
    return equipped;
  }

  decorateWallet(wallet: InkWallet, userId: string): InkWallet {
    this.bind(userId);
    const current = this.state();
    if (!this.isStateActive(current, userId)) return wallet;
    return {
      userId,
      balance: current.inkBalance,
      lifetimeEarned: Math.max(wallet.lifetimeEarned, TEST_INK_BALANCE),
      lifetimeSpent: wallet.lifetimeSpent,
      updatedAt: current.activatedAt,
    };
  }

  decorateLedger(ledger: readonly InkLedgerEntry[], userId: string): readonly InkLedgerEntry[] {
    this.bind(userId);
    const current = this.state();
    if (!this.isStateActive(current, userId)) return ledger;
    const id = `local-test-catalog:${userId}:${current.activatedAt}`;
    if (ledger.some(entry => entry.id === id)) return ledger;
    return [{
      id,
      direction: 'EARN',
      amount: TEST_INK_BALANCE,
      reason: 'CATALOGO_PRUEBAS',
      balanceAfter: current.inkBalance,
      metadata: { localTest: true },
      createdAt: current.activatedAt,
    }, ...ledger];
  }

  decorateMascots(profiles: readonly MascotProfile[], userId: string): MascotProfile[] {
    this.bind(userId);
    const current = this.state();
    if (!this.isStateActive(current, userId)) return [...profiles];
    return (['LUMA', 'FOLIO'] as const).map(key => this.mascotProfile(current, key));
  }

  hatchMascot(mascot: MascotKey): MascotProfile | null {
    const current = this.state();
    const userId = this.sessions.user()?.id ?? null;
    if (!this.isStateActive(current, userId)) return null;
    const now = new Date().toISOString();
    const mascots = {
      ...current.mascots,
      [mascot]: {
        ...current.mascots[mascot],
        state: 'HATCHED' as const,
        unlockedAt: now,
      },
    };
    const next = { ...current, mascots };
    this.commit(next);
    return this.mascotProfile(next, mascot);
  }

  equipMascotAccessory(
    mascot: MascotKey,
    rewardId: string | null,
    slot: MascotEquipmentSlot,
  ): MascotProfile | null {
    const current = this.state();
    const userId = this.sessions.user()?.id ?? null;
    if (!this.isStateActive(current, userId)) return null;
    const previous = current.mascots[mascot];
    const equippedAccessories = withMascotEquipmentSlot(previous.equippedAccessories, slot, rewardId);
    const mascots = {
      ...current.mascots,
      [mascot]: {
        ...previous,
        equippedAccessories,
        equippedAccessoryId: rewardId ?? equippedAccessories.at(-1)?.rewardId ?? null,
      },
    };
    const next = { ...current, mascots };
    this.commit(next);
    return this.mascotProfile(next, mascot);
  }

  renameMascot(mascot: MascotKey, nickname: string | null): MascotProfile | null {
    const current = this.state();
    const userId = this.sessions.user()?.id ?? null;
    if (!this.isStateActive(current, userId)) return null;
    const mascots = {
      ...current.mascots,
      [mascot]: { ...current.mascots[mascot], nickname },
    };
    const next = { ...current, mascots };
    this.commit(next);
    return this.mascotProfile(next, mascot);
  }

  private mascotProfile(state: LocalEcosystemTestState, mascot: MascotKey): MascotProfile {
    const saved = state.mascots[mascot];
    return {
      userId: state.userId,
      mascotKey: mascot,
      nickname: saved.nickname ?? null,
      state: saved.state,
      stage: saved.state === 'HATCHED' ? 3 : 0,
      affinity: saved.state === 'HATCHED' ? 1_000 : 0,
      equippedAccessories: saved.equippedAccessories,
      equippedAccessoryId: saved.equippedAccessoryId,
      unlockedAt: saved.unlockedAt,
      updatedAt: state.activatedAt,
    };
  }

  private bind(userId: string | null): void {
    if (this.boundUserId === userId) return;
    this.boundUserId = userId;
    // A persisted QA overlay must never look like purchases on the next visit.
    // Activation remains explicit and lasts only for the current app session.
    this.state.set(null);
  }

  private isStateActive(
    state: LocalEcosystemTestState | null,
    userId: string | null,
  ): state is LocalEcosystemTestState {
    return !environment.production && Boolean(userId && state?.active && state.userId === userId);
  }

  private commit(state: LocalEcosystemTestState): void {
    this.boundUserId = state.userId;
    this.state.set(state);
    try {
      localStorage.setItem(storageKey(state.userId), JSON.stringify(state));
    } catch {
      // Private mode still gets an in-memory sandbox for this session.
    }
  }
}

export function unlockCompleteLocalCatalog(
  library: RewardLibrary,
  userId: string,
  unlockedAt: string,
  equipped: EquippedRewards,
): RewardLibrary {
  const owned = new Map(library.unlocked.map(item => [item.rewardId, item]));
  return {
    definitions: library.definitions,
    unlocked: library.definitions.map(reward => ({
      userId,
      rewardId: reward.id,
      unlockedAt: owned.get(reward.id)?.unlockedAt ?? unlockedAt,
      expiresAt: null,
      reward,
    })),
    equipped: normalizeEquipped(equipped, userId, equipped.updatedAt ?? unlockedAt),
  };
}

export function withLocalTestRewardEquipped(
  equipped: EquippedRewards,
  kind: LoadoutKind,
  rewardId: string | null,
  userId: string,
  updatedAt: string,
): EquippedRewards {
  return {
    ...normalizeEquipped(equipped, userId, updatedAt),
    [SLOT_BY_KIND[kind]]: rewardId,
    updatedAt,
  };
}

function normalizeEquipped(
  equipped: EquippedRewards | undefined,
  userId: string,
  updatedAt: string,
): EquippedRewards {
  return { ...EMPTY_EQUIPPED_REWARDS, ...equipped, userId, updatedAt };
}

function storageKey(userId: string): string {
  return `${STORAGE_PREFIX}:${userId}`;
}

function readStored(userId: string): LocalEcosystemTestState | null {
  try {
    const raw = localStorage.getItem(storageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Omit<Partial<LocalEcosystemTestState>, 'version'> & { version?: number };
    if ((parsed.version !== 1 && parsed.version !== 2 && parsed.version !== LOCAL_TEST_STATE_VERSION)
      || parsed.userId !== userId || parsed.active !== true
      || !Array.isArray(parsed.definitions) || !parsed.equipped
      || !parsed.mascots?.LUMA || !parsed.mascots?.FOLIO) return null;
    const retainsSlotLoadout = parsed.version === LOCAL_TEST_STATE_VERSION;
    return {
      ...parsed,
      version: LOCAL_TEST_STATE_VERSION,
      mascots: {
        LUMA: normalizeLocalMascot(parsed.mascots.LUMA, retainsSlotLoadout),
        FOLIO: normalizeLocalMascot(parsed.mascots.FOLIO, retainsSlotLoadout),
      },
    } as LocalEcosystemTestState;
  } catch {
    return null;
  }
}

function resetLocalMascot(previous: LocalTestMascot | undefined): LocalTestMascot {
  return {
    state: 'EGG',
    nickname: previous?.nickname ?? null,
    equippedAccessories: [],
    equippedAccessoryId: null,
    unlockedAt: null,
  };
}

function normalizeLocalMascot(
  mascot: LocalTestMascot,
  retainsSlotLoadout: boolean,
): LocalTestMascot {
  return {
    state: mascot.state === 'HATCHED' ? 'HATCHED' : 'EGG',
    nickname: mascot.nickname ?? null,
    equippedAccessories: retainsSlotLoadout && Array.isArray(mascot.equippedAccessories)
      ? mascot.equippedAccessories.filter(item =>
        typeof item?.rewardId === 'string'
        && ['HEAD', 'FACE', 'NECK', 'BODY', 'BACK', 'HAND', 'AURA'].includes(item?.slot))
      : [],
    equippedAccessoryId: retainsSlotLoadout ? mascot.equippedAccessoryId ?? null : null,
    unlockedAt: mascot.unlockedAt ?? null,
  };
}

function clearLegacyMascotEquipment(
  mascots: Readonly<Record<MascotKey, LocalTestMascot>>,
): Readonly<Record<MascotKey, LocalTestMascot>> {
  return {
    LUMA: { ...mascots.LUMA, equippedAccessories: [], equippedAccessoryId: null },
    FOLIO: { ...mascots.FOLIO, equippedAccessories: [], equippedAccessoryId: null },
  };
}

function catalogMatches(
  saved: RewardLibrary['definitions'],
  fresh: RewardLibrary['definitions'],
): boolean {
  return saved.length === fresh.length
    && saved.every((definition, index) => definition.id === fresh[index]?.id);
}
