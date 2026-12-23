import { Injectable } from '@angular/core';

import { supabase } from '../../core/services';
import { QuickIdeaSyncRepository, SyncedQuickIdea } from '../repositories/quick-idea-sync.repository';
import { requireMutationRow } from '../../core/supabase-mutation';

@Injectable({ providedIn: 'root' })
export class SupabaseQuickIdeaSyncRepository extends QuickIdeaSyncRepository {
  override async get(projectId: string, ideaId: string): Promise<SyncedQuickIdea> {
    const {data,error} = await supabase.from('quick_ideas').select('id,title,content,updated_at').eq('project_id',projectId).eq('id',ideaId).single();
    if (error) throw error;
    return {id: String(data.id),title: String(data.title),content: String(data.content),updatedAt: String(data.updated_at)};
  }
  override async getUpdatedAt(projectId: string, ideaId: string): Promise<string> {
    const result = await supabase.from('quick_ideas').select('updated_at')
      .eq('project_id', projectId).eq('id', ideaId).single();
    if (result.error) throw result.error;
    return String(result.data['updated_at']);
  }

  override async update(projectId: string, ideaId: string, title: string, content: string, expectedUpdatedAt?: string): Promise<SyncedQuickIdea> {
    let request = supabase.from('quick_ideas').update({ title, content }).eq('project_id', projectId).eq('id', ideaId);
    if (expectedUpdatedAt) request = request.eq('updated_at',expectedUpdatedAt);
    const result = await request.select('id,updated_at').single();
    if (expectedUpdatedAt && result.error?.code === 'PGRST116') throw {code:'PT409',message:'La idea cambió durante la sincronización.'};
    if (result.error) throw result.error;
    return { id: String(result.data.id), updatedAt: String(result.data.updated_at) };
  }

  override async create(projectId: string, title: string, content: string, id?: string): Promise<SyncedQuickIdea> {
    const result = await supabase.from('quick_ideas').insert({
      id: id ?? crypto.randomUUID(), project_id: projectId, title, content, idea_type: 'GENERAL', status: 'UNCLASSIFIED',
    }).select('id,updated_at').single();
    if (result.error) throw result.error;
    return { id: String(result.data.id), updatedAt: String(result.data.updated_at) };
  }

  override async attachMedia(projectId: string, ideaId: string, mediaAssetId: string): Promise<void> {
    const result = await supabase.from('quick_ideas').update({ media_asset_id: mediaAssetId })
      .eq('project_id', projectId).eq('id', ideaId).select('id').maybeSingle();
    requireMutationRow(result, 'La imagen no se vinculó con la idea.');
  }
}
