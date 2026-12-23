import { Injectable, Optional } from '@angular/core';
import { supabase, SessionService } from '../../core/services';
import { OfflineLibraryStore } from '../../domains/offline/offline-library.store';
import { mayUseLocalAfter } from '../../core/data-access-failure';
import {
  CreateFieldDefinitionInput,
  FieldDefinitionRow,
  mapFieldDefinitionRow,
  toFieldDefinitionRow,
  UpdateFieldDefinitionInput,
} from '../../domains/entities/field-definition.models';
import { FieldDefinition } from '../../domains/entities/entity.models';
import { resolveMediaStorageTarget } from '../../domains/media/media-provider';
import { MediaStoragePort, MediaStorageTarget } from '../../domains/media/media-storage.port';
import {
  FieldDefinitionListQuery,
  FieldDefinitionRepository,
} from '../repositories/field-definition.repository';

@Injectable({ providedIn: 'root' })
export class SupabaseFieldDefinitionRepository extends FieldDefinitionRepository {
  constructor(private readonly mediaStorage: MediaStoragePort,@Optional() private readonly library?:OfflineLibraryStore,@Optional() private readonly session?:SessionService) {
    super();
  }

  override async list(query: FieldDefinitionListQuery): Promise<FieldDefinition[]> {
    const local=()=>import('./offline-field-definitions').then(module=>module.cachedFieldDefinitions(query,this.library!,this.session!));
    if(this.library&&this.session&&((typeof navigator!=='undefined'&&navigator.onLine===false)||this.session.localAuthState?.()==='SESSION_EXPIRED_OFFLINE'))return local();
    try{return await this.listRemote(query);}catch(error){if(this.library&&this.session&&mayUseLocalAfter(error))return local();throw error;}
  }

  /** Download completeness must never be inferred from a stale fallback. */
  async listRemote(query:FieldDefinitionListQuery,pagination?:{offset:number;limit:number}):Promise<FieldDefinition[]>{
    let request = supabase
      .from('field_definitions')
      .select('*')
      .eq('entity_type_id', query.entityTypeId);
    if (query.sectionKey) request = request.eq('section_key', query.sectionKey);
    if (!query.includeHidden) request = request.eq('is_visible', true);

    request=request.order('position').order('created_at').order('id');
    if(pagination)request=request.range(pagination.offset,pagination.offset+pagination.limit-1);
    const { data, error } = await request;
    if (error) throw error;
    return (data as FieldDefinitionRow[]).map(mapFieldDefinitionRow);
  }

  override async create(input: CreateFieldDefinitionInput): Promise<FieldDefinition> {
    const { data, error } = await supabase
      .from('field_definitions')
      .insert({
        entity_type_id: input.entityTypeId,
        section_key: input.sectionKey,
        field_key: input.fieldKey,
        label: input.label.trim(),
        description: this.optionalText(input.description),
        field_type: input.fieldType,
        placeholder: this.optionalText(input.placeholder),
        is_required: input.isRequired ?? false,
        is_system: input.isSystem ?? false,
        is_visible: input.isVisible ?? true,
        position: input.position ?? 0,
        options: input.options ?? [],
        validation: input.validation ?? {},
      })
      .select('*')
      .single();
    if (error) throw error;
    return mapFieldDefinitionRow(data as FieldDefinitionRow);
  }

  override async update(
    entityTypeId: string,
    fieldDefinitionId: string,
    changes: UpdateFieldDefinitionInput,
  ): Promise<FieldDefinition> {
    const mutation: Record<string, unknown> = {};
    if (changes.label !== undefined) mutation['label'] = changes.label.trim();
    if (changes.description !== undefined) mutation['description'] = this.optionalText(changes.description);
    if (changes.fieldType !== undefined) mutation['field_type'] = changes.fieldType;
    if (changes.placeholder !== undefined) mutation['placeholder'] = this.optionalText(changes.placeholder);
    if (changes.isRequired !== undefined) mutation['is_required'] = changes.isRequired;
    if (changes.isVisible !== undefined) mutation['is_visible'] = changes.isVisible;
    if (changes.position !== undefined) mutation['position'] = changes.position;
    if (changes.options !== undefined) mutation['options'] = changes.options;
    if (changes.validation !== undefined) mutation['validation'] = changes.validation;

    if (!Object.keys(mutation).length) {
      const { data, error } = await supabase
        .from('field_definitions')
        .select('*')
        .eq('entity_type_id', entityTypeId)
        .eq('id', fieldDefinitionId)
        .single();
      if (error) throw error;
      return mapFieldDefinitionRow(data as FieldDefinitionRow);
    }

    const { data, error } = await supabase
      .from('field_definitions')
      .update(mutation)
      .eq('entity_type_id', entityTypeId)
      .eq('id', fieldDefinitionId)
      .select('*')
      .single();
    if (error) throw error;
    return mapFieldDefinitionRow(data as FieldDefinitionRow);
  }

  override async reorder(
    entityTypeId: string,
    orderedDefinitions: readonly FieldDefinition[],
  ): Promise<FieldDefinition[]> {
    if (!orderedDefinitions.length) return [];
    if (orderedDefinitions.some(definition => definition.entityTypeId !== entityTypeId)) {
      throw new Error('No se pueden reordenar campos de otro tipo de entidad.');
    }

    const rows = orderedDefinitions.map((definition, position) =>
      toFieldDefinitionRow(definition, position));
    const { data, error } = await supabase
      .from('field_definitions')
      .upsert(rows, { onConflict: 'id' })
      .select('*');
    if (error) throw error;
    return (data as FieldDefinitionRow[])
      .map(mapFieldDefinitionRow)
      .sort((left, right) => left.position - right.position);
  }

  override async remove(entityTypeId: string, fieldDefinitionId: string): Promise<void> {
    const { data, error: readError } = await supabase
      .from('field_definitions')
      .select('is_system,field_key,field_type')
      .eq('entity_type_id', entityTypeId)
      .eq('id', fieldDefinitionId)
      .single();
    if (readError) throw readError;
    if (data?.['is_system']) throw new Error('Los campos esenciales del sistema no se pueden eliminar. Puedes ocultarlos.');
    const mediaTargets: MediaStorageTarget[] = [];
    if (data?.['field_type'] === 'IMAGE') {
      const entities = await supabase.from('entities').select('data').eq('entity_type_id', entityTypeId);
      if (entities.error) throw entities.error;
      const mediaIds = Array.from(new Set((entities.data ?? [])
        .map(entity => entity['data'] && typeof entity['data'] === 'object' && !Array.isArray(entity['data'])
          ? (entity['data'] as Record<string, unknown>)[String(data['field_key'])] : null)
        .filter((value): value is string => typeof value === 'string' && Boolean(value))));
      for (let from = 0; from < mediaIds.length; from += 100) {
        const media = await supabase.from('media_assets')
          .select('id,storage_provider,storage_path,object_key')
          .in('id', mediaIds.slice(from, from + 100));
        if (media.error) throw media.error;
        mediaTargets.push(...(media.data ?? []).map(item =>
          resolveMediaStorageTarget(String(item['id']), item)));
      }
    }
    const { error } = await supabase.rpc('delete_custom_field', {
      target_field_id: fieldDefinitionId,
      confirmation_text: 'ELIMINAR CAMPO',
    });
    if (error) throw error;
    const failed = await this.mediaStorage.removeMany(mediaTargets);
    if (failed.length > 0) {
      console.warn(`El campo fue eliminado, pero quedaron ${failed.length} imágenes pendientes de limpieza.`);
    }
  }

  private optionalText(value: string | null | undefined): string | null {
    return value?.trim() || null;
  }
}
