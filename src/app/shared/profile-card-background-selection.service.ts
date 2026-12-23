import {uiText} from './i18n/ui-locale';
import { computed, effect, inject, Injectable, Injector, signal } from '@angular/core';

import { SessionService } from '../core/services';
import {
  CardBackgroundAsset,
  cardBackgroundAssetById,
} from './card-background-assets.catalog';
import { isHalloweenAssetAvailable } from './events/halloween-event';

const STORAGE_PREFIX = 'scriptoria.profile-card-background.v1';

/**
 * Stores the artwork used inside a profile hero card. This is deliberately a
 * separate selection from PROFILE_BACKGROUND, which controls the app-wide
 * ambient scene and its particles.
 */
@Injectable({ providedIn: 'root' })
export class ProfileCardBackgroundSelectionService {
  private readonly injector=inject(Injector);
  private async repository(){return this.injector.get((await import('../data/supabase/contextual-rewards.repository')).ContextualRewardsRepository,null);}
  readonly error=signal('');
  private readonly sessions = inject(SessionService);
  private boundUserId: string | null | undefined;

  readonly selectedId = signal<string | null>(null);
  readonly equipped = computed<CardBackgroundAsset | null>(() => {
    const asset = cardBackgroundAssetById(this.selectedId());
    return asset && isHalloweenAssetAvailable(asset.event) ? asset : null;
  });

  constructor() {
    effect(() => {
      if (!this.sessions.ready()) return;
      const userId = this.sessions.user()?.id ?? null;
      if (userId === this.boundUserId) return;
      queueMicrotask(() => this.bindUser(userId));
    });
  }

  async initialize(): Promise<void> {
    if (!this.sessions.ready()) await this.sessions.restore();
    this.bindUser(this.sessions.user()?.id ?? null);
    const repository=await this.repository();
    if(repository&&this.boundUserId){
      const actor=this.boundUserId;
      try{const remote=await repository.card();if(actor===this.boundUserId){if(remote)this.selectedId.set(remote);else if(this.selectedId())await repository.card(this.selectedId());}}catch{/* Preserve the last local selection offline. */}
    }
  }

  async equip(assetId: string): Promise<void> {
    const asset = cardBackgroundAssetById(assetId);
    if (!asset || !isHalloweenAssetAvailable(asset.event)) return;
    const actor=this.boundUserId;
    const repository=await this.repository();
    if(!repository){this.error.set(uiText("No se pudo verificar el desbloqueo de este fondo."));return;}
    if(repository){try{await repository.card(assetId);}catch{this.error.set(uiText("Este fondo requiere un desbloqueo verificado. Tu selección anterior se conserva."));return;}}
    if(actor!==this.boundUserId)return;
    this.selectedId.set(asset.id);
    this.persist(asset.id);
  }

  clear(): void {
    this.selectedId.set(null);
    this.persist(null);
    void this.repository().then(repository=>repository?.card(null)).catch(()=>{});
  }

  isEquipped(assetId: string): boolean {
    return this.selectedId() === assetId;
  }

  private bindUser(userId: string | null): void {
    if (userId === this.boundUserId) return;
    this.boundUserId = userId;
    this.selectedId.set(userId ? this.read(userId) : null);
  }

  private storageKey(userId = this.boundUserId): string | null {
    return userId ? `${STORAGE_PREFIX}.${userId}` : null;
  }

  private read(userId: string): string | null {
    try {
      const stored = localStorage.getItem(this.storageKey(userId) ?? '');
      const asset = cardBackgroundAssetById(stored);
      return asset && isHalloweenAssetAvailable(asset.event) ? asset.id : null;
    } catch {
      return null;
    }
  }

  private persist(assetId: string | null): void {
    const key = this.storageKey();
    if (!key) return;
    try {
      if (assetId) localStorage.setItem(key, assetId);
      else localStorage.removeItem(key);
    } catch {
      // Private browsing can block persistence; the selected art still applies for this session.
    }
  }
}
