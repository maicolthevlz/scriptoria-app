import {localizedNumberFormat, uiRegion} from '../../shared/i18n/ui-locale';
import {uiText} from '../../shared/i18n/ui-locale';
import {systemModuleDisplayName} from '../../shared/i18n/system-copy';
import { AdvancedSectionComponent } from '../../shared/components/advanced-section.component';
import { CommonModule } from '@angular/common';
import { workspaceModuleDestination } from '../../shared/shell/shell-navigation';
import { ProjectHealthComponent } from '../project-context/project-health.component';
import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  computed,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { IonContent } from '@ionic/angular/standalone';
import { fromEvent, Subscription } from 'rxjs';

import { humanError, ProjectRepository } from '../../core/services';
import {dataFailureKind,DataFailureKind} from '../../core/data-access-failure';
import { ProjectInsightsRepository } from '../../data/repositories/project-insights.repository';
import { TimelineRepository } from '../../data/repositories/timeline.repository';
import { SupabaseProjectInsightsRepository } from '../../data/supabase/supabase-project-insights.repository';
import { SupabaseTimelineRepository } from '../../data/supabase/supabase-timeline.repository';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { VisualAssetComponent } from '../../shared/components/visual-asset.component';
import { ScriptoriaMotionService } from '../../shared/motion/scriptoria-motion.service';
import { ConnectionStateComponent } from '../../shared/design-system/connection-state.component';
import { Project, ProjectModule, ProjectStatus } from '../../shared/models';
import { QuickIdeaComposerService } from '../ideas/quick-idea-fab.component';
import { CollectionsService } from '../collections/collections.service';
import {
  ProjectActivity,
  ProjectDashboard,
  ProjectDashboardItem,
  ProjectModuleInsight,
} from './project-insights.models';
import { ProjectHubReadService } from './project-hub-read.service';
import { knownOffline } from '../../data/supabase/offline-save-policy';

interface DashboardModule extends ProjectModuleInsight {
  description: string | null;
  viewMode: ProjectModule['viewMode'];
  cardSize: ProjectModule['cardSize'];
  entityTypeId: string | null;
  templateKey: string | null;
}

interface HubMetric {
  icon: string;
  value: string;
  label: string;
  helper: string;
}

interface HubContinueItem {
  icon: string;
  label: string;
  subtitle: string;
  route: readonly string[];
}

interface HubActivityItem {
  id: string;
  icon: string;
  description: string;
  subtitle: string;
  time: string;
  route?: string[];
}

interface NextStep {
  icon: string;
  title: string;
  description: string;
  kind: 'CHARACTER' | 'PLACE' | 'CONFLICT' | 'SCENE';
  action: string;
}

@Component({
  standalone: true,
  imports: [AdvancedSectionComponent, 
    ProjectHealthComponent,
    CommonModule,
    RouterLink,
    IonContent,
    ScriptoriaIconComponent,
    VisualAssetComponent,
    ConnectionStateComponent,
  ],
  templateUrl: './project.page.html',
  styleUrls: ['./project.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    SupabaseTimelineRepository,
    { provide: TimelineRepository, useExisting: SupabaseTimelineRepository },
    SupabaseProjectInsightsRepository,
    { provide: ProjectInsightsRepository, useExisting: SupabaseProjectInsightsRepository },
    ProjectHubReadService,
  ],
})
export class ProjectPage implements OnInit, OnDestroy {
  readonly tr = uiText;

  projectId: string;

  readonly loading = signal(true);
  readonly error = signal('');
  readonly failureKind=signal<DataFailureKind>('UNKNOWN');
  readonly insightsError = signal('');
  readonly message = signal('');
  readonly menuOpen = signal(false);
  readonly creating = signal(false);
  readonly activityLimit = signal(6);

  readonly project = signal<Project | null>(null);
  readonly modules = signal<ProjectModule[]>([]);
  readonly dashboard = signal<ProjectDashboard | null>(null);

  private readonly keydownSub: Subscription;
  private readonly routeParamSub: Subscription;
  private loadRevision = 0;
  private insightsRevision = 0;
  private messageTimer: ReturnType<typeof setTimeout> | null = null;

  readonly visibleModules = computed<DashboardModule[]>(() => {
    const details = new Map(this.modules().map((module) => [module.id, module]));
    const insights: ProjectModuleInsight[] =
      this.dashboard()?.modules ??
      this.modules().map((module) => ({
        moduleId: module.id,
        moduleKey: module.key,
        name: module.name,
        icon: module.icon,
        color: module.color || null,
        position: module.position,
        isHidden: module.isHidden,
        isFavorite: module.isFavorite,
        itemCount: 0,
        favoriteCount: 0,
        draftCount: 0,
        alertCount: 0,
        isEmpty: true,
        lastItem: null,
      }));

    return insights
      .filter((module) => !module.isHidden)
      .map((insight) => {
        const detail = details.get(insight.moduleId);

        return {
          ...insight,
          description: detail?.description ?? null,
          viewMode: detail?.viewMode ?? 'GRID',
          cardSize: detail?.cardSize ?? 'MEDIUM',
          entityTypeId: detail?.entityTypeId ?? null,
          templateKey: detail?.templateKey ?? null,
        };
      })
      .sort(
        (a, b) =>
          Number(b.isFavorite) - Number(a.isFavorite) ||
          a.position - b.position,
      );
  });

  readonly totalItems = computed(
    () =>
      this.dashboard()?.modules.reduce(
        (sum, module) => sum + module.itemCount,
        0,
      ) ?? 0,
  );

  readonly resumeItems = computed<HubContinueItem[]>(() => {
    const resume = this.dashboard()?.resume;

    if (!resume) {
      return [];
    }

    const items: HubContinueItem[] = [];
    const targets = new Set<string>();
    const append = (
      item: ProjectDashboardItem,
      label: string,
      icon: string,
    ): void => {
      const target = JSON.stringify([
        item.link.route,
        item.link.queryParams ?? null,
      ]);
      if (targets.has(target)) {
        return;
      }
      targets.add(target);
      items.push({
        label,
        icon,
        subtitle: item.title,
        route: item.link.route,
      });
    };

    if (resume.lastChapter) {
      append(resume.lastChapter, 'Último capítulo', 'book-open');
    }

    if (resume.lastScene) {
      append(resume.lastScene, 'Última escena', 'clapperboard');
    }

    if (resume.lastCharacter) {
      append(resume.lastCharacter, 'Último personaje', 'user-round');
    }

    if (resume.lastModule?.lastItem) {
      append(
        resume.lastModule.lastItem,
        'Último módulo',
        resume.lastModule.icon,
      );
    }

    return items;
  });

  readonly hasResume = computed(() => this.resumeItems().length > 0);

  readonly hubSubtitle = computed(() => {
    const project = this.project();
    if (!project) return '';
    const parts: string[] = [];
    if (project.primaryGenre) parts.push(project.primaryGenre);
    if (project.customGenre) parts.push(project.customGenre);
    if (project.secondaryGenres.length > 0) parts.push(project.secondaryGenres[0]);
    return parts.length > 0 ? parts.join(' • ') : '';
  });

  readonly hubProgress = computed(() => this.project()?.progress ?? 0);

  readonly hubMetrics = computed<HubMetric[]>(() => {
    const dashboard = this.dashboard();
    if (!dashboard) {
      return [];
    }

    const chapters =
      dashboard.modules.find((module) => module.moduleKey === 'CHAPTERS')
        ?.itemCount ?? 0;
    const characters =
      dashboard.modules.find((module) => module.moduleKey === 'CHARACTERS')
        ?.itemCount ?? 0;
    const places =
      dashboard.modules.find((module) =>
        ['LOCATIONS', 'PLACE'].includes(module.moduleKey),
      )?.itemCount ?? 0;
    const total = dashboard.modules.reduce(
      (sum, module) => sum + module.itemCount,
      0,
    );

    return [
      {
        icon: 'book-text',
        value: String(chapters),
        get label(){return uiText("Capítulos");},
        helper: 'Estructura narrativa',
      },
      {
        icon: 'user-round',
        value: String(characters),
        get label(){return uiText("Personajes");},
        helper: 'Población activa',
      },
      {
        icon: 'map-pin',
        value: String(places),
        get label(){return uiText("Lugares");},
        helper: 'Escenarios registrados',
      },
      {
        icon: 'shapes',
        value: String(total),
        get label(){return uiText("Elementos");},
        helper: 'Contenido total del proyecto',
      },
    ];
  });

  readonly hubActivityItems = computed<HubActivityItem[]>(() => {
    const items = this.dashboard()?.activity.items;
    if (!items) {
      return [];
    }

    return items.map((activity) => ({
      id: activity.id,
      icon: this.activityIcon(activity),
      description: activity.description,
      subtitle: activity.title,
      time: this.relativeTime(activity.occurredAt),
      route: [...activity.link.route] as string[],
    }));
  });

  readonly visibleActivityItems = computed(() =>
    this.hubActivityItems().slice(0, this.activityLimit()),
  );

  readonly hasMoreActivity = computed(() =>
    this.hubActivityItems().length > this.visibleActivityItems().length,
  );

  readonly populatedModuleCount = computed(
    () => this.visibleModules().filter((m) => m.itemCount > 0).length,
  );

  readonly emptyModuleCount = computed(
    () => this.visibleModules().filter((m) => m.itemCount === 0).length,
  );

  readonly moduleCoverage = computed(() => {
    const total = this.visibleModules().length;
    if (total === 0) return 0;
    const populated = this.populatedModuleCount();
    return Math.round((populated / total) * 100);
  });

  readonly progressMessage = computed(() => {
    const progress = this.project()?.progress ?? 0;
    if (progress === 0) return '';
    if (progress < 25) return 'apenas comenzando';
    if (progress < 50) return 'dando forma al mundo';
    if (progress < 75) return 'avanzando firme';
    return 'casi listo';
  });

  readonly nextStepLink = computed<readonly string[]>(() => {
    const kind = this.nextStep().kind;
    switch (kind) {
      case 'CHARACTER':
        return ['/projects', this.projectId, 'characters'];
      case 'PLACE':
        return ['/projects', this.projectId, 'worldbuilding'];
      case 'CONFLICT':
        return ['/projects', this.projectId, 'plot'];
      case 'SCENE':
        return ['/projects', this.projectId, 'documents'];
    }
  });
  readonly nextStepQuery = computed<Record<string, string> | null>(() => {
    if (this.nextStep().kind === 'SCENE') {
      return { view: 'SCENE' } as Record<string, string>;
    }
    if (this.nextStep().kind === 'PLACE') {
      return { type: 'PLACE' } as Record<string, string>;
    }
    return null;
  });

  readonly nextStep = computed<NextStep>(() => {
    const modules = this.visibleModules();
    const hasCharacters = modules.some(
      (m) => m.moduleKey === 'CHARACTERS' && m.itemCount > 0,
    );
    const hasLocations = modules.some(
      (m) =>
        ['LOCATIONS', 'PLACE'].includes(m.moduleKey) && m.itemCount > 0,
    );
    const hasPlot = modules.some(
      (m) => ['PLOT', 'ARCS', 'TRAMA'].includes(m.moduleKey) && m.itemCount > 0,
    );
    const hasScenes = modules.some(
      (m) => m.moduleKey === 'SCENES' && m.itemCount > 0,
    );

    if (!hasCharacters) {
      return {
        icon: 'user-round',
        title: 'Crear tu primer personaje',
        get description(){return uiText("Los protagonistas, aliados y antagonistas darán vida a tu historia.");},
        kind: 'CHARACTER',
        action: 'Crear personaje',
      };
    }

    if (!hasLocations) {
      return {
        icon: 'map-pin',
        title: 'Diseñar un escenario',
        get description(){return uiText("Los lugares definen la atmósfera y las reglas del mundo.");},
        kind: 'PLACE',
        action: 'Crear lugar',
      };
    }

    if (!hasPlot) {
      return {
        icon: 'list-tree',
        title: 'Plantear un conflicto',
        get description(){return uiText("Toda historia necesita una fuerza que impulse la transformación.");},
        kind: 'CONFLICT',
        action: 'Crear conflicto',
      };
    }

    if (!hasScenes) {
      return {
        icon: 'clapperboard',
        title: 'Escribir la primera escena',
        get description(){return uiText("El momento en que todo comienza. Haz que importe.");},
        kind: 'SCENE',
        action: 'Crear escena',
      };
    }

    return {
      icon: 'sparkles',
      title: 'Sigue construyendo',
      get description(){return uiText("Tu proyecto avanza. Revisa las áreas con menos contenido.");},
      kind: 'CHARACTER',
      action: 'Continuar',
    };
  });

  constructor(
    route: ActivatedRoute,
    private readonly router: Router,
    private readonly projects: ProjectRepository,
    private readonly hubRead: ProjectHubReadService,
    private readonly quickIdeas: QuickIdeaComposerService,
    private readonly motion: ScriptoriaMotionService,
    private readonly collections: CollectionsService,
  ) {
    this.projectId = route.snapshot.paramMap.get('projectId') ?? '';
    this.routeParamSub = route.paramMap.subscribe((params) => {
      const nextProjectId = params.get('projectId') ?? '';
      if (!nextProjectId || nextProjectId === this.projectId) {
        return;
      }
      this.projectId = nextProjectId;
      void this.load();
    });

    this.keydownSub = fromEvent<KeyboardEvent>(
      document,
      'keydown',
    ).subscribe((event) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k') {
        return;
      }

      const target = event.target as HTMLElement | null;
      const tagName = target?.tagName;

      if (
        tagName === 'INPUT' ||
        tagName === 'TEXTAREA' ||
        tagName === 'SELECT' ||
        target?.isContentEditable
      ) {
        return;
      }

      event.preventDefault();
      this.hubNavigateSearch();
    });
  }

  ngOnInit(): void {
    this.collections.reload();
    void this.load();
  }

  ngOnDestroy(): void {
    this.loadRevision++;
    this.insightsRevision++;
    this.keydownSub.unsubscribe();
    this.routeParamSub.unsubscribe();

    if (this.messageTimer !== null) {
      clearTimeout(this.messageTimer);
      this.messageTimer = null;
    }
  }

  async load(): Promise<void> {
    const projectId = this.projectId;
    const revision = ++this.loadRevision;
    this.loading.set(true);
    this.error.set('');
    this.insightsError.set('');
    this.menuOpen.set(false);
    this.project.set(null);
    this.modules.set([]);
    this.dashboard.set(null);

    try {
      const state = await this.hubRead.load(projectId);
      if (revision !== this.loadRevision || projectId !== this.projectId) {
        return;
      }
      this.project.set(state.project);
      this.modules.set(state.modules);
      this.dashboard.set(state.dashboard);
      if (state.localOnly && !knownOffline()) {
        void this.hubRead.refresh(projectId).then(fresh => {
          if (revision !== this.loadRevision || projectId !== this.projectId) return;
          this.project.set(fresh.project); this.modules.set(fresh.modules); this.dashboard.set(fresh.dashboard);
          if (fresh.dashboardError) this.insightsError.set(humanError(fresh.dashboardError));
        }).catch(() => { /* The downloaded workspace remains open and editable. */ });
      }
      if (state.dashboardError) {
        this.insightsError.set(humanError(state.dashboardError));
      }
    } catch (error) {
      if (revision !== this.loadRevision || projectId !== this.projectId) {
        return;
      }
      this.error.set(humanError(error));
      this.failureKind.set(dataFailureKind(error));
      this.loading.set(false);
      this.motion.refreshActivePage();
      return;
    }

    if (revision === this.loadRevision && projectId === this.projectId) {
      this.loading.set(false);
      this.motion.refreshActivePage();
    }
  }

  async loadInsights(): Promise<void> {
    const projectId = this.projectId;
    const loadRevision = this.loadRevision;
    const revision = ++this.insightsRevision;
    this.insightsError.set('');
    try {
      const dashboard = await this.hubRead.loadDashboard(projectId);
      if (
        revision !== this.insightsRevision ||
        loadRevision !== this.loadRevision ||
        projectId !== this.projectId
      ) {
        return;
      }
      this.dashboard.set(dashboard);
    } catch (error) {
      if (
        revision !== this.insightsRevision ||
        loadRevision !== this.loadRevision ||
        projectId !== this.projectId
      ) {
        return;
      }
      this.dashboard.set(null);
      this.insightsError.set(humanError(error));
    }
  }

  statusLabel(status: ProjectStatus): string {
    switch (status) {
      case 'ACTIVE':
        return uiText("Activo");
      case 'ARCHIVED':
        return uiText("Archivado");
      case 'TRASHED':
        return uiText("Papelera");
    }
  }

  typeLabel(type: Project['projectType']): string {
    switch (type) {
      case 'BOOK':
        return uiText("Libro");
      case 'MANGA':
        return uiText("Manga");
      case 'COMIC':
        return uiText("Cómic");
      case 'SCRIPT':
        return uiText("Guion");
      case 'OC_COLLECTION':
        return uiText("Personajes");
      case 'WORLDBUILDING':
        return uiText("Mundo");
      case 'CUSTOM':
        return uiText("Personalizado");
    }
  }

  editProject(): void {
    this.menuOpen.set(false);
    void this.router.navigate(['/projects', this.projectId, 'settings']);
  }

  async toggleFavorite(project: Project): Promise<void> {
    this.menuOpen.set(false);

    try {
      await this.projects.setFavorite(project.id, !project.isFavorite);
      this.project.update((current) =>
        current ? { ...current, isFavorite: !current.isFavorite } : current,
      );
      this.showMessage(
        project.isFavorite
          ? 'Eliminado de favoritos'
          : 'Añadido a favoritos',
      );
    } catch (error) {
      this.showMessage(humanError(error));
    }
  }

  async duplicateProject(project: Project): Promise<void> {
    this.menuOpen.set(false);

    try {
      this.showMessage('Duplicando proyecto...');
      const newId = await this.projects.duplicate(project.id);
      await this.router.navigate(['/projects', newId]);
    } catch (error) {
      this.showMessage(humanError(error));
    }
  }

  /* ── Colecciones (delega toda la regla 1×1 en CollectionsService) ── */

  readonly collectionOptions = this.collections.collections;

  readonly projectCollectionId = computed(() => {
    const current = this.project()?.id ?? this.projectId;
    return this.collections.collections().find((c) => c.projectIds.includes(current))?.id ?? null;
  });

  moveToCollection(collectionId: string | null): void {
    this.menuOpen.set(false);
    const project = this.project();
    if (!project) return;
    if (collectionId === null) {
      const current = this.projectCollectionId();
      if (!current) return;
      this.collections.removeProject(current, project.id);
      this.showMessage('Proyecto fuera de la colección');
      return;
    }
    const target = this.collections.collections().find((c) => c.id === collectionId);
    if (!target || target.projectIds.includes(project.id)) return;
    this.collections.addProject(collectionId, project.id);
    this.showMessage(`Movido a «${target.name}»`);
  }

  goToCollections(): void {
    this.menuOpen.set(false);
    void this.router.navigate(['/colecciones']);
  }

  async setProjectStatus(
    project: Project,
    status: ProjectStatus,
  ): Promise<void> {
    this.menuOpen.set(false);

    try {
      await this.projects.setStatus(project.id, status,project.revisionToken);
      this.showMessage(
        status === 'ACTIVE'
          ? 'Proyecto restaurado'
          : status === 'ARCHIVED'
            ? 'Proyecto archivado'
            : 'Proyecto enviado a la papelera. Se eliminará automáticamente en 30 días.',
      );
      await this.router.navigate(['/home']);
    } catch (error) {
      this.showMessage(humanError(error));
    }
  }

  async confirmDeleteProject(project: Project): Promise<void> {
    this.menuOpen.set(false);

    if (project.status !== 'TRASHED') {
      this.showMessage(
        'El proyecto debe estar en la papelera antes de eliminarlo.',
      );
      return;
    }

    const confirmation = prompt(
      uiText("Eliminar definitivamente «{p0}». Esta acción no se puede deshacer. Los borradores locales no sincronizados se conservan en Recuperación. Escribe \"ELIMINAR PROYECTO\" para confirmar:", {p0: (project.title)}),
    );

    if (confirmation !== 'ELIMINAR PROYECTO') {
      return;
    }

    try {
      await this.projects.deleteForever(project.id,project.revisionToken);
      this.showMessage('Proyecto eliminado permanentemente');
      await this.router.navigate(['/home']);
    } catch (error) {
      this.showMessage(humanError(error));
    }
  }

  toggleMenu(event?: Event): void {
    event?.stopPropagation();
    this.menuOpen.update((open) => !open);
  }

  clearMessage(): void {
    this.message.set('');

    if (this.messageTimer !== null) {
      clearTimeout(this.messageTimer);
      this.messageTimer = null;
    }
  }

  closeMenu(): void {
    this.menuOpen.set(false);
    this.releaseFocus();
  }

  releaseFocus(): void {
    const active = document.activeElement;
    if (active instanceof HTMLElement) {
      active.blur();
    }
  }

  formatNumber(value: number): string {
    return localizedNumberFormat().format(value);
  }

  moduleIcon(module: DashboardModule): string {
    const key = (module.templateKey || module.moduleKey).toUpperCase();
    const map: Record<string, string> = {
      CHARACTERS: 'user-round',
      CHAPTERS: 'book-text',
      SCENES: 'clapperboard',
      LOCATIONS: 'map-pin',
      PLACE: 'map-pin',
      OBJECTS: 'package',
      OBJECT: 'package',
      POWERS: 'zap',
      ABILITIES: 'zap',
      ORGANIZATIONS: 'building-2',
      ORGANIZATION: 'building-2',
      CULTURES: 'globe-2',
      CULTURE: 'globe-2',
      SPECIES: 'paw-print',
      SPECIE: 'paw-print',
      RELIGIONS: 'church',
      RELIGION: 'church',
      CREATURES: 'paw-print',
      CREATURE: 'paw-print',
      PLOT: 'list-tree',
      ARCS: 'list-tree',
      TRAMA: 'list-tree',
      TIMELINE: 'timeline',
      CHRONOLOGY: 'timeline',
      IDEAS: 'lightbulb',
      PAGES: 'film',
      PANELS: 'film',
      MANGA: 'film',
      GALLERY: 'image',
      REFERENCES: 'image',
      RELATIONSHIPS: 'link-2',
      CONNECTIONS: 'link-2',
    };
    return map[key] ?? 'shapes';
  }

  moduleLabel(module: DashboardModule): string {
    const detail=this.modules().find(item=>item.id===module.moduleId);
    return detail?systemModuleDisplayName(detail):(module.name || module.moduleKey);
  }

  moduleTone(module: DashboardModule): string {
    const key = (module.templateKey || module.moduleKey).toUpperCase();
    const map: Record<string, string> = {
      CHARACTERS: 'tone-violet',
      CHAPTERS: 'tone-blue',
      SCENES: 'tone-rose',
      LOCATIONS: 'tone-gold',
      PLACE: 'tone-gold',
      OBJECTS: 'tone-green',
      PLOT: 'tone-violet',
      ARCS: 'tone-violet',
      TIMELINE: 'tone-blue',
      IDEAS: 'tone-gold',
      PAGES: 'tone-rose',
      MANGA: 'tone-rose',
      GALLERY: 'tone-green',
      RELATIONSHIPS: 'tone-rose',
      CONNECTIONS: 'tone-rose',
    };
    return map[key] ?? 'tone-blue';
  }

  async shareProject(): Promise<void> {
    const project = this.project();
    const title = project?.title ?? 'Scriptoria';
    const url = window.location.href;

    try {
      if (navigator.share) {
        await navigator.share({
          title,
          text: `Proyecto "${title}" en Scriptoria`,
          url,
        });
        return;
      }

      await navigator.clipboard.writeText(url);
      this.showMessage('Enlace copiado al portapapeles');
    } catch (error) {
      if ((error as DOMException)?.name !== 'AbortError') {
        this.showMessage('No se pudo compartir el proyecto.');
      }
    }
  }

  coverImage(project: Project): string {
    return project.coverUrl
      ? `url("${project.coverUrl.replaceAll('"', '%22')}")`
      : 'none';
  }

  moduleDerivedDescription(module: DashboardModule): string {
    if (module.isEmpty) {
      return uiText("Un espacio listo para recibir su primer elemento.");
    }

    if (module.lastItem) {
      return uiText("Último cambio: {p0}", {p0: (module.lastItem.title)});
    }

    return uiText("Contenido organizado dentro del proyecto.");
  }

  moduleRoute(module: DashboardModule): readonly string[] {
    const actual = this.modules().find(item => item.id === module.moduleId);
    if (actual) return ['/projects',this.projectId,...workspaceModuleDestination(actual).route];
    const base = ['/projects', this.projectId] as string[];
    const key = module.moduleKey.toUpperCase();
    const world: Record<string, string> = {
      LOCATIONS: 'PLACE',
      OBJECTS: 'OBJECT',
      POWERS: 'POWER',
      ABILITIES: 'POWER',
      ORGANIZATIONS: 'ORGANIZATION',
      CULTURES: 'CULTURE',
      SPECIES: 'SPECIES',
      RELIGIONS: 'RELIGION',
      CREATURES: 'CREATURE',
    };

    if (key === 'CHARACTERS') {
      return [...base, 'characters'];
    }

    if (world[key]) {
      return [...base, 'worldbuilding'];
    }

    if (key === 'NOTES') {
      return [...base, 'modules', module.moduleId, 'entities'];
    }

    if (
      ['CHAPTERS', 'SCENES'].includes(key)
    ) {
      return [...base, 'documents'];
    }

    if (key === 'IDEAS') {
      return [...base, 'ideas'];
    }

    if (['PLOT', 'ARCS', 'TRAMA'].includes(key)) {
      return [...base, 'plot'];
    }

    if (['TIMELINE', 'CHRONOLOGY'].includes(key)) {
      return [...base, 'timeline'];
    }

    if (['PAGES', 'PANELS', 'MANGA'].includes(key)) {
      return [...base, 'manga'];
    }

    if (['RELATIONSHIPS', 'CONNECTIONS'].includes(key)) {
      return [...base, 'connections'];
    }

    if (['GALLERY', 'REFERENCES'].includes(key)) {
      return [...base, 'media'];
    }

    return module.entityTypeId
      ? [...base, 'modules', module.moduleId, 'entities']
      : [...base, 'modules', module.moduleId, 'edit'];
  }

  moduleQuery(module: DashboardModule): Record<string, string> | null {
    const actual = this.modules().find(item => item.id === module.moduleId);
    if (actual) return {...workspaceModuleDestination(actual).queryParams};
    const key = module.moduleKey.toUpperCase();
    const world: Record<string, string> = {
      LOCATIONS: 'PLACE',
      OBJECTS: 'OBJECT',
      POWERS: 'POWER',
      ABILITIES: 'POWER',
      ORGANIZATIONS: 'ORGANIZATION',
      CULTURES: 'CULTURE',
      SPECIES: 'SPECIES',
      RELIGIONS: 'RELIGION',
      CREATURES: 'CREATURE',
    };

    if (world[key]) {
      return { type: world[key] };
    }

    const documents: Record<string, string> = {
      CHAPTERS: 'CHAPTER',
      SCENES: 'SCENE',
    };

    return documents[key] ? { view: documents[key] } : null;
  }

  activityIcon(activity: ProjectActivity): string {
    const map: Record<string, string> = {
      ENTITY: activity.sourceType === 'CHARACTER' ? 'user-round' : 'shapes',
      DOCUMENT:
        activity.sourceType === 'SCENE' ? 'clapperboard' : 'book-text',
      MEDIA: 'image-plus',
      RELATION: 'link-2',
      IDEA: 'lightbulb',
      TIMELINE: 'timeline',
      PLOT: 'list-tree',
    };

    return map[activity.source] ?? 'activity';
  }

  showMoreActivity(): void {
    this.activityLimit.update((value) => value + 6);
  }

  openQuickIdea(): void {
    this.quickIdeas.show(this.projectId);
  }

  async createStarter(
    kind: 'CHARACTER' | 'PLACE' | 'CONFLICT' | 'SCENE',
  ): Promise<void> {
    switch (kind) {
      case 'CHARACTER':
        await this.router.navigate(['/projects', this.projectId, 'characters']);
        break;
      case 'PLACE':
        await this.router.navigate(
          ['/projects', this.projectId, 'worldbuilding'],
          { queryParams: { type: 'PLACE' } },
        );
        break;
      case 'CONFLICT':
        await this.router.navigate(['/projects', this.projectId, 'plot']);
        break;
      case 'SCENE':
        await this.router.navigate(
          ['/projects', this.projectId, 'documents'],
          { queryParams: { view: 'SCENE' } },
        );
        break;
    }
  }

  private relativeTime(date: Date): string {
    const now = Date.now();
    const diff = now - date.getTime();
    const minutes = Math.floor(diff / 60000);
    if (minutes < 1) return 'Ahora';
    if (minutes < 60) return `Hace ${minutes} min`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `Hace ${hours}h`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `Hace ${days} día${days > 1 ? 's' : ''}`;
    const weeks = Math.floor(days / 7);
    if (weeks < 5) return `Hace ${weeks} semana${weeks > 1 ? 's' : ''}`;
    return date.toLocaleDateString(uiRegion());
  }

  trackModule(_: number, module: DashboardModule): string {
    return module.moduleId;
  }

  trackActivity(_: number, activity: ProjectActivity): string {
    return activity.id;
  }

  hubNavigateSearch(): void {
    void this.router.navigate(['/projects', this.projectId, 'search']);
  }

  private showMessage(message: string): void {
    this.message.set(message);

    if (this.messageTimer !== null) {
      clearTimeout(this.messageTimer);
    }

    this.messageTimer = setTimeout(() => {
      this.message.set('');
      this.messageTimer = null;
    }, 3000);
  }
}
