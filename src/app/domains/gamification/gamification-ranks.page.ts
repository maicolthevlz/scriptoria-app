import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { IonContent } from '@ionic/angular/standalone';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { GamificationService } from './gamification.service';
import { RANK_DEFINITIONS } from './gamification.models';
import { EmptyStateComponent } from '../../shared/design-system/empty-state.component';
import { JourneyHeaderComponent } from './journey-header.component';

@Component({
  selector: 'app-gamification-ranks',
  standalone: true,
  imports: [EmptyStateComponent, JourneyHeaderComponent, CommonModule, RouterLink, IonContent, ScriptoriaIconComponent],
  template: `
    <ion-content [fullscreen]="true">
    <div class="gm-shell">
      <app-journey-header
        [heading]="tr('Rangos')"
        [description]="tr('Progresa a través de los rangos de Scriptoria.')"
      />

      @if (service.loading() && !service.userGamification()) {
        <div class="loading-state"><div class="spinner"></div><p>{{ tr('Cargando rangos...') }}</p></div>
      }

      @if (service.error(); as error) {
        <div class="error-state glass">
          <app-icon name="alert-circle" size="24" />
          <p>{{ error }}</p>
        </div>
      }

      @if (currentRank(); as cr) {
        <div class="current-rank glass">
          <div class="cr-badge">
            <app-icon [name]="cr.icon" size="28" />
          </div>
          <div class="cr-info">
            <span class="cr-label">{{ tr('Rango actual') }}</span>
            <strong>{{ cr.name }}</strong>
            <div class="cr-level">{{ tr('Nivel {p0}', {p0: (service.userGamification()?.level ?? 1)}) }}</div>
          </div>
          <div class="cr-xp">
            <span>{{ tr('Niveles {p0}-{p1}', {p0: (cr.minLevel), p1: (cr.maxLevel)}) }}</span>
          </div>
        </div>
      }

      @if (nextRank(); as nr) {
        <div class="next-rank glass">
          <div class="nr-label">{{ tr('Próximo rango') }}</div>
          <div class="nr-info">
            <app-icon [name]="nr.icon" size="20" />
            <strong>{{ nr.name }}</strong>
            <span>{{ tr('Nivel {p0}+', {p0: (nr.minLevel)}) }}</span>
          </div>
        </div>
      }

      @if (service.userGamification()) {
      <div class="ranks-list">
        @for (rank of ranks; track rank.rank; let i = $index) {
          <div class="rank-card glass" [class.is-current]="rank.rank === currentRank()?.rank"
               [class.is-locked]="(service.userGamification()?.level ?? 0) < rank.minLevel">
            <div class="rank-number">#{{ rank.rank }}</div>
            <div class="rank-icon">
              <app-icon [name]="rank.icon" size="24" />
            </div>
            <div class="rank-info">
              <strong>{{ rank.name }}</strong>
              <p>{{ rank.description }}</p>
            </div>
            <div class="rank-levels">{{ tr('Nv. {p0}-{p1}', {p0: (rank.minLevel), p1: (rank.maxLevel)}) }}</div>
            @if (rank.rank === currentRank()?.rank) {
              <div class="rank-current-badge">{{ tr('Actual') }}</div>
            }
            @if ((service.userGamification()?.level ?? 0) < rank.minLevel) {
              <div class="rank-lock-icon"><app-icon name="lock" size="16" /></div>
            }
          </div>
        }
      </div>
      } @else if (!service.loading() && !service.error()) {
        <app-empty-state
          [heading]="tr('Aún no hay un rango asignado')"
          [message]="tr('El rango aparecerá cuando se registre tu progreso de experiencia.')"
          icon="layers"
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
    .current-rank { display:flex; align-items:center; gap:20px; padding:20px 24px; margin-bottom:12px; }
    .cr-badge { width:64px; height:64px; display:grid; place-items:center; border-radius:50%; background:linear-gradient(135deg,var(--scr-accent),var(--scr-accent-hover)); color:#fff; flex:none; }
    .cr-info { min-width:0; display:grid; gap:2px; }
    .cr-label { color:var(--gm-muted); font-size: var(--scr-type-eyebrow); text-transform:uppercase; letter-spacing:.08em; }
    .cr-info strong { font-size: 1.125rem; }
    .cr-level { color:var(--scr-text-secondary); font-size: var(--scr-type-micro); font-weight: var(--scr-weight-semibold); }
    .cr-xp { margin-left:auto; color:var(--gm-muted); font-size: var(--scr-type-micro); }
    .next-rank { display:flex; align-items:center; gap:12px; padding:14px 20px; margin-bottom:20px; border-style:dashed; }
    .nr-label { color:var(--gm-muted); font-size: var(--scr-type-eyebrow); text-transform:uppercase; letter-spacing:.08em; }
    .nr-info { display:flex; align-items:center; gap:8px; }
    .nr-info app-icon { color:var(--gm-accent); }
    .nr-info strong { font-size: var(--scr-type-body); }
    .nr-info span { color:var(--gm-muted); font-size: var(--scr-type-micro); }
    .ranks-list { display:grid; gap:8px; }
    .rank-card { position:relative; display:flex; align-items:center; gap:16px; padding:16px 20px; transition:border-color 200ms; }
    .rank-card.is-current { border-color:var(--gm-accent); background:color-mix(in srgb, var(--scr-accent) 4%, transparent); }
    .rank-card.is-locked { opacity:0.4; }
    .rank-number { color:var(--gm-muted); font-size: var(--scr-type-micro); font-weight: var(--scr-weight-semibold); width:28px; }
    .rank-icon { width:44px; height:44px; display:grid; place-items:center; flex:none; border-radius:50%; background:color-mix(in srgb, var(--scr-accent) 10%, transparent); color:var(--gm-accent); }
    .is-current .rank-icon { background:linear-gradient(135deg,var(--scr-accent),var(--scr-accent-hover)); color:#fff; }
    .rank-info { min-width:0; display:grid; gap:2px; }
    .rank-info strong { font-size: var(--scr-type-small); }
    .rank-info p { margin:0; color:var(--gm-muted); font-size: var(--scr-type-eyebrow); }
    .rank-levels { margin-left:auto; color:var(--gm-muted); font-size: var(--scr-type-eyebrow); }
    .rank-current-badge { padding:3px 10px; border-radius:999px; background:color-mix(in srgb, var(--scr-accent) 15%, transparent); color:var(--gm-accent); font-size: var(--scr-type-nano); font-weight: var(--scr-weight-semibold); margin-left:8px; }
    .rank-lock-icon { margin-left:8px; color:var(--gm-muted); }
    @media (max-width:480px) {
      .current-rank {
        grid-template-columns:auto minmax(0,1fr);
        display:grid;
        gap:12px;
        padding:16px;
      }
      .cr-xp {
        grid-column:1/-1;
        margin-left:0;
        padding-top:10px;
        border-top:1px solid var(--gm-border);
      }
      .next-rank {
        display:grid;
        align-items:start;
        gap:8px;
        padding:16px;
      }
      .nr-info {
        flex-wrap:wrap;
      }
      .rank-card {
        grid-template-columns:28px 40px minmax(0,1fr);
        display:grid;
        gap:10px 12px;
        padding:14px;
      }
      .rank-icon {
        width:40px;
        height:40px;
      }
      .rank-info {
        grid-column:3;
      }
      .rank-info strong,
      .rank-info p {
        overflow-wrap:anywhere;
      }
      .rank-levels {
        grid-column:1/3;
        grid-row:2;
        margin-left:0;
      }
      .rank-current-badge,
      .rank-lock-icon {
        grid-column:3;
        grid-row:2;
        justify-self:end;
        margin-left:0;
      }
    }
    @keyframes spin { to { transform:rotate(360deg); } }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GamificationRanksPage implements OnInit {
  readonly tr = uiText;

  readonly service = inject(GamificationService);
  readonly ranks = RANK_DEFINITIONS;
  readonly currentRank = this.service.rankInfo;
  readonly nextRank = this.service.nextRank;

  ngOnInit(): void {
    void this.service.loadDashboard();
  }

  releaseFocus(): void {
    const active = document.activeElement;
    if (active instanceof HTMLElement) active.blur();
  }
}
