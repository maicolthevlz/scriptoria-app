import {uiText} from '../../shared/i18n/ui-locale';
import { Injectable } from '@angular/core';
import { newLocalId } from '../../domains/offline/local-id';
import { supabase } from '../../core/services';
import { CreateEntityInput, CreateEntityTypeInput, EntityPage, EntityTypeDefinition, NarrativeEntity } from '../../domains/entities/entity.models';
import {
  EntityGetOptions,
  EntityListQuery,
  EntityPatchOptions,
  EntityRepository,
  EntityUpdate,
  isEntityDataPatch,
  normalizeEntityPagination,
  resolveEntityStatusFilter,
} from '../repositories/entity.repository';
import { requireMutationRow } from '../../core/supabase-mutation';
import { ProjectReadInvalidationService } from '../project-read-invalidation.service';

interface EntityRow {
  id: string; project_id: string; entity_type_id: string; type_key: string; name: string; aliases: string[] | null; slug: string | null;
  subtitle: string | null; summary: string | null; status: NarrativeEntity['status']; cover_media_id: string | null;
  sort_order: number; data: Record<string, unknown>; is_favorite: boolean; is_archived: boolean;
  created_at: string; updated_at: string;
}
interface TypeRow {
  id: string; project_id: string; type_key: string; display_name: string; singular_name: string; description: string | null;
  icon: string | null; color_token: string | null; is_system: boolean; is_enabled: boolean; position: number;
  schema_version: number; config: Record<string, unknown>;
}

const mapEntity = (row: EntityRow): NarrativeEntity => ({
  id: row.id, projectId: row.project_id, entityTypeId: row.entity_type_id, typeKey: row.type_key,
  name: row.name, aliases: Array.isArray(row.aliases) ? row.aliases : [], slug: row.slug, subtitle: row.subtitle, summary: row.summary, status: row.status,
  coverMediaId: row.cover_media_id, sortOrder: row.sort_order, data: row.data, isFavorite: row.is_favorite,
  isArchived: row.is_archived, createdAt: new Date(row.created_at), updatedAt: new Date(row.updated_at), serverRevision: row.updated_at,
});
const mapType = (row: TypeRow): EntityTypeDefinition => ({
  id: row.id, projectId: row.project_id, typeKey: row.type_key, displayName: row.display_name,
  singularName: row.singular_name, description: row.description, icon: row.icon, colorToken: row.color_token,
  isSystem: row.is_system, isEnabled: row.is_enabled, position: row.position, schemaVersion: row.schema_version,
  config: row.config,
});

const SYSTEM_TYPES: Record<string, Pick<TypeRow, 'display_name' | 'singular_name' | 'description' | 'icon' | 'color_token'>> = {
  SONG:{display_name:'Canciones',singular_name:'Canción',get description(){return uiText("Letras y composiciones del proyecto.");},icon:'Mic',color_token:'rose'},
  SCREENPLAY_SCENE:{display_name:'Escenas de guion',singular_name:'Escena',get description(){return uiText("Escenas audiovisuales del proyecto.");},icon:'Film',color_token:'indigo'},
  CHARACTER: { display_name: 'Personajes', singular_name: 'Personaje', get description(){return uiText("Personas y seres que habitan tu historia.");}, icon: 'people-outline', color_token: 'violet' },
  PLACE: { display_name: 'Lugares', singular_name: 'Lugar', get description(){return uiText("Espacios, regiones y mundos.");}, icon: 'location-outline', color_token: 'teal' },
  OBJECT: { display_name: 'Objetos', singular_name: 'Objeto', get description(){return uiText("Artefactos y objetos relevantes.");}, icon: 'cube-outline', color_token: 'amber' },
  POWER: { display_name: 'Poderes', singular_name: 'Poder', get description(){return uiText("Habilidades y sistemas de poder.");}, icon: 'flash-outline', color_token: 'rose' },
  ORGANIZATION: { display_name: 'Organizaciones', singular_name: 'Organización', get description(){return uiText("Grupos, facciones e instituciones.");}, icon: 'people-circle-outline', color_token: 'indigo' },
  CULTURE: { display_name: 'Culturas', singular_name: 'Cultura', get description(){return uiText("Costumbres, valores y formas de vida.");}, icon: 'color-palette-outline', color_token: 'orange' },
  SPECIES: { display_name: 'Especies', singular_name: 'Especie', get description(){return uiText("Pueblos, linajes y especies del mundo.");}, icon: 'leaf-outline', color_token: 'green' },
  RELIGION: { display_name: 'Religiones', singular_name: 'Religión', get description(){return uiText("Creencias, cultos y mitologías.");}, icon: 'sparkles-outline', color_token: 'gold' },
  CREATURE: { display_name: 'Criaturas', singular_name: 'Criatura', get description(){return uiText("Fauna, monstruos y seres singulares.");}, icon: 'paw-outline', color_token: 'cyan' },
};

@Injectable({ providedIn: 'root' })
export class SupabaseEntityRepository extends EntityRepository {
  constructor(private readonly invalidation: ProjectReadInvalidationService) {
    super();
  }

  override async list(query: EntityListQuery): Promise<EntityPage> {
    const { page, pageSize, from, to } = normalizeEntityPagination(query.page, query.pageSize);
    let request = supabase.from('entities').select('*').eq('project_id', query.projectId);
    if (query.typeKey) request = request.eq('type_key', query.typeKey);
    const statusFilter = resolveEntityStatusFilter(query);
    request = statusFilter === 'NON_TRASHED' ? request.neq('status', 'TRASHED') : request.eq('status', statusFilter);
    if (query.favoritesOnly) request = request.eq('is_favorite', true);
    if (query.search?.trim()) request = request.ilike('name', `%${query.search.trim().replaceAll('%', '\\%').replaceAll('_', '\\_')}%`);
    const { data, error } = await request
      .order('is_favorite', { ascending: false })
      .order('updated_at', { ascending: false })
      .order('id', { ascending: true })
      .range(from, to);
    if (error) throw error;
    const rows = data as EntityRow[];
    return { items: rows.slice(0, pageSize).map(mapEntity), page, pageSize, hasMore: rows.length > pageSize };
  }

  override async get(projectId: string, entityId: string, options: EntityGetOptions = {}): Promise<NarrativeEntity> {
    let request = supabase.from('entities').select('*').eq('project_id', projectId).eq('id', entityId);
    if (options.typeKey) request = request.eq('type_key', options.typeKey);
    if (options.status) request = request.eq('status', options.status);
    const { data, error } = await request.single();
    if (error) throw error;
    return mapEntity(data as EntityRow);
  }

  override async create(input: CreateEntityInput): Promise<NarrativeEntity> {
    const { data, error } = await supabase.from('entities').insert({
      id: input.id ?? newLocalId(),
      project_id: input.projectId, entity_type_id: input.entityTypeId, type_key: input.typeKey,
      name: input.name.trim(), subtitle: input.subtitle?.trim() || null, summary: input.summary?.trim() || null,
      cover_media_id: input.coverMediaId ?? null, data: input.data ?? {},
      aliases: input.aliases ?? [], is_favorite: input.isFavorite ?? false,
    }).select().single();
    if (error) throw error;
    const entity = mapEntity(data as EntityRow);
    this.invalidation.projectChanged(input.projectId);
    return entity;
  }

  override async update(projectId: string, entityId: string, changes: EntityUpdate, expectedUpdatedAt?: string): Promise<NarrativeEntity> {
    const row = {
      name: changes.name?.trim(),
      // La base rechaza alias de menos de dos caracteres o de mas de sesenta;
      // se limpian aqui para que un espacio de mas no devuelva un error de
      // restriccion al escritor.
      aliases: changes.aliases?.map(alias => alias.trim()).filter(alias => alias.length >= 2 && alias.length <= 60),
      subtitle: changes.subtitle?.trim(), summary: changes.summary?.trim(),
      data: changes.data, is_favorite: changes.isFavorite, cover_media_id: changes.coverMediaId,
    };
    const clean = Object.fromEntries(Object.entries(row).filter(([, value]) => value !== undefined));
    let request = supabase.from('entities').update(clean).eq('project_id', projectId).eq('id', entityId);
    if (expectedUpdatedAt) request = request.eq('updated_at', expectedUpdatedAt).neq('status', 'TRASHED');
    const { data, error } = await request.select().single();
    if (expectedUpdatedAt && error?.code === 'PGRST116') throw { code: 'PT409', message: 'La ficha cambió durante la sincronización. Conserva ambas versiones.' };
    if (error) throw error;
    const entity = mapEntity(data as EntityRow);
    this.invalidation.projectChanged(projectId);
    return entity;
  }

  override async patchData(projectId: string, entityId: string, patch: Record<string, unknown>, options: EntityPatchOptions = {}): Promise<NarrativeEntity> {
    if (!isEntityDataPatch(patch)) throw new TypeError('Entity data patch must be an object.');
    const { data, error } = await supabase.rpc('patch_entity_data', {
      target_project_id: projectId,
      target_entity_id: entityId,
      data_patch: patch,
      expected_type_key: options.typeKey ?? null,
    });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) throw new Error('Entity data patch returned no entity.');
    const entity = mapEntity(row as EntityRow);
    this.invalidation.projectChanged(projectId);
    return entity;
  }

  override async moveToTrash(projectId: string, entityId: string, expectedUpdatedAt?: string): Promise<void> {
    let request = supabase.from('entities').update({ status: 'TRASHED' }).eq('project_id', projectId).eq('id', entityId);
    if (expectedUpdatedAt) request = request.eq('updated_at', expectedUpdatedAt);
    const result = await request.select('id').maybeSingle();
    if (expectedUpdatedAt && !result.error && !result.data) throw { code: 'PT409', message: 'La ficha cambió antes del borrado. Copia local conservada.' };
    requireMutationRow(result, 'La entidad no se movió a la papelera.');
    this.invalidation.projectChanged(projectId);
  }
  override async restore(projectId: string, entityId: string): Promise<void> {
    const result = await supabase.from('entities').update({ status: 'ACTIVE' })
      .eq('project_id', projectId).eq('id', entityId).select('id').maybeSingle();
    requireMutationRow(result, 'La entidad no se restauró.');
    this.invalidation.projectChanged(projectId);
  }
  override async listTypes(projectId: string): Promise<EntityTypeDefinition[]> {
    const { data, error } = await supabase.from('entity_type_definitions').select('*').eq('project_id', projectId).eq('is_enabled', true).order('position');
    if (error) throw error;
    return (data as TypeRow[]).map(mapType);
  }
  override async createType(input: CreateEntityTypeInput): Promise<EntityTypeDefinition> {
    const { data, error } = await supabase.from('entity_type_definitions').insert({
      project_id: input.projectId,
      type_key: input.typeKey.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_').slice(0, 50),
      display_name: input.displayName.trim(), singular_name: input.singularName.trim(),
      description: input.description?.trim() || null, icon: input.icon ?? 'create-outline', color_token: input.colorToken ?? 'violet',
      is_system: false, config: input.config ?? {},
    }).select().single();
    if (error) throw error;
    const entityType = mapType(data as TypeRow);
    this.invalidation.projectChanged(input.projectId);
    return entityType;
  }
  override async ensureSystemType(projectId: string, typeKey: string): Promise<EntityTypeDefinition> {
    const definition = SYSTEM_TYPES[typeKey];
    if (!definition) throw new Error(`Unsupported system type: ${typeKey}`);
    const { data, error } = await supabase.from('entity_type_definitions').upsert({
      project_id: projectId, type_key: typeKey, ...definition, is_system: true,
    }, { onConflict: 'project_id,type_key' }).select().single();
    if (error) throw error;
    const entityType = mapType(data as TypeRow);
    this.invalidation.projectChanged(projectId);
    return entityType;
  }
}
