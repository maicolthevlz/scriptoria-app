import {LocalizedDatePipe} from '../../shared/i18n/localized-format.pipe';
import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { IonContent } from '@ionic/angular/standalone';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { VisualAssetComponent } from '../../shared/components/visual-asset.component';
import { GamificationService, formatXp } from './gamification.service';
import { ScriptoriaMotionService } from '../../shared/motion/scriptoria-motion.service';
import { EmptyStateComponent } from '../../shared/design-system/empty-state.component';
import { JourneyHeaderComponent } from './journey-header.component';

@Component({
  selector: 'app-gamification-goals',
  standalone: true,
  imports: [LocalizedDatePipe, EmptyStateComponent, JourneyHeaderComponent, CommonModule, ReactiveFormsModule, RouterLink, IonContent, ScriptoriaIconComponent, VisualAssetComponent],
  template: `
    <ion-content [fullscreen]="true">
    <div class="gm-shell" data-scr-motion-page="gamification">
      <app-journey-header
        [heading]="tr('Próximas metas')"
        [description]="tr('Objetivos para seguir avanzando.')"
        asset="goalsRitualAtmosphere"
      />

      @if (service.loading() && !dash()) {
        <div class="loading-state"><div class="spinner"></div><p>{{ tr('Cargando metas...') }}</p></div>
      }

      @if (service.error(); as error) {
        <div class="error-state glass">
          <app-icon name="alert-circle" size="24" />
          <p>{{ error }}</p>
        </div>
      }

      @if (dash(); as d) {
        <section class="weekly-goals glass" aria-labelledby="weekly-goals-title" data-scr-motion-node="primary" data-scr-motion-anchor="progression" data-scr-motion-goals>
          <div class="weekly-heading">
            <div>
              <span class="eyebrow">{{ tr('Tu semana') }}</span>
              <h2 id="weekly-goals-title">{{ tr('Metas personales') }}</h2>
              <p>{{ tr('Se calculan con sesiones y revisiones confirmadas por Scriptoria.') }}</p>
            </div>
            <span>{{ d.progression.weekly.periodStart | scrDate:'dd MMM':'UTC' }} — {{ d.progression.weekly.periodEnd | scrDate:'dd MMM':'UTC' }}</span>
          </div>

          <div class="weekly-progress">
            <article>
              <span>{{ tr('Palabras') }}</span>
              <strong>{{ formatXp(d.progression.weekly.wordsWritten) }} / {{ formatXp(d.progression.goals.weeklyWords) }}</strong>
              <div class="goal-bar-track"><div class="goal-bar-fill" [style.width.%]="d.progression.weekly.wordsGoalPercent"></div></div>
            </article>
            <article>
              <span>{{ tr('Sesiones') }}</span>
              <strong>{{ d.progression.weekly.sessionsCompleted }} / {{ d.progression.goals.weeklySessions }}</strong>
              <div class="goal-bar-track"><div class="goal-bar-fill" [style.width.%]="d.progression.weekly.sessionsGoalPercent"></div></div>
            </article>
            <article>
              <span>{{ tr('Revisiones resueltas') }}</span>
              <strong>{{ d.progression.weekly.revisionsResolved }} / {{ d.progression.goals.weeklyRevisions }}</strong>
              <div class="goal-bar-track"><div class="goal-bar-fill" [style.width.%]="d.progression.weekly.revisionsGoalPercent"></div></div>
            </article>
            <article>
              <span>{{ tr('Enfoque de hoy') }}</span>
              <strong>{{ tr('{p0} / {p1} min', {p0: (minutes(d.progression.weekly.todayActiveSeconds)), p1: (d.progression.goals.dailyMinutes)}) }}</strong>
              <div class="goal-bar-track"><div class="goal-bar-fill" [style.width.%]="d.progression.weekly.dailyMinutesGoalPercent"></div></div>
            </article>
          </div>

          <form [formGroup]="goalsForm" (ngSubmit)="saveGoals()">
            <label>
              
              {{ tr('Palabras por semana') }}
              <input type="number" formControlName="weeklyWords" min="100" max="1000000"
                [attr.aria-invalid]="invalid('weeklyWords')"
                [attr.aria-describedby]="invalid('weeklyWords') ? 'weekly-words-error' : null">
              @if (invalid('weeklyWords')) {
                <span id="weekly-words-error" class="field-error" role="alert">{{ tr('Ingresa entre 100 y 1.000.000 palabras.') }}</span>
              }
            </label>

            <!-- La sugerencia sale de su mediana, no de un número redondo
                 nuestro. Se ofrece; no se impone. -->
            @if (suggestedWeekly(); as suggestion) {
              <p class="goal-suggestion">
                {{ tr('Por lo que llevas escrito, {p0} palabras al día —{p1} a la semana— es una meta que puedes cumplir un martes malo.', {p0: (suggestion.daily), p1: (suggestion.weekly)}) }}<button type="button" (click)="adoptSuggestion()">{{ tr('Usar esta') }}</button>
              </p>
            }
            <label>
              
              {{ tr('Sesiones por semana') }}
              <input type="number" formControlName="weeklySessions" min="1" max="100"
                [attr.aria-invalid]="invalid('weeklySessions')"
                [attr.aria-describedby]="invalid('weeklySessions') ? 'weekly-sessions-error' : null">
              @if (invalid('weeklySessions')) {
                <span id="weekly-sessions-error" class="field-error" role="alert">{{ tr('Ingresa entre 1 y 100 sesiones.') }}</span>
              }
            </label>
            <label>
              
              {{ tr('Minutos diarios') }}
              <input type="number" formControlName="dailyMinutes" min="5" max="720"
                [attr.aria-invalid]="invalid('dailyMinutes')"
                [attr.aria-describedby]="invalid('dailyMinutes') ? 'daily-minutes-error' : null">
              @if (invalid('dailyMinutes')) {
                <span id="daily-minutes-error" class="field-error" role="alert">{{ tr('Ingresa entre 5 y 720 minutos.') }}</span>
              }
            </label>
            <label>
              
              {{ tr('Revisiones por semana') }}
              <input type="number" formControlName="weeklyRevisions" min="1" max="500"
                [attr.aria-invalid]="invalid('weeklyRevisions')"
                [attr.aria-describedby]="invalid('weeklyRevisions') ? 'weekly-revisions-error' : null">
              @if (invalid('weeklyRevisions')) {
                <span id="weekly-revisions-error" class="field-error" role="alert">{{ tr('Ingresa entre 1 y 500 revisiones.') }}</span>
              }
            </label>
            <button type="submit" [disabled]="goalsForm.invalid || saving()">
              {{ saving() ? tr('Guardando…') : tr('Guardar metas') }}
            </button>
            @if (saved()) { <p class="saved" role="status">{{ tr('Metas sincronizadas.') }}</p> }
          </form>
        </section>

        @if (d.nextGoals.length > 0) {
        <div class="goals-list" data-scr-motion-node="panel">
            @for (goal of d.nextGoals; track goal.id) {
              <div class="goal-card glass" data-scr-motion-node="card">
                <div class="goal-header">
                  <div class="goal-icon">
                    <app-icon [name]="goal.icon" size="20" />
                  </div>
                  <div class="goal-info">
                    <strong>{{ goal.name }}</strong>
                    <span class="goal-category">{{ categoryName(goal.category) }}</span>
                  </div>
                  <span class="goal-xp">{{ formatXp(goal.progress) }} / {{ formatXp(goal.target) }}</span>
                </div>
                <div class="goal-progress">
                  <div class="goal-bar-track">
                    <div class="goal-bar-fill" [style.width.%]="goal.progressPercent"></div>
                  </div>
                  <span class="goal-percent">{{ goal.progressPercent }}%</span>
                </div>
                <p class="goal-desc">{{ goal.description }}</p>
              </div>
            }
          </div>
        } @else {
          <app-empty-state
            [heading]="tr('No hay metas disponibles')"
            [message]="tr('Las próximas metas aparecerán cuando haya un objetivo medible para tu progreso.')"
            icon="target"
            [compact]="true"
          />
        }

        <div class="level-goal glass" data-scr-motion-node="panel">
          <div class="lg-header">
            <app-icon name="trending-up" size="18" />
            <span>{{ tr('Meta de nivel') }}</span>
          </div>
          <div class="lg-progress">
            <div class="lg-levels">
              <span>{{ tr('Nivel {p0}', {p0: (d.levelInfo.level)}) }}</span>
              <app-icon name="arrow-right" size="14" />
              <span class="lg-next">{{ tr('Nivel {p0}', {p0: (d.levelInfo.level + 1)}) }}</span>
            </div>
            <div class="goal-bar-track">
              <div class="goal-bar-fill" [style.width.%]="d.levelInfo.progressPercent"></div>
            </div>
            <div class="lg-xp">
              {{ formatXp(d.levelInfo.currentXp) }} / {{ formatXp(d.levelInfo.xpForNext) }} XP
            </div>
          </div>
        </div>
      } @else if (!service.loading() && !service.error()) {
        <app-empty-state
          [heading]="tr('Aún no hay progreso')"
          [message]="tr('Crea contenido en Scriptoria para generar tus primeras metas.')"
          icon="target"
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
    .loading-state, .error-state { min-height:220px; display:grid; place-content:center; justify-items:center; gap:12px; padding:24px; color:var(--gm-muted); text-align:center; }
    .goal-suggestion { margin:0; padding:12px 14px; border:1px dashed var(--gm-border); border-radius: var(--scr-radius-md); color:var(--gm-muted); font-size: var(--scr-type-micro); line-height: var(--scr-leading-normal); }
    .goal-suggestion button { margin-left:8px; min-height:32px; padding:0 12px; border:1px solid var(--gm-accent); border-radius: var(--scr-radius-pill); background:color-mix(in srgb, var(--gm-accent) 16%, transparent); color:var(--gm-text); font-size: var(--scr-type-micro); }
    .goals-list { display:grid; gap:10px; margin-bottom:16px; }
    .weekly-goals{display:grid;gap:20px;padding:20px;margin-bottom:16px}.weekly-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:20px}.weekly-heading h2{margin:3px 0;font-size:1.25rem}.weekly-heading p,.weekly-heading>span{margin:0;color:var(--gm-muted);font-size: var(--scr-type-micro)}.weekly-progress{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}.weekly-progress article{display:grid;gap:7px;padding:13px;border:1px solid var(--gm-border);border-radius: var(--scr-radius-md);background:color-mix(in srgb,var(--gm-accent) 4%,transparent)}.weekly-progress article>span{color:var(--gm-muted);font-size: var(--scr-type-eyebrow)}.weekly-progress article>strong{font-size: var(--scr-type-micro)}.weekly-goals form{display:grid;grid-template-columns:repeat(4,1fr) auto;align-items:end;gap:10px;padding-top:16px;border-top:1px solid var(--gm-border)}.weekly-goals label{display:grid;gap:6px;color:var(--gm-muted);font-size: var(--scr-type-eyebrow)}.weekly-goals input{width:100%;min-height:42px;padding:8px 10px;border:1px solid var(--gm-border);border-radius: var(--scr-radius-md);background:var(--scr-surface-soft);color:var(--gm-text)}.weekly-goals input[aria-invalid="true"]{border-color:var(--scr-danger,#ef6d87);box-shadow:0 0 0 2px color-mix(in srgb,var(--scr-danger,#ef6d87) 16%,transparent)}.field-error{color:var(--scr-danger,#ef6d87);font-size: var(--scr-type-eyebrow);line-height: var(--scr-leading-snug)}.weekly-goals button{min-height:42px;padding:8px 16px;border:0;border-radius: var(--scr-radius-md);background:var(--gm-accent);color:#fff;font-weight: var(--scr-weight-bold)}.weekly-goals button:disabled{opacity:.5}.saved{grid-column:1/-1;margin:0;color:var(--scr-success);font-size: var(--scr-type-micro)}
    .goal-card { display:grid; gap:10px; padding:18px; }
    .goal-header { display:flex; align-items:center; gap:12px; }
    .goal-icon { width:40px; height:40px; display:grid; place-items:center; flex:none; border-radius: var(--scr-radius-md); background:color-mix(in srgb, var(--scr-accent) 10%, transparent); color:var(--gm-accent); }
    .goal-info { min-width:0; display:grid; gap:1px; }
    .goal-info strong { font-size: var(--scr-type-small); }
    .goal-category { color:var(--gm-muted); font-size: var(--scr-type-eyebrow); }
    .goal-xp { margin-left:auto; color:var(--gm-muted); font-size: var(--scr-type-micro); white-space:nowrap; }
    .goal-progress { display:flex; align-items:center; gap:10px; }
    .goal-bar-track { flex:1; height:6px; border-radius:999px; background:rgba(165,143,255,0.08); overflow:hidden; }
    .goal-bar-fill { height:100%; border-radius:inherit; background:linear-gradient(90deg,var(--scr-accent),var(--scr-accent-quiet)); box-shadow:0 0 8px color-mix(in srgb, var(--scr-accent) 30%, transparent); }
    @media(max-width:760px){.weekly-progress{grid-template-columns:repeat(2,1fr)}.weekly-goals form{grid-template-columns:repeat(2,1fr)}.weekly-goals form button{grid-column:1/-1}.weekly-heading{display:grid}}
    @media(max-width:430px){.weekly-progress,.weekly-goals form{grid-template-columns:1fr}}
    @keyframes spin { to { transform:rotate(360deg); } }
    .goal-percent { color:var(--gm-muted); font-size: var(--scr-type-eyebrow); min-width:32px; text-align:right; }
    .goal-desc { margin:0; color:var(--gm-muted); font-size: var(--scr-type-micro); }
    .empty-state { display:grid; place-items:center; gap:12px; padding:48px; text-align:center; }
    .empty-state h2 { margin:0; font-size: var(--scr-type-heading); }
    .empty-state p { margin:0; color:var(--gm-muted); font-size: var(--scr-type-micro); }
    .level-goal { display:grid; gap:12px; padding:18px; }
    .lg-header { display:flex; align-items:center; gap:8px; color:var(--gm-muted); font-size: var(--scr-type-micro); }
    .lg-header app-icon { color:var(--gm-accent); }
    .lg-progress { display:grid; gap:8px; }
    .lg-levels { display:flex; align-items:center; gap:8px; font-size: var(--scr-type-micro); }
    .lg-next { color:var(--gm-accent); }
    .lg-xp { color:var(--gm-muted); font-size: var(--scr-type-eyebrow); }
    .goal-bar-track { height:8px; border-radius:999px; background:rgba(165,143,255,0.08); overflow:hidden; }
    .goal-bar-fill { height:100%; border-radius:inherit; background:linear-gradient(90deg,var(--scr-accent),var(--scr-accent-quiet)); box-shadow:0 0 8px color-mix(in srgb, var(--scr-accent) 30%, transparent); }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GamificationGoalsPage implements OnInit {
  readonly tr = uiText;

  readonly service = inject(GamificationService);
  private readonly motion = inject(ScriptoriaMotionService);
  readonly dash = this.service.dashboard;
  readonly saving = signal(false);
  readonly saved = signal(false);
  readonly goalsForm = inject(FormBuilder).nonNullable.group({
    weeklyWords: [3000, [Validators.required, Validators.min(100), Validators.max(1_000_000)]],
    weeklySessions: [3, [Validators.required, Validators.min(1), Validators.max(100)]],
    dailyMinutes: [20, [Validators.required, Validators.min(5), Validators.max(720)]],
    weeklyRevisions: [2, [Validators.required, Validators.min(1), Validators.max(500)]],
  });

  /**
   * La meta que sugiere su propia costumbre, o nada.
   *
   * Solo se ofrece cuando hay muestra suficiente (`ADAPTIVE`): sugerirle a
   * alguien la meta que él mismo configuró, disfrazada de recomendación, es
   * ruido con corbata.
   */
  readonly suggestedWeekly = computed(() => {
    const goal = this.service.todayGoal();
    if (!goal || goal.source !== 'ADAPTIVE') return null;
    return { daily: goal.words, weekly: goal.words * 7 };
  });

  adoptSuggestion(): void {
    const suggestion = this.suggestedWeekly();
    if (!suggestion) return;
    this.goalsForm.patchValue({ weeklyWords: suggestion.weekly });
    this.goalsForm.markAsDirty();
  }

  async ngOnInit(): Promise<void> {
    await this.service.loadDashboard();
    const goals = this.dash()?.progression.goals;
    if (goals) this.goalsForm.reset(goals);
    this.motion.refreshActivePage();
  }

  async saveGoals(): Promise<void> {
    if (this.saving()) return;
    if (this.goalsForm.invalid) {
      this.goalsForm.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.saved.set(false);
    try {
      const saved = await this.service.updateWritingGoals(this.goalsForm.getRawValue());
      this.saved.set(saved);
      if (saved) {
        this.motion.goalCompleted(document.querySelector<HTMLElement>('[data-scr-motion-goals]'));
      }
    } finally {
      this.saving.set(false);
    }
  }

  releaseFocus(): void {
    const active = document.activeElement;
    if (active instanceof HTMLElement) active.blur();
  }

  invalid(controlName: keyof typeof this.goalsForm.controls): boolean {
    const control = this.goalsForm.controls[controlName];
    return control.invalid && (control.dirty || control.touched);
  }

  minutes(seconds: number): number {
    return Math.floor(Math.max(0, seconds) / 60);
  }

  formatXp(value: number): string {
    return formatXp(value);
  }

  categoryName(cat: string): string {
    const map: Record<string, string> = {
      WRITING: 'Escritura', CHARACTERS: 'Personajes', WORLDBUILDING: 'Worldbuilding',
      CONSISTENCY: 'Consistencia', PRODUCTIVITY: 'Productividad', PROJECTS: 'Proyectos',
      SECRET: 'Secretos', SPECIAL: 'Especiales',
    };
    return map[cat] ?? cat;
  }
}
