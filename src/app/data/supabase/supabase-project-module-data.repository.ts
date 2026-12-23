import { Injectable } from '@angular/core';

import { supabase } from '../../core/services';
import { resolveMediaStorageTarget } from '../../domains/media/media-provider';
import { MediaStoragePort } from '../../domains/media/media-storage.port';
import { ProjectModuleDataRepository, ProjectModuleMediaAsset } from '../repositories/project-module-data.repository';

@Injectable({ providedIn: 'root' })
export class SupabaseProjectModuleDataRepository extends ProjectModuleDataRepository {
  constructor(private readonly mediaStorage: MediaStoragePort) {
    super();
  }

  override async appendModule(projectId: string, moduleData: Record<string, unknown>): Promise<string> {
    const { data, error } = await supabase.rpc('append_project_module', {
      target_project_id: projectId,
      module_data: moduleData,
    });
    if (error) throw error;
    const id = String((data as { id?: string } | null)?.id ?? '');
    if (!id) throw new Error('La creación del módulo no devolvió un identificador.');
    return id;
  }

  override async createCustomModule(projectId: string, moduleData: Record<string, unknown>, fieldsData: readonly Record<string, unknown>[]): Promise<string> {
    const { data, error } = await supabase.rpc('create_custom_module', {
      target_project_id: projectId,
      module_data: moduleData,
      fields_data: fieldsData,
    });
    if (error) throw error;
    const id = String((data as { id?: string } | null)?.id ?? '');
    if (!id) throw new Error('La creación del módulo personalizado no devolvió un identificador.');
    return id;
  }

  override async getEntityTypeSingularName(projectId: string, entityTypeId: string): Promise<string | null> {
    const { data, error } = await supabase.from('entity_type_definitions').select('singular_name')
      .eq('project_id', projectId).eq('id', entityTypeId).maybeSingle();
    if (error) throw error;
    return typeof data?.['singular_name'] === 'string' ? data['singular_name'] : null;
  }

  override async applyProjectTemplate(projectId: string, templateId: string, modulesData: readonly object[]): Promise<void> {
    const { error } = await supabase.rpc('apply_project_template', {
      target_project_id: projectId,
      target_template_id: templateId,
      modules_data: modulesData,
    });
    if (error) throw error;
  }

  override async deleteCustomModule(projectId: string, moduleId: string): Promise<void> {
    const { error } = await supabase.rpc('delete_custom_module', {
      target_project_id: projectId,
      target_module_id: moduleId,
      confirmation_text: 'ELIMINAR MÓDULO',
    });
    if (error) throw error;
  }

  override async updateTemplateConfig(projectId: string, templateConfig: Record<string, unknown>): Promise<void> {
    const current = await supabase.from('projects').select('config').eq('id', projectId).single();
    if (current.error) throw current.error;
    const previous = current.data?.['config'] && typeof current.data['config'] === 'object' && !Array.isArray(current.data['config'])
      ? current.data['config'] as Record<string, unknown> : {};
    const { error } = await supabase.from('projects').update({ config: { ...previous, ...templateConfig } }).eq('id', projectId);
    if (error) throw error;
  }

  override async bindEntityType(projectId: string, moduleId: string, entityTypeId: string, config: Record<string, unknown>): Promise<boolean> {
    const { data, error } = await supabase.from('project_modules')
      .update({ entity_type_id: entityTypeId, config })
      .eq('project_id', projectId).eq('id', moduleId).is('entity_type_id', null)
      .select('id').maybeSingle();
    if (error) throw error;
    return data !== null;
  }

  override async listMediaForEntityType(projectId: string, entityTypeId: string): Promise<ProjectModuleMediaAsset[]> {
    const entities = await supabase.from('entities').select('id').eq('project_id', projectId).eq('entity_type_id', entityTypeId);
    if (entities.error) throw entities.error;
    const entityIds = (entities.data ?? []).map(item => String(item['id']));
    const assets: ProjectModuleMediaAsset[] = [];
    for (let from = 0; from < entityIds.length; from += 100) {
      const result = await supabase.from('media_assets')
        .select('id,storage_provider,storage_path,object_key')
        .eq('project_id', projectId)
        .in('entity_id', entityIds.slice(from, from + 100));
      if (result.error) throw result.error;
      assets.push(...(result.data ?? []).map(item =>
        resolveMediaStorageTarget(String(item['id']), item)));
    }
    return assets;
  }

  override async cleanupModuleMedia(projectId: string, assets: readonly ProjectModuleMediaAsset[]): Promise<readonly unknown[]> {
    void projectId;
    return this.mediaStorage.removeMany(assets);
  }
}
