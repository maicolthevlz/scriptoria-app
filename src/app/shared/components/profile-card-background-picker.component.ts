import {uiText} from '../i18n/ui-locale';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';

import { CARD_BACKGROUND_ASSETS } from '../card-background-assets.catalog';
import { ProfileCardBackgroundSelectionService } from '../profile-card-background-selection.service';
import { ScriptoriaIconComponent } from './scriptoria-icon.component';
import { isHalloweenAssetAvailable } from '../events/halloween-event';
import {RewardPersonalizationService} from '../../domains/gamification/reward-personalization.service';
import {rewardRequirement} from '../../domains/gamification/reward-presentation';
import {RouterLink} from '@angular/router';

@Component({
  selector: 'app-profile-card-background-picker',
  standalone: true,
  imports: [ScriptoriaIconComponent,RouterLink],
  template: `
    <section class="card-background-picker" aria-labelledby="profile-card-background-title">
      @if(selection.error()){<p role="status">{{tr(selection.error())}}</p>}
      <header class="picker-header">
        <div>
          <span class="picker-eyebrow">{{ tr('Identidad visual') }}</span>
          <h3 id="profile-card-background-title"><app-icon name="image" size="16" />  {{ tr('Fondo de tarjeta') }}</h3>
        </div>
        @if (selection.equipped()) {
          <button type="button" class="clear-button" (click)="selection.clear()" [title]="tr('Quitar fondo de tarjeta')" [attr.aria-label]="tr('Quitar fondo de tarjeta')">
            <app-icon name="x" size="15" />
            <span>{{ tr('Quitar') }}</span>
          </button>
        }
      </header>

      <div class="background-grid" role="group" [attr.aria-label]="tr('Fondos de tarjeta disponibles')">
        @for (background of backgrounds(); track background.id) {
          <button
            type="button"
            class="background-option"
            [class.is-equipped]="selection.isEquipped(background.id)"
            [disabled]="!isUnlocked(background.id)"
            [attr.data-rarity]="background.rarity"
            [attr.aria-pressed]="selection.isEquipped(background.id)"
            [attr.aria-label]="selection.isEquipped(background.id) ? background.name + ', en uso' : 'Equipar ' + background.name"
            (click)="selection.equip(background.id)"
          >
            @if (!failedIds().has(background.id)) {
              <img [src]="background.src" [alt]="''" loading="lazy" decoding="async" (error)="markFailed(background.id)" />
            } @else {
              <span class="option-fallback" aria-hidden="true"><app-icon name="image-off" size="18" /></span>
            }
            <span class="option-scrim" aria-hidden="true"></span>
            <span class="option-label">{{ background.name }}</span>
            @if(!isUnlocked(background.id)){<span class="locked-state"><app-icon name="lock" size="12" />{{requirement(background.id)}}</span>}
            @if (selection.isEquipped(background.id)) {
              <span class="equipped-state"><app-icon name="check" size="12" />  {{ tr('En uso') }}</span>
            }
          </button>
        }
      </div>
      <a routerLink="/recompensas">{{ tr('Consultar requisitos y desbloquear fondos en Colección') }}</a>
    </section>
  `,
  styles: [`
    :host { display:block; margin-bottom:16px; }
    .card-background-picker { overflow:hidden; border:0; border-top:1px solid var(--scr-border-strong); border-radius:0; background:transparent; box-shadow:none; }
    .picker-header { display:flex; align-items:center; justify-content:space-between; gap:16px; padding:16px 0; }
    .picker-eyebrow { display:block; margin-bottom:4px; color:var(--scr-accent-contrast); font-size:var(--scr-type-eyebrow); font-weight:var(--scr-weight-bold); letter-spacing:0; text-transform:uppercase; }
    h3 { display:flex; align-items:center; gap:8px; margin:0; color:var(--gm-text, var(--ion-text-color)); font-size:var(--scr-type-small); }
    h3 app-icon { color:var(--gm-accent, var(--scr-primary)); }
    .clear-button { display:inline-flex; align-items:center; gap:6px; min-height:32px; padding:6px 9px; border:1px solid var(--gm-border, var(--scr-border)); border-radius:6px; background:transparent; color:var(--gm-muted, var(--scr-muted)); font:inherit; font-size:var(--scr-type-micro); cursor:pointer; }
    .clear-button:hover { border-color:var(--gm-accent, var(--scr-primary)); color:var(--gm-text, var(--ion-text-color)); }
    .background-grid { display:grid; grid-template-columns:repeat(5, minmax(0, 1fr)); gap:8px; padding:0 0 20px; }
    .background-option { position:relative; isolation:isolate; z-index:0; min-width:0; min-height:94px; overflow:hidden; border:1px solid var(--gm-border, var(--scr-border)); border-radius:6px; background:color-mix(in srgb, var(--gm-panel, var(--scr-surface)) 82%, #121322); color:#fff; cursor:pointer; text-align:left; transition:border-color 150ms, box-shadow 150ms, transform 150ms; }
    .background-option:hover { transform:translateY(-1px); border-color:color-mix(in srgb, var(--gm-accent, var(--scr-primary)) 68%, var(--gm-border, var(--scr-border))); }
    .background-option:focus-visible, .background-option.is-equipped { outline:none; border-color:var(--gm-accent, var(--scr-primary)); box-shadow:0 0 0 1px var(--gm-accent, var(--scr-primary)), 0 8px 18px color-mix(in srgb, var(--gm-accent, var(--scr-primary)) 18%, transparent); }
    .background-option img, .option-fallback { position:absolute; inset:0; z-index:0; width:100%; height:100%; display:grid; place-items:center; object-fit:cover; }
    .option-fallback { color:var(--gm-muted, var(--scr-muted)); }
    .option-scrim { position:absolute; inset:0; z-index:1; background:linear-gradient(0deg, rgba(7,8,18,.9), rgba(7,8,18,.12) 72%); }
    .option-label { position:absolute; z-index:2; right:7px; bottom:7px; left:7px; overflow:hidden; color:#fff; font-size:var(--scr-type-eyebrow); font-weight:var(--scr-weight-bold); line-height:1.2; text-overflow:ellipsis; white-space:normal; overflow-wrap:anywhere; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; text-shadow:0 1px 3px rgba(0,0,0,.8); }
    .equipped-state { position:absolute; z-index:2; top:6px; right:6px; display:inline-flex; align-items:center; gap:3px; padding:3px 5px; border:1px solid color-mix(in srgb, var(--gm-accent, var(--scr-primary)) 66%, #fff); border-radius:999px; background:color-mix(in srgb, var(--gm-accent, var(--scr-primary)) 76%, #151224); color:#fff; font-size:var(--scr-type-nano); font-weight:var(--scr-weight-bold); line-height:1; }
    .background-option[data-rarity="MYTHIC"].is-equipped { border-color:var(--scr-gold); box-shadow:0 0 0 1px var(--scr-gold), 0 8px 18px color-mix(in srgb, var(--scr-gold) 24%, transparent); }
    .background-option:disabled{cursor:default;filter:saturate(.5);opacity:1}
    .background-option{min-height:140px}
    .locked-state{position:absolute;top:6px;left:6px;right:6px;z-index:3;display:flex;gap:4px;align-items:start;padding:5px;background:var(--scr-panel-strong);color:var(--scr-text-primary);font-size:var(--scr-type-micro);line-height:1.25;overflow-wrap:anywhere}
    @media (max-width:700px) {
      .picker-header { padding:14px 0; }
      .background-grid { grid-template-columns:repeat(3, minmax(0, 1fr)); gap:7px; padding:0 0 14px; }
      .background-option { min-height:140px; }
    }
    @media (max-width:360px) { .background-grid { grid-template-columns:repeat(2, minmax(0, 1fr)); } }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfileCardBackgroundPickerComponent {
  readonly tr = uiText;

  readonly selection = inject(ProfileCardBackgroundSelectionService);
  private readonly rewards=inject(RewardPersonalizationService);
  readonly backgrounds = computed(() => CARD_BACKGROUND_ASSETS.filter(background => isHalloweenAssetAvailable(background.event)));
  private reward(id:string){return this.rewards.library()?.definitions.find(reward=>reward.config['cardBackgroundId']===id);}
  isUnlocked(id:string):boolean{const reward=this.reward(id);return !!reward&&this.rewards.isUnlocked(reward.id);}
  requirement(id:string):string{const reward=this.reward(id);return reward?this.rewards.library()?.unlockProgress?.[reward.id]?.requirement??rewardRequirement(reward):'Consultar catálogo al conectar';}
  readonly failedIds = signal<ReadonlySet<string>>(new Set());

  markFailed(assetId: string): void {
    this.failedIds.update(ids => new Set(ids).add(assetId));
  }
}
