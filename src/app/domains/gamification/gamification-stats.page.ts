import {LocalizedDatePipe} from '../../shared/i18n/localized-format.pipe';
import {uiText} from '../../shared/i18n/ui-locale';
import { AdvancedSectionComponent } from '../../shared/components/advanced-section.component';
import { ChangeDetectionStrategy, Component, computed, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { IonContent } from '@ionic/angular/standalone';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { VisualAssetComponent } from '../../shared/components/visual-asset.component';
import { GamificationService, formatXp } from './gamification.service';
import { EmptyStateComponent } from '../../shared/design-system/empty-state.component';
import { JourneyHeaderComponent } from './journey-header.component';
import { ProgressionAccessService } from './progression-access.service';

@Component({
  selector: 'app-gamification-stats',
  standalone: true,
  imports: [LocalizedDatePipe, AdvancedSectionComponent, EmptyStateComponent, JourneyHeaderComponent, CommonModule, RouterLink, IonContent, ScriptoriaIconComponent, VisualAssetComponent],
  template: `
    <ion-content [fullscreen]="true">
    <div class="gm-shell">
      <app-journey-header
        [heading]="tr('Estadísticas globales')"
        [description]="tr('Todo lo que has creado en Scriptoria.')"
        asset="statsConstellationAtmosphere"
      >
          <button type="button" class="refresh-btn" (click)="refresh()" [disabled]="service.loading()"
                  [class.is-spinning]="service.loading()" [attr.aria-label]="tr('Actualizar estadísticas')" [title]="tr('Actualizar estadísticas')">
            <app-icon name="refresh-cw" size="18" />
          </button>
      </app-journey-header>

      @if (service.loading() && !stats()) {
        <div class="loading-state">
          <div class="spinner"></div>
          <p>{{ tr('Cargando estadísticas...') }}</p>
        </div>
      }

      @if (service.error(); as error) {
        <div class="error-state glass">
          <app-icon name="alert-circle" size="24" />
          <p>{{ error }}</p>
        </div>
      }

      @if (stats(); as s) {
        <div class="stats-grid">
          <div class="stat-card glass is-highlighted">
            <app-icon name="book-open" size="24" />
            <strong>{{ formatXp(s.totalWords) }}</strong>
            <span>{{ tr('Palabras escritas') }}</span>
          </div>
          <div class="stat-card glass">
            <app-icon name="folder" size="24" />
            <strong>{{ s.totalProjects }}</strong>
            <span>{{ tr('Proyectos creados') }}</span>
          </div>
          <div class="stat-card glass">
            <app-icon name="file-text" size="24" />
            <strong>{{ s.totalDocuments }}</strong>
            <span>{{ tr('Documentos') }}</span>
          </div>
          <div class="stat-card glass">
            <app-icon name="users" size="24" />
            <strong>{{ s.totalCharacters }}</strong>
            <span>{{ tr('Personajes') }}</span>
          </div>
          <div class="stat-card glass">
            <app-icon name="map-pin" size="24" />
            <strong>{{ s.totalLocations }}</strong>
            <span>{{ tr('Lugares') }}</span>
          </div>
          <div class="stat-card glass">
            <app-icon name="package" size="24" />
            <strong>{{ s.totalObjects }}</strong>
            <span>{{ tr('Objetos') }}</span>
          </div>
          <div class="stat-card glass">
            <app-icon name="globe" size="24" />
            <strong>{{ s.totalWorlds }}</strong>
            <span>{{ tr('Universos') }}</span>
          </div>
          <div class="stat-card glass">
            <app-icon name="clapperboard" size="24" />
            <strong>{{ s.totalScenes }}</strong>
            <span>{{ tr('Escenas') }}</span>
          </div>
          <div class="stat-card glass">
            <app-icon name="git-branch" size="24" />
            <strong>{{ s.totalStoryThreads }}</strong>
            <span>{{ tr('Tramas') }}</span>
          </div>
          <div class="stat-card glass">
            <app-icon name="bulb" size="24" />
            <strong>{{ s.totalIdeas }}</strong>
            <span>{{ tr('Ideas') }}</span>
          </div>
          <div class="stat-card glass">
            <app-icon name="image" size="24" />
            <strong>{{ s.totalMedia }}</strong>
            <span>{{ tr('Imágenes') }}</span>
          </div>
          <div class="stat-card glass">
            <app-icon name="award" size="24" />
            <strong>{{ s.totalAchievements }}</strong>
            <span>{{ tr('Logros') }}</span>
          </div>
          <div class="stat-card glass">
            <app-icon name="clock" size="24" />
            <strong>{{ s.completedWritingSessions }}</strong>
            <span>{{ tr('Sesiones completadas') }}</span>
          </div>
          <div class="stat-card glass">
            <app-icon name="activity" size="24" />
            <strong>{{ duration(s.totalActiveSeconds) }}</strong>
            <span>{{ tr('Tiempo activo') }}</span>
          </div>
          <div class="stat-card glass">
            <app-icon name="check-square" size="24" />
            <strong>{{ s.resolvedRevisionMarks }}</strong>
            <span>{{ tr('Revisiones resueltas') }}</span>
          </div>
          <div class="stat-card glass">
            <app-icon name="check-circle" size="24" />
            <strong>{{ s.completedChapters }}</strong>
            <span>{{ tr('Capítulos terminados') }}</span>
          </div>
        </div>

        @if (progression(); as progression) {
          <scr-advanced-section [label]="tr('Récords personales')"><section class="records glass" aria-labelledby="records-title">
            <div class="records-heading">
              <span class="eyebrow">{{ tr('Trayectoria') }}</span>
              <h2 id="records-title">{{ tr('Récords personales') }}</h2>
            </div>
            <div class="records-grid">
              <article><span>{{ tr('Mejor día') }}</span><strong>{{ tr('{p0} palabras', {p0: (formatXp(progression.records.bestDayWords))}) }}</strong><small>{{ progression.records.bestWritingDay ? (progression.records.bestWritingDay | scrDate:'longDate':'UTC') : tr('Sin sesiones cerradas') }}</small></article>
              <article><span>{{ tr('Sesión más larga') }}</span><strong>{{ duration(progression.records.longestSessionSeconds) }}</strong><small>{{ tr('Tiempo activo confirmado') }}</small></article>
              <article><span>{{ tr('Más palabras en una sesión') }}</span><strong>{{ formatXp(progression.records.mostWordsInSession) }}</strong><small>{{ tr('Récord de enfoque') }}</small></article>
              <article><span>{{ tr('Mejor racha') }}</span><strong>{{ tr('{p0} días', {p0: (progression.records.bestDailyStreak)}) }}</strong><small>{{ tr('Actividad consecutiva') }}</small></article>
            </div>
          </section></scr-advanced-section>
          <scr-advanced-section [label]="tr('Análisis por hora')"><section class="records glass" [attr.aria-label]="tr('Hora favorita de escritura')">
            <div class="records-heading"><h2>{{ tr('Hora favorita de escritura') }}</h2>
              @if (access.has('FAVORITE_HOUR')) {
                @if (progression.records.favoriteHour; as hour) {<p>{{ tr('{p0} · {p1} sesiones significativas', {p0: (hour.hour === null ? tr('Sin una hora predominante') : hour.hour + ':00 UTC'), p1: (hour.sessions)}) }}</p>}
                <p>{{ tr('Frecuencia de inicio en la muestra de hasta 84 días / 5.000 sesiones; no una hora óptima impuesta.') }}</p>
              } @else {<p>{{access.requirement('FAVORITE_HOUR')}} · <a routerLink="/recompensas" [queryParams]="{vista:'tienda'}">{{ tr('Ver recompensa') }}</a></p>}
            </div>
          </section></scr-advanced-section>
        }
      } @else if (!service.loading() && !service.error()) {
        <app-empty-state
          [heading]="tr('Aún no hay estadísticas')"
          [message]="tr('Las métricas aparecerán después de registrar actividad creativa.')"
          icon="activity"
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
    .refresh-btn { width:40px; height:40px; display:grid; place-items:center; border:1px solid var(--gm-border); border-radius: var(--scr-radius-md); background:var(--gm-panel); color:var(--gm-muted); cursor:pointer; }
    .refresh-btn:disabled { cursor:wait; opacity:.65; }
    .refresh-btn.is-spinning app-icon { animation:spin 650ms linear infinite; }
    .glass { border:1px solid var(--gm-border); border-radius: var(--scr-radius-lg); background:var(--gm-panel); backdrop-filter:var(--scr-glass-blur); box-shadow:var(--scr-shadow-soft); }
    .loading-state, .error-state, .empty-state { min-height:220px; display:grid; place-content:center; justify-items:center; gap:10px; padding:24px; color:var(--gm-muted); text-align:center; }
    .empty-state h2 { margin:4px 0 0; color:var(--gm-text); font-size: var(--scr-type-heading); }
    .empty-state p, .error-state p { margin:0; font-size: var(--scr-type-micro); }
    .stats-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(200px,1fr)); gap:12px; }
    .stat-card { display:grid; place-items:center; text-align:center; gap:6px; padding:24px 16px; }
    .stat-card app-icon { color:var(--gm-accent); }
    .stat-card.is-highlighted { border-color:var(--gm-accent); }
    .stat-card.is-highlighted app-icon { color:#fff; background:linear-gradient(135deg,var(--scr-accent),var(--scr-accent-hover)); width:48px; height:48px; border-radius: var(--scr-radius-md); display:grid; place-items:center; }
    .stat-card strong { font-size: 1.375rem; }
    .stat-card span { color:var(--gm-muted); font-size: var(--scr-type-micro); }
    .records{margin-top:16px;overflow:hidden}.records-heading{padding:20px;border-bottom:1px solid var(--gm-border)}.records-heading h2{margin:4px 0 0;font-size:1.25rem}.records-grid{display:grid;grid-template-columns:repeat(4,1fr)}.records-grid article{display:grid;gap:5px;padding:20px}.records-grid article+article{border-left:1px solid var(--gm-border)}.records-grid span,.records-grid small{color:var(--gm-muted);font-size: var(--scr-type-eyebrow)}.records-grid strong{font-size: var(--scr-type-body)}
    @media (max-width:600px) { .gm-shell{padding-inline:14px}.stats-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.stat-card{grid-template-columns:30px minmax(0,1fr);grid-template-rows:auto auto;place-items:start;gap:1px 9px;padding:12px;text-align:left}.stat-card app-icon{grid-row:1/3;align-self:center}.stat-card.is-highlighted app-icon{width:30px;height:30px}.stat-card strong{font-size:1.05rem}.records-grid article{padding:13px 12px} }
    @media(max-width:760px){.records-grid{grid-template-columns:repeat(2,1fr)}.records-grid article:nth-child(3){border-left:0;border-top:1px solid var(--gm-border)}.records-grid article:nth-child(4){border-top:1px solid var(--gm-border)}}
    @media(max-width:430px){.records-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.records-grid article+article{border-left:1px solid var(--gm-border)}.records-grid article:nth-child(3){border-left:0}.records-grid strong{font-size:var(--scr-type-small)}}
    @keyframes spin { to { transform:rotate(360deg); } }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GamificationStatsPage implements OnInit {
  readonly tr = uiText;

  readonly access=inject(ProgressionAccessService);
  readonly service = inject(GamificationService);
  readonly stats = this.service.userStats;
  readonly progression = this.service.progression;

  ngOnInit(): void {
    void this.access.refresh();
    void this.service.loadDashboard();
  }

  releaseFocus(): void {
    const active = document.activeElement;
    if (active instanceof HTMLElement) active.blur();
  }

  refresh(): void {
    void this.service.loadDashboard({ force: true });
  }

  formatXp(v: number): string { return formatXp(v); }

  duration(seconds: number): string {
    const minutes = Math.floor(Math.max(0, seconds) / 60);
    const hours = Math.floor(minutes / 60);
    return hours ? `${hours} h ${minutes % 60} min` : `${minutes} min`;
  }
}
