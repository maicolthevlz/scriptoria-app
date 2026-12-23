import {localizedDateFormat} from '../../shared/i18n/ui-locale';
import {LocalizedDatePipe} from '../../shared/i18n/localized-format.pipe';
import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, computed, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { IonContent } from '@ionic/angular/standalone';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { VisualAssetComponent } from '../../shared/components/visual-asset.component';
import { GamificationService } from './gamification.service';
import { MAX_SHIELDS, hoursLeftInStreakDay } from './streak-shield';
import { ScriptoriaMotionService } from '../../shared/motion/scriptoria-motion.service';
import { EmptyStateComponent } from '../../shared/design-system/empty-state.component';
import { JourneyHeaderComponent } from './journey-header.component';

@Component({
  selector: 'app-gamification-streaks',
  standalone: true,
  imports: [LocalizedDatePipe, EmptyStateComponent, JourneyHeaderComponent, CommonModule, RouterLink, IonContent, ScriptoriaIconComponent, VisualAssetComponent],
  template: `
    <ion-content [fullscreen]="true">
    <div class="gm-shell" data-scr-motion-page="gamification">
      <app-journey-header
        [heading]="tr('Rachas')"
        [description]="tr('Tu constancia como creador.')"
        asset="homeStreakAtmosphere"
      />

      @if (service.loading() && !streak()) {
        <div class="loading-state"><div class="spinner"></div><p>{{ tr('Cargando rachas...') }}</p></div>
      }

      @if (service.error(); as error) {
        <div class="error-state glass">
          <app-icon name="alert-circle" size="24" />
          <p>{{ error }}</p>
        </div>
      }

      @if (streak(); as s) {
        <div class="streak-daily glass highlight" data-scr-motion-node="primary" data-scr-motion-anchor="progression">
          <div class="streak-fire" data-scr-motion-streak-emblem>
            <app-visual-asset assetKey="streakSeal" />
          </div>
          <div class="streak-main">
            <strong class="streak-count">{{ s.daily }}</strong>
            <span class="streak-label">{{ tr('días consecutivos') }}</span>
          </div>
          <div class="streak-best">{{ tr('Mejor: {p0} días', {p0: (s.bestDaily)}) }}</div>
        </div>

        <!-- El seguro. Solo aparece cuando dice algo: un panel que anuncia
             «no tienes nada que recuperar» es ruido. -->
        @if (situation(); as sit) {
          <div class="shield-card glass" [attr.data-state]="sit.state" data-scr-motion-node="card">
            <div class="shield-head">
              <app-icon name="shield" size="18" />
              <span>{{ tr('Escudos de racha') }}</span>
              <strong class="shield-count">{{ sit.shields }}</strong>
            </div>

            @if (sit.repairDate) {
              <p class="shield-copy">
                
                {{ tr('Ayer no quedó nada escrito. Puedes cubrirlo con un escudo y mantener') }}
                @if (sit.atStake > 0) { {{ tr('tu racha de {p0} días.', {p0: (sit.atStake)}) }}} @else {  {{ tr('tu racha.') }} }
              </p>
              <button
                type="button"
                class="shield-action"
                [disabled]="service.repairing()"
                (click)="repair()"
              >
                {{ service.repairing() ? tr('Recuperando…') : tr('Recuperar ayer') }}
              </button>
            } @else if (sit.state === 'AT_RISK') {
              <p class="shield-copy">
                
                {{ tr('Hoy todavía no cuenta.') }}
                @if (hoursLeft(); as hours) { {{ tr('Te quedan {p0} h para que siga en pie.', {p0: (hours)}) }}}
              </p>
            } @else if (sit.shields > 0) {
              <p class="shield-copy">
                
                {{ tr('Guardados para un día perdido. Cubren el día de ayer, y solo ese.') }}
              </p>
            } @else {
              <p class="shield-copy">
                {{ tr('Se gana uno cada siete días escritos, y se guardan hasta {p0}.', {p0: (maxShields)}) }}</p>
            }

            @if (service.repairMessage(); as note) {
              <p class="shield-note" role="status">{{ note }}</p>
            }
          </div>
        }

        <div class="streaks-grid" data-scr-motion-node="panel">
          <div class="streak-card glass" data-scr-motion-node="card">
            <div class="sc-header">
              <app-icon name="calendar" size="18" />
              <span>{{ tr('Racha semanal') }}</span>
            </div>
            <strong>{{ s.weekly }}</strong>
            <small>{{ tr('Semanas seguidas') }}</small>
            <div class="sc-best">{{ tr('Mejor: {p0}', {p0: (s.bestWeekly)}) }}</div>
          </div>
          <div class="streak-card glass" data-scr-motion-node="card">
            <div class="sc-header">
              <app-icon name="calendar" size="18" />
              <span>{{ tr('Racha mensual') }}</span>
            </div>
            <strong>{{ s.monthly }}</strong>
            <small>{{ tr('Meses seguidos') }}</small>
            <div class="sc-best">{{ tr('Mejor: {p0}', {p0: (s.bestMonthly)}) }}</div>
          </div>
          <div class="streak-card glass" data-scr-motion-node="card">
            <div class="sc-header">
              <app-icon name="zap" size="18" />
              <span>{{ tr('Mejor racha histórica') }}</span>
            </div>
            <strong>{{ s.bestDaily }}</strong>
            <small>{{ tr('Días consecutivos') }}</small>
          </div>
        </div>

        <div class="last-active glass">
          <app-icon name="clock" size="16" />
          @if (s.lastActiveDate) {
            <span>{{ tr('Última actividad: {p0}', {p0: (s.lastActiveDate | scrDate:'fullDate')}) }}</span>
          } @else {
            <span>{{ tr('No hay actividad registrada aún.') }}</span>
          }
        </div>

        <section class="activity-calendar glass" aria-labelledby="activity-calendar-title" data-scr-motion-node="panel">
          <div class="calendar-heading">
            <div>
              <span class="eyebrow">{{ tr('Últimas 12 semanas') }}</span>
              <h2 id="activity-calendar-title">{{ tr('Calendario de actividad') }}</h2>
            </div>
            <span>{{ tr('{p0} días con actividad', {p0: (activeCalendarDays())}) }}</span>
          </div>
          <div class="calendar-grid" role="list" [attr.aria-label]="tr('Actividad creativa de las últimas doce semanas')">
            @for (day of calendarDays(); track day.date) {
              <span
                class="calendar-day"
                [attr.data-intensity]="day.intensity"
                [attr.data-shielded]="day.shielded ? 'true' : null"
                [attr.title]="calendarLabel(day)"
                [attr.aria-label]="calendarLabel(day)"
                role="listitem"
              ></span>
            }
          </div>
          <div class="calendar-legend" aria-hidden="true">
            <span>{{ tr('Menos') }}</span>
            <i data-intensity="0"></i><i data-intensity="1"></i><i data-intensity="2"></i><i data-intensity="3"></i><i data-intensity="4"></i>
            <span>{{ tr('Más') }}</span>
          </div>
        </section>
      } @else if (!service.loading() && !service.error()) {
        <app-empty-state
          [heading]="tr('Aún no hay rachas registradas')"
          [message]="tr('Tu actividad creativa empezará a contar desde la primera sesión registrada.')"
          icon="zap"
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
    .streak-daily { display:flex; align-items:center; gap:20px; padding:24px; margin-bottom:16px; }
    .streak-daily.highlight { border-color:rgba(255,184,91,0.3); background:rgba(255,184,91,0.04); }
    .streak-fire { position:relative;width:64px; height:64px; display:grid; place-items:center; overflow:hidden;border:2px solid color-mix(in srgb,#e8b65d 58%,var(--gm-accent));border-radius:50%; background:rgba(255,184,91,0.12); color:#ffb85b; flex:none;box-shadow:0 0 0 4px color-mix(in srgb, var(--scr-accent) 12%, transparent),0 10px 24px rgba(0,0,0,.28); }
    .streak-fire app-visual-asset{opacity:.96;filter:saturate(.88) contrast(.98)}
    .streak-main { display:grid; }
    .streak-count { font-size: 2.625rem; font-weight: var(--scr-weight-bold); line-height:1; color:#ffb85b; }
    .streak-label { color:var(--gm-muted); font-size: var(--scr-type-micro); }
    .streak-best { margin-left:auto; color:var(--gm-muted); font-size: var(--scr-type-micro); }
    /* ── El seguro de racha ─────────────────────────────────────── */
    .shield-card { display:grid; gap:10px; padding:20px; margin-bottom:16px; }
    .shield-card[data-state="LOST"] { border-color:rgba(255,184,91,.34); background:rgba(255,184,91,.05); }
    .shield-head { display:flex; align-items:center; gap:8px; color:var(--gm-muted); font-size: var(--scr-type-micro); }
    .shield-head app-icon { color:var(--gm-accent); }
    .shield-count { margin-left:auto; color:var(--gm-text); font-size:1.5rem; line-height:1; }
    .shield-copy { margin:0; color:var(--gm-text); font-size: var(--scr-type-small); line-height: var(--scr-leading-normal); }
    .shield-note { margin:0; color:var(--gm-muted); font-size: var(--scr-type-micro); }
    .shield-action {
      justify-self:start;
      min-height: var(--scr-touch-target,44px);
      padding:0 18px;
      border:1px solid var(--gm-accent); border-radius: var(--scr-radius-pill);
      background:color-mix(in srgb, var(--gm-accent) 16%, transparent);
      color:var(--gm-text); font-size: var(--scr-type-small);
    }
    .shield-action[disabled] { opacity:.6; }

    .streaks-grid { display:grid; grid-template-columns:repeat(3,1fr); gap:12px; margin-bottom:16px; }
    .streak-card { display:grid; gap:4px; padding:20px; }
    .sc-header { display:flex; align-items:center; gap:8px; color:var(--gm-muted); font-size: var(--scr-type-micro); }
    .sc-header app-icon { color:var(--gm-accent); }
    .streak-card strong { font-size: 1.75rem; }
    .streak-card small { color:var(--gm-muted); font-size: var(--scr-type-eyebrow); }
    .sc-best { color:var(--gm-muted); font-size: var(--scr-type-eyebrow); margin-top:4px; }
    .last-active { display:flex; align-items:center; gap:10px; padding:14px 20px; color:var(--gm-muted); font-size: var(--scr-type-micro); }
    .activity-calendar{display:grid;gap:18px;margin-top:16px;padding:20px}.calendar-heading{display:flex;align-items:end;justify-content:space-between;gap:16px}.calendar-heading h2{margin:4px 0 0;font-size:1.2rem}.calendar-heading>span{color:var(--gm-muted);font-size: var(--scr-type-eyebrow)}.calendar-grid{display:grid;grid-template-rows:repeat(7,12px);grid-auto-flow:column;grid-auto-columns:12px;gap:4px;max-width:100%;overflow-x:auto;padding-bottom:4px}.calendar-day,.calendar-legend i{width:12px;height:12px;border-radius: var(--scr-radius-xs);background:color-mix(in srgb,var(--gm-muted) 10%,transparent)}.calendar-day[data-intensity="1"],.calendar-legend i[data-intensity="1"]{background:color-mix(in srgb,var(--gm-accent) 25%,transparent)}.calendar-day[data-intensity="2"],.calendar-legend i[data-intensity="2"]{background:color-mix(in srgb,var(--gm-accent) 48%,transparent)}.calendar-day[data-intensity="3"],.calendar-legend i[data-intensity="3"]{background:color-mix(in srgb,var(--gm-accent) 72%,transparent)}.calendar-day[data-intensity="4"],.calendar-legend i[data-intensity="4"]{background:var(--gm-accent);box-shadow:0 0 7px color-mix(in srgb,var(--gm-accent) 38%,transparent)}
    /* El día cubierto se ve, pero no se hace pasar por escrito: hueco con
       borde en vez de bloque lleno. */
    .calendar-day[data-shielded]{background:transparent;border:1.5px solid color-mix(in srgb,#ffb85b 70%,transparent)}.calendar-legend{display:flex;align-items:center;justify-content:flex-end;gap:5px;color:var(--gm-muted);font-size: var(--scr-type-nano)}
    @media (max-width:600px) { .streaks-grid { grid-template-columns:1fr; } }
    @keyframes spin { to { transform:rotate(360deg); } }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GamificationStreaksPage implements OnInit {
  readonly tr = uiText;

  readonly service = inject(GamificationService);
  private readonly motion = inject(ScriptoriaMotionService);
  readonly streak = computed(() => this.service.dashboard()?.streakInfo ?? null);
  readonly situation = this.service.streakSituation;
  readonly maxShields = MAX_SHIELDS;

  /**
   * Las horas que le quedan al día de la racha.
   *
   * Se recalcula cuando cambia el panel, que basta: la cifra es orientativa y
   * un reloj por minuto para decir «te quedan 3 h» gastaría batería para nada.
   */
  readonly hoursLeft = computed(() => {
    if (this.situation()?.state !== 'AT_RISK') return null;
    return hoursLeftInStreakDay(new Date());
  });

  readonly calendarDays = computed(() => {
    const byDate = new Map((this.service.progression()?.activityDays ?? []).map(day => [day.date, day]));
    const today = new Date();
    const days = [];
    for (let offset = 83; offset >= 0; offset--) {
      const date = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - offset));
      const key = date.toISOString().slice(0, 10);
      const source = byDate.get(key);
      const weight = (source?.activityCount ?? 0) + (source?.sessionsCompleted ?? 0) * 2 + (source?.revisionsResolved ?? 0);
      days.push({
        date: key,
        activityCount: source?.activityCount ?? 0,
        wordsWritten: source?.wordsWritten ?? 0,
        sessionsCompleted: source?.sessionsCompleted ?? 0,
        revisionsResolved: source?.revisionsResolved ?? 0,
        shielded: source?.shielded === true,
        // Un día cubierto no tiene intensidad: no se escribió. Se marca aparte
        // para que el calendario diga la verdad sobre lo que pasó ese día.
        intensity: source?.shielded ? 0 : weight === 0 ? 0 : weight < 3 ? 1 : weight < 6 ? 2 : weight < 10 ? 3 : 4,
      });
    }
    return days;
  });
  readonly activeCalendarDays = computed(() => this.calendarDays().filter(day => day.intensity > 0).length);

  ngOnInit(): void {
    void this.service.loadDashboard().finally(() => this.motion.refreshActivePage());
  }

  releaseFocus(): void {
    const active = document.activeElement;
    if (active instanceof HTMLElement) active.blur();
  }

  async repair(): Promise<void> {
    const recovered = await this.service.repairStreak();
    // La vela crece igual que cuando la racha sube escribiendo: recuperar un
    // día es mantenerla, y merece el mismo gesto.
    if (recovered) this.motion.refreshActivePage();
  }

  calendarLabel(day: ReturnType<typeof this.calendarDays>[number]): string {
    const date = localizedDateFormat({ dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${day.date}T00:00:00Z`));
    if (day.shielded) return uiText("{p0}: día cubierto con un escudo de racha", {p0: (date)});
    return uiText("{p0}: {p1} acciones, {p2} palabras, {p3} sesiones y {p4} revisiones", {p0: (date), p1: (day.activityCount), p2: (day.wordsWritten), p3: (day.sessionsCompleted), p4: (day.revisionsResolved)});
  }
}
