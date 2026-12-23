import {LocalizedNumberPipe} from '../../shared/i18n/localized-format.pipe';
import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { OfficialItemAssetComponent } from '../../shared/components/official-item-asset.component';
import { GamificationService } from './gamification.service';
import type { RewardDefinition } from './gamification.models';
import type { ProgressionTitle } from './progression-access.service';
import { LEVEL_CATEGORIES, LEVEL_CHAPTERS, LevelCategory, nextLevelReward, projectLevelRoute } from './level-route-presentation';

@Component({
  selector: 'app-level-route', standalone: true,
  imports: [LocalizedNumberPipe, DecimalPipe, ScriptoriaIconComponent, OfficialItemAssetComponent],
  template: `
    <section class="journey" [attr.aria-label]="tr('Explorar ruta de niveles')">
      <header class="journey-hero">
        <div class="journey-heading"><span class="eyebrow">{{ tr('TU HISTORIA, PASO A PASO') }}</span><h1>{{ tr('Ruta de niveles') }}</h1><p>{{ tr('Cada página abre una nueva posibilidad.') }}</p></div>
        <div class="progress-overview">
          <div class="level-medallion"><small>{{ tr('NIVEL') }}</small><strong>{{levelVerified() ? level() : '—'}}</strong></div>
          <div class="progress-copy">
            <strong>{{game.rankInfo()?.name || tr('Tu trayectoria de escritor')}}</strong>
            @if (progress(); as xp) {
              <div class="xp-heading"><span>@if(level() === 50){ {{ tr('{p0} XP acumulada', {p0: (xp.totalXp | scrNumber:'1.0-0')}) }}}@else{ {{xp.currentXp | scrNumber:'1.0-0'}} / {{xp.xpForNext | scrNumber:'1.0-0'}} XP }</span><b>{{xp.progressPercent}}%</b></div>
              <div class="xp-bar" role="progressbar" [attr.aria-valuenow]="xp.progressPercent" aria-valuemin="0" aria-valuemax="100" [attr.aria-label]="tr('Progreso al siguiente nivel')"><i [style.width.%]="xp.progressPercent"></i></div>
              <small>{{level() === 50 ? tr('Nivel máximo alcanzado') : ((xp.xpForNext - xp.currentXp) | scrNumber:'1.0-0') + ' XP para el siguiente nivel'}}</small>
            } @else { <p class="partial" role="status">{{game.error() ? tr('XP no disponible por ahora') : tr('Actualizando tu progreso…')}}</p> }
          </div>
        </div>
        @if (nextReward(); as reward) {
          <aside class="next-reward"><app-official-item-asset [asset]="reward.asset" [size]="60" /><div><span class="eyebrow">{{ tr('PRÓXIMA RECOMPENSA · NIVEL {p0}', {p0: (reward.level)}) }}</span><strong>{{reward.name}}</strong><small>{{reward.level - level()}} {{reward.level - level() === 1 ? tr('nivel por recorrer') : tr('niveles por recorrer')}}</small></div></aside>
        } @else { <aside class="next-reward"><app-official-item-asset asset="quill" [size]="60" /><div><span class="eyebrow">{{ tr('LA HISTORIA CONTINÚA') }}</span><strong>{{level() === 50 ? tr('Tu maestría sigue creciendo') : tr('Próximas recompensas por consultar')}}</strong><small>{{level() === 50 ? tr('Explora tu colección y sigue escribiendo.') : tr('El catálogo se mostrará al sincronizar.')}}</small></div></aside> }
      </header>
      <div class="route-controls">
        <nav class="route-mode" [attr.aria-label]="tr('Vista de progresión')"><button type="button" [attr.aria-pressed]="mode() === 'LEVEL'" (click)="mode.set('LEVEL')">{{ tr('Por nivel') }}</button><button type="button" [attr.aria-pressed]="mode() === 'CATEGORY'" (click)="mode.set('CATEGORY')">{{ tr('Por categoría') }}</button></nav>
        <div class="category-filters" role="group" [attr.aria-label]="tr('Filtrar recompensas de nivel')">
          @for (item of categories; track item.key) { <button type="button" [attr.aria-pressed]="category() === item.key" (click)="category.set(item.key)"><app-icon [name]="item.icon" size="16" />{{item.label}}</button> }
        </div>
      </div>
      @if (mode() === 'LEVEL') {
        <div class="chapters">
          @for (chapter of chapters; track chapter.from) {
            <details class="level-chapter" [open]="level() >= chapter.from && level() <= chapter.to">
              <summary><span class="chapter-range">{{chapter.from}}–{{chapter.to}}</span><span class="chapter-name"><strong>{{chapter.name}}</strong><small>{{ tr('{p0} de 10 niveles alcanzados', {p0: (chapterProgress(chapter.from, chapter.to))}) }}</small></span><app-icon name="chevron-down" size="18" /></summary>
              <div class="chapter-steps">
                @for (step of filteredSteps(chapter.from, chapter.to); track step.level) {
                  <article class="level-step" [class.current]="step.current" [class.completed]="step.completed" [class.future]="!step.reached" [class.milestone]="step.milestone" [attr.data-level]="step.level" [attr.aria-current]="step.current ? 'step' : null">
                    <header><span class="step-number">@if(step.completed){<app-icon name="check" size="15" />}@else{<app-icon [name]="step.reached ? 'feather' : 'lock'" size="15" />} {{ tr('Nivel {p0}', {p0: (step.level)}) }}</span><span class="step-status">{{step.current ? tr('Estás aquí') : step.milestone ? tr('Hito') : step.completed ? tr('Alcanzado') : tr('Por descubrir')}}</span></header>
                    <div class="mini-rewards">@for (reward of matchingRewards(step.rewards); track reward.id) {<div class="mini-reward" [attr.data-rarity]="reward.rarity"><app-official-item-asset [asset]="reward.asset" [size]="36" /><span>{{reward.name}}<small>{{reward.category === 'INK' ? tr('Bonificación del nivel') : reward.unlocked ? tr('En tu colección') : tr('Al llegar a este nivel')}}</small></span>@if(reward.unlocked){<app-icon name="check-circle" size="14" />}</div>}</div>
                  </article>
                } @empty { <p class="empty">{{ tr('Sin recompensas de esta categoría en este tramo.') }}</p> }
              </div>
            </details>
          }
        </div>
      } @else {
        <div class="category-sections">
          @for (item of visibleCategories(); track item.key) {
            <section><h2><app-icon [name]="item.icon" size="19" />{{item.label}}</h2><div class="category-rewards">@for (reward of categoryRewards(item.key); track reward.id) {<article class="mini-reward category-card" [class.future]="reward.level > level()" [attr.data-rarity]="reward.rarity"><app-official-item-asset [asset]="reward.asset" [size]="40" /><span>{{reward.name}}<small>{{ tr('Nivel {p0} · {p1}', {p0: (reward.level), p1: (reward.category === 'INK' ? tr('Bonificación del nivel') : reward.unlocked ? tr('En tu colección') : tr('Por desbloquear'))}) }}</small></span><app-icon [name]="reward.unlocked ? 'check-circle' : reward.level > level() ? 'lock' : 'feather'" size="14" /></article>}</div></section>
          } @empty {<p class="empty">{{ tr('No hay recompensas registradas para este filtro.') }}</p>}
        </div>
      }
    </section>
  `,
  styleUrl: './level-route.component.scss', changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LevelRouteComponent implements OnInit {
  readonly tr = uiText;

  readonly level = input(1);
  readonly levelVerified = input(false);
  readonly definitions = input<readonly RewardDefinition[]>([]);
  readonly owned = input<ReadonlySet<string>>(new Set());
  readonly titles = input<readonly ProgressionTitle[]>([]);
  readonly game = inject(GamificationService);
  readonly mode = signal<'LEVEL'|'CATEGORY'>('LEVEL');
  readonly category = signal<LevelCategory>('ALL');
  readonly categories = LEVEL_CATEGORIES;
  readonly chapters = LEVEL_CHAPTERS;
  readonly steps = computed(() => projectLevelRoute(this.definitions(), this.owned(), this.titles(), this.level()).map(step => this.levelVerified() ? step : {...step,current:false,reached:false,completed:false}));
  readonly nextReward = computed(() => this.levelVerified() && this.definitions().length ? nextLevelReward(this.steps(), this.level()) : null);
  readonly progress = computed(() => { const info = this.game.levelInfo(); return this.levelVerified() && info?.level === this.level() ? info : null; });
  readonly visibleCategories = computed(() => this.categories.filter(item => item.key !== 'ALL' && (this.category() === 'ALL' || item.key === this.category()) && this.categoryRewards(item.key).length));
  ngOnInit(): void { void this.game.loadDashboard(); }
  chapterProgress(from: number, to: number): number { return this.levelVerified() ? Math.max(0, Math.min(to - from + 1, this.level() - from + 1)) : 0; }
  filteredSteps(from: number, to: number) { return this.steps().filter(step => step.level >= from && step.level <= to && this.matchingRewards(step.rewards).length); }
  matchingRewards(rewards: ReturnType<typeof projectLevelRoute>[number]['rewards']) { return this.category() === 'ALL' ? rewards : rewards.filter(reward => reward.category === this.category()); }
  categoryRewards(key: LevelCategory) { return this.steps().flatMap(step => step.rewards).filter(reward => reward.category === key); }
}
