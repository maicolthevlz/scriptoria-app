import {uiText} from '../../i18n/ui-locale';
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ProgressionSyncResult } from '../../../domains/gamification/gamification-activity.service';
import type { RewardDefinition } from '../../../domains/gamification/gamification.models';
import { progressionLevels } from '../../../domains/gamification/progression-catalog';
import { OfficialItemAssetComponent } from '../../components/official-item-asset.component';
import { officialAssetForReward } from '../../official-assets.catalog';
import { profileAvatarAssetForReward } from '../../profile-avatar-assets.catalog';
import { profileFrameAssetForReward } from '../../profile-frame-assets.catalog';
import { writerAssetForKey } from '../../writer-assets.catalog';
import { badgeAssetForKey } from '../../badge-assets.catalog';
import { mascotEquipmentFor } from '../../../domains/mascots/mascot-equipment.catalog';
import { accessoryToken, mascotForReward } from '../../../domains/mascots/mascot.models';

/** Lazy view of confirmed grants. Never derives ownership or payouts from level. */
@Component({
  selector: 'app-level-reward-summary', standalone: true,
  imports: [RouterLink, OfficialItemAssetComponent],
  template: `
    <section class="summary" [attr.aria-label]="tr('Recompensas de nivel')">
      <header><div><span class="eyebrow">{{ tr('¡Has subido de nivel!') }}</span><h2>{{ tr('Nivel {p0} → {p1}', {p0: (result().previousLevel), p1: (result().level)}) }}</h2></div><button type="button" [attr.aria-label]="tr('Cerrar resumen de nivel')" (click)="dismiss.emit()">×</button></header>
      <div class="summary-body">
      <p role="status" aria-live="polite">{{ tr('+{p0} XP · {p1}', {p0: (result().xpGained), p1: (result().inkGained == null ? tr('Tinta pendiente de comprobar') : '+' + result().inkGained + ' Tinta confirmada')}) }}</p>
      <p class="levels">{{levels().length === 1 ? tr('Nivel alcanzado') : tr('Niveles alcanzados')}}: {{levels().join(', ')}}</p>
      <p class="origin">{{ tr('Progreso confirmado tras {p0}.', {p0: (reasonLabel())}) }}</p>
      @if (result().unlockedRewards.length) {
        <h3>{{ tr('Recompensas obtenidas · {p0}', {p0: (result().unlockedRewards.length)}) }}</h3>
        <ul class="reward-list">
          @for (reward of visibleRewards(); track reward.id) {
            <li [attr.data-kind]="reward.kind" [attr.data-rarity]="reward.rarity">
              @if (preview(reward); as src) {<img [src]="src" alt="" loading="lazy" decoding="async" width="48" height="48" />}
              @else {<app-official-item-asset [asset]="asset(reward)" [size]="48" />}
              <div><strong>{{reward.name}}</strong><small>{{kindLabel(reward)}} · {{rarityLabel(reward.rarity)}}</small><span>{{ tr('Desbloqueada') }}</span></div>
            </li>
          }
        </ul>
        @if (pageCount() > 1) {
          <nav class="pagination" [attr.aria-label]="tr('Todas las recompensas obtenidas')">
            <button type="button" [disabled]="safePage() === 0" (click)="page.set(safePage()-1)">{{ tr('Anterior') }}</button>
            <span>{{safePage()+1}} / {{pageCount()}}</span>
            <button type="button" [disabled]="safePage()+1 >= pageCount()" (click)="page.set(safePage()+1)">{{ tr('Siguiente') }}</button>
          </nav>
        }
      }
      @if (result().unlockedTitles?.length) {
        <h3>{{ tr('Títulos obtenidos') }}</h3>
        <ul class="titles">@for (title of result().unlockedTitles ?? []; track title.id) {<li>{{title.name}}</li>}</ul>
      }
      </div>
      <footer><a routerLink="/recompensas" (click)="dismiss.emit()">{{ tr('Ver recompensas') }}</a><button type="button" (click)="dismiss.emit()">{{ tr('Seguir escribiendo') }}</button></footer>
    </section>
  `,
  styles: [`
    :host{display:block}.summary{position:fixed;right:max(16px,env(safe-area-inset-right));bottom:calc(80px + env(safe-area-inset-bottom));width:min(440px,calc(100vw - 32px));box-sizing:border-box;max-height:65dvh;display:flex;flex-direction:column;overflow:hidden;z-index:901;padding:18px;border:1px solid var(--scr-primary);border-radius:var(--scr-radius-lg);background:var(--scr-panel-strong,var(--scr-panel-bg));color:var(--scr-text-primary);box-shadow:var(--scr-shadow-soft);animation:summary-in .25s ease-out}.summary-body{min-height:0;overflow:auto;overscroll-behavior:contain}header,footer{flex:none}
    header{display:flex;align-items:center;justify-content:space-between;gap:12px}.eyebrow{color:var(--scr-primary);font-size:.8rem}h2{font-size:1.3rem;margin:4px 0}h3{font-size:.95rem;margin:14px 0 8px}p{font-size:.9rem;margin:8px 0}.levels,.origin{color:var(--scr-text-secondary);font-size:.8rem}
    button,a{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:8px 12px;box-sizing:border-box;color:inherit;background:transparent;border:1px solid var(--scr-border);border-radius:8px;font:inherit}a{color:var(--scr-primary);text-decoration:none}header button{min-width:44px}
    .reward-list{padding:0;margin:0;list-style:none;display:grid;grid-template-columns:1fr 1fr;gap:8px}.reward-list li{display:flex;align-items:center;gap:8px;padding:10px;border:1px solid var(--scr-border);border-radius:8px;min-width:0}.reward-list img{object-fit:contain;flex:none}.reward-list div{min-width:0}.reward-list strong{display:block;font-size:.8rem;overflow-wrap:anywhere}.reward-list small,.reward-list span{display:block;font-size:.7rem;color:var(--scr-text-secondary)}.reward-list span{color:var(--scr-primary)}
    .pagination,footer{display:flex;align-items:center;gap:8px;margin-top:14px;flex-wrap:wrap}.pagination{justify-content:space-between}.titles{padding-left:18px;font-size:.85rem}button:disabled{opacity:.5}:focus-visible{outline:2px solid var(--scr-primary);outline-offset:3px}
    @media(max-width:380px){.reward-list{grid-template-columns:1fr}.summary{max-height:58dvh}}@keyframes summary-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}@media(prefers-reduced-motion:reduce){.summary{animation:none}}
  `], changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LevelRewardSummaryComponent {
  readonly tr = uiText;

  readonly result = input.required<ProgressionSyncResult>();
  readonly dismiss = output<void>();
  readonly page = signal(0);
  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.result().unlockedRewards.length / 6)));
  readonly safePage = computed(() => Math.min(this.page(), this.pageCount()-1));
  readonly visibleRewards = computed(() => this.result().unlockedRewards.slice(this.safePage()*6, this.safePage()*6+6));
  readonly levels = computed(() => progressionLevels(this.result().previousLevel, this.result().level).map(step => step.level));
  readonly reasonLabel = computed(() => ({
    WORD_COUNT_UPDATED: 'guardar tu escritura', WRITING_SESSION_COMPLETED: 'completar tu sesión',
    CHAPTER_COMPLETED: 'terminar un capítulo', REVISION_RESOLVED: 'resolver una revisión',
    WRITING_GOAL_COMPLETED: 'cumplir una meta', PROJECT_COMPLETED: 'terminar una obra',
  } as Record<string,string>)[this.result().reason] ?? 'sincronizar tu actividad');
  readonly asset = officialAssetForReward;

  preview(reward: RewardDefinition): string | null {
    const token = typeof reward.config['token'] === 'string' ? reward.config['token'] : '';
    if (reward.kind === 'ICON') return profileAvatarAssetForReward(token,reward.key,reward.name)?.src ?? null;
    if (reward.kind === 'PROFILE_FRAME') return profileFrameAssetForReward(token,reward.key,reward.name)?.src ?? null;
    if (reward.kind === 'WRITER_STYLE') return writerAssetForKey(reward.key)?.src ?? null;
    if (reward.kind === 'BADGE') return badgeAssetForKey(reward.key)?.src ?? null;
    if (reward.kind === 'MASCOT_ACCESSORY') {
      const mascot = mascotForReward(reward);
      return mascot ? mascotEquipmentFor(mascot,accessoryToken(reward))?.src ?? null : null;
    }
    return null;
  }

  kindLabel(reward: RewardDefinition): string {
    if (typeof reward.config['sound'] === 'string') return uiText("Sonido");
    return ({FEATURE:'Herramienta',THEME:'Tema',PROFILE_FRAME:'Marco',PROFILE_BACKGROUND:'Fondo',
      WRITER_STYLE:'Preset Writer',BADGE:'Insignia',ICON:'Avatar',FONT:'Fuente',MASCOT_ACCESSORY:'Accesorio'} as Record<string,string>)[reward.kind] ?? 'Recompensa';
  }
  rarityLabel(rarity: string): string {
    return ({COMMON:'Común',UNCOMMON:'Poco común',RARE:'Raro',EPIC:'Épico',LEGENDARY:'Legendario'} as Record<string,string>)[rarity] ?? rarity;
  }
}
