import {AccessibleTablistDirective} from '../../shared/accessibility/tablist.directive';
import {LocalizedNumberPipe, LocalizedDatePipe} from '../../shared/i18n/localized-format.pipe';
import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, computed, inject, input, OnChanges, OnInit, output, signal, SimpleChanges, ViewChild } from '@angular/core';
import {RewardWheelComponent} from './reward-wheel.component';
import { DatePipe, DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { VisualAssetComponent } from '../../shared/components/visual-asset.component';
import { ConnectionStateComponent } from '../../shared/design-system/connection-state.component';
import { RewardDefinition, RewardKind, RewardOrigin, UserReward } from './gamification.models';
import {
  REWARD_ORIGINS,
  REWARD_ORIGIN_LABELS,
  rewardDuration,
  rewardRequirement,
  rewardAcquisitionLabel,
} from './reward-presentation';
import {
  backgroundVisualProfile,
  canonicalAmbientBackgroundToken,
  canonicalAmbientBackgroundLabel,
  canonicalAmbientBackgroundRewards,
  isCanonicalAmbientBackgroundToken,
  RewardPersonalizationService,
} from './reward-personalization.service';
import { ScriptoriaMotionService } from '../../shared/motion/scriptoria-motion.service';
import { AdPolicyService } from '../monetization/ad-policy.service';
import { SoundService } from '../../shared/sound/sound.service';
import { RewardVaultState, rewardIsActive, rewardStateLabel, rewardVaultState } from './reward-state';
import { WHEEL_PRIZES, WheelPrize, chanceLabel } from './daily-wheel';
import { InkService } from '../economy/ink.service';
import { inkPurchasePrice } from './progression-catalog';
import { ProgressionAccessService } from './progression-access.service';
import { MascotService } from '../mascots/mascot.service';
import { accessoryInkPrice, accessoryToken, mascotForReward } from '../mascots/mascot.models';
import { MascotEquipmentAsset, mascotEquipmentFor } from '../mascots/mascot-equipment.catalog';
import { EntitlementsService } from '../monetization/entitlements.service';
import { environment } from '../../../environments/environment';
import { OfficialItemAssetComponent } from '../../shared/components/official-item-asset.component';
import { OfficialItemAssetKey, officialAssetForReward } from '../../shared/official-assets.catalog';
import { ProfileFrameAsset, profileFrameAssetForReward } from '../../shared/profile-frame-assets.catalog';
import { PROFILE_AVATAR_ASSETS, ProfileAvatarAsset, profileAvatarAssetForReward, canonicalAvatarRewards } from '../../shared/profile-avatar-assets.catalog';
import { CardBackgroundAsset, cardBackgroundAssetForReward } from '../../shared/card-background-assets.catalog';
import { ProfileCardBackgroundPickerComponent } from '../../shared/components/profile-card-background-picker.component';
import { WriterAssetComponent } from '../../shared/components/writer-asset.component';
import { writerAssetForKey } from '../../shared/writer-assets.catalog';
import { BadgeAssetComponent } from '../../shared/components/badge-asset.component';
import { BadgeAssetDefinition, badgeAssetForKey } from '../../shared/badge-assets.catalog';
import { FontCosmetic, fontCosmeticForToken, preloadFontCosmetics } from './font-cosmetics.catalog';
import { progressionLevels, progressionRewardsAt } from './progression-catalog';
import { manageableStoreRewards } from './reward-store-presentation';
import {AdRewardService} from '../monetization/ad-reward.service';
import {rewardCollectionCategory} from './reward-discovery';
import {ContextualRewardsComponent} from '../monetization/contextual-rewards.component';
import { AmbienceService } from '../../shared/sound/ambience.service';
import { normalizeAmbienceKey } from '../../shared/sound/ambience';
import { PremiumThemeService } from '../premium-theme/premium-theme.service';
import { GlobalSettingsService } from '../settings/global-settings.service';
import { isHalloweenAssetAvailable } from '../../shared/events/halloween-event';
import { LevelRouteComponent } from './level-route.component';
import { EconomySummaryComponent } from '../economy/economy-summary.component';

type VaultCollectionKind = RewardKind | 'CARD_BACKGROUND' | 'SOUND' | 'TITLE';
export type VaultView = 'COLLECTION' | 'STORE' | 'LEVELS';

interface RewardTab {
  kind: VaultCollectionKind;
  label: string;
  icon: string;
}

@Component({
  selector: 'app-reward-vault',
  standalone: true,
  imports: [RewardWheelComponent, AccessibleTablistDirective, LocalizedNumberPipe, LocalizedDatePipe, ContextualRewardsComponent, DatePipe, DecimalPipe, RouterLink, ScriptoriaIconComponent, VisualAssetComponent, ConnectionStateComponent, OfficialItemAssetComponent, ProfileCardBackgroundPickerComponent, WriterAssetComponent, BadgeAssetComponent, LevelRouteComponent, EconomySummaryComponent],
  template: `
    <section class="vault" [class.is-store]="view() === 'STORE'" [class.is-levels]="view() === 'LEVELS'" [attr.aria-labelledby]="view() === 'COLLECTION' ? 'reward-vault-title' : null" [attr.aria-label]="view() === 'STORE' ? tr('Tienda de Tinta') : view() === 'LEVELS' ? tr('Ruta de niveles') : null" data-scr-motion-page="rewards">
      @if (view() === 'STORE') {
        @if (hasCustomTheme()) { <p class="store-rotation-note">{{ tr('Tu paleta personalizada está en uso. Equipar un tema aplicará su diseño sin borrar tus presets.') }}</p> }
        @if (service.randomThemeOn()) { <p class="store-rotation-note">{{ tr('Rotación de temas activa. Al equipar un tema volverás a una selección fija.') }}</p> }
        @if (service.randomThemeError(); as rotationError) { <p role="status">{{rotationError}}</p> }
        <header class="shop-hero">
          @if (!heroFailed()) {<img class="shop-hero-art" src="/assets/scriptoria/home-writing-hero-v1.webp" alt="" aria-hidden="true" fetchpriority="high" decoding="async" (error)="heroFailed.set(true)" />}
          <div class="shop-hero-copy"><span class="eyebrow">{{ tr('RECOMPENSAS · SCRIPTORIA') }}</span><h1>{{ tr('Tienda de Tinta') }}</h1><p>{{ tr('Objetos para una escritura más tuya.') }}</p></div>
          <div class="shop-wallet" role="status" aria-live="polite"><app-official-item-asset asset="ink-drop" [size]="38" />
            <div>@if (ink.loading()) {<strong>{{ tr('Consultando…') }}</strong><small>{{ tr('Tu Tinta disponible') }}</small>}
              @else if (ink.error()) {<strong>{{ tr('Saldo sin confirmar') }}</strong><small>{{ tr('Vuelve a sincronizar') }}</small>}
              @else if (ink.wallet().userId) {<strong>{{ink.wallet().balance | scrNumber:'1.0-0'}}</strong><small>{{ tr('Tinta disponible') }}</small>}
              @else {<strong>{{ tr('Tinta no disponible') }}</strong><small>{{ tr('Inicia sesión para consultar') }}</small>}
            </div>
          </div>
        </header>
      }
      @if (view() === 'COLLECTION') {
      <div class="vault-heading" data-scr-motion-node="heading">
        <app-visual-asset assetKey="rewardsVaultAtmosphere" />
        <div>
          <span class="eyebrow">{{ tr('Colección personal') }}</span>
          <h2 id="reward-vault-title">{{ tr('Recompensas y personalización') }}</h2>
          <p>

            {{ tr('Consulta cada requisito: niveles, logros, compras con Tinta, anuncios voluntarios o colección Supporter.') }}
          </p>
        </div>
        @if (service.library(); as library) {
          <div class="collection-count">
            <app-official-item-asset asset="book" [size]="24" aria-hidden="true" />
            <strong>{{ library.unlocked.length }}</strong>
            <span>{{ tr('de {p0}', {p0: (library.definitions.length)}) }}</span>
          </div>
        }
      </div>
      }

      <nav class="vault-views" [attr.aria-label]="tr('Colección y tienda')">
        <button type="button" [attr.aria-pressed]="view() === 'COLLECTION'" (click)="selectView('COLLECTION')">{{ tr('Colección') }}</button>
        <button type="button" [attr.aria-pressed]="view() === 'STORE'" (click)="selectView('STORE')">{{ tr('Tienda de Tinta') }}</button>
        <button type="button" [attr.aria-pressed]="view() === 'LEVELS'" (click)="selectView('LEVELS')">{{ tr('Ruta de niveles') }}</button>
      </nav>
      @if (view() === 'STORE') {
        <header class="store-heading">
          <app-official-item-asset asset="mystery-chest" [size]="52" />
          <div><h3>{{ tr('Desbloqueos a tu ritmo') }}</h3><p>{{ tr('Compra con Tinta o avanza por niveles y logros. Los beneficios Supporter conservan sus propios requisitos.') }}</p></div>
        </header>
        <div class="reward-tabs store-filters" role="group" [attr.aria-label]="tr('Categorías de la tienda')">
          <button type="button" [class.active]="storeKind() === null" [attr.aria-pressed]="storeKind() === null" (click)="selectStoreKind(null)"><app-icon name="sparkles" size="18" /><span>{{ tr('Todo') }}</span></button>
          @for (tab of storeTabs(); track tab.kind) {
            <button type="button" [class.active]="storeKind() === tab.kind" [attr.aria-pressed]="storeKind() === tab.kind" (click)="selectStoreKind(tab.kind)"><app-icon [name]="tab.icon" size="18" /><span>{{tab.kind === 'WRITER_STYLE' ? tr('Estilos') : tab.label}}</span></button>
          }
        </div>
      }
      @if (view() === 'LEVELS') {
        @defer (when view() === 'LEVELS') {
          <app-level-route [level]="progressionAccess.level()" [levelVerified]="!!progressionAccess.snapshot()" [definitions]="service.library()?.definitions ?? []" [owned]="service.unlockedIds()" [titles]="progressionAccess.snapshot()?.titles ?? []" />
        } @placeholder { <p class="vault-state" role="status">{{ tr('Preparando tu ruta…') }}</p> }
      }

      @if (view() === 'COLLECTION' && service.halloweenEventActive()) {
        <aside class="halloween-event-banner" [attr.aria-label]="tr('Evento de Halloween')">
          <img src="/assets/scriptoria/halloween/decor/pumpkin-lantern.png" alt="" aria-hidden="true" />
          <div><strong>{{ tr('Noche de Halloween') }}</strong><span>{{ tr('Cosmeticos temporales, marcos y avatares del 20 de octubre al 1 de noviembre.') }}</span></div>
          <img src="/assets/scriptoria/halloween/decor/candle.png" alt="" aria-hidden="true" />
        </aside>
      }

      @if (view() === 'COLLECTION' && testModeAvailable) {
        <aside class="halloween-qa-panel" [class.is-active]="service.halloweenQaMode()" [attr.aria-label]="tr('Control QA del evento de Halloween')">
          <div class="halloween-qa-copy">
            <span class="eyebrow">{{ tr('QA local') }}</span>
            <strong>{{ tr('Previsualizar evento de Halloween') }}</strong>
            <span>{{ tr('Activa la ventana en este navegador para revisar la atmósfera y los cosméticos antes del 20 de octubre.') }}</span>
            @if (service.halloweenQaMode()) {
              <div class="halloween-qa-checks" [attr.aria-label]="tr('Superficies incluidas en la prueba')">
                <span>{{ tr('Ambiente') }}</span><span>{{ tr('Temas') }}</span><span>{{ tr('Avatares') }}</span><span>{{ tr('Marcos') }}</span><span>{{ tr('Fondos') }}</span>
              </div>
            }
          </div>
          <button type="button" class="halloween-qa-button" [attr.aria-pressed]="service.halloweenQaMode()" (click)="toggleHalloweenQa()">
            <app-icon [name]="service.halloweenQaMode() ? 'check' : 'sparkles'" size="15" />
            {{ service.halloweenQaMode() ? tr('Desactivar evento') : tr('Activar evento') }}
          </button>
        </aside>
      }

      @if (view() === 'COLLECTION') {
      <div class="reward-tabs" role="tablist" scrTablist [attr.aria-label]="tr('Tipos de recompensa')">
        @for (tab of tabs; track tab.kind) {
          <button
            type="button"
            role="tab"
            [attr.aria-selected]="selectedKind() === tab.kind"
            [class.active]="selectedKind() === tab.kind"
            (click)="selectKind(tab.kind)"
            data-scr-motion-press
          >
            <app-icon [name]="tab.icon" size="16" />
            <span>{{ tab.label }}</span>
          </button>
        }
      </div>
      }

      @if (view() === 'COLLECTION' && selectedKind() !== cardBackgroundKind && selectedKind() !== 'ICON') {
      <div class="origin-tabs" role="group" [attr.aria-label]="tr('Origen de la recompensa')">
        <button type="button" [class.active]="selectedOrigin() === null" (click)="selectOrigin(null)">{{ tr('Todos los orígenes') }}</button>
        @for (origin of origins; track origin) {
          <button type="button" [class.active]="selectedOrigin() === origin" (click)="selectOrigin(origin)">
            {{ originLabel(origin) }}
          </button>
        }
      </div>

      }

      @if (view() === 'COLLECTION' && selectedKind() === cardBackgroundKind) {
        <app-profile-card-background-picker />
        <app-contextual-rewards [categories]="['CARD_BACKGROUND']" />
      }

      @if (view() === 'COLLECTION' && selectedKind() === 'ICON') {
        <section class="avatar-collection" aria-labelledby="avatar-collection-title">
          <header>
      <div>
              <span class="eyebrow">{{ tr('Identidad visual') }}</span>
               <h3 id="avatar-collection-title">{{ tr('Avatares de Scriptoria') }}</h3>
            </div>
             <span class="avatar-count">{{ tr('{p0} PNG', {p0: (avatarAssets().length)}) }}</span>
          </header>
          <div class="avatar-collection-grid">
             @for (avatar of avatarAssets(); track avatar.id) {
              <article class="avatar-collection-item" [class.equipped]="service.isAvatarAssetEquipped(avatar.id)" [class.locked]="!service.isAvatarAssetUnlocked(avatar.id)">
                @if (!failedAvatarAssetIds().has(avatar.id)) {
                  <img [src]="avatar.src" [alt]="avatar.name" loading="lazy" decoding="async" (error)="markAvatarAssetFailed(avatar.id)" />
                } @else {
                  <span class="avatar-fallback" aria-hidden="true"><app-icon name="user-round" size="18" /></span>
                }
                <div>
                  <strong>{{ avatar.name }}</strong>
                  <small>{{ avatar.category }}</small>
                  @if (service.avatarAssetReward(avatar.id); as avatarReward) {
                    <small class="avatar-state" [class.is-locked]="!service.isUnlocked(avatarReward.id)">
                      {{ service.isUnlocked(avatarReward.id) ? (service.isAvatarAssetEquipped(avatar.id) ? tr('En uso') : tr('Desbloqueado')) : requirementLabel(avatarReward) }}
                    </small>
                  } @else {
                    <small class="avatar-state">{{ tr('Disponible') }}</small>
                  }
                </div>
                <button type="button" [disabled]="!service.isAvatarAssetUnlocked(avatar.id) || service.isAvatarAssetEquipped(avatar.id)" (click)="equipAvatarAsset(avatar.id, $event)" data-scr-motion-press>
                  {{ service.isAvatarAssetEquipped(avatar.id) ? tr('En uso') : service.isAvatarAssetUnlocked(avatar.id) ? tr('Usar') : tr('Bloqueado') }}
                </button>
              </article>
            }
          </div>
        </section>
        @if (seasonalAvatarAssets().length) {
          <section class="avatar-collection seasonal-avatar-collection" aria-labelledby="seasonal-avatar-title">
            <header>
              <div>
                <span class="eyebrow">{{ tr('Edición limitada') }}</span>
                <h3 id="seasonal-avatar-title">{{ tr('Avatares de temporada') }}</h3>
              </div>
              <span class="avatar-count">{{ tr('{p0} PNG', {p0: (seasonalAvatarAssets().length)}) }}</span>
            </header>
            <div class="avatar-collection-grid">
              @for (avatar of seasonalAvatarAssets(); track avatar.id) {
                <article class="avatar-collection-item" [class.equipped]="service.isAvatarAssetEquipped(avatar.id)" [class.locked]="!service.isAvatarAssetUnlocked(avatar.id)">
                  @if (!failedAvatarAssetIds().has(avatar.id)) {
                    <img [src]="avatar.src" [alt]="avatar.name" loading="lazy" decoding="async" (error)="markAvatarAssetFailed(avatar.id)" />
                  } @else {
                    <span class="avatar-fallback" aria-hidden="true"><app-icon name="user-round" size="18" /></span>
                  }
                  <div>
                    <strong>{{ avatar.name }}</strong>
                    <small>{{ avatar.category }}</small>
                    @if (service.avatarAssetReward(avatar.id); as avatarReward) {
                      <small class="avatar-state" [class.is-locked]="!service.isUnlocked(avatarReward.id)">
                        {{ service.isUnlocked(avatarReward.id) ? (service.isAvatarAssetEquipped(avatar.id) ? tr('En uso') : tr('Desbloqueado')) : requirementLabel(avatarReward) }}
                      </small>
                    } @else {
                      <small class="avatar-state">{{ tr('Disponible') }}</small>
                    }
                  </div>
                  <button type="button" [disabled]="!service.isAvatarAssetUnlocked(avatar.id) || service.isAvatarAssetEquipped(avatar.id)" (click)="equipAvatarAsset(avatar.id, $event)" data-scr-motion-press>
                    {{ service.isAvatarAssetEquipped(avatar.id) ? tr('En uso') : service.isAvatarAssetUnlocked(avatar.id) ? tr('Usar') : tr('Bloqueado') }}
                  </button>
                </article>
              }
            </div>
          </section>
        }
      }

      @if (view() === 'COLLECTION') {
      <section class="rewarded-wheel" aria-labelledby="rewarded-wheel-title">
        <app-reward-wheel />
        <div class="wheel-copy">
          <span class="eyebrow">{{ tr('Ruleta verificable') }}</span>
          <h3 id="rewarded-wheel-title">{{ entitlements.isSupporter() ? tr('Un giro incluido, sin anuncios') : tr('Un anuncio completado · un giro') }}</h3>
          <p>{{ tr('El premio es aleatorio y no transferible. Consulta las probabilidades antes de girar.') }}</p>
          <p>{{ entitlements.isSupporter() ? tr('Puedes reclamar un giro incluido cada día. El servidor confirma el crédito y el premio.') : tr('El anuncio es voluntario. El premio y el giro se validan en el servidor, con límites para evitar abusos.') }}</p>
          @if (!wheelBusy() && service.wheelResult(); as result) {
            <strong class="wheel-result" role="status">{{ result.label }}
              @if (result.expiresAt) { {{ tr('· hasta {p0}', {p0: (result.expiresAt | scrDate:'dd MMM, HH:mm')}) }}}
              @if (result.duplicateCompensationXp) { {{ tr('· +{p0} XP por duplicado', {p0: (result.duplicateCompensationXp)}) }}}
            </strong>
          }
          @if (service.wheelError(); as error) { <small class="wheel-error" role="alert">{{ error }}</small> }
          @if (wheelStatus(); as status) { <small role="status">{{ status }}</small> }
        </div>
        <div class="wheel-actions">
          <span>{{ service.wheelCredits() }} {{ service.wheelCredits() === 1 ? tr('giro validado') : tr('giros validados') }}</span>
          <button type="button" [disabled]="wheelBusy()" (click)="runRewardedWheel()" data-wheel-action data-scr-motion-press>
            {{ wheelBusy() ? tr('Validando…') : service.wheelCredits() > 0 || entitlements.isSupporter() ? tr('Girar ahora') : tr('Ver anuncio y girar') }}
          </button>
          <button type="button" class="odds-button" (click)="toggleOdds()">
            {{ showOdds() ? tr('Ocultar probabilidades') : tr('Ver probabilidades') }}
          </button>
        </div>
        @if (showOdds()) {
          <ul class="wheel-odds">
            @for (prize of wheelPrizes; track prize.key) {
              <li>
                <app-official-item-asset [asset]="wheelAsset(prize)" [size]="26" />
                <span>{{ prize.label }}</span><small>{{ prize.detail }}</small><strong>{{ chance(prize) }}</strong>
              </li>
            }
          </ul>
        }
      </section>
      }

      @if (showPremiumCollection()) {
        <section class="premium-themes" aria-labelledby="premium-themes-title" data-scr-motion-node="panel">
          <header>
            <span class="premium-mark"><app-official-item-asset asset="temporary-premium-key" [size]="22" />  {{ tr('Colección Premium') }}</span>
            <h3 id="premium-themes-title">{{ tr('Temas de autor') }}</h3>
            <p>{{ tr('Composiciones completas con navegación, superficies y firma tipográfica propias.') }}</p>
          </header>
          <div class="premium-theme-grid">
            @for (reward of premiumThemes(); track reward.id) {
              <article
                class="reward-card premium-theme-card"
                [class.locked]="!service.isUnlocked(reward.id)"
                [class.equipped]="service.isEquipped(reward)"
                [attr.data-rarity]="reward.rarity"
                [attr.data-kind]="reward.kind"
                [attr.data-origin]="reward.origin"
                [attr.data-theme-preview]="configToken(reward)"
              >
                <div class="premium-theme-preview" [attr.data-theme]="configToken(reward)" aria-hidden="true">
                  <span class="preview-light"></span>
                  <span class="preview-architecture"></span>
                  <span class="preview-surface"></span>
                  <span class="preview-ui">
                    <i>{{ tr('CAPITULO XII') }}</i>
                    <strong>{{ tr('Una pagina que invita a quedarse.') }}</strong>
                    <em></em><em></em><em></em>
                  </span>
                  <span class="preview-control"></span>
                  @if (service.isEquipped(reward)) { <b>{{ tr('EN USO') }}</b> }
                </div>
                <div class="premium-theme-copy">
                  <span class="premium-rarity">{{ rarityLabel(reward.rarity) }}</span>
                  <h4>{{ reward.name }}</h4>
                  <p>{{ tr(reward.description) }}</p>
                  <span class="premium-features">
                    @for (feature of premiumFeatures(reward); track feature) { <span>{{ feature }}</span> }
                  </span>
                  @if (!service.isUnlocked(reward.id)) {
                    <small><app-icon name="lock" size="13" /> {{ requirementLabel(reward) }}</small>
                  } @else {
                    <small><app-icon name="check-circle" size="13" />  {{ tr('Disponible en tu colección') }}</small>
                  }
                  <button
                    type="button"
                    class="equip-button premium-equip"
                    [disabled]="!service.isUnlocked(reward.id) || service.savingKind() !== null"
                    [attr.aria-label]="equipLabel(reward)"
                    (click)="equip(reward, $event)"
                  >
                    {{ service.isEquipped(reward) ? tr('Quitar') : tr('Equipar tema') }}
                  </button>
                </div>
              </article>
            }
          </div>
        </section>
      }

      @if (hasRewardedRewards()) {
        <div class="ad-wallet">
          <app-official-item-asset asset="rewarded-ad-ticket" [size]="24" />
          <span>
            <strong>{{ service.cosmeticCredits() }}</strong>
            {{ tr('{p0} sin gastar', {p0: (service.cosmeticCredits() === 1 ? tr('anuncio visto') : tr('anuncios vistos'))}) }}</span>
          @if (service.claimError(); as failure) {
            <small class="ad-failure" role="alert">{{ failure }}</small>
          } @else if (adStatus(); as status) {
            <small role="status">{{ status }}</small>
          }
        </div>
      }

      @if (view() === 'COLLECTION' && (selectedKind() === 'FEATURE' || selectedKind()==='TITLE')) {
        <details class="ink-wallet"><summary>{{ tr('Ruta de los 50 niveles · Tinta y herramientas') }}</summary>
          <div class="level-route">
            @for (step of levelRoute; track step.level) {
              <span [class.reached]="step.level<=progressionAccess.level()">{{ tr('Nivel {p0} · {p1} Tinta', {p0: (step.level), p1: (step.ink)}) }}@for (reward of levelRewards(step.level); track reward.id) {<strong>{{reward.name}} · {{service.isUnlocked(reward.id) ? tr('obtenida') : tr('pendiente')}}</strong>}
                @for (title of levelTitles(step.level); track title.id) {<strong>{{ tr('{p0} · título {p1}', {p0: (title.name), p1: (title.unlocked ? tr('obtenido') : tr('pendiente'))}) }}</strong>}
              </span>
            }
          </div>
        </details>
      }
      @if (view() === 'COLLECTION' && selectedKind()==='TITLE') {
        <p>{{ tr('Los títulos usan tu colección y equipamiento existentes.') }} <a routerLink="/gamification/titles">{{ tr('Ver y equipar títulos') }}</a></p>
      }
      @if (view() !== 'LEVELS' && (ink.wallet().userId || ink.loading() || ink.error()) && (view() !== 'STORE' || ink.error() || inkStatus())) {
        <div class="ink-wallet">
          @if (view() !== 'STORE') {
          <app-official-item-asset asset="ink-drop" [size]="25" />
          <span><strong>{{ ink.wallet().balance }}</strong>  {{ tr('Tinta disponible') }}</span>
          <small>{{ tr('Tu próximo desbloqueo empieza aquí.') }}</small>
          <a routerLink="/mascotas">{{ tr('Ver mascotas') }}</a>
          }
          @if (ink.error(); as error) { <em role="alert">{{ error }}</em> }
          @if (inkStatus(); as status) { <em role="status">{{ status }}</em> }
        </div>
      }

      <app-economy-summary />
      @if (service.loading() && !service.library()) {
        <div class="vault-state"><span class="spinner"></span><p>{{ tr('Cargando colección…') }}</p></div>
      }
      @if (service.error(); as error) {
        <app-connection-state
          [compact]="true"
          [heading]="tr('La bóveda necesita conexión')"
          [message]="tr('Las recompensas se sincronizan con tu progreso real. Vuelve a conectarte para ver y equipar tu colección.')"
          [showRetry]="true"
          (retry)="service.reload()"
        >
          <div class="vault-error" role="alert">
            <app-icon name="alert-circle" size="18" />
            <span>{{ error }}</span>
            <button type="button" (click)="service.reload()">{{ tr('Reintentar') }}</button>
          </div>
        </app-connection-state>
      }

      @if (service.library() && view() !== 'LEVELS') {
        @if (view() !== 'LEVELS') {
        <div class="reward-grid" data-scr-motion-node="panel">
          @for (reward of renderedRewards(); track reward.id) {
            <article
              class="reward-card"
              [class.locked]="!service.isUnlocked(reward.id)"
              [class.equipped]="isEquipped(reward)"
              [class.new]="state(reward) === 'NEW'"
              [class.temporary]="state(reward) === 'TEMPORARY'"
              [attr.data-rarity]="reward.rarity"
              [attr.data-kind]="reward.kind"
              [attr.data-origin]="reward.origin"
              [attr.data-state]="state(reward)"
              [attr.data-reward-id]="reward.id"
              data-scr-motion-node="card"
              data-scr-motion-hover
            >
              <div
                class="reward-preview"
                [attr.data-kind]="reward.kind"
                [attr.data-token]="configToken(reward)"
                [attr.data-ambient-preview]="backgroundPreviewPreset(reward)"
                [style.background]="previewSurface(reward)"
                [class.has-image]="previewHasImage(reward)"
                aria-hidden="true"
              >
                @if (storeSceneAsset(reward); as scene) {
                  <img class="store-scene-image" [src]="scene.src" alt="" loading="lazy" decoding="async" (error)="markPreviewFailed(reward.id)" />
                } @else if (cardBackgroundAsset(reward); as cardBackground) {
                  <img class="card-background-preview-image" [src]="cardBackground.src" alt="" loading="lazy" decoding="async" (error)="markPreviewFailed(reward.id)" />
                } @else if (fontCosmetic(reward); as font) {
                  <div class="font-cosmetic-preview" [style.font-family]="font.stack">
                    <strong>{{ font.name }}</strong>
                    <span>{{ font.sample }}</span>
                    <small>{{ tr('Aa Bb Cc 123') }}</small>
                  </div>
                } @else if (equipmentFor(reward); as equipment) {
                  @if (!previewFailed(reward.id)) {<img class="mascot-equipment-preview" [src]="equipment.src" alt="" loading="lazy" decoding="async" (error)="markPreviewFailed(reward.id)" />} @else {<app-official-item-asset asset="quill" [size]="58" />}
                } @else if (frameAsset(reward); as frame) {
                  <img class="profile-frame-preview-image" [src]="frame.src" alt="" (error)="markPreviewFailed(reward.id)" />
                } @else if (avatarAsset(reward); as avatar) {
                  <img class="profile-avatar-preview-image" [src]="avatar.src" alt="" loading="lazy" decoding="async" (error)="markPreviewFailed(reward.id)" />
                } @else if (writerAsset(reward); as writer) {
                  <app-writer-asset [writerKey]="writer.key" [size]="92" [locked]="!service.isUnlocked(reward.id)" />
                } @else if (badgeAsset(reward); as badge) {
                  <app-badge-asset [badgeKey]="badge.key" [size]="92" [locked]="!service.isUnlocked(reward.id)" [equipped]="isEquipped(reward)" />
                } @else if (reward.kind === 'THEME') {
                  <div class="theme-palette-preview"><strong>{{ tr('Aa') }}</strong><small>{{ rewardLabel(reward) }}</small></div>
                } @else {
                  <app-official-item-asset [asset]="officialAsset(reward)" [size]="58" />
                }
                @if (isInUse(reward)) { <span>{{ tr('EN USO') }}</span> }
              </div>
              <div class="reward-copy">
                <div class="reward-title">
                  <strong>{{ rewardLabel(reward) }}</strong>
                  <span [attr.data-rarity]="reward.rarity">{{ rarityLabel(reward.rarity) }}</span>
                </div>
                <p>{{ tr(reward.description) }}</p>
                @if (view() === 'STORE' && isTintaReward(reward)) { <strong class="store-price"><app-official-item-asset asset="ink-drop" [size]="20" />{{inkPrice(reward)}} Tinta</strong> }
                <div class="reward-meta">
                  <span>{{ sourceLabel(reward) }}</span>
                  <span>{{ durationLabel(reward) }}</span>
                  @if (reward.unlockRule === 'LEVEL') { <span>{{ tr('Nivel {p0}', {p0: (reward.unlockValue)}) }}</span> }
                  @if (backgroundTaxonomy(reward); as taxonomy) {
                    <span class="taxonomy-chip" [attr.data-taxonomy]="taxonomy">{{ taxonomy }}</span>
                  }
                  <span class="state-chip" [attr.data-state]="state(reward)">{{ stateLabel(reward) }}</span>
                </div>
                @if (service.isUnlocked(reward.id)) {
                  <small class="unlocked">
                    <app-icon name="check-circle" size="13" />
                    {{acquisitionLabel(reward.id)}}
                    @if (ownedReward(reward.id); as owned) {
                      · {{ owned.unlockedAt | scrDate:'dd MMM yyyy' }}
                      @if (owned.expiresAt) { {{ tr('· vence {p0}', {p0: (owned.expiresAt | scrDate:'dd MMM, HH:mm')}) }}}
                      @if (owned.acquisition; as receipt) { {{ tr('· {p0} Tinta · compra {p1}', {p0: (receipt.price), p1: (receipt.at | scrDate:'dd MMM yyyy')}) }}}
                    }
                  </small>
                } @else if (isRewardedAd(reward)) {
                  <small class="requirement ad-progress">
                    <app-icon name="play-circle" size="13" />
                    {{ tr(service.unlockHint(reward)) }}
                    <span class="ad-pips" aria-hidden="true">
                      @for (pip of pips(reward); track $index) {
                        <i [class.filled]="pip"></i>
                      }
                    </span>
                  </small>
                } @else {
                  <small class="requirement">
                    <app-icon name="lock" size="13" />
                    {{ requirementLabel(reward) }}
                  </small>
                }
                @if (!service.isUnlocked(reward.id)) {
                  @if (progressFor(reward); as progress) {
                    <div class="unlock-progress" role="group" [attr.aria-label]="tr(progress.requirement)">
                      <progress [value]="progress.current" [max]="progress.required" [attr.aria-label]="tr(progress.requirement)"></progress>
                      <small>{{progress.current | scrNumber:'1.0-0'}} / {{progress.required | scrNumber:'1.0-0'}}</small>
                    </div>
                  }
                }
              </div>
              @if (!service.isUnlocked(reward.id) && isTintaReward(reward)) {
                <button
                  type="button"
                  class="equip-button ink-button"
                  [disabled]="!canPurchase(reward)"
                  (click)="purchaseWithInk(reward, $event)"
                  data-scr-motion-press
                >
                  {{ rewardBusy(reward) ? tr('Canjeando...') : ink.wallet().balance < inkPrice(reward) ? tr('Tinta insuficiente · {p0}', {p0: inkPrice(reward)}) : tr('Comprar por {p0} Tinta', {p0: inkPrice(reward)}) }}
                </button>
              } @else if (!service.isUnlocked(reward.id) && isRewardedAd(reward)) {
                <button
                  type="button"
                  class="equip-button ad-button"
                  [class.ready]="service.canClaim(reward)"
                  [disabled]="busyWith(reward)"
                  [attr.aria-label]="adLabel(reward)"
                  (click)="unlockWithAds(reward, $event)"
                  data-scr-motion-press
                >
                  @if (busyWith(reward)) {

                    {{ tr('Un momento…') }}
                  } @else if (service.canClaim(reward)) {

                    {{ tr('Desbloquear') }}
                  } @else {
                    {{adActionLabel()}}
                  }
                </button>
              } @else if (isMascotAccessory(reward)) {
                <button
                  type="button"
                  class="equip-button"
                  [disabled]="!service.isUnlocked(reward.id) || mascots.saving()"
                  [attr.aria-label]="equipLabel(reward)"
                  (click)="equipMascotAccessory(reward, $event)"
                  data-scr-motion-press
                >
                  {{ mascots.saving() ? tr('Guardando...') : isEquipped(reward) ? tr('Quitar') : tr('Equipar') }}
                </button>
              } @else if (reward.kind === 'FEATURE') {
                @if(reward.config['titleId']){<a class="equip-button" routerLink="/gamification/titles">{{ tr('Ver y equipar título') }}</a>}
                @else if(reward.config['cardBackgroundId']){<span class="equip-button">{{ tr('Disponible en el selector de fondos de tarjeta') }}</span>}
                @else {
                @if (soundKey(reward); as key) {
                  <button type="button" class="equip-button" [disabled]="!progressionAccess.hasSound(key)" (click)="previewSound(key)">{{ tr('Escuchar muestra') }}</button>
                  <button type="button" class="equip-button" [disabled]="!service.isUnlocked(reward.id) || !progressionAccess.has('AMBIENCE') || !progressionAccess.hasSound(key)" (click)="equipSound(reward)">{{isEquipped(reward) ? tr('Quitar') : tr('Equipar')}}</button>
                  @if (!progressionAccess.has('AMBIENCE')) { <small>{{ tr('Requiere Ambientes') }}</small> }
                } @else {
                  @if (view() !== 'STORE' || !service.isUnlocked(reward.id)) {<span class="equip-button" role="status">{{ service.isUnlocked(reward.id) ? tr('Función desbloqueada · disponible en Scriptoria') : requirementLabel(reward) }}</span>}
                  @if (service.isUnlocked(reward.id)) {<a class="equip-button" [routerLink]="featureRoute(reward)" [queryParams]="featureQuery(reward)">{{ tr('Abrir función') }}</a>}
                }
                }
              } @else {
                <button
                  type="button"
                  class="equip-button"
                  [disabled]="!service.isUnlocked(reward.id) || service.savingKind() !== null"
                  [attr.aria-label]="equipLabel(reward)"
                  (click)="equip(reward, $event)"
                  data-scr-motion-press
                >
                  @if (service.savingKind() === reward.kind) {

                    {{ tr('Guardando…') }}
                  } @else if (service.isEquipped(reward)) {

                    {{ tr('Quitar') }}
                  } @else {

                    {{ tr('Equipar') }}
                  }
                </button>
              }
            </article>
          } @empty {
            <div class="vault-state"><p>{{ tr('No hay recompensas disponibles en esta categoría.') }}</p></div>
          }
        </div>
        @if (rewardPageCount() > 1) {
          <nav class="reward-pages" [attr.aria-label]="tr('Páginas del catálogo')">
            <button type="button" (click)="changeRewardPage(-1)" [disabled]="rewardPageIndex() === 0">{{ tr('Anterior') }}</button>
            <span role="status" aria-live="polite">{{ tr('{p0} / {p1} · {p2} recompensas', {p0: (rewardPageIndex() + 1), p1: (rewardPageCount()), p2: (visibleRewards().length)}) }}</span>
            <button type="button" (click)="changeRewardPage(1)" [disabled]="rewardPageIndex() + 1 >= rewardPageCount()">{{ tr('Siguiente') }}</button>
          </nav>
        }
        }
      }

      @if (view() !== 'LEVELS') {
      @if (latestUnlock(); as latest) {
        <footer>
          <app-icon name="sparkles" size="15" />
          <span>{{ tr('Último desbloqueo:') }} <strong>{{ latest.reward?.name ?? tr('Recompensa') }}</strong></span>
          <small>{{ latest.unlockedAt | scrDate:'dd MMM yyyy' }}</small>
        </footer>
      }
      }
    </section>
  `,
  styles: [`
    .reward-pages{display:flex;align-items:center;justify-content:center;gap:12px;padding:12px 0;flex-wrap:wrap}.reward-pages span{font-size:var(--scr-type-micro);color:var(--scr-text-secondary);text-align:center}.reward-pages button{min-height:44px;padding:8px 14px;border:1px solid var(--scr-border);border-radius:var(--scr-radius-md);background:var(--scr-panel-bg);color:var(--scr-text-primary)}.reward-pages button:disabled{opacity:.45}
    .vault-views{display:flex;gap:8px;flex-wrap:wrap;padding:12px;border-bottom:1px solid var(--scr-border)}
    .vault-views button{min-height:44px;padding:8px 14px;border:1px solid var(--scr-border);border-radius:var(--scr-radius-md);background:transparent;color:var(--scr-text-primary)}
    .vault-views button[aria-pressed="true"]{background:color-mix(in srgb,var(--scr-primary) 16%,var(--scr-panel-bg));border-color:var(--scr-primary)}
    .store-heading{display:flex;justify-content:space-between;align-items:center;gap:16px;padding:16px;flex-wrap:wrap}
    .store-heading h3{margin:0 0 8px}.store-heading p{margin:0;max-width:65ch;color:var(--scr-text-secondary)}
    .store-heading>span{display:flex;align-items:center;gap:8px;white-space:nowrap;color:var(--scr-primary);font-weight:700}
    .store-price{display:block;margin:8px 0;color:var(--scr-primary)}.level-route-panel{padding:16px}
    @media(max-width:600px){.vault-views{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}.vault-views button{padding:8px 6px;font-size:.8rem}.store-heading{gap:10px}.store-heading>div{flex:1 1 200px}}
    .level-route{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;width:100%;max-height:320px;overflow:auto}.level-route>span{padding:8px;border:1px solid var(--scr-border);border-radius:8px;overflow-wrap:anywhere}.level-route strong{display:block;font-weight:600}.level-route .reached{border-color:var(--scr-success)}
    :host{display:block}.vault{overflow:hidden;border:0;border-radius:0;background:transparent;box-shadow:none;margin-bottom:24px}.vault-heading{position:relative;isolation:isolate;display:flex;justify-content:space-between;align-items:center;gap:20px;padding:24px 0;overflow:hidden}.vault-heading>app-visual-asset{z-index:-1;opacity:.24;filter:saturate(.8) contrast(.9)}.vault-heading::after{content:'';position:absolute;z-index:-1;inset:0;background:linear-gradient(90deg,var(--gm-panel,var(--scr-surface)) 22%,color-mix(in srgb,var(--gm-panel,var(--scr-surface)) 58%,transparent) 100%)}.vault-heading>div{position:relative;z-index:1}.vault-heading h2{margin:4px 0;font-size:1.3rem}.vault-heading p{margin:0;color:var(--gm-muted,var(--scr-muted));font-size: var(--scr-type-micro)}.collection-count{display:grid;place-items:center;min-width:78px;padding:12px;border:1px solid var(--gm-border,var(--scr-border));border-radius: var(--scr-radius-md);background:color-mix(in srgb,var(--gm-panel,var(--scr-surface)) 78%,transparent);backdrop-filter:var(--scr-glass-blur-soft)}.collection-count strong{font-size: 1.25rem;color:var(--gm-accent,var(--scr-primary))}.collection-count span{color:var(--gm-muted,var(--scr-muted));font-size: var(--scr-type-nano)}
    .reward-tabs,.origin-tabs{display:flex;gap:5px;overflow-x:auto;padding:0 0 12px;scrollbar-width:thin}.reward-tabs button,.origin-tabs button{display:flex;align-items:center;gap:6px;min-height:38px;padding:8px 11px;border:1px solid var(--gm-border,var(--scr-border));border-radius:var(--scr-radius-sm);background:transparent;color:var(--gm-muted,var(--scr-muted));white-space:nowrap;font-size: var(--scr-type-eyebrow)}.reward-tabs button.active,.origin-tabs button.active{border-color:var(--gm-accent,var(--scr-primary));background:color-mix(in srgb,var(--gm-accent,var(--scr-primary)) 10%,transparent);color:var(--gm-text,var(--ion-text-color))}.origin-tabs{padding-bottom:14px}.origin-tabs button{min-height:32px;padding:5px 9px;font-size:var(--scr-type-nano)}
    .test-lab{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:12px;margin:0 16px 16px;padding:13px 14px;border:1px dashed color-mix(in srgb,var(--scr-primary) 55%,var(--scr-border));border-radius:var(--scr-radius-lg);background:color-mix(in srgb,var(--scr-primary) 7%,var(--gm-panel,var(--scr-surface)))}.test-lab-icon{display:grid;place-items:center;width:40px;height:40px;border-radius:50%;background:color-mix(in srgb,var(--scr-primary) 16%,transparent);color:var(--scr-primary)}.test-lab h3,.test-lab p{margin:0}.test-lab h3{font-size:var(--scr-type-body)}.test-lab p,.test-lab small{font-size:var(--scr-type-nano);color:var(--gm-muted,var(--scr-muted))}.test-lab button{min-height:40px;padding:8px 13px;border:1px solid color-mix(in srgb,var(--scr-primary) 58%,var(--scr-border));border-radius:var(--scr-radius-md);background:var(--scr-primary);color:var(--scr-text-on-accent);font-weight:700}.test-lab button:disabled{opacity:.55}.test-lab .test-lab-error{display:block;margin-top:4px;color:var(--scr-danger)}.test-lab .test-lab-success{display:block;margin-top:4px;color:var(--scr-success)}.test-lab-success a{margin-left:5px;color:inherit;font-weight:750}
    .reward-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;padding:20px 0;border-top:1px solid var(--scr-border-strong);background:transparent}.reward-card{position:relative;isolation:isolate;display:grid;grid-template-columns:96px minmax(0,1fr);gap:13px;padding:12px;overflow:hidden;border:1px solid var(--gm-border,var(--scr-border));border-radius: var(--scr-radius-lg);background:var(--gm-panel,var(--scr-surface));transition:border-color .15s,transform .15s,box-shadow .15s}.reward-card.equipped{border-color:var(--scr-accent-quiet);background:var(--scr-surface-selected);box-shadow:inset 3px 0 var(--scr-accent-quiet)}.reward-card[data-rarity="EPIC"],.reward-card[data-rarity="LEGENDARY"],.reward-card[data-rarity="MYTHIC"]{border-color:color-mix(in srgb,var(--scr-gold) 42%,var(--gm-border,var(--scr-border)))}.reward-card.locked .reward-preview{filter:saturate(.4)}.reward-preview{position:relative;display:grid;place-items:center;min-height:108px;border-radius: var(--scr-radius-md);background:linear-gradient(145deg,var(--scr-panel-strong),var(--scr-bg-sunken));color:var(--scr-accent-contrast);overflow:hidden}.reward-preview>span{position:absolute;left:5px;bottom:5px;padding:3px 5px;border-radius: var(--scr-radius-xs);background:rgba(0,0,0,.62);color:#fff;font-size: var(--scr-type-nano);font-weight: var(--scr-weight-bold);letter-spacing:.08em}.reward-preview[data-kind="PROFILE_FRAME"]{border-radius:50%;margin:4px;min-height:78px;border:3px double color-mix(in srgb,currentColor 64%,var(--scr-gold));box-shadow:0 0 0 4px color-mix(in srgb,currentColor 10%,transparent),inset 0 0 0 8px rgba(0,0,0,.14)}.reward-preview[data-kind="PROFILE_BACKGROUND"]{border-radius:18px 18px 10px 10px}.reward-preview[data-kind="BADGE"],.reward-preview[data-kind="ICON"]{clip-path:polygon(50% 0,90% 18%,100% 58%,70% 100%,30% 100%,0 58%,10% 18%)}.reward-preview[data-token="parchment"]{background:linear-gradient(145deg,#f4e6c6,#d5b77d);color:#765128}.reward-preview[data-token="sine"]{background:linear-gradient(145deg,#1a0d24,#090710);color:#f05bce}.reward-preview[data-token="cyberpunk"],.reward-preview[data-token="neon"]{background:linear-gradient(145deg,#071c27,#03090e);color:#1ee1ec}.reward-preview[data-token="forest"]{background:linear-gradient(145deg,#1c321e,#07100a);color:#91ca73}.reward-preview[data-token="gold"]{background:linear-gradient(145deg,#38270b,#120d05);color:#f2c263}.reward-preview[data-token="constellation"],.reward-preview[data-token="nebula"]{background:radial-gradient(circle at 35% 25%,#493183,#150d2c 44%,#08070e);color:#c5aaff}
.reward-preview[data-token="biblioteca_eterna"]{background:linear-gradient(145deg,#2a231c,#1a1612);color:#c8a870}
.reward-preview[data-token="nocturno"]{background:linear-gradient(145deg,#131827,#080b14);color:#7896dc}
.reward-preview[data-token="archivo_real"]{background:linear-gradient(145deg,#221415,#120a0a);color:#c89664}
.reward-preview[data-token="vacio_cosmico"]{background:radial-gradient(circle at 35% 20%,#2d2548,#100c1c 50%,#05040a);color:#8c64e6}
.reward-preview[data-token="bosque_arcano"]{background:linear-gradient(145deg,#141c12,#080c08);color:#8cbe64}
.reward-preview[data-token="cyber_scriptorium"]{background:linear-gradient(145deg,#0a1a16,#020a08);color:#28dcb4}
.reward-preview[data-token="santuario_celestial"]{background:linear-gradient(145deg,#f8f4f0,#e8e0dc);color:#c89a64}
.reward-preview[data-token="tinta_carmesi"]{background:linear-gradient(145deg,#1e0c0e,#0e0608);color:#c8463c}
.reward-preview[data-token="manga_studio"]{background:linear-gradient(145deg,#f5f5f5,#e0e0e0);color:#333}
.reward-preview[data-token="the_last_writer"]{background:linear-gradient(145deg,#1c160c,#0d0a06);color:#b4a064}
.reward-preview[data-token="eterno_tinta"]{background:linear-gradient(145deg,#10100c,#000);color:#d4b464}
.reward-preview[data-token="cafe_medianoche"]{background:linear-gradient(145deg,#241a11,#17110c);color:#d6a05a}
.reward-preview[data-token="marea_de_tinta"]{background:linear-gradient(145deg,#102030,#0a1018);color:#5fa8c7}
.reward-preview[data-token="founder"]{background:radial-gradient(circle at 30% 20%,#765928,#241807 52%,#0d0904);color:#f3d68a;box-shadow:inset 0 0 0 1px rgba(243,214,138,.34),0 0 22px rgba(221,174,78,.18)}
    .reward-preview[data-ambient-preview]::before{content:'';position:absolute;inset:-30%;pointer-events:none;opacity:.68;animation:ambient-preview-drift 9s ease-in-out infinite alternate}.reward-preview[data-ambient-preview="nebula"]::before{background:radial-gradient(circle at 25% 30%,#d2c4ff 0 1px,transparent 2px),radial-gradient(circle at 62% 48%,#fff 0 1px,transparent 2px),radial-gradient(ellipse at 18% 82%,rgba(132,83,255,.74),transparent 30%),radial-gradient(ellipse at 84% 10%,rgba(72,171,255,.54),transparent 28%)}.reward-preview[data-ambient-preview="archive"]::before{background:radial-gradient(circle at 25% 25%,rgba(255,226,151,.8) 0 1px,transparent 2px),radial-gradient(circle at 72% 62%,rgba(255,205,105,.6) 0 1px,transparent 2px),radial-gradient(ellipse at 12% 20%,rgba(244,185,91,.34),transparent 34%)}.reward-preview[data-ambient-preview="sanctuary"]::before{background:radial-gradient(circle at 28% 26%,rgba(226,255,137,.94) 0 2px,transparent 4px),radial-gradient(circle at 75% 64%,rgba(161,230,99,.8) 0 2px,transparent 4px),radial-gradient(ellipse at 90% 12%,rgba(58,165,91,.54),transparent 35%)}.reward-preview[data-ambient-preview="neon-city"]::before{background:linear-gradient(110deg,transparent 42%,rgba(85,236,255,.75) 49%,transparent 52%),radial-gradient(ellipse at 16% 86%,rgba(255,44,187,.66),transparent 29%),radial-gradient(ellipse at 88% 8%,rgba(48,230,246,.64),transparent 29%)}.reward-preview[data-ambient-preview="parchment"]::before{background:repeating-linear-gradient(100deg,transparent 0 11px,rgba(111,71,30,.22) 12px 13px,transparent 14px 28px),radial-gradient(ellipse at 12% 18%,rgba(255,238,190,.62),transparent 30%);mix-blend-mode:multiply}@keyframes ambient-preview-drift{to{transform:translate3d(7%, -4%, 0) scale(1.06)}}@media(prefers-reduced-motion:reduce){.reward-preview[data-ambient-preview]::before{animation:none}}
    .card-background-preview-image{position:absolute;inset:0;z-index:0;width:100%;height:100%;object-fit:cover;object-position:center;filter:saturate(1.05) contrast(1.02)}.reward-preview[data-kind="PROFILE_BACKGROUND"]::after{z-index:1;background:linear-gradient(120deg,rgba(6,7,14,.45),rgba(6,7,14,.08)),currentColor}.reward-preview[data-kind="PROFILE_BACKGROUND"]>span{z-index:2}
    .reward-card.new{border-color:color-mix(in srgb,var(--gm-accent,var(--scr-primary)) 62%,var(--gm-border,var(--scr-border)))}.reward-card.temporary{border-style:dashed}.state-chip{font-weight:var(--scr-weight-bold);color:var(--gm-text,var(--ion-text-color))}.state-chip[data-state="NEW"]{color:var(--gm-accent,var(--scr-primary))}.state-chip[data-state="TEMPORARY"]{color:var(--scr-gold)}.state-chip[data-state="EQUIPPED"]{color:var(--scr-success)}
    .ad-wallet{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size: var(--scr-type-micro);margin:0 18px 14px;padding:9px 12px;border:1px dashed color-mix(in srgb,var(--gm-accent,var(--scr-primary)) 40%,var(--gm-border,var(--scr-border)));border-radius: var(--scr-radius-md);background:color-mix(in srgb,var(--gm-accent,var(--scr-primary)) 6%,transparent);color:var(--gm-muted,var(--scr-muted))}.ad-wallet app-icon{color:var(--gm-accent,var(--scr-primary))}.ad-wallet strong{color:var(--gm-text,var(--ion-text-color));font-size: var(--scr-type-micro)}.ad-wallet small{flex:1 1 100%;color:var(--gm-text,var(--ion-text-color))}.ad-wallet small.ad-failure{color:var(--scr-danger)}
    .ink-wallet{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 18px 14px;padding:10px 12px;border:1px solid color-mix(in srgb,var(--scr-primary) 38%,var(--scr-border));border-radius:var(--scr-radius-md);background:color-mix(in srgb,var(--scr-primary) 7%,transparent);font-size:var(--scr-type-micro)}.ink-wallet app-icon,.ink-wallet strong{color:var(--scr-primary)}.ink-wallet small{color:var(--scr-muted)}.ink-wallet a{margin-left:auto;color:var(--scr-primary);font-weight:700;text-decoration:none}.ink-wallet em{flex:1 1 100%;color:var(--scr-muted);font-style:normal}.ink-wallet em[role="alert"]{color:var(--scr-danger)}.ink-button{border-color:color-mix(in srgb,var(--scr-primary) 56%,var(--scr-border));color:var(--scr-primary)}
    .ad-progress{flex-wrap:wrap}.ad-pips{display:inline-flex;gap:3px;margin-left:2px}.ad-pips i{width:7px;height:7px;border-radius:50%;border:1px solid color-mix(in srgb,var(--gm-accent,var(--scr-primary)) 55%,transparent)}.ad-pips i.filled{background:var(--gm-accent,var(--scr-primary));border-color:var(--gm-accent,var(--scr-primary))}.ad-button{border-color:color-mix(in srgb,var(--gm-accent,var(--scr-primary)) 45%,var(--gm-border,var(--scr-border)));color:var(--gm-accent,var(--scr-primary))}.ad-button.ready{background:var(--gm-accent,var(--scr-primary));border-color:var(--gm-accent,var(--scr-primary));color:var(--scr-text-on-accent)}
    /* Un cosmetico que se puede conseguir ahora mismo no debe verse apagado. */
    .reward-card.locked:has(.ad-button){filter:none;opacity:1}.reward-card.locked:has(.ink-button){filter:none;opacity:1}
    .reward-copy{min-width:0;display:grid;align-content:start;gap:6px}.reward-title{display:flex;align-items:start;justify-content:space-between;gap:8px}.reward-title strong{font-size: var(--scr-type-micro)}.reward-title>span{font-size: var(--scr-type-nano);font-weight: var(--scr-weight-bold);letter-spacing:.06em;color:var(--gm-muted,var(--scr-muted))}.reward-title>span[data-rarity="EPIC"],.reward-title>span[data-rarity="LEGENDARY"],.reward-title>span[data-rarity="MYTHIC"]{color: var(--scr-gold)}.reward-copy p{margin:0;color:var(--gm-muted,var(--scr-muted));font-size: var(--scr-type-micro);line-height: var(--scr-leading-normal)}.reward-meta{display:flex;gap:4px;flex-wrap:wrap}.reward-meta span{padding:2px 6px;border:1px solid var(--gm-border,var(--scr-border));border-radius:999px;color:var(--gm-muted,var(--scr-muted));font-size:var(--scr-type-nano)}.reward-meta .taxonomy-chip[data-taxonomy="SUTIL"]{color:var(--scr-success)}.reward-meta .taxonomy-chip[data-taxonomy="AMBIENTAL"]{color:var(--scr-primary-dark)}.reward-meta .taxonomy-chip[data-taxonomy="EXPRESIVO"]{color:var(--scr-warning);border-color:color-mix(in srgb,var(--scr-warning) 38%,var(--scr-border))}.reward-copy small{display:flex;align-items:center;gap:4px;flex-wrap:wrap;font-size: var(--scr-type-micro)}.unlocked{color:var(--scr-success)}.requirement{color:var(--gm-muted,var(--scr-muted))}.equip-button{grid-column:1/-1;min-height:34px;font-size: var(--scr-type-micro);border:1px solid var(--gm-border,var(--scr-border));border-radius: var(--scr-radius-sm);background:transparent;color:var(--gm-text,var(--ion-text-color));font-weight: var(--scr-weight-bold)}.equipped .equip-button{border-color:var(--gm-accent,var(--scr-primary));color:var(--gm-accent,var(--scr-primary))}.equip-button:disabled{opacity:.45}.vault-state{grid-column:1/-1;min-height:140px;display:grid;place-content:center;justify-items:center;color:var(--gm-muted,var(--scr-muted));font-size: var(--scr-type-micro)}.vault-error{display:flex;align-items:center;gap:8px;margin:0 18px 14px;padding:10px;border-radius: var(--scr-radius-md);background:color-mix(in srgb,var(--scr-danger) 9%,transparent);color:var(--scr-danger);font-size: var(--scr-type-eyebrow)}.vault-error button{margin-left:auto;border:0;background:transparent;color:inherit;font-weight: var(--scr-weight-bold)}.spinner{width:28px;height:28px;border:2px solid var(--gm-border,var(--scr-border));border-top-color:var(--gm-accent,var(--scr-primary));border-radius:50%;animation:spin .65s linear infinite}.vault footer{display:flex;align-items:center;gap:7px;padding:12px 20px;border-top:1px solid var(--gm-border,var(--scr-border));color:var(--gm-muted,var(--scr-muted));font-size: var(--scr-type-nano)}.vault footer app-icon{color:var(--gm-accent,var(--scr-primary))}.vault footer small{margin-left:auto}
    .reward-card[data-kind="FONT"]{grid-template-columns:minmax(0,1fr)}.reward-card[data-kind="FONT"] .reward-preview{min-height:118px;place-items:stretch;padding:12px 14px;background:linear-gradient(135deg,color-mix(in srgb,var(--scr-accent) 16%,var(--scr-panel-strong)),var(--scr-bg-sunken))}.font-cosmetic-preview{position:relative;z-index:1;display:grid;align-content:center;gap:5px;min-width:0;height:100%;color:var(--gm-text,var(--ion-text-color));text-align:left}.font-cosmetic-preview strong{font-size:clamp(1.1rem,2vw,1.35rem);font-weight:600;line-height:1.1}.font-cosmetic-preview span{font-size:var(--scr-type-small);line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.font-cosmetic-preview small{font-size:var(--scr-type-micro);letter-spacing:.04em;opacity:.76}.reward-card[data-kind="FONT"] .reward-copy{gap:5px}
    .halloween-qa-panel{display:flex;align-items:center;justify-content:space-between;gap:18px;margin:0 16px 14px;padding:12px 14px;border:1px dashed color-mix(in srgb,#f29a48 64%,var(--gm-border,var(--scr-border)));border-radius:10px;background:linear-gradient(105deg,rgba(69,28,69,.44),rgba(24,16,30,.72));}.halloween-qa-panel.is-active{border-style:solid;box-shadow:0 0 0 1px rgba(242,154,72,.14),0 10px 26px rgba(31,10,42,.26)}.halloween-qa-copy{display:grid;gap:3px;min-width:0}.halloween-qa-copy strong{color:var(--gm-text,var(--ion-text-color));font-size:var(--scr-type-small)}.halloween-qa-copy>span:not(.eyebrow){color:var(--gm-muted,var(--scr-muted));font-size:var(--scr-type-micro);line-height:1.35}.halloween-qa-button{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:38px;padding:8px 12px;border:1px solid #e59a51;border-radius:7px;background:rgba(229,154,81,.14);color:#ffd7a6;font:inherit;font-size:var(--scr-type-micro);font-weight:700;white-space:nowrap;cursor:pointer}.halloween-qa-button:hover{background:rgba(229,154,81,.24)}.halloween-qa-checks{display:flex;flex-wrap:wrap;gap:5px;margin-top:4px}.halloween-qa-checks span{padding:3px 6px;border:1px solid rgba(229,154,81,.34);border-radius:999px;color:#f7c58e;font-size:var(--scr-type-nano)}
    @media(hover:hover){.reward-card:not(.locked):hover{transform:translateY(-3px);border-color:color-mix(in srgb,var(--gm-accent,var(--scr-primary)) 58%,var(--gm-border,var(--scr-border)));box-shadow:0 14px 28px rgba(0,0,0,.2)}.reward-card:not(.locked):hover .reward-preview{transform:scale(1.025)}}@media(prefers-reduced-motion:reduce){.reward-card,.reward-preview{transition:none!important}}@media(max-width:700px){.halloween-qa-panel{align-items:stretch;flex-direction:column;gap:10px;margin-inline:8px}.halloween-qa-button{width:100%}.reward-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;padding:10px}.vault-heading{align-items:flex-start;padding:16px}.collection-count{min-width:64px}.reward-tabs{padding-inline:10px}.reward-card{grid-template-columns:1fr;gap:8px;padding:10px}.reward-preview{min-height:72px}.reward-card[data-kind="FONT"] .reward-preview{min-height:108px;padding:10px}.reward-copy{gap:4px}.reward-title{display:grid;gap:2px}.reward-copy p{display:-webkit-box;overflow:hidden;-webkit-box-orient:vertical;-webkit-line-clamp:2}.reward-meta{flex-wrap:nowrap;overflow:hidden}.reward-meta span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.reward-copy small{display:-webkit-box;overflow:hidden;-webkit-box-orient:vertical;-webkit-line-clamp:2}.equip-button{min-height:var(--scr-touch-target)}.vault footer{padding:10px 12px}}@media(max-width:390px){.vault-heading{display:grid;grid-template-columns:minmax(0,1fr) auto}.collection-count{grid-template-columns:auto;justify-content:center;gap:0}.reward-grid{padding-inline:8px}.reward-preview{min-height:64px}.reward-card[data-kind="FONT"] .reward-preview{min-height:96px}.font-cosmetic-preview strong{font-size:1rem}.font-cosmetic-preview span{font-size:var(--scr-type-micro)}}@keyframes spin{to{transform:rotate(360deg)}}
    /* La accion principal de cada tarjeta medía 34px en el movil, por debajo
       del minimo tactil que el resto de la app ya respeta. Va al final: una
       media query no aporta especificidad, asi que solo gana por orden. */
    @media(pointer:coarse){.equip-button{min-height:var(--scr-touch-target)}}

    /* La rareza cambia composición, no solo el color de una etiqueta. */
    .reward-card[data-kind="THEME"][data-rarity="RARE"],.reward-card[data-kind="PROFILE_BACKGROUND"][data-rarity="RARE"]{border-inline-start-width:3px;border-inline-start-color:var(--scr-accent);box-shadow:0 8px 24px color-mix(in srgb,var(--scr-accent) 8%,transparent)}
    .reward-card[data-kind="THEME"][data-rarity="EPIC"],.reward-card[data-kind="PROFILE_BACKGROUND"][data-rarity="EPIC"]{border-color:color-mix(in srgb,var(--scr-accent) 58%,var(--gm-border,var(--scr-border)));background-image:radial-gradient(circle at 0 0,color-mix(in srgb,var(--scr-accent) 14%,transparent),transparent 42%);box-shadow:0 16px 38px color-mix(in srgb,var(--scr-accent) 14%,transparent)}
    .reward-card[data-kind="THEME"][data-rarity="LEGENDARY"],.reward-card[data-kind="PROFILE_BACKGROUND"][data-rarity="LEGENDARY"],.reward-card[data-kind="THEME"][data-rarity="MYTHIC"]{border:1px solid color-mix(in srgb,var(--scr-gold) 72%,var(--gm-border,var(--scr-border)));background-image:linear-gradient(120deg,color-mix(in srgb,var(--scr-gold) 10%,transparent),transparent 34%),radial-gradient(circle at 90% 0,color-mix(in srgb,var(--scr-accent) 16%,transparent),transparent 42%);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--scr-gold) 15%,transparent),0 14px 32px rgba(0,0,0,.2)}

    .premium-themes{position:relative;isolation:isolate;margin:0 16px 18px;padding:18px;border:1px solid color-mix(in srgb,var(--scr-gold) 55%,var(--gm-border,var(--scr-border)));border-radius:24px;background:linear-gradient(145deg,color-mix(in srgb,var(--scr-gold) 7%,var(--gm-panel,var(--scr-surface))),color-mix(in srgb,var(--scr-accent) 7%,var(--gm-panel,var(--scr-surface))));box-shadow:inset 0 0 0 1px rgba(255,255,255,.035),0 24px 64px rgba(0,0,0,.26);overflow:hidden}
    .premium-themes::before{content:"";position:absolute;inset:-70% 35% auto -15%;height:220px;background:conic-gradient(from 90deg,transparent,var(--scr-gold),transparent,var(--scr-accent),transparent);opacity:.1;filter:blur(22px);animation:premium-aura 18s linear infinite;z-index:-1}
    .premium-themes>header{max-width:650px;margin-bottom:16px}.premium-themes h3{margin:6px 0 4px;font:600 clamp(1.15rem,2vw,1.55rem)/1.1 var(--scr-heading-font);letter-spacing:.02em}.premium-themes header p{margin:0;color:var(--gm-muted,var(--scr-muted));font-size:var(--scr-type-micro)}
    .premium-mark{display:inline-flex;align-items:center;gap:6px;color:var(--scr-gold);font-size:var(--scr-type-nano);font-weight:var(--scr-weight-bold);letter-spacing:.11em;text-transform:uppercase}
    .premium-theme-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(248px,1fr));gap:14px}
    .premium-theme-card{display:grid;grid-template-columns:1fr!important;gap:0!important;padding:0!important;min-height:0!important;border-color:color-mix(in srgb,var(--scr-gold) 40%,var(--gm-border,var(--scr-border)))!important;background:var(--gm-panel,var(--scr-surface))!important;overflow:hidden}.premium-theme-card::before{display:none}.premium-theme-card.locked{opacity:.72;filter:saturate(.52)}
    .premium-theme-preview{position:relative;min-height:138px;aspect-ratio:16/7;overflow:hidden;background:var(--scr-bg-sunken)}.premium-theme-preview>span{position:absolute}.premium-theme-preview b{position:absolute;right:10px;top:10px;padding:5px 8px;border-radius:999px;background:rgba(0,0,0,.68);color:#fff;font-size:var(--scr-type-nano);letter-spacing:.08em}.preview-light,.preview-architecture,.preview-surface{inset:0}.preview-ui{z-index:2;left:16px;right:55px;bottom:14px;display:grid;gap:5px;color:#fff;text-shadow:0 1px 8px rgba(0,0,0,.48)}.preview-ui i{font:700 var(--scr-type-nano)/1 var(--scr-font-body);font-style:normal;letter-spacing:.14em;opacity:.72}.preview-ui strong{font:600 var(--scr-type-small)/1.15 var(--scr-font-reading);max-width:170px}.preview-ui em{display:block;width:82%;height:3px;border-radius:99px;background:rgba(255,255,255,.36)}.preview-ui em:nth-of-type(2){width:66%;opacity:.7}.preview-ui em:nth-of-type(3){width:46%;opacity:.48}.preview-control{z-index:3;right:14px;bottom:15px;width:24px;height:24px;border:1px solid rgba(255,255,255,.64);border-radius:50%;background:rgba(0,0,0,.22)}
    .premium-theme-copy{display:grid;grid-template-columns:1fr auto;gap:5px 12px;padding:13px 14px 14px}.premium-theme-copy h4{grid-column:1;margin:0;font:600 1.02rem/1.2 var(--scr-heading-font)}.premium-theme-copy p{grid-column:1/-1;margin:0;color:var(--gm-muted,var(--scr-muted));font-size:var(--scr-type-micro);line-height:1.42}.premium-theme-copy small{grid-column:1;display:flex;align-items:center;gap:5px;color:var(--gm-muted,var(--scr-muted));font-size:var(--scr-type-nano)}.premium-rarity{grid-column:2;grid-row:1/3;color:var(--scr-gold);font-size:var(--scr-type-nano);font-weight:700;letter-spacing:.08em;text-transform:uppercase}.premium-features{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:5px;margin-top:2px}.premium-features span{padding:3px 6px;border:1px solid color-mix(in srgb,var(--scr-gold) 28%,transparent);border-radius:99px;color:var(--gm-muted,var(--scr-muted));font-size:var(--scr-type-nano);line-height:1.2}.premium-equip{grid-column:1/-1;min-height:36px;margin-top:5px}

    [data-theme="aurora_vellum"]{background:linear-gradient(150deg,#071315,#0c2630)}[data-theme="aurora_vellum"] .preview-light{background:conic-gradient(from 210deg at 40% -15%,transparent,#62e7c5,#c8a7ff,transparent 48%);filter:blur(10px);animation:preview-drift 13s ease-in-out infinite alternate}[data-theme="aurora_vellum"] .preview-architecture{inset:28px 12% 0;border:1px solid rgba(200,167,255,.32);border-radius:40% 40% 0 0;backdrop-filter:var(--scr-glass-blur-soft)}[data-theme="aurora_vellum"] .preview-surface{background:linear-gradient(0deg,rgba(98,231,197,.15),transparent 45%)}
    [data-theme="eclipse_codex"]{background:radial-gradient(circle at 50% 46%,#010102 0 18%,#f0c36c 18.8% 19.5%,#5e438a 20%,transparent 34%),linear-gradient(145deg,#151119,#040305)}[data-theme="eclipse_codex"] .preview-light{background:conic-gradient(from 0deg at 50% 46%,transparent,#f0c36c,transparent 18%,#9c7ad9,transparent 48%);animation:preview-orbit 24s linear infinite}[data-theme="eclipse_codex"] .preview-architecture{inset:18px;border:1px solid rgba(240,195,108,.38);border-radius:50%}[data-theme="eclipse_codex"] .preview-surface{background:linear-gradient(90deg,transparent 15%,rgba(240,195,108,.15) 15.4% 15.8%,transparent 16% 84%,rgba(240,195,108,.15) 84.2% 84.6%,transparent 85%)}
    [data-theme="metropolis_nocturne"]{background:linear-gradient(145deg,#050a12,#09182b)}[data-theme="metropolis_nocturne"] .preview-light{background:linear-gradient(90deg,rgba(255,77,184,.2),transparent 42%,rgba(66,232,255,.18));animation:preview-pulse 5s ease-in-out infinite}[data-theme="metropolis_nocturne"] .preview-architecture{background:repeating-linear-gradient(90deg,transparent 0 9%,rgba(66,232,255,.24) 9.3% 9.6%),linear-gradient(0deg,rgba(255,77,184,.22) 0 2px,transparent 2px);clip-path:polygon(0 55%,10% 55%,10% 25%,22% 25%,22% 47%,34% 47%,34% 12%,48% 12%,48% 62%,61% 62%,61% 32%,75% 32%,75% 9%,88% 9%,88% 48%,100% 48%,100% 100%,0 100%)}[data-theme="metropolis_nocturne"] .preview-surface{background:repeating-linear-gradient(0deg,transparent 0 8px,rgba(66,232,255,.08) 9px)}
    [data-theme="archivo_viviente"]{background:linear-gradient(145deg,#0b0c0a,#202214)}[data-theme="archivo_viviente"] .preview-light{background:radial-gradient(ellipse at 50% 100%,rgba(152,214,164,.4),transparent 46%),radial-gradient(circle at 24% 20%,rgba(212,184,102,.28),transparent 24%);animation:preview-breathe 8s ease-in-out infinite}[data-theme="archivo_viviente"] .preview-architecture{background:repeating-radial-gradient(ellipse at 50% 110%,transparent 0 15px,rgba(152,214,164,.22) 16px 17px,transparent 18px 32px);transform:scaleX(1.6)}[data-theme="archivo_viviente"] .preview-surface{background:repeating-linear-gradient(112deg,transparent 0 31px,rgba(212,184,102,.09) 32px 33px)}

    [data-theme="aurora_vellum"] .preview-ui{color:#e4fff8}[data-theme="aurora_vellum"] .preview-control{border-radius:45% 55% 48% 52%;background:rgba(98,231,197,.24)}[data-theme="eclipse_codex"] .preview-ui{left:24px;text-align:center;place-items:center;color:#fff1cf;font-family:var(--scr-font-reading)}[data-theme="eclipse_codex"] .preview-ui i{color:#f0c36c}[data-theme="eclipse_codex"] .preview-control{border-color:#f0c36c;border-radius:2px;background:rgba(240,195,108,.14)}[data-theme="metropolis_nocturne"] .preview-ui{left:14px;bottom:12px;color:#dffaff;font-family:var(--scr-font-mono)}[data-theme="metropolis_nocturne"] .preview-ui strong{font-family:var(--scr-font-mono);letter-spacing:.03em}[data-theme="metropolis_nocturne"] .preview-control{border-radius:0;border-color:#42e8ff;background:rgba(255,77,184,.18)}[data-theme="archivo_viviente"] .preview-ui{color:#fff0bd;font-family:var(--scr-font-reading)}[data-theme="archivo_viviente"] .preview-ui i{color:#d4b866}[data-theme="archivo_viviente"] .preview-control{border-radius:44% 56% 38% 62%;border-color:#98d6a4;background:rgba(152,214,164,.18)}
    @keyframes premium-aura{to{transform:rotate(1turn)}}@keyframes preview-drift{to{transform:translate(8%,-4%) rotate(4deg)}}@keyframes preview-orbit{to{transform:rotate(1turn)}}@keyframes preview-pulse{50%{filter:brightness(1.45)}}@keyframes preview-breathe{50%{transform:scale(1.08)}}
    @media(max-width:700px){.premium-theme-grid{grid-template-columns:none;grid-auto-flow:column;grid-auto-columns:minmax(248px,84vw);overflow-x:auto;overscroll-behavior-inline:contain;padding-bottom:4px;scroll-snap-type:inline proximity}.premium-theme-card{scroll-snap-align:start}.premium-themes{margin-inline:8px;padding:12px}.premium-theme-preview{min-height:126px}}
    @media(max-width:700px){.test-lab{grid-template-columns:36px minmax(0,1fr);margin-inline:8px;padding:11px}.test-lab-icon{width:36px;height:36px}.test-lab button{grid-column:1/-1;width:100%}}
    @media(prefers-reduced-motion:reduce){.premium-themes::before,.premium-theme-preview>span,.wheel-emblem{animation:none!important}}
  `,
  `
    .avatar-collection { margin: 0 16px 16px; padding: 14px; border: 1px solid var(--gm-border,var(--scr-border)); border-radius: var(--scr-radius-lg); background: color-mix(in srgb,var(--gm-panel,var(--scr-surface)) 88%, transparent); }
    .avatar-collection > header { display:flex; align-items:center; justify-content:space-between; gap:12px; margin-bottom:12px; }
    .avatar-collection h3 { margin:3px 0 0; font-size:var(--scr-type-body); }
    .avatar-count { color:var(--gm-muted,var(--scr-muted)); font-size:var(--scr-type-nano); white-space:nowrap; }
    .avatar-collection-grid { display:grid; grid-template-columns:repeat(6,minmax(0,1fr)); gap:8px; }
    .avatar-collection-item { min-width:0; display:grid; grid-template-columns:42px minmax(0,1fr); gap:7px; align-items:center; padding:6px; border:1px solid var(--gm-border,var(--scr-border)); border-radius:var(--scr-radius-md); background:var(--gm-panel,var(--scr-surface)); }
    .avatar-collection-item.equipped { border-color:var(--gm-accent,var(--scr-primary)); box-shadow:0 0 0 1px color-mix(in srgb,var(--gm-accent,var(--scr-primary)) 28%,transparent); }
    .avatar-collection-item.locked { opacity:.78; }
    .avatar-collection-item img { display:block; width:42px; height:42px; border-radius:50%; object-fit:cover; grid-row:1 / span 2; }
    .avatar-fallback { display:grid; place-items:center; width:42px; height:42px; grid-row:1 / span 2; border-radius:50%; background:var(--scr-panel-inset); color:var(--gm-accent,var(--scr-primary)); }
    .avatar-collection-item div { min-width:0; display:grid; gap:1px; }
    .avatar-collection-item strong,.avatar-collection-item small { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .avatar-collection-item strong { font-size:var(--scr-type-nano); }
    .avatar-collection-item small { color:var(--gm-muted,var(--scr-muted)); font-size:var(--scr-type-nano); }
    .avatar-collection-item .avatar-state.is-locked { color:var(--gm-muted,var(--scr-muted)); }
    .avatar-collection-item button { grid-column:2; min-height:26px; padding:3px 7px; border:1px solid var(--gm-border,var(--scr-border)); border-radius:var(--scr-radius-sm); background:transparent; color:var(--gm-text,var(--ion-text-color)); font-size:var(--scr-type-nano); font-weight:700; }
    .avatar-collection-item.equipped button { border-color:var(--gm-accent,var(--scr-primary)); color:var(--gm-accent,var(--scr-primary)); }
    .reward-preview { overflow: hidden; }
    .mascot-equipment-preview { display: block; width: 116px; height: 116px; max-width: none; object-fit: contain; }
    .profile-frame-preview-image { position:absolute; inset:0; display:block; width:100%; height:100%; z-index:1; }
    .profile-frame-preview-image { object-fit:contain; }
    .profile-avatar-preview-image { position:absolute; inset:0; display:block; width:100%; height:100%; z-index:1; object-fit:cover; }
    .reward-preview[data-kind="ICON"] { aspect-ratio:1; min-height:76px; }
    .reward-preview.has-image::before { content:""; position:absolute; inset:0; z-index:2; background:linear-gradient(90deg,rgba(5,5,10,.64),rgba(5,5,10,.16)); pointer-events:none; }
    .reward-preview > span { z-index:3; }
    @media(max-width:900px){.avatar-collection-grid{grid-template-columns:repeat(4,minmax(0,1fr))}}
    @media(max-width:600px){.avatar-collection{margin-inline:10px;padding:10px}.avatar-collection-grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}.avatar-collection-item{grid-template-columns:34px minmax(0,1fr);gap:5px;padding:5px}.avatar-collection-item img,.avatar-fallback{width:34px;height:34px}.avatar-collection-item button{padding-inline:4px}}
    @media(max-width:390px){.avatar-collection-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
  `],
  styleUrls: ['./reward-vault-premium.scss','./reward-wheel-layout.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RewardVaultComponent implements OnInit, OnChanges {
  readonly tr = uiText;

  readonly adRewards=inject(AdRewardService);
  readonly heroFailed = signal(false);
  readonly initialView = input<VaultView>('COLLECTION');
  readonly viewChanged = output<VaultView>();
  readonly view = signal<VaultView>('COLLECTION');
  readonly storeKind = signal<VaultCollectionKind | null>(null);
  readonly service = inject(RewardPersonalizationService);
  private readonly motion = inject(ScriptoriaMotionService);
  private readonly ads = inject(AdPolicyService);
  private readonly sound = inject(SoundService);
  protected readonly entitlements = inject(EntitlementsService);
  private readonly premiumThemeEditor = inject(PremiumThemeService);
  readonly hasCustomTheme = computed(() => !!this.settings.settings().customTheme && this.entitlements.isSupporter());
  readonly testModeAvailable = !environment.production;
  readonly cardBackgroundKind = 'CARD_BACKGROUND' as const;
  readonly selectedKind = signal<VaultCollectionKind>('THEME');
  readonly selectedOrigin = signal<RewardOrigin | null>(null);
  private readonly failedPreviewIds = signal<ReadonlySet<string>>(new Set());
  readonly failedAvatarAssetIds = signal<ReadonlySet<string>>(new Set());
  private fontPreviewsLoading = false;
  private fontPreviewsLoaded = false;
  readonly origins = REWARD_ORIGINS;
  private readonly watching = signal(false);
  private readonly wheelRunning = signal(false);
  @ViewChild(RewardWheelComponent) wheel?:RewardWheelComponent;
  readonly wheelStatus = signal('');
  readonly showOdds = signal(false);
  readonly wheelPrizes = WHEEL_PRIZES;
  readonly avatarAssets = computed(() => {
    // Reward-backed avatars use the same actionable cards as every category.
    return PROFILE_AVATAR_ASSETS.filter(avatar => !avatar.event && this.service.avatarAssetReward(avatar.id)===null && ['avatar-01-escritora','avatar-02-luma','avatar-03-folio'].includes(avatar.id));
  });
  readonly seasonalAvatarAssets = computed(() => {
    const qaMode = this.service.halloweenQaMode();
    return PROFILE_AVATAR_ASSETS.filter(avatar => Boolean(avatar.event) && this.service.avatarAssetReward(avatar.id)===null && this.service.isAvatarAssetUnlocked(avatar.id) && isHalloweenAssetAvailable(avatar.event, new Date(), qaMode));
  });
  readonly tabs: readonly RewardTab[] = [
    { kind: 'THEME', get label(){return uiText("Temas");}, icon: 'palette' },
    { kind: 'WRITER_STYLE', get label(){return uiText("Writer");}, icon: 'feather' },
    { kind: 'PROFILE_FRAME', get label(){return uiText("Marcos");}, icon: 'user-round' },
    { kind: 'PROFILE_BACKGROUND', get label(){return uiText("Fondos");}, icon: 'image' },
    { kind: 'CARD_BACKGROUND', get label(){return uiText("Tarjetas");}, icon: 'image' },
    { kind: 'BADGE', get label(){return uiText("Insignias");}, icon: 'award' },
    { kind: 'ICON', get label(){return uiText("Avatares");}, icon: 'user-round' },
    { kind: 'FONT', get label(){return uiText("Fuentes");}, icon: 'book-text' },
    { kind: 'MASCOT_ACCESSORY', get label(){return uiText("Mascotas");}, icon: 'sparkles' },
    { kind: 'FEATURE', get label(){return uiText("Herramientas");}, icon: 'wand-sparkles' },
    { kind: 'SOUND', get label(){return uiText("Sonidos");}, icon: 'sparkles' },
    { kind: 'TITLE', get label(){return uiText("Títulos");}, icon: 'crown' },
  ];
  readonly catalogRewards = computed(() => canonicalAvatarRewards(
    this.service.library()?.definitions ?? [],
    new Set((this.service.library()?.definitions ?? []).filter(reward => this.service.isUnlocked(reward.id)).map(reward => reward.id)),
    this.service.equippedReward('ICON')?.id ?? null,
  ));
  readonly storeRewards = computed(() => manageableStoreRewards(
    this.catalogRewards(),
    new Set((this.service.library()?.unlocked ?? []).filter(item => rewardIsActive(item)).map(item => item.rewardId)),
  ));
  readonly storeTabs = computed(() => this.tabs.filter(tab => this.storeRewards().some(reward =>
    rewardCollectionCategory(reward)===tab.kind,
  )));
  readonly visibleRewards = computed(() => {
    if (this.view() === 'STORE') {
      const kind = this.storeKind();
      return this.storeRewards().filter(reward => kind === null
        || rewardCollectionCategory(reward)===kind);
    }
    this.service.halloweenQaMode();
    const selectedKind = this.selectedKind();
    if (selectedKind === this.cardBackgroundKind) return (this.service.library()?.definitions ?? []).filter(r=>rewardCollectionCategory(r)==='CARD_BACKGROUND');
    const rewards = this.catalogRewards().filter(reward =>
      rewardCollectionCategory(reward) === selectedKind
      && !(reward.kind === 'THEME' && reward.origin === 'PREMIUM')
      && (reward.kind !== 'PROFILE_BACKGROUND' || isCanonicalAmbientBackgroundToken(this.configToken(reward)))
      && (this.selectedOrigin() === null || reward.origin === this.selectedOrigin())
      && (this.service.isUnlocked(reward.id) || isHalloweenAssetAvailable(this.rewardEvent(reward), new Date(), this.service.halloweenQaMode())));
    return selectedKind === 'PROFILE_BACKGROUND'
      ? canonicalAmbientBackgroundRewards(
        rewards,
        this.service.equippedReward('PROFILE_BACKGROUND')?.id ?? null,
      )
      : rewards;
  });
  readonly premiumThemes = computed(() => {
    this.service.halloweenQaMode();
    return this.service.library()?.definitions.filter(reward =>
      reward.kind === 'THEME'
      && reward.origin === 'PREMIUM'
      && isHalloweenAssetAvailable(this.rewardEvent(reward), new Date(), this.service.halloweenQaMode())) ?? [];
  });
  private readonly rewardPage = signal(0);
  readonly rewardPageSize = 24;
  readonly rewardPageCount = computed(() => Math.max(1, Math.ceil(this.visibleRewards().length / this.rewardPageSize)));
  readonly rewardPageIndex = computed(() => Math.min(this.rewardPage(), this.rewardPageCount() - 1));
  readonly renderedRewards = computed(() => {
    const start = this.rewardPageIndex() * this.rewardPageSize;
    return this.visibleRewards().slice(start, start + this.rewardPageSize);
  });

  changeRewardPage(delta: number): void {
    this.rewardPage.set(Math.max(0, Math.min(this.rewardPageCount() - 1, this.rewardPageIndex() + delta)));
    this.motion.refreshActivePage();
  }
  readonly showPremiumCollection = computed(() =>
    this.view() === 'COLLECTION' && this.selectedKind() === 'THEME'
    && (this.selectedOrigin() === null || this.selectedOrigin() === 'PREMIUM')
    && this.premiumThemes().length > 0);
  readonly latestUnlock = computed(() => this.service.library()?.unlocked[0] ?? null);
  /** El monedero sólo aparece si hay algo que comprar con él. */
  readonly hasRewardedRewards = computed(
    () => this.view() === 'COLLECTION' && this.visibleRewards().some(reward => reward.unlockRule === 'REWARDED_ADS'),
  );
  readonly adStatus = signal('');
  readonly inkStatus = signal('');
  readonly ink = inject(InkService);
  readonly progressionAccess = inject(ProgressionAccessService);
  readonly levelRoute=progressionLevels();
  private readonly ambience=inject(AmbienceService);
  private readonly settings=inject(GlobalSettingsService);
  levelRewards(level:number){return progressionRewardsAt(level,this.service.library()?.definitions??[]);}
  levelTitles(level:number){return this.progressionAccess.snapshot()?.titles.filter(title=>title.level===level)??[];}
  soundKey(reward:RewardDefinition):string|null{return reward.kind==='FEATURE' && typeof reward.config['sound']==='string' ? reward.config['sound'] : null;}
  featureRoute(reward:RewardDefinition):string {
    const key=reward.config['feature'];
    return key==='WEEKLY_GOALS'?'/gamification/goals':key==='WRITING_RECORDS'||key==='HEATMAP'?'/gamification/stats':key==='AMBIENCE'?'/settings':'/escribir';
  }
  featureQuery(reward:RewardDefinition):Record<string,string>{
    return this.featureRoute(reward)==='/escribir' && typeof reward.config['feature']==='string' ? {herramienta:reward.config['feature']} : {};
  }
  previewSound(key:string):void{this.ambience.preview(key,this.settings.settings().ambienceVolume);}
  readonly mascots = inject(MascotService);

  ngOnInit(): void {
    this.view.set(this.initialView());
    void this.load();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['initialView']) { this.rewardPage.set(0); this.view.set(this.initialView()); }
  }

  selectView(view: VaultView): void {
    if (view !== this.view()) this.rewardPage.set(0);
    this.view.set(view);
    this.viewChanged.emit(view);
    this.motion.refreshActivePage();
  }

  selectStoreKind(kind: VaultCollectionKind | null): void {
    if (kind !== this.storeKind()) this.rewardPage.set(0);
    this.storeKind.set(kind);
    if (kind === 'FONT') this.loadFontPreviews();
    this.motion.refreshActivePage();
  }

  private async load(): Promise<void> {
    await this.adRewards?.refresh().catch(()=>{});
    if(this.adRewards?.progress)this.service.contextualAdProgress?.set(new Map(this.adRewards.progress().map(p=>[p.rewardId,p.adsCompleted])));
    // Access reconciliation may grant newly shipped level rewards/Tinta.
    // Read inventory/wallet only afterwards, not from a root-cached library.
    await this.progressionAccess.refresh();
    await Promise.all([
      this.ink.initialize(true),
      this.service.reload({ syncStats: false }),
      this.mascots.initialize(),
    ]);
    // Una sola RPC, y sólo en esta pantalla: el saldo no le interesa al resto
    // de la app y no vale la pena pedirlo en cada arranque.
    if (this.service.library()?.definitions.some(reward => reward.unlockRule === 'REWARDED_ADS')) {
      await this.service.refreshCosmeticCredits();
    }
    await this.service.refreshWheelCredits();
  }

  async unlockTestCatalog(): Promise<void> {
    const unlocked = await this.service.unlockTestCatalog();
    if (!unlocked) return;
    await Promise.all([
      this.ink.initialize(true),
      this.mascots.initialize(),
      this.service.localTestMode() ? Promise.resolve() : this.entitlements.refresh(),
    ]);
    this.sound.play('rewardUnlocked');
    this.motion.refreshActivePage();
  }

  toggleHalloweenQa(): void {
    this.service.setHalloweenQaMode(!this.service.halloweenQaMode());
    this.motion.refreshActivePage();
  }

  selectKind(kind: VaultCollectionKind): void {
    if (kind === this.selectedKind()) return;
    this.rewardPage.set(0);
    this.selectedKind.set(kind);
    if (kind === 'FONT') this.loadFontPreviews();
    this.motion.refreshActivePage();
  }

  selectOrigin(origin: RewardOrigin | null): void {
    if (origin === this.selectedOrigin()) return;
    this.rewardPage.set(0);
    this.selectedOrigin.set(origin);
    this.motion.refreshActivePage();
  }

  ownedReward(rewardId: string): UserReward | null {
    return this.service.library()?.unlocked.find(item => item.rewardId === rewardId) ?? null;
  }
  acquisitionLabel(rewardId:string):string{return uiText(rewardAcquisitionLabel(this.ownedReward(rewardId)));}

  originLabel(origin: RewardOrigin): string {
    return REWARD_ORIGIN_LABELS[origin];
  }

  requirementLabel(reward: RewardDefinition): string {
    return uiText(this.progressFor(reward)?.requirement ?? rewardRequirement(reward));
  }
  progressFor(reward:RewardDefinition){return this.service.library()?.unlockProgress?.[reward.id]??null;}
  sourceLabel(reward:RewardDefinition):string{return reward.config['unlockSource']==='SHOP'?uiText('Tienda · Tinta'):this.originLabel(reward.origin);}
  adActionLabel():string{return this.entitlements.adsFree()?uiText('Desbloquear sin anuncios'):uiText('Ver anuncio');}

  durationLabel(reward: RewardDefinition): string {
    const owned = this.ownedReward(reward.id);
    if (owned?.expiresAt && !rewardIsActive(owned)) return uiText("Temporal · expirada");
    if (owned?.expiresAt) return uiText("Temporal");
    return uiText(rewardDuration(reward, owned));
  }

  state(reward: RewardDefinition): RewardVaultState {
    return rewardVaultState(reward, this.ownedReward(reward.id), this.isEquipped(reward));
  }

  stateLabel(reward: RewardDefinition): string {
    return uiText(rewardStateLabel(this.state(reward)));
  }

  wheelBusy(): boolean {
    return this.wheelRunning() || this.watching() || this.service.wheelBusy();
  }

  chance(prize: WheelPrize): string {
    return chanceLabel(prize);
  }

  async runRewardedWheel(): Promise<void> {
    if (this.wheelBusy()) return;
    this.wheelRunning.set(true);
    this.wheelStatus.set('');
    this.service.wheelError.set(null);
    try {
    if (this.service.wheelCredits() < 1) {
      this.watching.set(true);
      try {
        const before = this.service.wheelCredits();
        const outcome = await this.ads.showWheelReward();
        if (!outcome.earned) {
          this.wheelStatus.set(this.ads.rewardedError() || 'El anuncio no se completó o no hay uno disponible ahora.');
          return;
        }

        let validated = false;
        for (let attempt = 0; attempt < 6; attempt += 1) {
          await this.service.refreshWheelCredits();
          if (this.service.wheelCredits() > before) { validated = true; break; }
          if (attempt < 5) await new Promise<void>(resolve => setTimeout(resolve, 1500));
        }
        if (!validated) {
          this.wheelStatus.set(this.entitlements.isSupporter()
            ? uiText('La recompensa está pendiente de actualizarse. Reintenta sin volver a reclamarla.')
            : uiText("Anuncio completado. Google aún está validándolo; el giro aparecerá al confirmarse."));
          return;
        }
      } finally {
        this.watching.set(false);
      }
    }

    const wheelSound = this.sound.beginWheel();
    let result;
    try {
      result = await this.service.spinRewardedWheel();
      if (result) await this.wheel?.reveal(result.prizeKey);
    } finally { wheelSound.settle(Boolean(result)); }
    if (result) {
      this.wheelStatus.set(uiText("{p0} se añadió a tu progreso.", {p0: (result.label)}));
      this.motion.refreshActivePage();
    }
    } finally {this.wheelRunning.set(false);}
  }

  async equip(reward: RewardDefinition, event: Event): Promise<void> {
    const userId = this.service.library()?.equipped.userId;
    if (reward.kind === 'THEME' && this.hasCustomTheme() && this.service.isEquipped(reward)) {
      this.premiumThemeEditor.clear();
      await this.settings.flush();
      return;
    }
    const wasEquipped = this.service.isEquipped(reward);
    await this.service.equip(reward);
    if (userId !== this.service.library()?.equipped.userId) return;
    if (wasEquipped === this.service.isEquipped(reward)) return;
    if (reward.kind === 'THEME' && this.hasCustomTheme()) {
      this.premiumThemeEditor.clear();
      await this.settings.flush();
    }
    const anchor = (event.currentTarget as HTMLElement | null)?.closest<HTMLElement>('.reward-card') ?? null;
    this.motion.equipReward(anchor, reward.kind);
  }

  async equipAvatarAsset(assetId: string, event: Event): Promise<void> {
    if (!this.service.isAvatarAssetUnlocked(assetId)) return;
    const nextId = this.service.isAvatarAssetEquipped(assetId) ? null : assetId;
    await this.service.equipAvatarAsset(nextId);
    if (!this.service.isAvatarAssetEquipped(assetId)) return;
    const anchor = (event.currentTarget as HTMLElement | null)?.closest<HTMLElement>('.avatar-collection-item') ?? null;
    this.motion.equipReward(anchor, 'ICON');
  }

  markAvatarAssetFailed(assetId: string): void {
    this.failedAvatarAssetIds.update(ids => new Set(ids).add(assetId));
  }

  isMascotAccessory(reward: RewardDefinition): boolean {
    return reward.kind === 'MASCOT_ACCESSORY';
  }

  writerAsset(reward: RewardDefinition) {
    return reward.kind === 'WRITER_STYLE' ? writerAssetForKey(reward.key) : null;
  }

  badgeAsset(reward: RewardDefinition): BadgeAssetDefinition | null {
    return reward.kind === 'BADGE' ? badgeAssetForKey(reward.key) : null;
  }

  isTintaReward(reward: RewardDefinition): boolean {
    return inkPurchasePrice(reward)!==null;
  }

  inkPrice(reward: RewardDefinition): number {
    return inkPurchasePrice(reward) ?? accessoryInkPrice(reward) ?? reward.unlockValue;
  }

  isEquipped(reward: RewardDefinition): boolean {
    if (reward.kind === 'THEME' && this.hasCustomTheme()) return false;
    const key = this.soundKey(reward);
    if (key) return this.service.isUnlocked(reward.id) && this.progressionAccess.hasSound(key)
      && this.settings.settings().ambienceEnabled && this.settings.settings().ambienceSound === key;
    return reward.kind === 'MASCOT_ACCESSORY'
      ? this.mascots.isAccessoryEquipped(reward.id)
      : this.service.isEquipped(reward);
  }

  isInUse(reward: RewardDefinition): boolean {
    return reward.kind === 'THEME'
      ? !this.hasCustomTheme() && this.service.isUnlocked(reward.id) && this.service.activeThemeToken() === this.configToken(reward)
      : this.isEquipped(reward);
  }

  async equipSound(reward: RewardDefinition): Promise<void> {
    const key = this.soundKey(reward);
    if (!key || !this.service.isUnlocked(reward.id) || !this.progressionAccess.has('AMBIENCE') || !this.progressionAccess.hasSound(key)) return;
    const sound = normalizeAmbienceKey(key);
    if (sound !== key) return;
    this.settings.update({ ambienceSound: sound, ambienceEnabled: !this.isEquipped(reward) });
    await this.settings.flush();
  }

  rewardBusy(reward: RewardDefinition): boolean {
    return this.ink.purchasingRewardId() === reward.id || this.mascots.saving();
  }

  canPurchase(reward: RewardDefinition): boolean {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
    return this.isTintaReward(reward) && !this.service.isUnlocked(reward.id)
      && !this.ink.purchasingRewardId() && !this.ink.loading() && !this.ink.error() && !this.mascots.saving()
      && !this.ink.restoring()
      && !!this.ink.wallet().userId && this.ink.wallet().balance >= this.inkPrice(reward);
  }

  async purchaseWithInk(reward: RewardDefinition, event: Event): Promise<void> {
    if (!this.canPurchase(reward)) return;
    const userId = this.ink.wallet().userId;
    this.inkStatus.set('');
    if (!await this.ink.purchaseReward(reward.id,this.inkPrice(reward))) return;
    if (this.ink.wallet().userId !== userId) return;
    await this.service.reload();
    await this.progressionAccess.refresh(true);
    if (this.ink.wallet().userId !== userId) return;
    this.inkStatus.set(uiText("{p0} se añadió a tu colección.", {p0: (reward.name)}));
    const anchor = (event.currentTarget as HTMLElement | null)?.closest<HTMLElement>('.reward-card') ?? null;
    this.motion.reward(anchor, reward.rarity);
    this.sound.play('rewardUnlocked');
  }

  async equipMascotAccessory(reward: RewardDefinition, event: Event): Promise<void> {
    const mascot = mascotForReward(reward);
    const equipment = this.equipmentFor(reward);
    if (!mascot || !equipment || !this.service.isUnlocked(reward.id) || this.mascots.saving()) return;
    const wasEquipped = this.isEquipped(reward);
    if (!await this.mascots.equipAccessory(mascot, wasEquipped ? null : reward.id, equipment.slot)) return;
    const anchor = (event.currentTarget as HTMLElement | null)?.closest<HTMLElement>('.reward-card') ?? null;
    this.motion.equipReward(anchor, reward.kind);
  }

  isRewardedAd(reward: RewardDefinition): boolean {
    return reward.unlockRule === 'REWARDED_ADS';
  }

  busyWith(reward: RewardDefinition): boolean {
    return this.watching() || this.service.claimingRewardId() === reward.id;
  }

  /** Un punto por anuncio: el precio se ve sin leer nada. */
  pips(reward: RewardDefinition): boolean[] {
    const credits = this.adRewards.completed(reward.id);
    return Array.from({ length: 2 }, (_, index) => index < credits);
  }

  adLabel(reward: RewardDefinition): string {
    return this.service.canClaim(reward)
      ? `Desbloquear ${reward.name}`
      : `Ver un anuncio para desbloquear ${reward.name}`;
  }

  /**
   * Con créditos suficientes reclama; si no, muestra un anuncio y espera al
   * callback del servidor. El cliente nunca concede nada por su cuenta: sólo
   * relee el saldo que el servidor ya escribió.
   */
  async unlockWithAds(reward: RewardDefinition, event: Event): Promise<void> {
    if (this.busyWith(reward)) return;
    this.adStatus.set('');
    this.service.claimError.set(null);

    if (this.service.canClaim(reward)) {
      await this.service.claimWithCredits(reward);
      if (!this.service.isUnlocked(reward.id)) return;
      this.adStatus.set(uiText("{p0} es tuyo. Ya puedes equiparlo.", {p0: (reward.name)}));
      // Celebración de desbloqueo, no de equipado: el estilo aún no está
      // puesto y cambiarle el tema sin pedirlo sería una sorpresa.
      const anchor = (event.currentTarget as HTMLElement | null)?.closest<HTMLElement>('.reward-card') ?? null;
      this.motion.reward(anchor, reward.rarity);
      this.sound.play('rewardUnlocked');
      return;
    }

    this.watching.set(true);
    try {
      const unlocked=await this.adRewards.requestReward(reward.id);
      this.service.contextualAdProgress.set(new Map(this.adRewards.progress().map(p=>[p.rewardId,p.adsCompleted])));
      this.adStatus.set(this.adRewards.message());
      if(unlocked){await this.service.reload({syncStats:false});this.motion.reward(null,reward.rarity);this.sound.play('rewardUnlocked');}
    } catch {
      this.adStatus.set(uiText("No fue posible abrir el anuncio. Puedes intentarlo de nuevo más tarde."));
    } finally {
      this.watching.set(false);
    }
  }

  /** El crédito lo escribe el callback SSV de Google, que llega con retraso. */
  private async waitForCredit(): Promise<boolean> {
    const before = this.service.cosmeticCredits();
    for (let attempt = 0; attempt < 4; attempt++) {
      await this.service.refreshCosmeticCredits();
      if (this.service.cosmeticCredits() > before) return true;
      if (attempt < 3) await new Promise<void>(resolve => setTimeout(resolve, 1500));
    }
    return false;
  }

  configToken(reward: RewardDefinition): string {
    return typeof reward.config['token'] === 'string' ? reward.config['token'] : '';
  }

  rewardEvent(reward: RewardDefinition): string | null {
    return typeof reward.config['event'] === 'string' ? reward.config['event'] : null;
  }

  rewardLabel(reward: RewardDefinition): string {
    const canonicalToken = reward.kind === 'PROFILE_BACKGROUND'
      ? canonicalAmbientBackgroundToken(this.configToken(reward))
      : null;
    return canonicalToken ? canonicalAmbientBackgroundLabel(canonicalToken) : reward.name;
  }

  premiumFeatures(reward: RewardDefinition): readonly string[] {
    const features: Readonly<Record<string, readonly string[]>> = {
      aurora_vellum: ['Fuente editorial', 'Fondo aurora', 'Destellos'],
      eclipse_codex: ['Fuente ceremonial', 'Orbitas', 'Focus nocturno'],
      metropolis_nocturne: ['UI arquitectonica', 'Luces urbanas', 'Focus limpio'],
      archivo_viviente: ['Serif humanista', 'Archivo vivo', 'Tinta lenta'],
    };
    return features[this.configToken(reward)] ?? ['Interfaz unica'];
  }

  equipmentFor(reward: RewardDefinition): MascotEquipmentAsset | null {
    const mascot = mascotForReward(reward);
    return mascot ? mascotEquipmentFor(mascot, accessoryToken(reward)) : null;
  }

  previewSurface(reward: RewardDefinition): string | null {
    if (reward.kind !== 'PROFILE_BACKGROUND') return null;
    return this.service.backgroundCatalogInfo(this.configToken(reward))?.surface ?? null;
  }

  cardBackgroundAsset(reward: RewardDefinition): CardBackgroundAsset | null {
    if (this.failedPreviewIds().has(reward.id)) return null;
    if(typeof reward.config['cardBackgroundId']==='string')return cardBackgroundAssetForReward(reward.config['cardBackgroundId']);
    if(reward.kind!=='PROFILE_BACKGROUND')return null;
    return cardBackgroundAssetForReward(this.configToken(reward), reward.key, reward.name);
  }

  storeSceneAsset(reward: RewardDefinition): { src: string } | null {
    if (this.view() !== 'STORE' || reward.kind !== 'THEME' || this.failedPreviewIds().has(reward.id)) return null;
    const wallpaper = this.service.themeCatalogInfo(this.configToken(reward))?.premiumAssets?.wallpaper;
    if (wallpaper?.available) return { src: wallpaper.src };
    return cardBackgroundAssetForReward(this.configToken(reward), reward.key, reward.name);
  }

  previewFailed(rewardId: string): boolean { return this.failedPreviewIds().has(rewardId); }

  fontCosmetic(reward: RewardDefinition): FontCosmetic | null {
    return reward.kind === 'FONT' ? fontCosmeticForToken(this.configToken(reward)) : null;
  }

  backgroundPreviewPreset(reward: RewardDefinition): string | null {
    if (reward.kind !== 'PROFILE_BACKGROUND') return null;
    const token = this.configToken(reward);
    const visualToken = this.service.backgroundCatalogInfo(token)
      ? token
      : canonicalAmbientBackgroundToken(token);
    const entry = visualToken ? this.service.backgroundCatalogInfo(visualToken) : null;
    return entry && visualToken ? backgroundVisualProfile(entry, visualToken).scenePreset : null;
  }

  frameAsset(reward: RewardDefinition): ProfileFrameAsset | null {
    if (reward.kind !== 'PROFILE_FRAME' || this.failedPreviewIds().has(reward.id)) return null;
    return profileFrameAssetForReward(this.configToken(reward), reward.key, reward.name);
  }

  avatarAsset(reward: RewardDefinition): ProfileAvatarAsset | null {
    if (reward.kind !== 'ICON' || this.failedPreviewIds().has(reward.id)) return null;
    return profileAvatarAssetForReward(this.configToken(reward), reward.key, reward.name);
  }

  previewHasImage(reward: RewardDefinition): boolean {
    return this.frameAsset(reward) !== null
      || this.avatarAsset(reward) !== null;
  }

  markPreviewFailed(rewardId: string): void {
    this.failedPreviewIds.update(ids => new Set(ids).add(rewardId));
  }

  private loadFontPreviews(): void {
    if (this.fontPreviewsLoaded || this.fontPreviewsLoading) return;
    this.fontPreviewsLoading = true;
    void preloadFontCosmetics().finally(() => {
      this.fontPreviewsLoaded = true;
      this.fontPreviewsLoading = false;
    });
  }

  backgroundTaxonomy(reward: RewardDefinition): string | null {
    if (reward.kind !== 'PROFILE_BACKGROUND') return null;
    return this.service.backgroundCatalogInfo(this.configToken(reward))?.taxonomy ?? null;
  }

  equipLabel(reward: RewardDefinition): string {
    const label = this.rewardLabel(reward);
    if (!this.service.isUnlocked(reward.id)) return uiText("{p0} está bloqueado", {p0: (label)});
    return this.isEquipped(reward) ? `Quitar ${label}` : `Equipar ${label}`;
  }

  rarityLabel(rarity: RewardDefinition['rarity']): string {
    const labels: Record<RewardDefinition['rarity'], string> = {
      COMMON: 'Común',
      UNCOMMON: 'Poco común',
      RARE: 'Raro',
      EPIC: 'Épico',
      LEGENDARY: 'Legendario',
      MYTHIC: 'Mítico',
    };
    return labels[rarity];
  }

  officialAsset(reward: RewardDefinition): OfficialItemAssetKey {
    return officialAssetForReward(reward);
  }

  wheelAsset(prize: WheelPrize): OfficialItemAssetKey {
    switch (prize.type) {
      case 'XP': return 'xp-star';
      case 'TEMPORARY_THEME': return 'theme-capsule';
      case 'TEMPORARY_BACKGROUND': return 'background-capsule';
      case 'PERMANENT_FRAME': return 'frame-token';
      case 'PREMIUM_PASS': return 'temporary-premium-key';
      case 'EVENT_REWARD': return 'mystery-chest';
    }
  }

  toggleOdds(): void {
    this.showOdds.update(value => !value);
  }
}
