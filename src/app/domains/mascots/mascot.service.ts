import {uiText} from '../../shared/i18n/ui-locale';
import { Injectable, computed, effect, inject, signal } from '@angular/core';

import { SessionService } from '../../core/services';
import { MascotRepository } from '../../data/repositories/mascot.repository';
import type { RewardDefinition } from '../gamification/gamification.models';
import {
  MascotEquipmentSlot,
  MascotKey,
  MascotProfile,
  accessoryToken,
} from './mascot.models';
import { LocalEcosystemTestService } from '../../core/local-ecosystem-test.service';
import type { MascotVisualVariant } from './mascot-visuals.catalog';

const HATCH_SEEN_KEY = 'scriptoria.mascot-hatch-seen.v1';

@Injectable({ providedIn: 'root' })
export class MascotService {
  private readonly repository = inject(MascotRepository);
  private readonly sessions = inject(SessionService);
  private readonly localTest = inject(LocalEcosystemTestService);
  private boundUserId: string | null = null;
  private accountRevision = 0;
  private hatchQueue: MascotKey[] = [];
  private readonly reactionTimers: Partial<Record<MascotKey, ReturnType<typeof setTimeout>>> = {};
  readonly profiles = signal<readonly MascotProfile[]>([]);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly hatching = signal<MascotKey | null>(null);
  readonly error = signal<string | null>(null);
  readonly pendingHatch = signal<MascotKey | null>(null);
  readonly luma = computed(() => this.profile('LUMA'));
  readonly folio = computed(() => this.profile('FOLIO'));
  readonly visualVariants = signal<Readonly<Record<MascotKey, MascotVisualVariant>>>({
    LUMA: 'idle-front',
    FOLIO: 'idle-front',
  });

  constructor() {
    effect(() => {
      if (this.sessions.ready() && (this.sessions.user()?.id ?? null) !== this.boundUserId) void this.initialize();
    });
  }

  async initialize(): Promise<void> {
    const userId = this.sessions.user()?.id ?? null;
    if (userId !== this.boundUserId) {
      this.clearReactionTimers();
      this.boundUserId = userId;
      this.accountRevision = (this.accountRevision ?? 0) + 1;
      this.loading.set(false);
      this.saving.set(false);
      this.hatching.set(null);
      this.profiles.set([]);
      this.error.set(null);
      this.hatchQueue = [];
      this.pendingHatch.set(null);
      this.visualVariants.set({ LUMA: 'idle-front', FOLIO: 'idle-front' });
    }
    if (!userId) return;
    if (this.loading()) return;
    const revision = this.accountRevision;
    const current = () => this.sessions.user()?.id === userId && revision === this.accountRevision;
    this.loading.set(true);
    this.error.set(null);
    try {
      if (this.localTest.active()) {
        const profiles = this.localTest.decorateMascots([], userId);
        this.profiles.set(profiles);
        this.queueUnseenHatches(userId, profiles);
        return;
      }
      const profiles = this.localTest.decorateMascots(await this.repository.list(), userId);
      if (!current()) return;
      this.profiles.set(profiles);
      this.queueUnseenHatches(userId, profiles);
    } catch {
      if (!current()) return;
      if (this.localTest.active()) {
        const profiles = this.localTest.decorateMascots([], userId);
        this.profiles.set(profiles);
        this.queueUnseenHatches(userId, profiles);
      } else {
        this.error.set(uiText("No fue posible sincronizar tus mascotas."));
      }
    } finally {
      if (current()) this.loading.set(false);
    }
  }

  profile(key: MascotKey): MascotProfile | null {
    return this.profiles().find(profile => profile.mascotKey === key && profile.userId === this.sessions.user()?.id) ?? null;
  }

  isAccessoryEquipped(rewardId: string): boolean {
    return this.profiles().some(profile =>
      profile.userId === this.sessions.user()?.id && (profile.equippedAccessories.some(item => item.rewardId === rewardId)
      || (profile.equippedAccessories.length === 0 && profile.equippedAccessoryId === rewardId)));
  }

  equippedAccessoryTokens(
    mascot: MascotKey,
    definitions: readonly RewardDefinition[] | null | undefined,
  ): readonly string[] {
    const profile = this.profile(mascot);
    if (!profile) return [];
    const rewardIds = profile.equippedAccessories.length
      ? profile.equippedAccessories.map(item => item.rewardId)
      : profile.equippedAccessoryId ? [profile.equippedAccessoryId] : [];
    return rewardIds
      .map(rewardId => accessoryToken(definitions?.find(reward => reward.id === rewardId)))
      .filter((token): token is string => token !== null);
  }

  equippedAccessoryToken(
    mascot: MascotKey,
    definitions: readonly RewardDefinition[] | null | undefined,
  ): string | null {
    return this.equippedAccessoryTokens(mascot, definitions)[0] ?? null;
  }

  visualVariant(mascot: MascotKey): MascotVisualVariant {
    return this.visualVariants()[mascot];
  }

  /** A visible reaction with a restrained return to rest. Passing zero pins a QA preview. */
  react(mascot: MascotKey, variant: MascotVisualVariant, resetAfterMs = 3_800): void {
    const timer = this.reactionTimers[mascot];
    if (timer) clearTimeout(timer);
    this.visualVariants.update(current => ({ ...current, [mascot]: variant }));
    if (resetAfterMs <= 0 || ['egg-closed', 'egg-cracking', 'hatch'].includes(variant)) return;
    this.reactionTimers[mascot] = setTimeout(() => {
      delete this.reactionTimers[mascot];
      this.visualVariants.update(current => ({ ...current, [mascot]: 'idle-front' }));
    }, resetAfterMs);
  }

  /** Occasional companion behavior used only while the mascot room is visible. */
  ambientReaction(mascot: MascotKey, random = Math.random): MascotVisualVariant {
    const hour = new Date().getHours();
    const previous = this.visualVariant(mascot);
    const selected = pickAmbientMascotVariant(mascot, previous, hour, random());
    this.react(mascot, selected, 5_800);
    return selected;
  }

  acknowledgeHatch(mascot: MascotKey): void {
    const profile = this.profile(mascot);
    const userId = this.boundUserId;
    if (profile?.state === 'HATCHED' && userId) {
      this.markHatchSeen(userId, profile);
    }

    this.hatchQueue = this.hatchQueue.filter(key => key !== mascot);
    this.pendingHatch.set(this.hatchQueue[0] ?? null);
  }

  async equipAccessory(
    mascot: MascotKey,
    rewardId: string | null,
    slot: MascotEquipmentSlot,
  ): Promise<boolean> {
    const current = this.operationGuard();
    if (!current() || this.saving()) return false;
    this.saving.set(true);
    this.error.set(null);
    try {
      const updated = this.localTest.active()
        ? this.localTest.equipMascotAccessory(mascot, rewardId, slot)
        : await this.repository.equipEquipment(mascot, rewardId, slot);
      if (!updated) throw new Error('local_test_mascot_unavailable');
      if (!current()) return false;
      this.profiles.update(profiles => profiles.map(profile =>
        profile.mascotKey === mascot ? updated : profile));
      this.react(mascot, rewardId ? 'celebrate' : 'surprised');
      return true;
    } catch {
      if (current()) this.error.set(uiText("No fue posible equipar ese accesorio."));
      return false;
    } finally {
      if (current()) this.saving.set(false);
    }
  }

  async rename(mascot: MascotKey, nickname: string | null): Promise<boolean> {
    const current = this.operationGuard();
    if (!current() || this.saving() || this.profile(mascot)?.state !== 'HATCHED') return false;
    this.saving.set(true);
    this.error.set(null);
    const normalized = normalizeMascotNickname(nickname);
    try {
      const updated = this.localTest.active()
        ? this.localTest.renameMascot(mascot, normalized)
        : await this.repository.rename(mascot, normalized);
      if (!updated) throw new Error('mascot_unavailable');
      if (!current()) return false;
      this.profiles.update(profiles => profiles.map(profile =>
        profile.mascotKey === mascot ? updated : profile));
      return true;
    } catch {
      if (current()) this.error.set(uiText("No fue posible guardar el apodo."));
      return false;
    } finally {
      if (current()) this.saving.set(false);
    }
  }

  async hatchForTesting(mascot: MascotKey): Promise<boolean> {
    const current = this.operationGuard();
    if (!current() || this.hatching() || this.profile(mascot)?.state === 'HATCHED') return false;
    this.hatching.set(mascot);
    this.error.set(null);
    try {
      const updated = this.localTest.active()
        ? this.localTest.hatchMascot(mascot)
        : await this.repository.hatchForTesting(mascot);
      if (!updated) throw new Error('local_test_mascot_unavailable');
      if (!current()) return false;
      this.profiles.update(profiles => profiles.some(profile => profile.mascotKey === mascot)
        ? profiles.map(profile => profile.mascotKey === mascot ? updated : profile)
        : [...profiles, updated]);
      if (!this.hatchQueue.includes(mascot)) this.hatchQueue.push(mascot);
      this.pendingHatch.set(this.hatchQueue[0] ?? mascot);
      this.react(mascot, 'hatch', 0);
      return true;
    } catch {
      if (current()) this.error.set(uiText("No fue posible abrir el huevo. Puedes intentarlo otra vez."));
      return false;
    } finally {
      if (current()) this.hatching.set(null);
    }
  }

  private operationGuard(): () => boolean {
    const id = this.boundUserId, revision = this.accountRevision;
    return () => !!id && this.sessions.user()?.id === id && revision === this.accountRevision;
  }

  private queueUnseenHatches(userId: string, profiles: readonly MascotProfile[]): void {
    const hatched = new Set(profiles
      .filter(profile => profile.state === 'HATCHED')
      .map(profile => profile.mascotKey));
    this.hatchQueue = this.hatchQueue.filter(key => hatched.has(key));
    const queued = new Set(this.hatchQueue);
    for (const profile of profiles) {
      if (profile.state !== 'HATCHED' || queued.has(profile.mascotKey)) continue;
      if (this.wasHatchSeen(userId, profile)) continue;
      this.hatchQueue.push(profile.mascotKey);
      queued.add(profile.mascotKey);
    }
    this.pendingHatch.set(this.hatchQueue[0] ?? null);
  }

  private hatchStorageKey(userId: string, profile: MascotProfile): string {
    return `${HATCH_SEEN_KEY}:${userId}:${profile.mascotKey}:${profile.unlockedAt ?? 'unknown'}`;
  }

  private wasHatchSeen(userId: string, profile: MascotProfile): boolean {
    try {
      return typeof localStorage !== 'undefined'
        && localStorage.getItem(this.hatchStorageKey(userId, profile)) === '1';
    } catch {
      return false;
    }
  }

  private markHatchSeen(userId: string, profile: MascotProfile): void {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(this.hatchStorageKey(userId, profile), '1');
      }
    } catch {
      // Storage can be unavailable in private mode. The mascot still works;
      // only the one-time presentation may be offered again.
    }
  }

  private clearReactionTimers(): void {
    for (const mascot of ['LUMA', 'FOLIO'] as const) {
      const timer = this.reactionTimers[mascot];
      if (timer) clearTimeout(timer);
      delete this.reactionTimers[mascot];
    }
  }
}

export function pickAmbientMascotVariant(
  mascot: MascotKey,
  previous: MascotVisualVariant,
  hour: number,
  randomValue: number,
): MascotVisualVariant {
  const pool: readonly MascotVisualVariant[] = hour >= 22 || hour < 7
    ? ['sleepy', 'thinking', 'idle-front', 'wave']
    : mascot === 'LUMA'
      ? ['happy', 'thinking', 'surprised', 'wave', 'idle-front']
      : ['thinking', 'happy', 'concerned', 'wave', 'idle-front'];
  const candidates = pool.filter(variant => variant !== previous);
  const index = Math.min(candidates.length - 1, Math.floor(Math.max(0, Math.min(.9999, randomValue)) * candidates.length));
  return candidates[index] ?? 'idle-front';
}

/**
 * Probabilidad de quedarse quieta en cada tick ambiental (0-1).
 *
 * La mascota no debe parecer hiperactiva: la mayoría de los ticks no hacen
 * nada y el intervalo ya es largo (20-45 s en la sala). Subirlo la adormece,
 * bajarlo la acelera; la animación en sí siempre viene del catálogo.
 */
export const AMBIENT_IDLE_KEEP_PROBABILITY = 0.65;

export function normalizeMascotNickname(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().replace(/\s+/gu, ' ').slice(0, 32);
  return normalized || null;
}

export interface AmbientReactionContext {
  readonly variant: MascotVisualVariant;
  readonly hidden: boolean;
  readonly reduceMotion: boolean;
  readonly previewing: boolean;
  readonly hatching: boolean;
  readonly hatched: boolean;
  readonly pendingHatch: boolean;
}

/**
 * Política de prioridad para reacciones ambientales: solo cuando nada
 * importante ocurre. Una variante distinta de `idle-front` significa que
 * una animación real (nivel, recompensa, gesto elegido…) está en curso y
 * la ambiental espera al siguiente tick en vez de pisarla.
 *
 * Pura a propósito: sin red, sin storage, sin relojes; testeable sin harness.
 */
export function shouldPlayAmbientReaction(context: AmbientReactionContext): boolean {
  if (context.hidden || context.reduceMotion || context.previewing) return false;
  if (context.hatching || context.pendingHatch) return false;
  if (!context.hatched) return false;
  return context.variant === 'idle-front';
}
