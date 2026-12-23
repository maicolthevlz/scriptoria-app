import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { IonContent } from '@ionic/angular/standalone';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { VisualAssetComponent } from '../../shared/components/visual-asset.component';
import { GamificationService } from './gamification.service';
import { AchievementCategory, achievementVisualTier } from './gamification.models';
import { ACHIEVEMENT_CATEGORIES } from './achievement-catalog';
import { ScriptoriaMotionService } from '../../shared/motion/scriptoria-motion.service';
import { EmptyStateComponent } from '../../shared/design-system/empty-state.component';
import { JourneyHeaderComponent } from './journey-header.component';
import { AchievementAssetComponent } from '../../shared/components/achievement-asset.component';
import { achievementInkReward } from './progression-catalog';

@Component({
  selector: 'app-gamification-achievements',
  standalone: true,
  imports: [EmptyStateComponent, JourneyHeaderComponent, CommonModule, RouterLink, IonContent, ScriptoriaIconComponent, VisualAssetComponent, AchievementAssetComponent],
  template: `
    <ion-content [fullscreen]="true">
    <div class="gm-shell" data-scr-motion-page="gamification">
      <app-journey-header
        [heading]="tr('Logros')"
        [description]="tr('{p0} / {p1} desbloqueados', {p0: (unlockedCount()), p1: (totalCount())})"
        asset="achievementsChamberAtmosphere"
      />

      @if (loading()) {
        <div class="loading-state"><div class="spinner"></div><p>{{ tr('Cargando logros...') }}</p></div>
      }

      @if (service.error(); as error) {
        <div class="error-state glass">
          <app-icon name="alert-circle" size="24" />
          <p>{{ error }}</p>
        </div>
      }

      @if (!loading() && !service.error()) {
      <div class="categories-nav" data-scr-motion-node="panel">
        <button type="button" class="cat-chip" [class.is-active]="!selectedCategory()" (click)="selectCategory(null)">{{ tr('Todas') }}</button>
        @for (cat of categories; track cat.key) {
          <button type="button" class="cat-chip" [class.is-active]="selectedCategory() === cat.key" (click)="selectCategory(cat.key)">
            <app-icon [name]="cat.icon" size="14" />
            {{ cat.name }}
          </button>
        }
      </div>

      <div class="achievements-grid" data-scr-motion-node="panel">
        @for (ach of filteredAchievements(); track ach.id) {
          <div class="achievement-card glass" [class.is-unlocked]="isUnlocked(ach.id)" [class.is-secret]="ach.isSecret && !isUnlocked(ach.id)" [attr.data-tier]="visualTier(ach.xpReward)" [attr.data-achievement-id]="ach.id" data-scr-motion-node="card">
            <div class="ach-card-icon" aria-hidden="true" data-scr-motion-achievement-emblem>
              <app-achievement-asset [achievementKey]="ach.key" [size]="42" [locked]="!isUnlocked(ach.id)" />
              @if (ach.isSecret && !isUnlocked(ach.id)) {
                <span class="ach-lock"><app-icon name="lock" size="16" /></span>
              }
            </div>
            <div class="ach-card-body">
              <strong>{{ ach.isSecret && !isUnlocked(ach.id) ? '???????' : ach.name }}</strong>
              <p>{{ ach.isSecret && !isUnlocked(ach.id) ? tr('Sigue escribiendo para descubrir este logro oculto.') : ach.description }}</p>
              @if (!ach.isSecret || isUnlocked(ach.id)) {<small>{{ tr('Recompensa al desbloquear: {p0} XP · {p1} Tinta', {p0: (ach.xpReward), p1: (inkReward(ach.xpReward))}) }}</small>}
              @if (isUnlocked(ach.id)) {
                <span class="ach-unlocked-badge">
                  <app-icon name="check" size="12" />
                  
                  {{ tr('Desbloqueado') }}
                </span>
              } @else if (!ach.isSecret) {
                <div class="ach-progress-row">
                  <div class="ach-progress-track">
                    <div class="ach-progress-fill" [style.width.%]="progressFor(ach)"></div>
                  </div>
                  <span class="ach-xp">+{{ ach.xpReward }} XP</span>
                </div>
              }
            </div>
          </div>
        }
      </div>
      @if (filteredAchievements().length === 0) {
        <app-empty-state
          [heading]="tr('No hay logros en esta selección')"
          [message]="tr('Prueba otra categoría o vuelve cuando existan nuevas definiciones.')"
          icon="award"
          [compact]="true"
        />
      }
      }
    </div>
    </ion-content>
  `,
  styles: [`
    :host { --gm-bg:var(--scr-app-bg,#050914); --gm-panel:var(--scr-panel-bg,rgba(10,17,31,0.93)); --gm-border:var(--scr-border-soft,rgba(165,143,255,0.12)); --gm-text:var(--scr-text-primary,#f5f2ff); --gm-muted:var(--scr-text-secondary,#9a96b4); --gm-accent:var(--scr-primary,#7c5cff); display:block; height:100%; min-height:0; background:var(--gm-bg); color:var(--gm-text); }
    .gm-shell { max-width:960px; margin:0 auto; padding:max(24px,env(safe-area-inset-top)) 20px max(60px,env(safe-area-inset-bottom)); }
    ion-content { --background:var(--gm-bg); --color:var(--gm-text); }
    .loading-state, .error-state, .empty-state { min-height:220px; display:grid; place-content:center; justify-items:center; gap:10px; padding:24px; color:var(--gm-muted); text-align:center; }
    .empty-state h2 { margin:4px 0 0; color:var(--gm-text); font-size: var(--scr-type-heading); }
    .empty-state p, .error-state p { margin:0; font-size: var(--scr-type-micro); }
    .glass { border:1px solid var(--gm-border); border-radius: var(--scr-radius-lg); background:var(--gm-panel); backdrop-filter:var(--scr-glass-blur); box-shadow:var(--scr-shadow-soft); }
    .categories-nav { display:flex; flex-wrap:wrap; gap:8px; margin-bottom:20px; }
    .cat-chip { display:flex; align-items:center; gap:6px; padding:8px 14px; border:1px solid var(--gm-border); border-radius:999px; background:transparent; color:var(--gm-muted); font-size: var(--scr-type-micro); cursor:pointer; transition:all 150ms; }
    .cat-chip:hover, .cat-chip.is-active { border-color:var(--gm-accent); color:var(--gm-text); background:color-mix(in srgb, var(--scr-accent) 8%, transparent); }
    .achievements-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(340px,1fr)); gap:12px; }
    .achievement-card { position:relative;isolation:isolate;display:flex; align-items:flex-start; gap:16px; padding:18px; overflow:hidden;transition:border-color 200ms,transform 200ms,box-shadow 200ms; }
    .achievement-card::before{content:'';position:absolute;z-index:-1;inset:auto -18px -42px auto;width:104px;height:104px;border-radius:50%;background:var(--gm-accent);opacity:.08;filter:blur(12px)}
    .achievement-card.is-unlocked { border-color:color-mix(in srgb,var(--gm-accent) 48%,var(--gm-border));box-shadow:inset 0 1px 0 rgba(255,255,255,.06); }
    .achievement-card.is-unlocked[data-tier="destacado"]{border-color:color-mix(in srgb,#d9a857 56%,var(--gm-border))}.achievement-card.is-unlocked[data-tier="excepcional"]{border-color: var(--scr-gold);box-shadow:0 12px 30px rgba(164,114,47,.16),inset 0 1px 0 rgba(255,243,205,.18)}
    .achievement-card.is-secret:not(.is-unlocked) { opacity:0.55; }
    .ach-card-icon { position:relative;width:48px; height:48px; display:grid; place-items:center; flex:none; border:1px solid color-mix(in srgb,var(--gm-accent) 32%,var(--gm-border));border-radius:14px 14px 18px 18px; background:linear-gradient(145deg,color-mix(in srgb,var(--gm-accent) 16%,transparent),transparent); color:var(--gm-accent); }
    .ach-card-icon::after{content:'';position:absolute;inset:4px;border:1px solid currentColor;border-radius:10px 10px 14px 14px;opacity:.28;pointer-events:none}.is-unlocked .ach-card-icon { background:linear-gradient(135deg,var(--scr-accent),var(--scr-accent-hover)); color:#fff; box-shadow:0 8px 18px color-mix(in srgb, var(--scr-accent-hover) 30%, transparent); }.achievement-card[data-tier="destacado"] .ach-card-icon{border-radius:50%;color: var(--scr-gold)}.achievement-card.is-unlocked[data-tier="destacado"] .ach-card-icon{background:linear-gradient(135deg,#7253bd,#b88438)}.achievement-card[data-tier="excepcional"] .ach-card-icon{border-radius:50% 50% 42% 42%;color:#f0c76e;transform:rotate(45deg)}.achievement-card[data-tier="excepcional"] .ach-card-icon app-icon,.achievement-card[data-tier="excepcional"] .ach-card-icon app-achievement-asset{transform:rotate(-45deg)}.achievement-card.is-unlocked[data-tier="excepcional"] .ach-card-icon{background:radial-gradient(circle at 35% 28%,#ffe6a5,#b77a28 58%,#41210c);box-shadow:0 0 0 3px rgba(233,188,96,.12),0 10px 24px rgba(179,116,34,.34)}.ach-lock{position:absolute;right:4px;bottom:4px;display:grid;place-items:center;width:21px;height:21px;border-radius:50%;background:rgba(5,9,20,.82);color:var(--gm-muted)}
    .ach-card-body { min-width:0; display:grid; gap:4px; }
    .ach-card-body strong { font-size: var(--scr-type-small); }
    .ach-card-body p { margin:0; color:var(--gm-muted); font-size: var(--scr-type-micro); line-height: var(--scr-leading-normal); }
    .ach-unlocked-badge { display:inline-flex; align-items:center; gap:4px; padding:3px 10px; border-radius:999px; background:rgba(36,123,85,0.15); color:#3bd48b; font-size: var(--scr-type-eyebrow); }
    .ach-progress-row { display:flex; align-items:center; gap:10px; margin-top:4px; }
    .ach-progress-track { flex:1; height:4px; border-radius:999px; background:rgba(165,143,255,0.08); overflow:hidden; }
    .ach-progress-fill { height:100%; border-radius:inherit; background:linear-gradient(90deg,var(--scr-accent),var(--scr-accent-quiet)); transition:width 300ms; }
    .ach-xp { color:var(--gm-muted); font-size: var(--scr-type-eyebrow); white-space:nowrap; }
    @media (hover:hover){.achievement-card:hover{transform:translateY(-3px);border-color:color-mix(in srgb,var(--gm-accent) 56%,var(--gm-border));}}@media (max-width:600px) { .achievements-grid { grid-template-columns:1fr; } }
    @keyframes spin { to { transform:rotate(360deg); } }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GamificationAchievementsPage implements OnInit {
  readonly tr = uiText;

  readonly service = inject(GamificationService);
  readonly inkReward=achievementInkReward;
  private readonly motion = inject(ScriptoriaMotionService);
  readonly selectedCategory = signal<AchievementCategory | null>(null);
  readonly loading = signal(true);
  readonly categories = ACHIEVEMENT_CATEGORIES;

  readonly unlockedIds = computed(() => new Set(this.service.userAchievements().map(a => a.achievementId)));

  readonly unlockedCount = computed(() => this.unlockedIds().size);
  readonly totalCount = computed(() => this.service.achievements().length);

  readonly filteredAchievements = computed(() => {
    const all = this.service.achievements();
    const cat = this.selectedCategory();
    return cat ? all.filter(a => a.category === cat) : all;
  });

  ngOnInit(): void {
    this.loading.set(true);
    void Promise.all([
      this.service.loadDashboard(),
      this.service.loadAchievements(),
    ]).finally(() => {
      this.loading.set(false);
      this.motion.refreshActivePage();
    });
  }

  selectCategory(cat: AchievementCategory | null): void {
    this.selectedCategory.set(cat);
    this.motion.refreshActivePage();
  }

  visualTier(xpReward: number): string { return achievementVisualTier(xpReward); }

  releaseFocus(): void {
    const active = document.activeElement;
    if (active instanceof HTMLElement) active.blur();
  }

  isUnlocked(id: string): boolean {
    return this.unlockedIds().has(id);
  }

  progressFor(ach: { conditionType: string; conditionValue: number }): number {
    const stats = this.service.userStats();
    if (!stats) return 0;
    const map: Record<string, number> = {
      words_written: stats.totalWords, characters_created: stats.totalCharacters,
      locations_created: stats.totalLocations, documents_created: stats.totalDocuments,
      scenes_created: stats.totalScenes, projects_created: stats.totalProjects,
      worlds_created: stats.totalWorlds, ideas_created: stats.totalIdeas,
      streak_days: this.service.userGamification()?.currentStreak ?? 0,
      story_threads_created: stats.totalStoryThreads, objects_created: stats.totalObjects,
      media_uploaded: stats.totalMedia,
      worldbuilding_entities: stats.totalLocations + stats.totalObjects + stats.totalWorlds,
    };
    const current = map[ach.conditionType] ?? 0;
    return Math.min(100, Math.floor((current / ach.conditionValue) * 100));
  }
}
