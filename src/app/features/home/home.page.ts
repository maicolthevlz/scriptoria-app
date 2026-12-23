import {localizedNumberFormat, uiRegion} from '../../shared/i18n/ui-locale';
import {LocalizedNumberPipe} from '../../shared/i18n/localized-format.pipe';
import {uiText} from '../../shared/i18n/ui-locale';
import { AdvancedSectionComponent } from '../../shared/components/advanced-section.component';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { IonContent } from '@ionic/angular/standalone';

import { ProjectRepository, humanError, projectCardImageUrl } from '../../core/services';
import { HomeActiveSession, HomeDocumentPreview, HomeReadRepository } from '../../data/repositories/home-read.repository';
import { ProjectInsightsRepository } from '../../data/repositories/project-insights.repository';
import { TimelineRepository } from '../../data/repositories/timeline.repository';
import { WritingRepository } from '../../data/repositories/writing.repository';
import { SupabaseHomeReadRepository } from '../../data/supabase/supabase-home-read.repository';
import { SupabaseProjectInsightsRepository } from '../../data/supabase/supabase-project-insights.repository';
import { SupabaseTimelineRepository } from '../../data/supabase/supabase-timeline.repository';
import { SupabaseWritingRepository } from '../../data/supabase/supabase-writing.repository';
import { WritingStatus } from '../../domains/documents/document.models';
import { narrativeDebts } from '../../domains/continuity/narrative-debt';
import { GamificationService } from '../../domains/gamification/gamification.service';
import { ProjectActivity } from '../../domains/projects/project-insights.models';
import { WritingSession, activeTimeLabel } from '../../domains/documents/writing.models';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { ActivityHeatmapComponent, ActivityHeatmapDay } from '../../shared/design-system/activity-heatmap.component';
import { EmptyStateComponent } from '../../shared/design-system/empty-state.component';
import { ConnectionStateComponent } from '../../shared/design-system/connection-state.component';
import { LevelMedallionComponent } from '../../shared/design-system/level-medallion.component';
import { ProfileAvatarComponent } from '../../shared/components/profile-avatar.component';
import { AdSlotComponent } from '../../domains/monetization/ad-slot.component';
import { EntitlementsService } from '../../domains/monetization/entitlements.service';
import { MascotAvatarComponent } from '../../domains/mascots/mascot-avatar.component';
import { MASCOT_IDENTITIES, MascotKey, MascotState } from '../../domains/mascots/mascot.models';
import { MascotService } from '../../domains/mascots/mascot.service';
import {
  ProgressBarComponent,
  ProjectCoverComponent,
  SectionHeaderComponent,
  StatTileComponent,
  StatusBadgeComponent,
  StatusTone,
} from '../../shared/design-system/primitives';
import { ShellStateService } from '../../shared/shell/shell-state.service';
import { VisualAssetComponent } from '../../shared/components/visual-asset.component';
import { AchievementAssetComponent } from '../../shared/components/achievement-asset.component';
import { WriterAssetComponent } from '../../shared/components/writer-asset.component';
import { ScriptoriaMotionService } from '../../shared/motion/scriptoria-motion.service';
import { SoundService } from '../../shared/sound/sound.service';
import { Project } from '../../shared/models';
import { HomeReadService } from './home-read.service';

const WEEKDAY_SHORT = ['L', 'M', 'X', 'J', 'V', 'S', 'D'] as const;

export interface StreakDot {
  readonly label: string;
  readonly active: boolean;
  readonly isToday: boolean;
  readonly isFuture: boolean;
}

export interface DailyGoalItem {
  readonly icon: string;
  readonly label: string;
  readonly current: number;
  readonly target: number;
  readonly percent: number;
}

export interface RecentChapter {
  readonly document: HomeDocumentPreview;
  readonly project: Project;
}

interface HomeActivityItem {
  readonly activity: ProjectActivity;
  readonly project: Project;
}

/**
 * Home — "¿dónde estaba?, ¿qué escribía?, ¿cómo voy?, ¿qué hago ahora?"
 *
 * Every panel here renders live account data. Panels whose data does not
 * exist yet render their empty state instead of placeholder numbers: an
 * invented streak would be worse than an honest "todavía no".
 */
@Component({
  selector: 'app-home',
  standalone: true,
  imports: [LocalizedNumberPipe, AdvancedSectionComponent, 
    DecimalPipe,
    RouterLink,
    // Home sits inside `.shell-content`, which is `overflow: hidden` by
    // design: global.scss makes ion-content the single vertical scroller of
    // every route. Without one, this page had no scroller at all.
    IonContent,
    ScriptoriaIconComponent,
    ActivityHeatmapComponent,
    AdSlotComponent,
    EmptyStateComponent,
    ConnectionStateComponent,
    LevelMedallionComponent,
    ProfileAvatarComponent,
    ProgressBarComponent,
    ProjectCoverComponent,
    SectionHeaderComponent,
    StatTileComponent,
    StatusBadgeComponent,
    VisualAssetComponent,
    AchievementAssetComponent,
    WriterAssetComponent,
    MascotAvatarComponent,
  ],
  templateUrl: './home.page.html',
  styleUrls: ['./home.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    // SupabaseProjectInsightsRepository takes TimelineRepository through its
    // constructor, so the binding has to exist in this injector too — same
    // pairing project.page.ts uses.
    SupabaseTimelineRepository,
    { provide: TimelineRepository, useExisting: SupabaseTimelineRepository },
    SupabaseProjectInsightsRepository,
    { provide: ProjectInsightsRepository, useExisting: SupabaseProjectInsightsRepository },
    { provide: HomeReadRepository, useExisting: SupabaseHomeReadRepository },
    { provide: WritingRepository, useExisting: SupabaseWritingRepository },
    HomeReadService,
  ],
})
export class HomePage implements OnInit {
  readonly tr = uiText;

  readonly projectCardImageUrl = projectCardImageUrl;
  private readonly repository = inject(ProjectRepository);
  private readonly homeRead = inject(HomeReadService);
  private readonly router = inject(Router);
  private readonly motion = inject(ScriptoriaMotionService);
  private readonly sound = inject(SoundService);
  private readonly shell = inject(ShellStateService);
  readonly mascots = inject(MascotService);

  readonly entitlements = inject(EntitlementsService);
  readonly gamification = inject(GamificationService);

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly partialError = signal<string | null>(null);

  readonly projects = signal<Project[]>([]);
  readonly continueDocument = signal<HomeDocumentPreview | null>(null);
  readonly continueLoading = signal(false);
  readonly recentChapters = signal<RecentChapter[]>([]);

  /**
   * Lo que la obra te está esperando.
   *
   * Sale de los capítulos que Home ya carga: ni una consulta más. Y calla casi
   * siempre —nada de ayer, nada de hace medio año, tres como mucho—, que es
   * justo lo que hace que se lea cuando aparece.
   */
  readonly narrativeDebts = computed(() => narrativeDebts({
    documents: this.recentChapters().map(item => ({
      id: item.document.id,
      projectId: item.project.id,
      projectTitle: item.project.title,
      title: item.document.title,
      wordCount: item.document.wordCount,
      updatedAt: item.document.updatedAt,
      writingStatus: item.document.writingStatus,
    })),
    now: new Date(),
  }));
  readonly recentActivity = signal<HomeActivityItem[]>([]);
  readonly activeSession = signal<HomeActiveSession | null>(null);
  readonly recentSession = signal<WritingSession | null>(null);
  readonly reviewOpenCount = signal(0);
  readonly mascotKeys: readonly MascotKey[] = ['LUMA', 'FOLIO'];
  readonly mascotIdentities = MASCOT_IDENTITIES;

  /* ── Identity ─────────────────────────────────────────────────── */

  readonly displayName = computed(
    () => this.gamification.profileIdentity()?.displayName || this.shell.displayName(),
  );
  readonly initials = computed(() => this.shell.initials());
  readonly avatarUrl = computed(() => this.gamification.profileIdentity()?.avatarUrl ?? null);

  /** Editorial date line — written out, not a numeric stamp. */
  readonly todayLabel = computed(() =>
    new Date().toLocaleDateString(uiRegion(), { weekday: 'long', day: 'numeric', month: 'long' }),
  );

  readonly greeting = computed(() => {
    const hour = new Date().getHours();
    if (hour < 6) return uiText('Aún despierto');
    if (hour < 12) return uiText('Buenos días');
    if (hour < 20) return uiText('Buenas tardes');
    return uiText('Buenas noches');
  });

  readonly levelInfo = computed(() => this.gamification.dashboard()?.levelInfo ?? null);
  readonly rank = computed(() => this.gamification.dashboard()?.rank ?? null);
  readonly equippedTitle = computed(() => {
    const titleId = this.gamification.dashboard()?.userGamification.equippedTitleId;
    if (!titleId) return null;
    return this.gamification.titles().find(title => title.id === titleId) ?? null;
  });
  readonly nextLevelXp = computed(() => {
    const info = this.levelInfo();
    return info?.xpForNext ?? 0;
  });

  /* ── Continue writing ─────────────────────────────────────────── */

  readonly hasProjects = computed(() => this.projects().length > 0);

  readonly continueProject = computed<Project | null>(() => mostRecentProject(this.projects()));

  readonly continueSubtitle = computed(() => {
    const document = this.continueDocument();
    if (document) return document.title;
    if (this.continueLoading()) return 'Buscando tu última página…';
    return 'Sin capítulo abierto todavía';
  });

  /* ── Streak ───────────────────────────────────────────────────── */

  readonly streak = computed(() => this.gamification.dashboard()?.streakInfo ?? null);

  /** La meta de hoy, calculada sobre su propia costumbre. */
  readonly todayGoal = this.gamification.todayGoal;
  readonly wordsToRescue = this.gamification.wordsToRescueToday;
  readonly streakWeekDots = computed<StreakDot[]>(() => {
    const activeDates = new Set(
      (this.gamification.dashboard()?.progression.activityDays ?? [])
        .filter(day => day.activityCount > 0)
        .map(day => day.date),
    );

    const today = startOfDay(new Date());
    const isoWeekday = (today.getDay() + 6) % 7;
    const monday = new Date(today);
    monday.setDate(today.getDate() - isoWeekday);
    const todayIso = isoDate(today);

    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(monday);
      date.setDate(monday.getDate() + index);
      const iso = isoDate(date);

      return {
        label: WEEKDAY_SHORT[index],
        active: activeDates.has(iso),
        isToday: iso === todayIso,
        isFuture: date.getTime() > today.getTime(),
      };
    });
  });

  /* ── Goals ────────────────────────────────────────────────────── */

  readonly dailyGoalItems = computed<DailyGoalItem[]>(() => {
    const dashboard = this.gamification.dashboard();
    if (!dashboard) return [];

    const { goals, weekly } = dashboard.progression;

    return [
      {
        icon: 'pen-line',
        label: `Escribir ${this.formatNumber(goals.weeklyWords)} palabras esta semana`,
        current: weekly.wordsWritten,
        target: goals.weeklyWords,
        percent: weekly.wordsGoalPercent,
      },
      {
        icon: 'clock',
        label: `Escribir ${goals.dailyMinutes} minutos hoy`,
        current: Math.round(weekly.todayActiveSeconds / 60),
        target: goals.dailyMinutes,
        percent: weekly.dailyMinutesGoalPercent,
      },
      {
        icon: 'refresh-cw',
        label: `Completar ${goals.weeklySessions} sesiones esta semana`,
        current: weekly.sessionsCompleted,
        target: goals.weeklySessions,
        percent: weekly.sessionsGoalPercent,
      },
      {
        icon: 'check-square',
        label: `Resolver ${goals.weeklyRevisions} revisiones esta semana`,
        current: weekly.revisionsResolved,
        target: goals.weeklyRevisions,
        percent: weekly.revisionsGoalPercent,
      },
    ];
  });

  /* ── Weekly summary + activity ────────────────────────────────── */

  readonly weekly = computed(() => this.gamification.dashboard()?.progression.weekly ?? null);

  readonly heatmapDays = computed<ActivityHeatmapDay[]>(() =>
    (this.gamification.dashboard()?.progression.activityDays ?? []).map(day => ({
      date: day.date,
      value: day.activityCount,
    })),
  );

  readonly hasActivity = computed(() => this.heatmapDays().some(day => day.value > 0));

  readonly recentAchievements = computed(
    () => this.gamification.dashboard()?.recentAchievements.slice(0, 3) ?? [],
  );

  readonly unlockedRewards = computed(
    () => this.gamification.dashboard()?.progression.rewards.unlocked.slice(0, 4) ?? [],
  );

  readonly reviewOpenLabel = computed(() => {
    const count = this.reviewOpenCount();
    return count >= 100 ? '100+' : this.formatNumber(count);
  });

  /* ── Lifecycle ────────────────────────────────────────────────── */

  ngOnInit(): void {
    void this.load();
    // One small RPC, deliberately detached from Home's critical read path.
    // A mascot outage must never delay “Continuar escribiendo”.
    void this.mascots.initialize();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.partialError.set(null);

    try {
      this.continueLoading.set(true);
      const state = await this.homeRead.load();
      this.projects.set(state.projects);
      this.continueDocument.set(state.continueDocument);
      this.recentChapters.set([...state.recentChapters]);
      this.recentActivity.set([...state.recentActivity]);
      this.activeSession.set(state.activeSession);
      this.recentSession.set(state.recentSession);
      this.reviewOpenCount.set(state.reviewOpenCount);
      this.shell.recentProjects.set(state.projects);
      this.shell.recentProjectsLoaded.set(true);
      if (state.failedPanels > 0) {
        this.partialError.set(
          state.localOnly
            ? 'Mostrando las obras guardadas en este dispositivo. Conéctate y actualiza para recuperar los paneles online.'
            : 'Algunos paneles no se pudieron actualizar. Reintenta para recuperarlos.',
        );
      }
    } catch (error) {
      this.projects.set([]);
      this.error.set(humanError(error));
    } finally {
      this.continueLoading.set(false);
      this.loading.set(false);
      this.motion.refreshActivePage();
      if (!this.error() && !this.hasProjects()) {
        this.motion.welcomeNewWriter();
      }
    }
  }

  /* ── Navigation ───────────────────────────────────────────────── */

  async continueWriting(): Promise<void> {
    const project = this.continueProject();
    if (!project) {
      await this.router.navigate(['/projects', 'new', 'type']);
      return;
    }

    void this.repository.touchOpened(project.id).catch(() => undefined);
    const document = this.continueDocument();

    if (document) {
      await this.router.navigate(['/projects', project.id, 'documents', document.id]);
      return;
    }

    await this.router.navigate(['/projects', project.id, 'documents'], {
      queryParams: { view: 'CHAPTER' },
    });
  }

  openProject(project: Project): void {
    void this.repository.touchOpened(project.id).catch(() => undefined);
    void this.router.navigate(['/projects', project.id]);
  }

  openActivity(item: HomeActivityItem): void {
    void this.router.navigate(item.activity.link.route, {
      queryParams: item.activity.link.queryParams ?? undefined,
    });
  }

  openSession(session: Pick<WritingSession, 'projectId' | 'documentId'>): void {
    void this.router.navigate(['/projects', session.projectId, 'documents', session.documentId]);
  }

  /* ── Presentation helpers ─────────────────────────────────────── */

  formatNumber(value: number): string {
    return localizedNumberFormat().format(Math.max(0, Number.isFinite(value) ? value : 0));
  }

  mascotState(key: MascotKey): MascotState {
    return this.mascots.profile(key)?.state ?? 'EGG';
  }

  mascotAccessoryTokens(key: MascotKey): readonly string[] {
    return this.mascots.equippedAccessoryTokens(
      key,
      this.gamification.dashboard()?.progression.rewards.definitions,
    );
  }

  mascotStatus(key: MascotKey): string {
    const profile = this.mascots.profile(key);
    if (!profile) return this.mascots.loading() ? 'Despertando…' : 'En su huevo';
    if (profile.state === 'EGG') return 'En su huevo';
    return profile.stage >= 3 ? 'Guardián del Taller' : profile.stage >= 2 ? 'Compañero' : 'Recién nacido';
  }

  sessionDuration(session: Pick<WritingSession, 'activeSeconds'>): string {
    return activeTimeLabel(session.activeSeconds);
  }

  minutesLabel(seconds: number): string {
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return uiText("{p0} min", {p0: (minutes)});
    const hours = Math.floor(minutes / 60);
    return uiText("{p0} h {p1} min", {p0: (hours), p1: (minutes % 60)});
  }

  writingStatusLabel(status: WritingStatus): string {
    const labels: Record<WritingStatus, string> = {
      NOT_STARTED: 'Sin empezar',
      DRAFT: 'Borrador',
      INCOMPLETE: 'Incompleto',
      NEEDS_WORK: 'A mejorar',
      IN_REVIEW: 'En revisión',
      COMPLETE: 'Completado',
    };
    return labels[status] ?? status;
  }

  writingStatusTone(status: WritingStatus): StatusTone {
    if (status === 'COMPLETE') return 'success';
    if (status === 'NEEDS_WORK') return 'danger';
    if (status === 'IN_REVIEW') return 'info';
    if (status === 'INCOMPLETE') return 'warning';
    return 'neutral';
  }

  activityIcon(activity: ProjectActivity): string {
    switch (activity.source) {
      case 'DOCUMENT':
        return activity.sourceType === 'SCENE' ? 'clapperboard' : 'book-text';
      case 'ENTITY':
        return activity.sourceType === 'CHARACTER' ? 'user-round' : 'sparkles';
      case 'MEDIA':
        return 'image-plus';
      case 'RELATION':
        return 'git-branch';
      case 'IDEA':
        return 'lightbulb';
      case 'TIMELINE':
        return 'timeline';
      default:
        return 'git-branch';
    }
  }

  relativeDate(value: unknown): string {
    const timestamp = toTimestamp(value);
    if (!timestamp) return 'Sin fecha';

    const minutes = Math.floor(Math.max(0, Date.now() - timestamp) / 60_000);
    if (minutes < 1) return 'Ahora';
    if (minutes < 60) return `Hace ${minutes} min`;

    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `Hace ${hours} h`;

    const days = Math.floor(hours / 24);
    if (days === 1) return 'Ayer';
    if (days < 7) return `Hace ${days} días`;

    return new Date(timestamp).toLocaleDateString(uiRegion(), { day: 'numeric', month: 'short' });
  }

}

function mostRecentProject(projects: readonly Project[]): Project | null {
  return projects.reduce<Project | null>((current, project) => {
    if (!current) return project;
    const currentDate = Math.max(toTimestamp(current.lastOpenedAt), toTimestamp(current.updatedAt));
    const projectDate = Math.max(toTimestamp(project.lastOpenedAt), toTimestamp(project.updatedAt));
    return projectDate > currentDate ? project : current;
  }, null);
}

function startOfDay(date: Date): Date {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

/** Local ISO date — `toISOString` would shift days for negative UTC offsets. */
function isoDate(date: Date): string {
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function toTimestamp(value: unknown): number {
  const date = value instanceof Date ? value : new Date(String(value ?? ''));
  const timestamp = date.getTime();
  return Number.isFinite(timestamp) ? timestamp : 0;
}
