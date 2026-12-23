import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { IonContent } from '@ionic/angular/standalone';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { GamificationService } from './gamification.service';
import { TitleRarity } from './gamification.models';
import { EmptyStateComponent } from '../../shared/design-system/empty-state.component';
import { JourneyHeaderComponent } from './journey-header.component';
import { WriterAssetComponent } from '../../shared/components/writer-asset.component';

const RARITY_COLORS: Record<TitleRarity, string> = {
  COMMON: '#9a96b4', UNCOMMON: '#5ba3ff', RARE: '#9b84ff',
  EPIC: '#ffb85b', LEGENDARY: '#ff5b9e', MYTHIC: '#ffd700',
};

@Component({
  selector: 'app-gamification-titles',
  standalone: true,
  imports: [EmptyStateComponent, JourneyHeaderComponent, CommonModule, RouterLink, IonContent, ScriptoriaIconComponent, WriterAssetComponent],
  template: `
    <ion-content [fullscreen]="true">
    <div class="gm-shell">
      <app-journey-header
        [heading]="tr('Títulos')"
        [description]="tr('Títulos desbloqueables para equipar en tu perfil.')"
      />

      @if (loading()) {
        <div class="loading-state"><div class="spinner"></div><p>{{ tr('Cargando títulos...') }}</p></div>
      }

      @if (service.error(); as error) {
        <div class="error-state glass">
          <app-icon name="alert-circle" size="24" />
          <p>{{ error }}</p>
        </div>
      }

      @if (!loading() && equippedTitle(); as et) {
        <div class="equipped-title glass">
          <div class="et-label">{{ tr('Título equipado') }}</div>
          <div class="et-info">
            <div class="et-icon" [style.color]="rarityColor(et.rarity)">
              <app-writer-asset [writerKey]="et.key" [size]="48" [equipped]="true" [decorative]="false" />
            </div>
            <div>
              <strong>{{ et.name }}</strong>
              <span class="et-rarity">{{ et.rarity }}</span>
            </div>
          </div>
          <button type="button" class="unequip-btn" (click)="unequip()"
                  [attr.aria-label]="tr('Quitar título equipado')" [title]="tr('Quitar título equipado')">
            <app-icon name="x" size="14" />
          </button>
        </div>
      }

      @if (!loading() && titles().length > 0) {
      <div class="titles-grid">
        @for (title of titles(); track title.id) {
          @let unlocked = isUnlocked(title.id);
          <button type="button" class="title-card glass" [class.is-unlocked]="unlocked"
                  [class.is-equipped]="equippedId() === title.id" [class.is-locked]="!unlocked"
                  [disabled]="!unlocked" [attr.aria-pressed]="equippedId() === title.id"
                  [attr.aria-label]="unlocked ? 'Equipar título ' + title.name : tr('Título bloqueado')"
                  (click)="equip(title.id)">
            <div class="title-icon" [style.color]="rarityColor(title.rarity)" [style.background]="unlocked ? 'color-mix(in srgb, var(--scr-accent) 10%, transparent)' : 'transparent'">
              <app-writer-asset [writerKey]="title.key" [size]="52" [locked]="!unlocked" [equipped]="equippedId() === title.id" [decorative]="false" />
            </div>
            <div class="title-info">
              <strong>{{ unlocked ? title.name : '????????' }}</strong>
              <span class="title-desc">{{ unlocked ? title.description : tr('Sigue progresando para desbloquear este título.') }}</span>
              <span class="title-rarity" [style.color]="rarityColor(title.rarity)">{{ title.rarity }}</span>
            </div>
            @if (equippedId() === title.id) {
              <div class="equipped-badge">{{ tr('Equipado') }}</div>
            }
          </button>
        }
      </div>
      } @else if (!loading() && !service.error()) {
        <app-empty-state
          [heading]="tr('No hay títulos disponibles')"
          [message]="tr('Los títulos aparecerán aquí cuando existan definiciones desbloqueables.')"
          icon="crown"
          [compact]="true"
        />
      }
    </div>
    </ion-content>
  `,
  styles: [`
    :host { --gm-bg:var(--scr-app-bg,#050914); --gm-panel:var(--scr-panel-bg,rgba(10,17,31,0.93)); --gm-border:var(--scr-border-soft,rgba(165,143,255,0.12)); --gm-text:var(--scr-text-primary,#f5f2ff); --gm-muted:var(--scr-text-secondary,#9a96b4); --gm-accent:var(--scr-primary,#7c5cff); display:block; height:100%; min-height:0; background:var(--gm-bg); color:var(--gm-text); }
    .gm-shell { max-width:960px; margin:0 auto; padding:max(24px,env(safe-area-inset-top)) 20px max(60px,env(safe-area-inset-bottom)); }
    ion-content { --background:var(--gm-bg); --color:var(--gm-text); }
    .glass { border:1px solid var(--gm-border); border-radius: var(--scr-radius-lg); background:var(--gm-panel); backdrop-filter:var(--scr-glass-blur); box-shadow:var(--scr-shadow-soft); }
    .loading-state, .error-state, .empty-state { min-height:220px; display:grid; place-content:center; justify-items:center; gap:10px; padding:24px; color:var(--gm-muted); text-align:center; }
    .empty-state h2 { margin:4px 0 0; color:var(--gm-text); font-size: var(--scr-type-heading); }
    .empty-state p, .error-state p { margin:0; font-size: var(--scr-type-micro); }
    .equipped-title { display:flex; align-items:center; gap:16px; padding:16px 20px; margin-bottom:20px; border-color:var(--gm-accent); }
    .et-label { color:var(--gm-muted); font-size: var(--scr-type-eyebrow); text-transform:uppercase; letter-spacing:.08em; }
    .et-info { display:flex; align-items:center; gap:12px; }
    .et-icon { width:44px; height:44px; display:grid; place-items:center; border-radius:50%; background:color-mix(in srgb, var(--scr-accent) 10%, transparent); }
    .et-info strong { font-size: var(--scr-type-body); }
    .et-rarity { display:block; color:var(--gm-muted); font-size: var(--scr-type-eyebrow); text-transform:capitalize; }
    .unequip-btn { margin-left:auto; width:34px; height:34px; display:grid; place-items:center; border:1px solid var(--gm-border); border-radius: var(--scr-radius-sm); background:transparent; color:var(--gm-muted); cursor:pointer; }
    .titles-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(340px,1fr)); gap:10px; }
    .title-card { width:100%; display:flex; align-items:center; gap:14px; padding:16px; color:inherit; font:inherit; text-align:left; cursor:pointer; transition:border-color 200ms; }
    .title-card.is-unlocked:hover { border-color:var(--gm-accent); }
    .title-card.is-equipped { border-color:var(--gm-accent); }
    .title-card.is-locked { opacity:0.4; }
    .title-card:disabled { cursor:not-allowed; }
    .title-icon { width:44px; height:44px; display:grid; place-items:center; flex:none; border-radius: var(--scr-radius-md); }
    .is-unlocked .title-icon { background:color-mix(in srgb, var(--scr-accent) 10%, transparent); }
    .title-info { min-width:0; display:grid; gap:2px; }
    .title-info strong { font-size: var(--scr-type-small); }
    .title-desc { color:var(--gm-muted); font-size: var(--scr-type-eyebrow); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .title-rarity { font-size: var(--scr-type-nano); font-weight: var(--scr-weight-semibold); text-transform:uppercase; letter-spacing:.06em; }
    .equipped-badge { padding:3px 10px; border-radius:999px; background:var(--gm-accent); color:#fff; font-size: var(--scr-type-nano); font-weight: var(--scr-weight-semibold); }
    @media (max-width:600px) { .titles-grid { grid-template-columns:1fr; } }
    @keyframes spin { to { transform:rotate(360deg); } }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GamificationTitlesPage implements OnInit {
  readonly tr = uiText;

  readonly service = inject(GamificationService);
  readonly loading = signal(true);
  readonly titles = this.service.titles;
  readonly unlockedTitles = this.service.userTitles;
  readonly equippedId = computed(() => this.service.userGamification()?.equippedTitleId ?? null);

  readonly unlockedIds = computed(() => new Set(this.unlockedTitles().map(t => t.titleId)));
  readonly equippedTitle = computed(() => {
    const id = this.equippedId();
    if (!id) return null;
    return this.titles().find(t => t.id === id) ?? null;
  });

  ngOnInit(): void {
    this.loading.set(true);
    void Promise.all([
      this.service.loadDashboard(),
      this.service.loadTitles(),
    ]).finally(() => this.loading.set(false));
  }

  releaseFocus(): void {
    const active = document.activeElement;
    if (active instanceof HTMLElement) active.blur();
  }

  isUnlocked(id: string): boolean {
    return this.unlockedIds().has(id);
  }

  equip(titleId: string): void {
    void this.service.equipTitle(titleId);
  }

  unequip(): void {
    void this.service.equipTitle(null);
  }

  rarityColor(rarity: TitleRarity): string {
    return RARITY_COLORS[rarity] ?? '#9a96b4';
  }
}
