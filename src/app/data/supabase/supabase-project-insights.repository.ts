import { Injectable } from '@angular/core';
import { ClientReadCacheService } from '../../core/client-read-cache.service';
import { supabase } from '../../core/services';
import {
  ProjectActivity,
  ProjectActivityAction,
  ProjectActivitySource,
  ProjectDashboardItem,
  ProjectDashboardLink,
  ProjectModuleInsight,
} from '../../domains/projects/project-insights.models';
import { TimelineRepository } from '../repositories/timeline.repository';
import {
  ProjectActivityQuery,
  ProjectInsightsRepository,
  normalizeActivityPagination,
  paginateActivity,
} from '../repositories/project-insights.repository';

type ModuleSourceKind = 'ENTITY' | 'DOCUMENT' | 'IDEA' | 'TIMELINE' | 'PLOT' | 'MEDIA' | 'RELATION' | 'EMPTY';

export interface ResolvedModuleSource {
  kind: ModuleSourceKind;
  sourceTypes: readonly string[];
  entityTypeId: string | null;
}

interface ModuleRow {
  id: string;
  project_id: string;
  module_key: string;
  template_key?: string | null;
  display_name: string;
  icon: string;
  color?: string | null;
  position: number;
  is_hidden?: boolean;
  is_favorite?: boolean;
  entity_type_id?: string | null;
}

interface EntityRow {
  id: string;
  project_id: string;
  entity_type_id: string;
  type_key: string;
  name: string;
  subtitle: string | null;
  summary: string | null;
  created_at: string;
  updated_at: string;
}

interface DocumentRow {
  id: string;
  project_id: string;
  document_type: string;
  title: string;
  summary: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}

interface IdeaRow {
  id: string;
  project_id: string;
  idea_type: string;
  title: string | null;
  content: string;
  created_at: string;
  updated_at: string;
}

interface TimelineRow {
  id: string;
  project_id: string;
  title: string;
  description: string | null;
  created_at: string;
  updated_at: string;
}

interface PlotRow {
  id: string;
  project_id: string;
  thread_type: string;
  title: string;
  description: string | null;
  created_at: string;
  updated_at: string;
}

interface MediaRow {
  id: string;
  project_id: string;
  title: string | null;
  category: string;
  created_at: string;
  updated_at: string;
}

interface RelationRow {
  id: string;
  project_id: string;
  relation_type: string;
  source_label: string;
  target_label: string | null;
  created_at: string;
  updated_at: string;
}

interface RawModuleStats {
  itemCount: number;
  favoriteCount: number;
  draftCount: number;
  lastItem: ProjectDashboardItem | null;
}

/** Forma que devuelve el RPC `project_module_stats`. */
interface RpcLastItem {
  id: string;
  source: ProjectActivitySource;
  sourceType: string;
  title: string;
  subtitle: string | null;
  updatedAt: string;
}

interface RpcModuleStatsRow {
  moduleId: string;
  itemCount: number;
  favoriteCount: number;
  draftCount: number;
  lastItem: RpcLastItem | null;
}

const ENTITY_MODULE_TYPES: Readonly<Record<string, readonly string[]>> = {
  CHARACTERS: ['CHARACTER'],
  LOCATIONS: ['PLACE', 'LOCATION'],
  OBJECTS: ['OBJECT'],
  POWERS: ['POWER'],
  ABILITIES: ['POWER', 'ABILITY'],
  ORGANIZATIONS: ['ORGANIZATION'],
  CULTURES: ['CULTURE'],
  SPECIES: ['SPECIES'],
  RELIGIONS: ['RELIGION'],
  CREATURES: ['CREATURE'],
};

const DOCUMENT_MODULE_TYPES: Readonly<Record<string, readonly string[]>> = {
  CHAPTERS: ['CHAPTER'],
  SCENES: ['SCENE'],
  PAGES: ['PAGE'],
  PANELS: ['PANEL'],
  ACTS: ['ACT'],
  SEQUENCES: ['SEQUENCE'],
  NOTES: ['NOTE'],
  MANGA: ['ARC', 'VOLUME', 'CHAPTER', 'PAGE', 'PANEL'],
};

export function resolveModuleSource(row: Pick<ModuleRow, 'module_key' | 'template_key' | 'entity_type_id'>): ResolvedModuleSource {
  if (row.entity_type_id) return { kind: 'ENTITY', sourceTypes: [], entityTypeId: row.entity_type_id };
  const key = (row.template_key || row.module_key).toUpperCase();
  if (ENTITY_MODULE_TYPES[key]) return { kind: 'ENTITY', sourceTypes: ENTITY_MODULE_TYPES[key], entityTypeId: null };
  if (DOCUMENT_MODULE_TYPES[key]) return { kind: 'DOCUMENT', sourceTypes: DOCUMENT_MODULE_TYPES[key], entityTypeId: null };
  if (key === 'IDEAS') return { kind: 'IDEA', sourceTypes: [], entityTypeId: null };
  if (key === 'TIMELINE' || key === 'CHRONOLOGY') return { kind: 'TIMELINE', sourceTypes: [], entityTypeId: null };
  if (key === 'PLOT' || key === 'ARCS' || key === 'TRAMA') return { kind: 'PLOT', sourceTypes: [], entityTypeId: null };
  if (key === 'GALLERY' || key === 'REFERENCES') return { kind: 'MEDIA', sourceTypes: [], entityTypeId: null };
  if (key === 'RELATIONSHIPS' || key === 'CONNECTIONS') return { kind: 'RELATION', sourceTypes: [], entityTypeId: null };
  return { kind: 'EMPTY', sourceTypes: [], entityTypeId: null };
}

/** Creation rows receive identical timestamps; a small tolerance covers database clock precision. */
export function inferActivityAction(createdAt: string, updatedAt: string, creationAction: ProjectActivityAction = 'CREATED'): ProjectActivityAction {
  return Math.abs(new Date(updatedAt).getTime() - new Date(createdAt).getTime()) <= 2_000 ? creationAction : 'UPDATED';
}

@Injectable({ providedIn: 'root' })
export class SupabaseProjectInsightsRepository extends ProjectInsightsRepository {
  constructor(
    private readonly timelineRepository: TimelineRepository,
    private readonly cache: ClientReadCacheService,
  ) { super(); }

  override getDashboard(projectId: string) {
    return this.cache.getOrLoad(`project:${projectId}:dashboard`, () => this.getDashboardNetwork(projectId), {
      scope: 'project',
      ttlMs: 15_000,
    });
  }

  private async getDashboardNetwork(projectId: string) {
    const [modules, activity] = await Promise.all([
      this.getModuleInsights(projectId),
      this.listActivity({ projectId, page: 0, pageSize: 20 }),
    ]);
    const resume = await this.getResume(projectId, modules);
    return {
      modules,
      resume,
      activity,
      isProjectEmpty: modules.every(module => module.itemCount === 0) && activity.items.length === 0,
    };
  }

  override getModuleInsights(projectId: string): Promise<ProjectModuleInsight[]> {
    return this.cache.getOrLoad(`project:${projectId}:module-insights`, () => this.getModuleInsightsNetwork(projectId), {
      scope: 'project',
      ttlMs: 15_000,
    });
  }

  private async getModuleInsightsNetwork(projectId: string): Promise<ProjectModuleInsight[]> {
    const { data, error } = await supabase
      .from('project_modules')
      .select('*')
      .eq('project_id', projectId)
      .order('position', { ascending: true });
    if (error) throw error;
    const rows = (data ?? []) as ModuleRow[];
    const sources = rows.map(resolveModuleSource);
    const hasTimeline = sources.some(source => source.kind === 'TIMELINE');
    const [stats, timelineIssues] = await Promise.all([
      this.batchModuleStats(projectId, rows, sources),
      hasTimeline ? this.timelineRepository.detectIssues(projectId) : Promise.resolve([]),
    ]);
    return rows.map((row, index) => {
      const insight = stats[index];
      const alertCount = sources[index].kind === 'TIMELINE' ? timelineIssues.length : 0;
      return {
        moduleId: row.id,
        moduleKey: row.module_key,
        name: row.display_name,
        icon: row.icon,
        color: row.color ?? null,
        position: row.position,
        isHidden: row.is_hidden ?? false,
        isFavorite: row.is_favorite ?? false,
        itemCount: insight.itemCount,
        favoriteCount: insight.favoriteCount,
        draftCount: insight.draftCount,
        alertCount,
        isEmpty: insight.itemCount === 0,
        lastItem: insight.lastItem,
      };
    });
  }

  override getResume(projectId: string, modules?: readonly ProjectModuleInsight[]) {
    // A caller-owned module list can differ while a module mutation is in
    // flight, so only cache the standalone canonical resume query.
    if (modules) return this.getResumeNetwork(projectId, modules);
    return this.cache.getOrLoad(`project:${projectId}:resume`, () => this.getResumeNetwork(projectId), {
      scope: 'project',
      ttlMs: 15_000,
    });
  }

  private async getResumeNetwork(projectId: string, modules?: readonly ProjectModuleInsight[]) {
    const [lastChapter, lastScene, lastCharacter, resolvedModules] = await Promise.all([
      this.latestDocument(projectId, ['CHAPTER']),
      this.latestDocument(projectId, ['SCENE']),
      this.latestEntity(projectId, ['CHARACTER'], null),
      modules ? Promise.resolve(modules) : this.getModuleInsights(projectId),
    ]);
    const lastModule = [...resolvedModules]
      .filter(module => module.lastItem)
      .sort((left, right) => (right.lastItem?.updatedAt.getTime() ?? 0) - (left.lastItem?.updatedAt.getTime() ?? 0))[0] ?? null;
    const continueWith = [lastChapter, lastScene, lastCharacter, lastModule?.lastItem ?? null]
      .filter((item): item is ProjectDashboardItem => item !== null)
      .sort((left, right) => right.updatedAt.getTime() - left.updatedAt.getTime())[0] ?? null;
    return { lastChapter, lastScene, lastCharacter, lastModule, continueWith };
  }

  override listActivity(query: ProjectActivityQuery) {
    const pagination = normalizeActivityPagination(query.page, query.pageSize);
    return this.cache.getOrLoad(
      `project:${query.projectId}:activity:${pagination.page}:${pagination.pageSize}`,
      () => this.listActivityNetwork(query),
      { scope: 'project', ttlMs: 10_000 },
    );
  }

  private async listActivityNetwork(query: ProjectActivityQuery) {
    const pagination = normalizeActivityPagination(query.page, query.pageSize);
    const rangeEnd = pagination.scanEnd;
    const [entities, documents, media, relations, ideas, timeline, plot, modules] = await Promise.all([
      supabase.from('entities').select('id,project_id,entity_type_id,type_key,name,subtitle,summary,created_at,updated_at')
        .eq('project_id', query.projectId).neq('status', 'TRASHED').order('updated_at', { ascending: false }).range(0, rangeEnd),
      supabase.from('documents').select('id,project_id,document_type,title,summary,status,created_at,updated_at')
        .eq('project_id', query.projectId).neq('status', 'TRASHED').order('updated_at', { ascending: false }).range(0, rangeEnd),
      supabase.from('media_assets').select('id,project_id,title,category,created_at,updated_at')
        .eq('project_id', query.projectId).order('updated_at', { ascending: false }).range(0, rangeEnd),
      supabase.from('entity_relations').select('id,project_id,relation_type,source_label,target_label,created_at,updated_at')
        .eq('project_id', query.projectId).order('updated_at', { ascending: false }).range(0, rangeEnd),
      supabase.from('quick_ideas').select('id,project_id,idea_type,title,content,created_at,updated_at')
        .eq('project_id', query.projectId).neq('status', 'TRASHED').order('updated_at', { ascending: false }).range(0, rangeEnd),
      supabase.from('timeline_events').select('id,project_id,title,description,created_at,updated_at')
        .eq('project_id', query.projectId).order('updated_at', { ascending: false }).range(0, rangeEnd),
      supabase.from('story_threads').select('id,project_id,thread_type,title,description,created_at,updated_at')
        .eq('project_id', query.projectId).neq('status', 'ARCHIVED').order('updated_at', { ascending: false }).range(0, rangeEnd),
      supabase.from('project_modules').select('id,entity_type_id').eq('project_id', query.projectId).not('entity_type_id', 'is', null),
    ]);
    const failure = [entities, documents, media, relations, ideas, timeline, plot, modules].find(result => result.error);
    if (failure?.error) throw failure.error;
    const moduleByEntityType = new Map((modules.data ?? []).map(module => [String(module['entity_type_id']), String(module['id'])]));
    return paginateActivity([
      ((entities.data ?? []) as EntityRow[]).map(row => this.entityActivity(row, moduleByEntityType.get(row.entity_type_id))),
      ((documents.data ?? []) as DocumentRow[]).map(row => this.documentActivity(row)),
      ((media.data ?? []) as MediaRow[]).map(row => this.mediaActivity(row)),
      ((relations.data ?? []) as RelationRow[]).map(row => this.relationActivity(row)),
      ((ideas.data ?? []) as IdeaRow[]).map(row => this.ideaActivity(row)),
      ((timeline.data ?? []) as TimelineRow[]).map(row => this.timelineActivity(row)),
      ((plot.data ?? []) as PlotRow[]).map(row => this.plotActivity(row)),
    ], pagination);
  }

  /**
   * Estadísticas de TODOS los módulos en un solo viaje.
   *
   * Antes se llamaba a `moduleStats` una vez por módulo, y cada llamada hacía
   * de 2 a 4 consultas: un proyecto con 30 módulos costaba más de cien viajes,
   * y el coste crecía con la configuración del usuario. Ahora es uno, sea cual
   * sea el número de módulos.
   *
   * El mapeo módulo→tabla NO se ha movido a SQL: `resolveModuleSource` sigue
   * siendo la única fuente de esa lógica y aquí solo se envían sus resultados.
   *
   * Si el RPC no está disponible —base sin migrar, despliegue a medias— se
   * recurre al camino anterior. Es más lento, pero es correcto, y prefiero un
   * hub lento a un hub vacío.
   */
  private async batchModuleStats(
    projectId: string,
    rows: readonly ModuleRow[],
    sources: readonly ResolvedModuleSource[],
  ): Promise<RawModuleStats[]> {
    if (rows.length === 0) return [];

    const legacy = () => Promise.all(
      rows.map((row, index) => this.moduleStats(projectId, sources[index], row.id)),
    );

    try {
      const { data, error } = await supabase.rpc('project_module_stats', {
        target_project_id: projectId,
        module_specs: rows.map((row, index) => ({
          moduleId: row.id,
          kind: sources[index].kind,
          sourceTypes: sources[index].sourceTypes,
          entityTypeId: sources[index].entityTypeId,
        })),
      });
      if (error || !Array.isArray(data)) return legacy();

      const byModule = new Map(
        (data as RpcModuleStatsRow[]).map(row => [row.moduleId, row] as const),
      );

      return rows.map(row => {
        const stat = byModule.get(row.id);
        if (!stat) return { itemCount: 0, favoriteCount: 0, draftCount: 0, lastItem: null };
        return {
          itemCount: Number(stat.itemCount ?? 0),
          favoriteCount: Number(stat.favoriteCount ?? 0),
          draftCount: Number(stat.draftCount ?? 0),
          lastItem: this.lastItemFromRpc(projectId, row.id, stat.lastItem),
        };
      });
    } catch {
      return legacy();
    }
  }

  /** Reconstruye el enlace del último elemento; el RPC no conoce las rutas. */
  private lastItemFromRpc(
    projectId: string,
    moduleId: string,
    raw: RpcLastItem | null | undefined,
  ): ProjectDashboardItem | null {
    if (!raw?.id) return null;

    // Las entidades resuelven su ruta según el tipo, así que quedan aparte;
    // el resto es una correspondencia fija fuente → sección.
    const sections: Readonly<Record<string, readonly string[]>> = {
      DOCUMENT: ['documents', raw.id],
      TIMELINE: ['timeline', raw.id],
      PLOT: ['plot', raw.id],
      IDEA: ['ideas'],
      MEDIA: ['media'],
      RELATION: ['connections'],
    };

    const link: ProjectDashboardLink = raw.source === 'ENTITY'
      ? this.entityLink(projectId, raw.id, raw.sourceType, moduleId)
      : { route: ['/projects', projectId, ...(sections[raw.source] ?? ['connections'])] };

    return this.item(
      raw.id,
      raw.source,
      raw.sourceType ?? '',
      raw.title ?? '',
      raw.subtitle ?? null,
      raw.updatedAt,
      link,
    );
  }

  private async moduleStats(projectId: string, source: ResolvedModuleSource, moduleId: string): Promise<RawModuleStats> {
    if (source.kind === 'ENTITY') return this.entityStats(projectId, source.sourceTypes, source.entityTypeId, moduleId);
    if (source.kind === 'DOCUMENT') return this.documentStats(projectId, source.sourceTypes);
    if (source.kind === 'IDEA') return this.ideaStats(projectId);
    if (source.kind === 'TIMELINE') return this.timelineStats(projectId);
    if (source.kind === 'PLOT') return this.plotStats(projectId);
    if (source.kind === 'MEDIA') return this.mediaStats(projectId);
    if (source.kind === 'RELATION') return this.relationStats(projectId);
    return { itemCount: 0, favoriteCount: 0, draftCount: 0, lastItem: null };
  }

  private async entityStats(projectId: string, types: readonly string[], entityTypeId: string | null, moduleId: string): Promise<RawModuleStats> {
    let total = supabase.from('entities').select('id', { count: 'exact', head: true }).eq('project_id', projectId).neq('status', 'TRASHED');
    let favorite = supabase.from('entities').select('id', { count: 'exact', head: true }).eq('project_id', projectId).neq('status', 'TRASHED').eq('is_favorite', true);
    let draft = supabase.from('entities').select('id', { count: 'exact', head: true }).eq('project_id', projectId).eq('status', 'DRAFT');
    let latest = supabase.from('entities').select('id,project_id,entity_type_id,type_key,name,subtitle,summary,created_at,updated_at').eq('project_id', projectId).neq('status', 'TRASHED');
    if (entityTypeId) {
      total = total.eq('entity_type_id', entityTypeId); favorite = favorite.eq('entity_type_id', entityTypeId);
      draft = draft.eq('entity_type_id', entityTypeId); latest = latest.eq('entity_type_id', entityTypeId);
    } else {
      total = total.in('type_key', types); favorite = favorite.in('type_key', types);
      draft = draft.in('type_key', types); latest = latest.in('type_key', types);
    }
    const [totalResult, favoriteResult, draftResult, latestResult] = await Promise.all([
      total, favorite, draft, latest.order('updated_at', { ascending: false }).limit(1).maybeSingle(),
    ]);
    const failure = [totalResult, favoriteResult, draftResult, latestResult].find(result => result.error);
    if (failure?.error) throw failure.error;
    return {
      itemCount: totalResult.count ?? 0,
      favoriteCount: favoriteResult.count ?? 0,
      draftCount: draftResult.count ?? 0,
      lastItem: latestResult.data ? this.entityItem(latestResult.data as EntityRow, moduleId) : null,
    };
  }

  private async documentStats(projectId: string, types: readonly string[]): Promise<RawModuleStats> {
    const [total, draft, latest] = await Promise.all([
      supabase.from('documents').select('id', { count: 'exact', head: true }).eq('project_id', projectId).in('document_type', types).neq('status', 'TRASHED'),
      supabase.from('documents').select('id', { count: 'exact', head: true }).eq('project_id', projectId).in('document_type', types).eq('status', 'DRAFT'),
      supabase.from('documents').select('id,project_id,document_type,title,summary,status,created_at,updated_at').eq('project_id', projectId)
        .in('document_type', types).neq('status', 'TRASHED').order('updated_at', { ascending: false }).limit(1).maybeSingle(),
    ]);
    const failure = [total, draft, latest].find(result => result.error); if (failure?.error) throw failure.error;
    return { itemCount: total.count ?? 0, favoriteCount: 0, draftCount: draft.count ?? 0, lastItem: latest.data ? this.documentItem(latest.data as DocumentRow) : null };
  }

  private async ideaStats(projectId: string): Promise<RawModuleStats> {
    const [total, draft, latest] = await Promise.all([
      supabase.from('quick_ideas').select('id', { count: 'exact', head: true }).eq('project_id', projectId).neq('status', 'TRASHED'),
      supabase.from('quick_ideas').select('id', { count: 'exact', head: true }).eq('project_id', projectId).eq('status', 'UNCLASSIFIED'),
      supabase.from('quick_ideas').select('id,project_id,idea_type,title,content,created_at,updated_at').eq('project_id', projectId)
        .neq('status', 'TRASHED').order('updated_at', { ascending: false }).limit(1).maybeSingle(),
    ]);
    const failure = [total, draft, latest].find(result => result.error); if (failure?.error) throw failure.error;
    return { itemCount: total.count ?? 0, favoriteCount: 0, draftCount: draft.count ?? 0, lastItem: latest.data ? this.ideaItem(latest.data as IdeaRow) : null };
  }

  private async timelineStats(projectId: string): Promise<RawModuleStats> {
    const [total, latest] = await Promise.all([
      supabase.from('timeline_events').select('id', { count: 'exact', head: true }).eq('project_id', projectId),
      supabase.from('timeline_events').select('id,project_id,title,description,created_at,updated_at').eq('project_id', projectId)
        .order('updated_at', { ascending: false }).limit(1).maybeSingle(),
    ]);
    const failure = [total, latest].find(result => result.error); if (failure?.error) throw failure.error;
    return { itemCount: total.count ?? 0, favoriteCount: 0, draftCount: 0, lastItem: latest.data ? this.timelineItem(latest.data as TimelineRow) : null };
  }

  private async plotStats(projectId: string): Promise<RawModuleStats> {
    const [total, draft, latest] = await Promise.all([
      supabase.from('story_threads').select('id', { count: 'exact', head: true }).eq('project_id', projectId).neq('status', 'ARCHIVED'),
      supabase.from('story_threads').select('id', { count: 'exact', head: true }).eq('project_id', projectId).eq('status', 'PLANNED'),
      supabase.from('story_threads').select('id,project_id,thread_type,title,description,created_at,updated_at').eq('project_id', projectId)
        .neq('status', 'ARCHIVED').order('updated_at', { ascending: false }).limit(1).maybeSingle(),
    ]);
    const failure = [total, draft, latest].find(result => result.error); if (failure?.error) throw failure.error;
    return { itemCount: total.count ?? 0, favoriteCount: 0, draftCount: draft.count ?? 0, lastItem: latest.data ? this.plotItem(latest.data as PlotRow) : null };
  }

  private async mediaStats(projectId: string): Promise<RawModuleStats> {
    const [total, latest] = await Promise.all([
      supabase.from('media_assets').select('id', { count: 'exact', head: true }).eq('project_id', projectId),
      supabase.from('media_assets').select('id,project_id,title,category,created_at,updated_at').eq('project_id', projectId)
        .order('updated_at', { ascending: false }).limit(1).maybeSingle(),
    ]);
    const failure = [total, latest].find(result => result.error); if (failure?.error) throw failure.error;
    return { itemCount: total.count ?? 0, favoriteCount: 0, draftCount: 0, lastItem: latest.data ? this.mediaItem(latest.data as MediaRow) : null };
  }

  private async relationStats(projectId: string): Promise<RawModuleStats> {
    const [total, latest] = await Promise.all([
      supabase.from('entity_relations').select('id', { count: 'exact', head: true }).eq('project_id', projectId),
      supabase.from('entity_relations').select('id,project_id,relation_type,source_label,target_label,created_at,updated_at').eq('project_id', projectId)
        .order('updated_at', { ascending: false }).limit(1).maybeSingle(),
    ]);
    const failure = [total, latest].find(result => result.error); if (failure?.error) throw failure.error;
    return { itemCount: total.count ?? 0, favoriteCount: 0, draftCount: 0, lastItem: latest.data ? this.relationItem(latest.data as RelationRow) : null };
  }

  private async latestDocument(projectId: string, types: readonly string[]): Promise<ProjectDashboardItem | null> {
    const { data, error } = await supabase.from('documents').select('id,project_id,document_type,title,summary,status,created_at,updated_at')
      .eq('project_id', projectId).in('document_type', types).neq('status', 'TRASHED')
      .order('updated_at', { ascending: false }).limit(1).maybeSingle();
    if (error) throw error;
    return data ? this.documentItem(data as DocumentRow) : null;
  }

  private async latestEntity(projectId: string, types: readonly string[], entityTypeId: string | null): Promise<ProjectDashboardItem | null> {
    let request = supabase.from('entities').select('id,project_id,entity_type_id,type_key,name,subtitle,summary,created_at,updated_at')
      .eq('project_id', projectId).neq('status', 'TRASHED');
    request = entityTypeId ? request.eq('entity_type_id', entityTypeId) : request.in('type_key', types);
    const { data, error } = await request.order('updated_at', { ascending: false }).limit(1).maybeSingle();
    if (error) throw error;
    return data ? this.entityItem(data as EntityRow) : null;
  }

  private entityItem(row: EntityRow, moduleId?: string): ProjectDashboardItem {
    return this.item(row.id, 'ENTITY', row.type_key, row.name, row.subtitle ?? row.summary, row.updated_at, this.entityLink(row.project_id, row.id, row.type_key, moduleId));
  }
  private documentItem(row: DocumentRow): ProjectDashboardItem {
    return this.item(row.id, 'DOCUMENT', row.document_type, row.title, row.summary, row.updated_at, { route: ['/projects', row.project_id, 'documents', row.id] });
  }
  private ideaItem(row: IdeaRow): ProjectDashboardItem {
    return this.item(row.id, 'IDEA', row.idea_type, row.title?.trim() || row.content.slice(0, 80), row.content, row.updated_at, { route: ['/projects', row.project_id, 'ideas'] });
  }
  private timelineItem(row: TimelineRow): ProjectDashboardItem {
    return this.item(row.id, 'TIMELINE', 'EVENT', row.title, row.description, row.updated_at, { route: ['/projects', row.project_id, 'timeline', row.id] });
  }
  private plotItem(row: PlotRow): ProjectDashboardItem {
    return this.item(row.id, 'PLOT', row.thread_type, row.title, row.description, row.updated_at, { route: ['/projects', row.project_id, 'plot', row.id] });
  }
  private mediaItem(row: MediaRow): ProjectDashboardItem {
    return this.item(row.id, 'MEDIA', row.category, row.title?.trim() || 'Imagen sin título', null, row.updated_at, { route: ['/projects', row.project_id, 'media'] });
  }
  private relationItem(row: RelationRow): ProjectDashboardItem {
    return this.item(row.id, 'RELATION', row.relation_type, `${row.source_label} · ${row.target_label ?? 'Relación'}`, null, row.updated_at, { route: ['/projects', row.project_id, 'connections'] });
  }
  private item(id: string, source: ProjectActivitySource, sourceType: string, title: string, subtitle: string | null, updatedAt: string, link: ProjectDashboardLink): ProjectDashboardItem {
    return { id, source, sourceType, title, subtitle, updatedAt: new Date(updatedAt), link };
  }

  private entityActivity(row: EntityRow, moduleId?: string): ProjectActivity {
    const action = inferActivityAction(row.created_at, row.updated_at);
    const noun = this.entityNoun(row.type_key);
    return this.activity(row, action, 'ENTITY', row.type_key, row.name, `${noun} ${action === 'CREATED' ? 'creado' : 'editado'}`, this.entityModuleKey(row.type_key), this.entityLink(row.project_id, row.id, row.type_key, moduleId));
  }
  private documentActivity(row: DocumentRow): ProjectActivity {
    const action = inferActivityAction(row.created_at, row.updated_at);
    const noun = this.documentNoun(row.document_type);
    return this.activity(row, action, 'DOCUMENT', row.document_type, row.title, `${noun} ${action === 'CREATED' ? 'creado' : 'editado'}`, this.documentModuleKey(row.document_type), { route: ['/projects', row.project_id, 'documents', row.id] });
  }
  private mediaActivity(row: MediaRow): ProjectActivity {
    const action = inferActivityAction(row.created_at, row.updated_at, 'ADDED');
    return this.activity(row, action, 'MEDIA', row.category, row.title?.trim() || 'Imagen sin título', action === 'ADDED' ? 'Imagen agregada' : 'Imagen actualizada', 'GALLERY', { route: ['/projects', row.project_id, 'media'] });
  }
  private relationActivity(row: RelationRow): ProjectActivity {
    const action = inferActivityAction(row.created_at, row.updated_at);
    return this.activity(row, action, 'RELATION', row.relation_type, `${row.source_label} · ${row.target_label ?? 'Relación'}`, action === 'CREATED' ? 'Relación creada' : 'Relación actualizada', 'RELATIONSHIPS', { route: ['/projects', row.project_id, 'connections'] });
  }
  private ideaActivity(row: IdeaRow): ProjectActivity {
    const action = inferActivityAction(row.created_at, row.updated_at);
    return this.activity(row, action, 'IDEA', row.idea_type, row.title?.trim() || row.content.slice(0, 80), action === 'CREATED' ? 'Idea capturada' : 'Idea actualizada', 'IDEAS', { route: ['/projects', row.project_id, 'ideas'] });
  }
  private timelineActivity(row: TimelineRow): ProjectActivity {
    const action = inferActivityAction(row.created_at, row.updated_at);
    return this.activity(row, action, 'TIMELINE', 'EVENT', row.title, action === 'CREATED' ? 'Evento creado' : 'Evento actualizado', 'TIMELINE', { route: ['/projects', row.project_id, 'timeline', row.id] });
  }
  private plotActivity(row: PlotRow): ProjectActivity {
    const action = inferActivityAction(row.created_at, row.updated_at);
    return this.activity(row, action, 'PLOT', row.thread_type, row.title, action === 'CREATED' ? 'Trama creada' : 'Trama actualizada', 'PLOT', { route: ['/projects', row.project_id, 'plot', row.id] });
  }
  private activity(row: { id: string; project_id: string; updated_at: string }, action: ProjectActivityAction, source: ProjectActivitySource, sourceType: string, title: string, description: string, moduleKey: string, link: ProjectDashboardLink): ProjectActivity {
    return { id: `${source}:${row.id}`, projectId: row.project_id, action, source, sourceType, title, description, occurredAt: new Date(row.updated_at), moduleKey, link };
  }

  private entityLink(projectId: string, entityId: string, typeKey: string, moduleId?: string): ProjectDashboardLink {
    if (typeKey === 'CHARACTER') return { route: ['/projects', projectId, 'characters', entityId] };
    if (Object.values(ENTITY_MODULE_TYPES).some(types => types.includes(typeKey))) {
      return { route: ['/projects', projectId, 'worldbuilding', entityId] };
    }
    return moduleId
      ? { route: ['/projects', projectId, 'modules', moduleId, 'entities', entityId] }
      : { route: ['/projects', projectId, 'worldbuilding', entityId] };
  }
  private entityModuleKey(typeKey: string): string {
    const entry = Object.entries(ENTITY_MODULE_TYPES).find(([, types]) => types.includes(typeKey));
    return entry?.[0] ?? typeKey;
  }
  private documentModuleKey(type: string): string {
    return ({ CHAPTER: 'CHAPTERS', SCENE: 'SCENES', PAGE: 'PAGES', PANEL: 'PANELS', ACT: 'ACTS', SEQUENCE: 'SEQUENCES', NOTE: 'NOTES' } as Readonly<Record<string, string>>)[type] ?? 'MANGA';
  }
  private entityNoun(type: string): string {
    return ({ CHARACTER: 'Personaje', PLACE: 'Lugar', LOCATION: 'Lugar', ORGANIZATION: 'Organización', CULTURE: 'Cultura', SPECIES: 'Especie', RELIGION: 'Religión', CREATURE: 'Criatura', OBJECT: 'Objeto', POWER: 'Poder', ABILITY: 'Habilidad' } as Readonly<Record<string, string>>)[type] ?? 'Elemento';
  }
  private documentNoun(type: string): string {
    return ({ CHAPTER: 'Capítulo', SCENE: 'Escena', PAGE: 'Página', PANEL: 'Panel', ACT: 'Acto', SEQUENCE: 'Secuencia', NOTE: 'Nota', ARC: 'Arco', VOLUME: 'Volumen' } as Readonly<Record<string, string>>)[type] ?? 'Documento';
  }
}
