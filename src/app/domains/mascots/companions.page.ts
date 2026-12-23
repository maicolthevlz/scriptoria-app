import {LocalizedDatePipe} from '../../shared/i18n/localized-format.pipe';
import {uiText} from '../../shared/i18n/ui-locale';
import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonContent } from '@ionic/angular/standalone';

import { PageHeaderComponent } from '../../shared/design-system/primitives';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { SoundService } from '../../shared/sound/sound.service';
import { InkService } from '../economy/ink.service';
import { inkReasonLabel } from '../economy/ink.models';
import { RewardDefinition } from '../gamification/gamification.models';
import { rewardRequirement } from '../gamification/reward-presentation';
import { RewardPersonalizationService } from '../gamification/reward-personalization.service';
import { MascotAvatarComponent } from './mascot-avatar.component';
import { halloweenPetSceneFor } from './halloween-pet-scenes.catalog';
import {
  MASCOT_IDENTITIES,
  MascotKey,
  MascotProfile,
  accessoryToken,
  accessoryInkPrice,
  mascotForReward,
  mascotStageLabel,
} from './mascot.models';
import { MascotEquipmentAsset, mascotEquipmentFor } from './mascot-equipment.catalog';
import { AMBIENT_IDLE_KEEP_PROBABILITY, MascotService, shouldPlayAmbientReaction } from './mascot.service';
import { EntitlementsService } from '../monetization/entitlements.service';
import { environment } from '../../../environments/environment';
import { OfficialItemAssetComponent } from '../../shared/components/official-item-asset.component';
import { OfficialItemAssetKey, officialAssetForReward } from '../../shared/official-assets.catalog';
import {
  MASCOT_VISUAL_VARIANTS,
  MASCOT_VISUAL_VARIANT_LABELS,
  MascotVisualVariant,
} from './mascot-visuals.catalog';

const COMPANION_POSES = MASCOT_VISUAL_VARIANTS.filter(
  variant => !['egg-closed', 'egg-cracking', 'hatch'].includes(variant),
);

@Component({
  selector: 'app-companions-page',
  standalone: true,
  imports: [LocalizedDatePipe, DatePipe, IonContent, RouterLink, PageHeaderComponent, ScriptoriaIconComponent, MascotAvatarComponent, OfficialItemAssetComponent],
  template: `
    <ion-content [fullscreen]="true">
      <div class="scr-page companions-page" data-scr-motion-page="companions">
        <app-page-header
          [eyebrow]="tr('Compañeros del Taller')"
          [heading]="tr('Luma y Folio')"
          [subheading]="tr('Dos criaturas nacidas de tu práctica: una cuida la chispa y la otra conserva el hilo.')"
          icon="sparkles"
        />

        <section class="companion-wallet" aria-labelledby="ink-title">
          <span class="companion-wallet__icon" aria-hidden="true">
            <app-official-item-asset asset="ink-bottle" [size]="40" />
          </span>
          <div class="companion-wallet__copy">
            <span class="companion-wallet__label">{{ tr('Tu tinta creativa') }}</span>
            <h2 id="ink-title"><span>{{ ink.wallet().balance }}</span> <small>{{ tr('Tinta disponible') }}</small></h2>
            <p>{{ tr('Gana Tinta con tu progreso y anuncios voluntarios. Dale un toque único a tus compañeros.') }}</p>
          </div>
          <dl class="companion-wallet__totals">
            <div><dt>{{ tr('Ganada') }}</dt><dd>{{ ink.wallet().lifetimeEarned }}</dd></div>
            <div><dt>{{ tr('Usada') }}</dt><dd>{{ ink.wallet().lifetimeSpent }}</dd></div>
          </dl>
        </section>

        @if (ink.error(); as error) { <p class="error" role="alert">{{ error }}</p> }
        @if (mascots.error(); as error) { <p class="error" role="alert">{{ error }}</p> }

        @if (mascots.pendingHatch(); as newborn) {
          <section class="hatch-celebration" role="status" aria-live="polite">
            <span class="hatch-rings" aria-hidden="true"></span>
            <app-mascot-avatar
              [mascot]="newborn"
              state="HATCHED"
              variant="hatch"
              [accessoryTokens]="equippedTokens(profile(newborn))"
            />
            <div>
              <span class="eyebrow">{{ tr('Un huevo acaba de abrirse') }}</span>
              <h2>{{ tr('¡{p0} despertó!', {p0: (identity(newborn).name)}) }}</h2>
              <p>{{ tr(identity(newborn).personality) }}</p>
            </div>
            <button type="button" (click)="acknowledgeHatch(newborn)">{{ tr('Conocer a {p0}', {p0: (identity(newborn).name)}) }}</button>
          </section>
        }

        <section class="mascot-grid" [attr.aria-label]="tr('Mascotas de Scriptoria')">
          @for (key of mascotKeys; track key) {
            @let companion = profile(key);
            <article
              class="mascot-card"
              [class.selected]="selectedMascot() === key"
              [class.locked]="companion?.state !== 'HATCHED'"
              (click)="selectMascot(key)"
            >
              <div class="mascot-visual" [class.halloween-scene]="halloweenEventActive()">
                @if (halloweenEventActive()) {
                  <img class="halloween-pet-scene" [src]="petScene(key)" alt="" aria-hidden="true" />
                }
                <app-mascot-avatar
                  [mascot]="key"
                  [state]="companion?.state ?? 'EGG'"
                  [variant]="displayVariant(key, companion)"
                  [accessoryTokens]="equippedTokens(companion)"
                />
              </div>
              <div class="mascot-copy">
                <span>{{ tr(identity(key).species) }}</span>
                <h2>{{ companion?.state === 'HATCHED' ? identity(key).name : tr(identity(key).eggName) }}</h2>
                <strong>{{ tr(identity(key).role) }}</strong>
                <p>{{ tr(identity(key).personality) }}</p>
                @if (!companion || companion.state === 'EGG') {
                  <small><app-icon name="lock" size="13" /> {{ tr(identity(key).unlockRequirement) }}</small>
                  <button
                    type="button"
                    class="egg-open"
                    [disabled]="mascots.hatching() !== null"
                    (click)="hatch(key, $event)"
                  >
                    <app-icon name="sparkles" size="15" />
                    {{ mascots.hatching() === key ? tr('Abriendo…') : tr('Abrir huevo') }}
                  </button>
                } @else {
                  <div class="affinity">
                    <span>{{ tr('{p0} · {p1} afinidad', {p0: (stageLabel(companion)), p1: (companion.affinity)}) }}</span>
                    <i><b [style.width.%]="affinityProgress(companion)"></b></i>
                  </div>
                  <label class="nickname-field" (click)="$event.stopPropagation()">
                    <span>{{ tr('Apodo') }}</span>
                    <input
                      type="text"
                      maxlength="32"
                      [value]="companion.nickname ?? ''"
                      [placeholder]="tr('Ponle un apodo')"
                      (change)="rename(key, $any($event.target).value)"
                    />
                  </label>
                  <blockquote>“{{ identity(key).tip }}”</blockquote>
                }
              </div>
            </article>
          }
        </section>

        @if (profile(selectedMascot())?.state === 'HATCHED') {
          <section class="gesture-studio" aria-labelledby="gesture-title">
            <header>
              <div>
                <span class="eyebrow">{{ tr('Gestos y poses') }}</span>
                <h2 id="gesture-title">{{ tr('Ver todas las expresiones de {p0}', {p0: (identity(selectedMascot()).name)}) }}</h2>
              </div>
              <small>{{ tr('También cambiará de gesto ocasionalmente mientras estés aquí.') }}</small>
            </header>
            <div class="pose-chips" role="list" [attr.aria-label]="tr('Expresiones disponibles')">
              @for (variant of poseOptions; track variant) {
                <button
                  type="button"
                  role="listitem"
                  [class.active]="displayVariant(selectedMascot(), profile(selectedMascot())) === variant"
                  (click)="choosePose(variant)"
                >{{ poseLabel(variant) }}</button>
              }
            </div>
          </section>
        }

        <section class="wardrobe" aria-labelledby="wardrobe-title">
          <header>
            <div><span class="eyebrow">{{ tr('Inventario compartido') }}</span><h2 id="wardrobe-title">{{ tr('Ropa y accesorios de {p0}', {p0: (identity(selectedMascot()).name)}) }}</h2></div>
            <a routerLink="/recompensas">{{ tr('Ver toda la bóveda') }}</a>
          </header>
          <div class="accessory-grid">
            @for (reward of accessories(); track reward.id) {
              <article [class.owned]="rewards.isUnlocked(reward.id)" [class.equipped]="mascots.isAccessoryEquipped(reward.id)">
                @let equipment = equipmentFor(reward);
                <div class="accessory-icon">
                  @if (equipment) {
                    <img [src]="equipment.src" alt="" aria-hidden="true" loading="lazy" decoding="async" />
                  } @else {
                    <app-official-item-asset [asset]="officialAsset(reward)" [size]="42" />
                  }
                </div>
                <div><small>{{ reward.rarity }}</small><h3>{{ reward.name }}</h3>@if (mascots.isAccessoryEquipped(reward.id)) { <strong class="equipped-badge">{{ tr('Equipado') }}</strong> }<p>{{ reward.description }}</p></div>
                @if (rewards.isUnlocked(reward.id)) {
                  <button
                    type="button"
                    [disabled]="mascots.saving() || profile(selectedMascot())?.state === 'EGG'"
                    (click)="equip(reward); $event.stopPropagation()"
                  >{{ mascots.isAccessoryEquipped(reward.id) ? tr('Quitar') : tr('Equipar') }}</button>
                } @else if (price(reward); as amount) {
                  <button
                    type="button"
                    class="purchase"
                    [disabled]="ink.purchasingRewardId() !== null || ink.wallet().balance < amount"
                    (click)="purchase(reward); $event.stopPropagation()"
                  >{{ ink.purchasingRewardId() === reward.id ? tr('Canjeando…') : amount + ' Tinta' }}</button>
                } @else {
                  <small class="requirement"><app-icon name="lock" size="12" /> {{ requirement(reward) }}</small>
                }
              </article>
            } @empty {
              <p class="empty">{{ tr('La colección se sincronizará cuando la migración de mascotas esté activa.') }}</p>
            }
          </div>
        </section>

        @if (ink.ledger().length) {
          <details class="ink-history">
            <summary>{{ tr('Movimientos de Tinta') }}</summary>
            <ul>
              @for (entry of ink.ledger(); track entry.id) {
                <li>
                  <span>{{ reasonLabel(entry.reason) }}<small>{{ entry.createdAt | scrDate:'dd MMM, HH:mm' }}</small></span>
                  <strong [class.spend]="entry.direction === 'SPEND'">{{ entry.direction === 'EARN' ? '+' : '−' }}{{ entry.amount }}</strong>
                </li>
              }
            </ul>
            @if(ink.hasMoreLedger()) {<button type="button" class="history-more" [disabled]="ink.loadingLedger()" (click)="ink.loadMoreLedger()">{{ink.loadingLedger()?tr('Cargando…'):tr('Ver más movimientos')}}</button>}
          </details>
        }
      </div>
    </ion-content>
  `,
  styleUrl: './companions-wallet.scss',
  styles: [`
    .test-hatch-lab{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:12px;padding:14px;border:1px dashed color-mix(in srgb,var(--scr-primary) 55%,var(--scr-border));border-radius:var(--scr-radius-lg);background:color-mix(in srgb,var(--scr-primary) 7%,var(--scr-panel-bg,var(--scr-surface)))}.test-hatch-lab>app-icon{color:var(--scr-primary)}.test-hatch-lab h2,.test-hatch-lab p{margin:0}.test-hatch-lab h2{font-size:var(--scr-type-body)}.test-hatch-lab p,.test-hatch-lab small{color:var(--scr-text-secondary);font-size:var(--scr-type-nano)}.test-hatch-lab small{display:block;margin-top:4px;color:var(--scr-danger)}.test-hatch-lab small.success{color:var(--scr-success)}.test-hatch-lab button,.mascot-copy .egg-open{min-height:40px;padding:0 13px;border:1px solid var(--scr-primary);border-radius:var(--scr-radius-lg);background:var(--scr-primary);color:var(--scr-on-primary,#08070d);font-weight:750}.test-hatch-lab button:disabled,.mascot-copy .egg-open:disabled{opacity:.5}.mascot-copy .egg-open{display:flex;align-items:center;justify-content:center;gap:6px;width:100%;margin-top:10px}@media(max-width:800px){.test-hatch-lab{grid-template-columns:36px minmax(0,1fr)}.test-hatch-lab button{grid-column:1/-1;width:100%}}
    .gesture-studio{display:grid;gap:10px;padding:18px 0;border:0;border-block:1px solid var(--scr-border-strong);border-radius:0;background:transparent}.gesture-studio header{display:flex;align-items:end;justify-content:space-between;gap:12px}.gesture-studio h2{margin:3px 0 0;font:650 1.05rem/1.2 var(--scr-heading-font)}.gesture-studio header small{max-width:310px;color:var(--scr-text-secondary);font-size:var(--scr-type-nano);text-align:right}.pose-chips{display:flex;gap:7px;overflow-x:auto;padding:2px 1px 5px;scrollbar-width:thin}.pose-chips button{flex:0 0 auto;min-height:36px;padding:0 11px;border:1px solid var(--scr-border);border-radius:var(--scr-radius-sm);background:transparent;color:var(--scr-text-secondary);font-size:var(--scr-type-nano);font-weight:700}.pose-chips button.active{border-color:var(--scr-primary);background:color-mix(in srgb,var(--scr-primary) 13%,var(--scr-bg-sunken));color:var(--scr-primary)}@media(max-width:650px){.gesture-studio header{display:grid}.gesture-studio header small{text-align:left}}
    ion-content{flex:1 1 auto;width:100%;min-height:0}.companions-page{display:grid;align-content:start;gap:var(--scr-space-5)}.eyebrow{color:var(--scr-primary);font-size:var(--scr-type-nano);font-weight:750;letter-spacing:0;text-transform:uppercase}.ink-wallet{position:relative;display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:10px 16px;padding:18px;border:1px solid color-mix(in srgb,var(--scr-primary) 42%,var(--scr-border));border-radius:var(--scr-radius-lg);background:radial-gradient(circle at 0 50%,color-mix(in srgb,var(--scr-primary) 13%,transparent),transparent 32%),var(--scr-panel-bg,var(--scr-surface));overflow:hidden}.ink-symbols{position:relative;display:block;width:68px;height:58px}.ink-symbols app-official-item-asset{position:absolute}.ink-symbols app-official-item-asset:nth-child(1){left:0;bottom:0}.ink-symbols app-official-item-asset:nth-child(2){right:3px;top:0}.ink-symbols app-official-item-asset:nth-child(3){right:0;bottom:1px}.ink-wallet h2{margin:3px 0;font:650 1.4rem/1 var(--scr-heading-font)}.ink-wallet p{margin:0;color:var(--scr-text-secondary);font-size:var(--scr-type-micro)}.wallet-totals{display:flex;gap:7px;flex-wrap:wrap}.wallet-totals span{padding:5px 8px;border:1px solid var(--scr-border);border-radius:999px;color:var(--scr-text-secondary);font-size:var(--scr-type-nano)}.error{margin:0;padding:10px 12px;border-radius:var(--scr-radius-lg);background:color-mix(in srgb,var(--scr-danger) 9%,transparent);color:var(--scr-danger);font-size:var(--scr-type-micro)}.hatch-celebration{position:relative;isolation:isolate;display:grid;grid-template-columns:120px minmax(0,1fr) auto;align-items:center;gap:16px;padding:18px;border:1px solid color-mix(in srgb,var(--scr-gold) 52%,var(--scr-border));border-radius:var(--scr-radius-lg);background:radial-gradient(circle at 8% 50%,color-mix(in srgb,var(--scr-primary) 22%,transparent),transparent 34%),var(--scr-panel-bg,var(--scr-surface));overflow:hidden}.hatch-celebration app-mascot-avatar{position:relative;z-index:1;width:120px}.hatch-celebration h2{margin:3px 0;font:650 1.35rem/1.15 var(--scr-heading-font)}.hatch-celebration p{margin:6px 0 0;color:var(--scr-text-secondary);font-size:var(--scr-type-micro);line-height:1.45}.hatch-celebration button{position:relative;z-index:1;min-height:40px;padding:0 14px;border:1px solid var(--scr-primary);border-radius:var(--scr-radius-lg);background:color-mix(in srgb,var(--scr-primary) 12%,transparent);color:var(--ion-text-color);font-weight:750}.hatch-rings{position:absolute;left:60px;top:50%;width:70px;height:70px;border:1px solid color-mix(in srgb,var(--scr-gold) 55%,transparent);border-radius:50%;transform:translate(-50%,-50%);animation:hatch-ring 2.4s ease-out infinite}.hatch-rings::after{content:'';position:absolute;inset:-1px;border:inherit;border-radius:inherit;animation:hatch-ring 2.4s .8s ease-out infinite}.mascot-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.mascot-card{display:grid;grid-template-columns:minmax(120px,160px) minmax(0,1fr);align-items:center;gap:12px;padding:16px;border:1px solid var(--scr-border);border-radius:var(--scr-radius-lg);background:var(--scr-panel-bg,var(--scr-surface));box-shadow:var(--scr-shadow-soft);cursor:pointer}.mascot-card.selected{border-color:color-mix(in srgb,var(--scr-primary) 62%,var(--scr-border));background:var(--scr-surface-selected);box-shadow:inset 3px 0 var(--scr-accent-quiet)}.mascot-card.locked{filter:saturate(.68)}.mascot-copy{min-width:0}.mascot-copy>span{color:var(--scr-text-secondary);font-size:var(--scr-type-nano)}.mascot-copy h2{margin:3px 0;font:650 1.35rem/1.1 var(--scr-heading-font)}.mascot-copy strong{font-size:var(--scr-type-micro)}.mascot-copy p{margin:7px 0;color:var(--scr-text-secondary);font-size:var(--scr-type-micro);line-height:1.5}.mascot-copy small{display:flex;gap:5px;color:var(--scr-text-secondary);font-size:var(--scr-type-nano)}.mascot-copy blockquote{margin:9px 0 0;padding-left:10px;border-left:2px solid var(--scr-primary);color:var(--scr-text-secondary);font:italic var(--scr-type-micro)/1.5 var(--scr-writing-font,var(--scr-body-font))}.affinity{display:grid;gap:5px}.affinity span{font-size:var(--scr-type-nano);color:var(--scr-text-secondary)}.affinity i{height:5px;border-radius:999px;background:var(--scr-bg-sunken);overflow:hidden}.affinity b{display:block;height:100%;border-radius:inherit;background:linear-gradient(90deg,var(--scr-primary),var(--scr-gold))}.wardrobe{display:grid;gap:12px}.wardrobe>header{display:flex;justify-content:space-between;align-items:end;gap:12px}.wardrobe h2{margin:4px 0 0;font:650 1.2rem/1.2 var(--scr-heading-font)}.wardrobe a{color:var(--scr-primary);font-size:var(--scr-type-micro);font-weight:700}.accessory-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px}.accessory-grid article{display:grid;grid-template-columns:auto minmax(0,1fr);gap:10px;padding:12px;border:1px solid var(--scr-border);border-radius:var(--scr-radius-lg);background:var(--scr-panel-bg,var(--scr-surface))}.accessory-grid article.equipped{border-color:var(--scr-primary)}.accessory-icon{display:grid;place-items:center;width:48px;height:48px;border-radius:var(--scr-radius-lg);background:color-mix(in srgb,var(--scr-primary) 10%,var(--scr-bg-sunken));color:var(--scr-primary)}.accessory-grid h3{margin:2px 0;font-size:var(--scr-type-body)}.accessory-grid p{margin:0;color:var(--scr-text-secondary);font-size:var(--scr-type-nano);line-height:1.4}.accessory-grid small{color:var(--scr-text-secondary);font-size:var(--scr-type-nano)}.accessory-grid button,.requirement{grid-column:1/-1;display:flex;align-items:center;justify-content:center;gap:5px;min-height:38px;border:1px solid var(--scr-border);border-radius:var(--scr-radius-lg);background:transparent;color:var(--ion-text-color);font-weight:700;font-size:var(--scr-type-micro)}.accessory-grid button.purchase{border-color:var(--scr-primary);color:var(--scr-primary)}.accessory-grid button:disabled{opacity:.48}.equipped-badge{display:inline-block;margin:4px 0 0;padding:2px 8px;border-radius:999px;background:color-mix(in srgb,var(--scr-primary) 14%,transparent);color:var(--scr-primary);font-size:var(--scr-type-nano);font-weight:700}.empty{grid-column:1/-1;color:var(--scr-text-secondary)}.ink-history{padding:14px;border:1px solid var(--scr-border);border-radius:var(--scr-radius-lg);background:var(--scr-panel-bg,var(--scr-surface))}.ink-history summary{cursor:pointer;font-weight:700}.ink-history ul{display:grid;gap:7px;margin:12px 0 0;padding:0;list-style:none}.ink-history li{display:flex;justify-content:space-between;gap:12px;padding-top:7px;border-top:1px solid var(--scr-border-subtle)}.ink-history li span{display:grid;font-size:var(--scr-type-micro)}.ink-history li small{color:var(--scr-text-secondary);font-size:var(--scr-type-nano)}.ink-history li strong{color:var(--scr-success)}.ink-history li strong.spend{color:var(--scr-primary)}@keyframes hatch-ring{0%{opacity:.7;transform:translate(-50%,-50%) scale(.6)}100%{opacity:0;transform:translate(-50%,-50%) scale(2.1)}}@media(max-width:800px){.mascot-grid{grid-template-columns:1fr}.mascot-card{grid-template-columns:112px minmax(0,1fr)}.hatch-celebration{grid-template-columns:92px minmax(0,1fr)}.hatch-celebration app-mascot-avatar{width:92px}.hatch-celebration button{grid-column:1/-1}}@media(max-width:520px){.ink-wallet{grid-template-columns:auto minmax(0,1fr)}.ink-wallet p,.wallet-totals{grid-column:1/-1}.mascot-card{grid-template-columns:92px minmax(0,1fr);padding:12px}.accessory-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.accessory-grid article{grid-template-columns:1fr;gap:7px;padding:10px}.accessory-icon{width:42px;height:42px}.accessory-grid p{display:-webkit-box;overflow:hidden;-webkit-box-orient:vertical;-webkit-line-clamp:2}}@media(max-width:370px){.accessory-grid{grid-template-columns:1fr}}@media(prefers-reduced-motion:reduce){.hatch-rings,.hatch-rings::after{animation:none}}
  `,
  `
    .mascot-visual { position: relative; display: grid; place-items: center; min-width: 0; min-height: 160px; overflow: hidden; border-radius: var(--scr-radius-lg); background: color-mix(in srgb, var(--scr-primary) 8%, var(--scr-bg-sunken)); }
    .mascot-visual app-mascot-avatar { position: relative; z-index: 2; width: 100%; }
    .halloween-pet-scene { position: absolute; inset: 0; z-index: 0; width: 100%; height: 100%; object-fit: cover; opacity: .72; filter: saturate(.92); }
    .halloween-scene::after { content: ''; position: absolute; inset: 0; z-index: 1; background: linear-gradient(180deg, transparent 48%, rgba(9, 5, 17, .34)); pointer-events: none; }
    .accessory-icon { overflow: hidden; }
    .accessory-icon img { display: block; width: 96px; height: 96px; max-width: none; object-fit: contain; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CompanionsPage implements OnInit, OnDestroy {
  readonly tr = uiText;

  readonly ink = inject(InkService);
  readonly mascots = inject(MascotService);
  readonly rewards = inject(RewardPersonalizationService);
  readonly halloweenEventActive = this.rewards.halloweenEventActive;
  private readonly sound = inject(SoundService);
  private readonly entitlements = inject(EntitlementsService);
  readonly mascotKeys: readonly MascotKey[] = ['LUMA', 'FOLIO'];
  readonly poseOptions = COMPANION_POSES;
  readonly selectedMascot = signal<MascotKey>('LUMA');
  readonly previewVariant = signal<MascotVisualVariant | null>(null);
  readonly testModeAvailable = !environment.production;
  readonly testStatus = signal('');
  readonly accessories = computed(() => this.rewards.library()?.definitions.filter(reward =>
    reward.kind === 'MASCOT_ACCESSORY' && mascotForReward(reward) === this.selectedMascot()) ?? []);
  readonly reasonLabel = inkReasonLabel;
  readonly stageLabel = mascotStageLabel;
  private ambientTimer: ReturnType<typeof setTimeout> | undefined;

  async ngOnInit(): Promise<void> {
    await Promise.all([
      this.ink.initialize(true),
      this.mascots.initialize(),
      this.rewards.initialize(),
    ]);
    if (this.mascots.pendingHatch()) this.sound.play('mascotAction');
    else if (this.profile(this.selectedMascot())?.state === 'HATCHED') {
      this.mascots.react(this.selectedMascot(), 'wave');
    }
    this.scheduleAmbientReaction();
  }

  ngOnDestroy(): void {
    if (this.ambientTimer) clearTimeout(this.ambientTimer);
  }

  identity(key: MascotKey) { return MASCOT_IDENTITIES[key]; }
  petScene(key: MascotKey): string { return halloweenPetSceneFor(key); }
  profile(key: MascotKey): MascotProfile | null { return this.mascots.profile(key); }
  price(reward: RewardDefinition): number | null { return accessoryInkPrice(reward); }
  requirement(reward: RewardDefinition): string { return rewardRequirement(reward); }
  officialAsset(reward: RewardDefinition): OfficialItemAssetKey { return officialAssetForReward(reward); }
  equipmentFor(reward: RewardDefinition): MascotEquipmentAsset | null {
    const mascot = mascotForReward(reward);
    return mascot ? mascotEquipmentFor(mascot, accessoryToken(reward)) : null;
  }
  poseLabel(variant: MascotVisualVariant): string { return MASCOT_VISUAL_VARIANT_LABELS[variant]; }

  displayVariant(key: MascotKey, profile: MascotProfile | null): MascotVisualVariant {
    if (this.mascots.hatching() === key) return 'egg-cracking';
    if (profile?.state !== 'HATCHED') return 'egg-closed';
    if (this.mascots.pendingHatch() === key) return 'hatch';
    if (key === this.selectedMascot() && this.previewVariant()) return this.previewVariant()!;
    return this.mascots.visualVariant(key);
  }

  selectMascot(mascot: MascotKey): void {
    this.selectedMascot.set(mascot);
    this.previewVariant.set(null);
    if (this.profile(mascot)?.state === 'HATCHED') this.mascots.react(mascot, 'happy');
  }

  choosePose(variant: MascotVisualVariant): void {
    if (this.profile(this.selectedMascot())?.state !== 'HATCHED') return;
    this.previewVariant.set(variant);
    this.mascots.react(this.selectedMascot(), variant, 0);
  }

  equippedTokens(profile: MascotProfile | null): readonly string[] {
    if (!profile) return [];
    return this.mascots.equippedAccessoryTokens(profile.mascotKey, this.rewards.library()?.definitions);
  }

  affinityProgress(profile: MascotProfile): number {
    if (profile.stage >= 3) return 100;
    const floor = profile.stage >= 2 ? 100 : 0;
    const ceiling = profile.stage >= 2 ? 300 : 100;
    return Math.max(0, Math.min(100, Math.round(((profile.affinity - floor) / (ceiling - floor)) * 100)));
  }

  async purchase(reward: RewardDefinition): Promise<void> {
    const price=this.price(reward);if(price===null)return;
    if (!await this.ink.purchaseMascotAccessory(reward.id,price)) return;
    await this.rewards.reload();
  }

  async prepareTestExperience(): Promise<void> {
    this.testStatus.set('');
    const result = await this.rewards.unlockTestCatalog();
    if (!result) return;
    await Promise.all([
      this.ink.initialize(true),
      this.mascots.initialize(),
      this.rewards.localTestMode() ? Promise.resolve() : this.entitlements.refresh(),
    ]);
    this.selectedMascot.set('LUMA');
    this.previewVariant.set(null);
    this.testStatus.set(uiText("{p0} recompensas listas. Abre cada huevo cuando quieras.", {p0: (result.rewardsUnlocked)}));
  }

  async hatch(mascot: MascotKey, event: Event): Promise<void> {
    event.stopPropagation();
    if (!await this.mascots.hatchForTesting(mascot)) return;
    this.selectedMascot.set(mascot);
    this.previewVariant.set(null);
    this.sound.play('mascotAction');
  }

  async equip(reward: RewardDefinition): Promise<void> {
    const mascot = mascotForReward(reward);
    const equipment = this.equipmentFor(reward);
    if (!mascot || !equipment) return;
    const remove = this.mascots.isAccessoryEquipped(reward.id);
    if (!await this.mascots.equipAccessory(mascot, remove ? null : reward.id, equipment.slot)) return;
    if (!remove) this.sound.play('rewardUnlocked');
  }

  async rename(mascot: MascotKey, nickname: string): Promise<void> {
    await this.mascots.rename(mascot, nickname);
  }

  acknowledgeHatch(mascot: MascotKey): void {
    this.mascots.acknowledgeHatch(mascot);
    this.mascots.react(mascot, 'celebrate');
    if (this.mascots.pendingHatch()) this.sound.play('mascotAction');
  }

  private scheduleAmbientReaction(): void {
    if (this.ambientTimer) clearTimeout(this.ambientTimer);
    // Un solo timeout encadenado (nunca un intervalo): barato y se detiene
    // solo con ngOnDestroy. 20-45 s + sesgo a seguir quieta.
    const delay = 20_000 + Math.floor(Math.random() * 25_000);
    this.ambientTimer = setTimeout(() => {
      this.ambientTimer = undefined;
      if (Math.random() < AMBIENT_IDLE_KEEP_PROBABILITY) {
        this.scheduleAmbientReaction();
        return;
      }
      const mascot = this.selectedMascot();
      const reduceMotion = document.documentElement.dataset['reduceMotion'] === 'true'
        || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
      if (shouldPlayAmbientReaction({
        variant: this.mascots.visualVariant(mascot),
        hidden: document.hidden,
        reduceMotion,
        previewing: this.previewVariant() !== null,
        hatching: this.mascots.hatching() !== null,
        hatched: this.profile(mascot)?.state === 'HATCHED',
        pendingHatch: this.mascots.pendingHatch() !== null,
      })) {
        this.mascots.ambientReaction(mascot);
      }
      this.scheduleAmbientReaction();
    }, delay);
  }
}
