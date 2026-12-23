import {LocalizedDatePipe} from '../../shared/i18n/localized-format.pipe';
import {uiText} from '../../shared/i18n/ui-locale';
import { AdvancedSectionComponent } from '../../shared/components/advanced-section.component';
import { ChangeDetectionStrategy, Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { IonContent } from '@ionic/angular/standalone';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { StreakCandleComponent } from '../../shared/motion/brand/streak-candle.component';
import { VisualAssetComponent } from '../../shared/components/visual-asset.component';
import { GamificationService, formatXp } from './gamification.service';
import { EmptyStateComponent } from '../../shared/design-system/empty-state.component';
import { JourneyHeaderComponent } from './journey-header.component';
import { LevelPanelComponent } from './level-panel.component';
import { GamificationActivityService } from './gamification-activity.service';
import { AchievementAssetComponent } from '../../shared/components/achievement-asset.component';

@Component({
  selector: 'app-gamification-dashboard',
  standalone: true,
  imports: [LocalizedDatePipe, AdvancedSectionComponent, LevelPanelComponent, EmptyStateComponent, JourneyHeaderComponent, CommonModule, RouterLink, IonContent, ScriptoriaIconComponent, VisualAssetComponent, StreakCandleComponent, AchievementAssetComponent],
  template: `
    <ion-content [fullscreen]="true">
    <div class="gamification-shell">
      <app-journey-header
        [heading]="tr('Progreso')"
        [description]="tr('Tu progreso como creador narrativo.')"
        asset="gamificationHero"
        [backRoute]="['/home']"
        [backLabel]="tr('Inicio')"
      >
          <button type="button" class="refresh-btn" (click)="refresh()" [disabled]="service.loading()"
                  [class.is-spinning]="service.loading()" [attr.aria-label]="tr('Actualizar progreso')" [title]="tr('Actualizar progreso')">
            <app-icon name="refresh-cw" size="18" />
          </button>
      </app-journey-header>

      @if (service.loading() && !service.dashboard()) {
        <div class="loading-state">
          <div class="spinner"></div>
          <p>{{ tr('Cargando tu progreso...') }}</p>
        </div>
      }

      @if (service.error(); as err) {
        <div class="error-state">
          <app-icon name="alert-circle" size="24" />
          <p>{{ err }}</p>
        </div>
      }

      @if (dash(); as dash) {
        <div class="dashboard-grid">
          <div class="progress-card">
            <app-level-panel
              [totalXp]="dash.userGamification.totalXp"
              [rank]="dash.rank"
              [stats]="dash.userStats"
              [streakDays]="dash.streakInfo.daily"
              [rewards]="dash.progression.rewards"
              [legendaryProgress]="dash.legendaryProgress"
            />
            <div class="streak-mini glass">
              <app-streak-candle
                class="streak-candle"
                [days]="dash.streakInfo.daily"
                [state]="dash.streakInfo.daily > 0 ? 'reposo' : 'apagarse'"
              />
              <span>{{ tr('{p0} días de racha', {p0: (dash.streakInfo.daily)}) }}</span>
            </div>
          </div>

          <div class="stats-grid glass">
            <div class="stat-cell">
              <app-icon name="book-open" size="18" />
              <strong>{{ formatXp(dash.userStats.totalWords) }}</strong>
              <span>{{ tr('Palabras') }}</span>
            </div>
            <div class="stat-cell">
              <app-icon name="folder" size="18" />
              <strong>{{ dash.userStats.totalProjects }}</strong>
              <span>{{ tr('Proyectos') }}</span>
            </div>
            <div class="stat-cell">
              <app-icon name="users" size="18" />
              <strong>{{ dash.userStats.totalCharacters }}</strong>
              <span>{{ tr('Pers.') }}</span>
            </div>
            <div class="stat-cell">
              <app-icon name="map-pin" size="18" />
              <strong>{{ dash.userStats.totalLocations }}</strong>
              <span>{{ tr('Lugares') }}</span>
            </div>
            <div class="stat-cell">
              <app-icon name="file-text" size="18" />
              <strong>{{ dash.userStats.totalDocuments }}</strong>
              <span>{{ tr('Docs.') }}</span>
            </div>
            <div class="stat-cell">
              <app-icon name="award" size="18" />
              <strong>{{ dash.userStats.totalAchievements }}</strong>
              <span>{{ tr('Logros') }}</span>
            </div>
          </div>

          <section class="weekly-card glass" aria-labelledby="weekly-title">
            <div class="section-header weekly-header">
              <div>
                <span class="eyebrow">{{ tr('Esta semana') }}</span>
                <h2 id="weekly-title"><app-icon name="trending-up" size="18" />  {{ tr('Ritmo de escritura') }}</h2>
              </div>
              <a routerLink="/gamification/goals">{{ tr('Editar metas') }}</a>
            </div>
            <div class="weekly-grid">
              <article>
                <div><span>{{ tr('Palabras') }}</span><strong>{{ formatXp(dash.progression.weekly.wordsWritten) }}</strong></div>
                <small>{{ tr('de {p0}', {p0: (formatXp(dash.progression.goals.weeklyWords))}) }}</small>
                <div class="goal-progress-track"><div class="goal-progress-fill" [style.width.%]="dash.progression.weekly.wordsGoalPercent"></div></div>
              </article>
              <article>
                <div><span>{{ tr('Sesiones') }}</span><strong>{{ dash.progression.weekly.sessionsCompleted }}</strong></div>
                <small>{{ tr('de {p0}', {p0: (dash.progression.goals.weeklySessions)}) }}</small>
                <div class="goal-progress-track"><div class="goal-progress-fill" [style.width.%]="dash.progression.weekly.sessionsGoalPercent"></div></div>
              </article>
              <article>
                <div><span>{{ tr('Tiempo activo') }}</span><strong>{{ formatDuration(dash.progression.weekly.activeSeconds) }}</strong></div>
                <small>{{ tr('{p0} días activos', {p0: (dash.progression.weekly.activeDays)}) }}</small>
              </article>
              <article>
                <div><span>{{ tr('Revisiones') }}</span><strong>{{ dash.progression.weekly.revisionsResolved }}</strong></div>
                <small>{{ tr('de {p0}', {p0: (dash.progression.goals.weeklyRevisions)}) }}</small>
                <div class="goal-progress-track"><div class="goal-progress-fill" [style.width.%]="dash.progression.weekly.revisionsGoalPercent"></div></div>
              </article>
            </div>
          </section>

          @if (activity.lastResult(); as session) {
            <section class="session-xp glass" [attr.aria-label]="tr('Resumen de experiencia de la sesión')">
              <span><app-icon name="sparkles" size="18" /></span>
              <div>
                <small>{{ tr('Última actividad · {p0}', {p0: (xpEventLabel(session.reason))}) }}</small>
                <strong>+{{ session.xpGained }} XP</strong>
                <p>{{ tr('Nivel {p0} · {p1} logros · {p2} recompensas', {p0: (session.level), p1: (session.unlockedAchievements.length), p2: (session.unlockedRewards.length)}) }}</p>
              </div>
              <button type="button" (click)="activity.clearLastResult()" [attr.aria-label]="tr('Cerrar resumen')">×</button>
            </section>
          }

          @if (dash.progression.xpHistory.length > 0) {
            <scr-advanced-section [label]="tr('Historial de experiencia')"><section class="xp-history glass" aria-labelledby="xp-history-title">
              <div class="section-header"><h2 id="xp-history-title"><app-icon name="sparkles" size="18" />  {{ tr('XP ganado con acciones reales') }}</h2></div>
              <div class="xp-event-list">
                @for (event of dash.progression.xpHistory.slice(0, 5); track event.id) {
                  <div class="xp-event">
                    <app-icon [name]="xpEventIcon(event.eventType)" size="16" />
                    <span>{{ xpEventLabel(event.eventType) }}</span>
                    <small>{{ event.occurredAt | scrDate:'dd MMM, HH:mm' }}</small>
                    <strong>+{{ event.xpAmount }} XP</strong>
                  </div>
                }
              </div>
            </section></scr-advanced-section>
          }

          @if (dash.progression.rewards.definitions.length > 0) {
            <a routerLink="/profile" class="reward-summary glass">
              <div class="reward-orb"><app-icon name="gem" size="22" /></div>
              <div>
                <span class="eyebrow">{{ tr('Colección') }}</span>
                <strong>{{ tr('{p0} de {p1} recompensas', {p0: (dash.progression.rewards.unlocked.length), p1: (dash.progression.rewards.definitions.length)}) }}</strong>
                @if (dash.progression.rewards.unlocked[0]; as latest) {
                  <small>{{ tr('Última: {p0}', {p0: (latest.reward?.name ?? tr('Recompensa desbloqueada'))}) }}</small>
                } @else {
                  <small>{{ tr('Escribe y revisa para desbloquear tu primera personalización.') }}</small>
                }
              </div>
              <span>{{ tr('Personalizar perfil') }} <app-icon name="arrow-right" size="15" /></span>
            </a>
          }

          @if (dash.recentAchievements.length > 0) {
            <div class="recent-achievements glass">
              <div class="section-header">
                <h2><app-icon name="award" size="18" />  {{ tr('Últimos logros') }}</h2>
              </div>
              <div class="achievement-list">
                @for (ach of dash.recentAchievements; track ach.achievementId) {
                  <div class="achievement-item">
                    <div class="ach-icon">
                      <app-achievement-asset [achievementKey]="ach.achievement?.key ?? ''" [size]="28" />
                    </div>
                    <div class="ach-copy">
                      <strong>{{ ach.achievement?.name ?? tr('Logro sin definición') }}</strong>
                      <small>{{ ach.achievement?.description ?? '' }}</small>
                    </div>
                    <span class="ach-date">{{ ach.unlockedAt | scrDate:'dd MMM' }}</span>
                  </div>
                }
              </div>
            </div>
          }

          @if (dash.nextGoals.length > 0) {
            <div class="next-goals glass">
              <div class="section-header">
                <h2><app-icon name="target" size="18" />  {{ tr('Próximas metas') }}</h2>
              </div>
              <div class="goals-list">
                @for (goal of dash.nextGoals; track goal.id) {
                  <div class="goal-item">
                    <div class="goal-info">
                      <app-icon [name]="goal.icon" size="16" />
                      <span>{{ goal.name }}</span>
                    </div>
                    <div class="goal-progress-track">
                      <div class="goal-progress-fill" [style.width.%]="goal.progressPercent"></div>
                    </div>
                    <span class="goal-count">{{ formatXp(goal.progress) }}/{{ formatXp(goal.target) }}</span>
                  </div>
                }
              </div>
            </div>
          }

          <nav class="quick-nav glass">
            <a routerLink="/gamification/achievements" class="nav-item">
              <app-icon name="award" size="20" />
              <span>{{ tr('Logros') }}</span>
            </a>
            <a routerLink="/gamification/stats" class="nav-item">
              <app-icon name="activity" size="20" />
              <span>{{ tr('Estadísticas') }}</span>
            </a>
            <a routerLink="/gamification/ranks" class="nav-item">
              <app-icon name="layers" size="20" />
              <span>{{ tr('Rangos') }}</span>
            </a>
            <a routerLink="/gamification/titles" class="nav-item">
              <app-icon name="crown" size="20" />
              <span>{{ tr('Títulos') }}</span>
            </a>
            <a routerLink="/gamification/streaks" class="nav-item">
              <app-icon name="zap" size="20" />
              <span>{{ tr('Rachas') }}</span>
            </a>
            <a routerLink="/profile" class="nav-item">
              <app-icon name="user-round" size="20" />
              <span>{{ tr('Perfil') }}</span>
            </a>
            <a routerLink="/gamification/goals" class="nav-item">
              <app-icon name="target" size="20" />
              <span>{{ tr('Metas') }}</span>
            </a>
          </nav>
        </div>
      } @else if (!service.loading() && !service.error()) {
        <app-empty-state
          [heading]="tr('Aún no hay progreso disponible')"
          [message]="tr('Empieza a crear en Scriptoria y vuelve a actualizar este panel.')"
          icon="activity"
          [compact]="true"
        />
      }
    </div>
    </ion-content>
  `,
  styles: [`
    :host {
      --gm-bg: var(--scr-app-bg, #050914);
      --gm-panel: var(--scr-panel-bg, rgba(10, 17, 31, 0.93));
      --gm-border: var(--scr-border-soft, rgba(165, 143, 255, 0.12));
      --gm-text: var(--scr-text-primary, #f5f2ff);
      --gm-muted: var(--scr-text-secondary, #9a96b4);
      --gm-accent: var(--scr-primary, #7c5cff);
      display: block; height: 100%; min-height: 0;
      background: var(--gm-bg); color: var(--gm-text);
      font-family: var(--scr-font-ui);
    }
    .gamification-shell { max-width: 960px; margin: 0 auto; padding: max(24px, env(safe-area-inset-top)) 20px max(60px, env(safe-area-inset-bottom)); }
    ion-content { --background: var(--gm-bg); --color: var(--gm-text); }
    .page-header::after { content:""; position:absolute; inset:0; z-index:0; background:linear-gradient(90deg, rgba(8,8,15,.92), rgba(8,8,15,.3)); pointer-events:none; }
    .page-header app-visual-asset { z-index:-1; opacity:.38; filter:saturate(.7) contrast(.94); }
    .refresh-btn { position:relative; z-index:1; width:40px; height:40px; display:grid; place-items:center; border:1px solid var(--gm-border); border-radius: var(--scr-radius-md); background:var(--gm-panel); color:var(--gm-muted); cursor:pointer; }
    .refresh-btn:disabled { cursor: wait; opacity: .65; }
    .refresh-btn.is-spinning app-icon { animation: spin 600ms linear infinite; }
    .glass { border: 1px solid var(--gm-border); border-radius: var(--scr-radius-lg); background: var(--gm-panel); backdrop-filter: var(--scr-glass-blur); box-shadow: var(--scr-shadow-soft); }
    .loading-state, .error-state { min-height: 300px; display: grid; place-content: center; justify-items: center; gap: 12px; color: var(--gm-muted); }
    .empty-state { min-height: 260px; display: grid; place-content: center; justify-items: center; gap: 8px; padding: 24px; text-align: center; color: var(--gm-muted); }
    .empty-state h2 { margin: 4px 0 0; color: var(--gm-text); font-size: var(--scr-type-heading); }
    .empty-state p { margin: 0; font-size: var(--scr-type-micro); }
    .dashboard-grid { display: grid; gap: 16px; }
    .progress-card { display: grid; gap: 10px; }
    .progress-card .streak-mini { justify-self: end; }
    .player-card { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 20px; padding: 24px; }
    .player-level-badge { width: 76px; height: 76px; display: grid; place-items: center; border-radius: 50%; background: linear-gradient(135deg, var(--scr-accent), var(--scr-accent-hover)); box-shadow: 0 8px 24px color-mix(in srgb, var(--scr-accent-hover) 35%, transparent); flex: none; }
    .level-number { font-size: 1.75rem; font-weight: var(--scr-weight-bold); color: var(--scr-text-on-accent); line-height: 1; }
    .level-label { font-size: var(--scr-type-nano); font-weight: var(--scr-weight-bold); letter-spacing: .15em; color: color-mix(in srgb, var(--scr-text-on-accent) 70%, transparent); text-transform: uppercase; }
    .player-info { min-width: 0; display: grid; gap: 6px; }
    .player-rank { font-size: var(--scr-type-small); font-weight: var(--scr-weight-semibold); color: var(--gm-accent); }
    .player-xp { display: flex; align-items: baseline; gap: 4px; }
    .xp-current { font-size: 1.25rem; font-weight: var(--scr-weight-bold); }
    .xp-sep, .xp-next { color: var(--gm-muted); font-size: var(--scr-type-body); }
    .xp-label { color: var(--gm-muted); font-size: var(--scr-type-eyebrow); margin-left: 2px; }
    .xp-bar-track { height: 6px; border-radius: 999px; background: rgba(165,143,255,0.1); overflow: hidden; }
    .xp-bar-fill { height: 100%; border-radius: inherit; background: linear-gradient(90deg, var(--scr-accent), var(--scr-accent-quiet)); box-shadow: 0 0 12px color-mix(in srgb, var(--scr-accent) 40%, transparent); transition: width 400ms ease; }
    .xp-total { color: var(--gm-muted); font-size: var(--scr-type-eyebrow); }
    .streak-candle { width: 26px; flex: none; }
    .streak-mini { display: flex; align-items: center; gap: 6px; padding: 8px 14px; border: 1px solid var(--gm-border); border-radius: var(--scr-radius-md); color: #ffb85b; font-size: var(--scr-type-micro); font-weight: var(--scr-weight-semibold); }
    .stats-grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 1px; overflow: hidden; }
    .stat-cell { display: grid; place-items: center; gap: 2px; padding: 18px 8px; text-align: center; }
    .stat-cell + .stat-cell { border-left: 1px solid var(--gm-border); }
    .stat-cell app-icon { color: var(--gm-accent); }
    .stat-cell strong { font-size: 1.125rem; }
    .stat-cell span { color: var(--gm-muted); font-size: var(--scr-type-eyebrow); }
    .section-header { padding: 16px 20px 0; }
    .section-header h2 { margin: 0; display: flex; align-items: center; gap: 8px; font-size: var(--scr-type-body); }
    .session-xp{display:grid;grid-template-columns:38px minmax(0,1fr) auto;align-items:center;gap:11px;padding:13px 16px;border-color:color-mix(in srgb,var(--gm-accent) 38%,var(--gm-border))}.session-xp>span{display:grid;place-items:center;width:38px;height:38px;border-radius:50%;color:var(--gm-accent);background:color-mix(in srgb,var(--gm-accent) 13%,transparent)}.session-xp div{display:grid;gap:2px}.session-xp small,.session-xp p{margin:0;color:var(--gm-muted);font-size:var(--scr-type-nano)}.session-xp strong{color:var(--gm-accent)}.session-xp button{width:32px;height:32px;border:0;background:transparent;color:var(--gm-muted);font-size:1.25rem}.weekly-card{overflow:hidden}.weekly-header{display:flex;align-items:center;justify-content:space-between;padding-bottom:14px}.weekly-header>div{display:grid;gap:4px}.weekly-header a{color:var(--gm-accent);font-size: var(--scr-type-micro);font-weight: var(--scr-weight-bold);text-decoration:none}.weekly-grid{display:grid;grid-template-columns:repeat(4,1fr);border-top:1px solid var(--gm-border)}.weekly-grid article{display:grid;gap:7px;padding:18px}.weekly-grid article+article{border-left:1px solid var(--gm-border)}.weekly-grid article>div:first-child{display:flex;justify-content:space-between;align-items:baseline;gap:8px}.weekly-grid span,.weekly-grid small{color:var(--gm-muted);font-size: var(--scr-type-eyebrow)}.weekly-grid strong{font-size: var(--scr-type-body)}.xp-history{overflow:hidden}.xp-event-list{display:grid;padding:10px 16px 16px}.xp-event{display:grid;grid-template-columns:auto 1fr auto auto;align-items:center;gap:10px;padding:9px 7px;border-top:1px solid var(--gm-border);font-size: var(--scr-type-micro)}.xp-event:first-child{border-top:0}.xp-event app-icon,.xp-event strong{color:var(--gm-accent)}.xp-event small{color:var(--gm-muted)}.reward-summary{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:14px;padding:17px 20px;color:var(--gm-text);text-decoration:none}.reward-orb{width:44px;height:44px;display:grid;place-items:center;border-radius: var(--scr-radius-md);background:color-mix(in srgb,var(--gm-accent) 14%,transparent);color:var(--gm-accent)}.reward-summary>div:nth-child(2){display:grid;gap:3px}.reward-summary strong{font-size: var(--scr-type-micro)}.reward-summary small{color:var(--gm-muted);font-size: var(--scr-type-nano)}.reward-summary>span{display:flex;align-items:center;gap:5px;color:var(--gm-accent);font-size: var(--scr-type-eyebrow);font-weight: var(--scr-weight-bold)}
    .achievement-list, .goals-list { padding: 12px 16px 16px; display: grid; gap: 6px; }
    .achievement-item { display: flex; align-items: center; gap: 12px; padding: 10px 8px; border-radius: var(--scr-radius-md); }
    .achievement-item:hover { background: color-mix(in srgb, var(--scr-accent) 4%, transparent); }
    .ach-icon { width: 38px; height: 38px; display: grid; place-items: center; border-radius: 50%; background: color-mix(in srgb, var(--scr-accent) 12%, transparent); color: var(--gm-accent); flex: none; }
    .ach-copy { min-width: 0; display: grid; gap: 2px; }
    .ach-copy strong { font-size: var(--scr-type-micro); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ach-copy small { color: var(--gm-muted); font-size: var(--scr-type-eyebrow); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ach-date { margin-left: auto; color: var(--gm-muted); font-size: var(--scr-type-eyebrow); white-space: nowrap; }
    .goal-item { display: grid; grid-template-columns: 1fr 100px auto; align-items: center; gap: 12px; padding: 8px 0; }
    .goal-info { display: flex; align-items: center; gap: 8px; font-size: var(--scr-type-micro); min-width: 0; }
    .goal-info app-icon { color: var(--gm-accent); flex: none; }
    .goal-info span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .goal-progress-track { height: 4px; border-radius: 999px; background: rgba(165,143,255,0.1); overflow: hidden; }
    .goal-progress-fill { height: 100%; border-radius: inherit; background: linear-gradient(90deg, var(--scr-accent), var(--scr-accent-quiet)); }
    .goal-count { color: var(--gm-muted); font-size: var(--scr-type-eyebrow); white-space: nowrap; }
    .quick-nav { display: grid; grid-template-columns: repeat(7, 1fr); gap: 1px; overflow: hidden; }
    .nav-item { display: grid; place-items: center; gap: 6px; padding: 18px 8px; color: var(--gm-muted); text-decoration: none; font-size: var(--scr-type-micro); transition: color 150ms, background 150ms; }
    .nav-item:hover { color: var(--gm-text); background: color-mix(in srgb, var(--scr-accent) 4%, transparent); }
    .nav-item app-icon { color: var(--gm-accent); }
    @media (max-width: 700px) {
      .gamification-shell { padding-inline: 14px; }
      .dashboard-grid { gap: 12px; }
      .progress-card { gap: 8px; }
      .streak-mini { justify-self: end; }
      .stats-grid { grid-template-columns: repeat(3, 1fr); }
      .stat-cell { padding: 11px 5px; }
      .quick-nav {
        grid-template-columns: none;
        grid-auto-flow: column;
        grid-auto-columns: minmax(86px, 24%);
        overflow-x: auto;
        scroll-snap-type: x proximity;
        scrollbar-width: none;
      }
      .quick-nav::-webkit-scrollbar { display: none; }
      .nav-item { min-height: var(--scr-touch-target); padding: 11px 6px; scroll-snap-align: start; }
      .weekly-grid{grid-template-columns:repeat(2,1fr)}.weekly-grid article:nth-child(3){border-left:0;border-top:1px solid var(--gm-border)}.weekly-grid article:nth-child(4){border-top:1px solid var(--gm-border)}
    }
    @media(max-width:460px){.weekly-grid article{padding:13px 11px}.xp-event{grid-template-columns:auto 1fr auto}.xp-event small{display:none}.reward-summary{grid-template-columns:auto 1fr}.reward-summary>span{grid-column:2}}
    @keyframes spin { to { transform: rotate(360deg); } }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GamificationDashboardPage implements OnInit {
  readonly tr = uiText;

  readonly service = inject(GamificationService);
  readonly activity = inject(GamificationActivityService);
  readonly dash = this.service.dashboard;

  ngOnInit(): void {
    void this.service.loadDashboard();
  }

  releaseFocus(): void {
    const active = document.activeElement;
    if (active instanceof HTMLElement) active.blur();
  }

  refresh(): void {
    void this.service.loadDashboard();
  }

  formatXp(v: number): string { return formatXp(v); }

  formatDuration(seconds: number): string {
    const minutes = Math.floor(Math.max(0, seconds) / 60);
    const hours = Math.floor(minutes / 60);
    const remainder = minutes % 60;
    return hours ? `${hours} h ${remainder} min` : `${remainder} min`;
  }

  xpEventLabel(type: string): string {
    const labels: Record<string, string> = {
      WRITING_SESSION_COMPLETED: 'Sesión de escritura completada',
      REVISION_RESOLVED: 'Revisión resuelta',
      CHAPTER_COMPLETED: 'Capítulo terminado',
      WRITING_GOAL_COMPLETED: 'Objetivo completado',
      PROJECT_COMPLETED: 'Historia terminada',
      ROULETTE_REWARD: 'Premio de ruleta',
      ROULETTE_DUPLICATE: 'Compensación por duplicado',
    };
    return labels[type] ?? 'Hito narrativo';
  }

  xpEventIcon(type: string): string {
    if (type === 'WRITING_SESSION_COMPLETED') return 'clock';
    if (type === 'REVISION_RESOLVED') return 'check-square';
    if (type === 'CHAPTER_COMPLETED') return 'check-circle';
    if (type.startsWith('ROULETTE')) return 'gem';
    if (type === 'WRITING_GOAL_COMPLETED') return 'target';
    if (type === 'PROJECT_COMPLETED') return 'book-open';
    return 'sparkles';
  }
}
