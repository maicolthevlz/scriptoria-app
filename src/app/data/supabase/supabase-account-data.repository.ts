import { Injectable } from '@angular/core';
import {uiText} from '../../shared/i18n/ui-locale';

import { SessionService, supabase } from '../../core/services';
import { MediaStoragePort } from '../../domains/media/media-storage.port';
import { PremiumFileStoragePort } from '../../domains/files/premium-file-storage.port';
import { ProfileImageStorageAdapter } from '../storage/profile-image-storage.adapter';
import { resolveStorageLocator } from '../../domains/media/media-provider';
import {
  ACCOUNT_EXPORT_TABLES,
  LEGACY_ACCOUNT_EXPORT_TABLES,
  AccountDataRepository,
  AccountExportData,
  OwnedStorageObject,
} from '../repositories/account-data.repository';

@Injectable({ providedIn: 'root' })
export class SupabaseAccountDataRepository extends AccountDataRepository {
  constructor(
    private readonly externalStorage: MediaStoragePort,
    private readonly premiumStorage: PremiumFileStoragePort,
    private readonly profileStorage: ProfileImageStorageAdapter,
    private readonly sessions: SessionService,
  ) {
    super();
  }

  override async getProjectTitles(projectIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    if (!projectIds.length) return new Map();
    const { data, error } = await supabase.from('projects').select('id,title').in('id', projectIds);
    if (error) throw error;
    return new Map((data ?? []).map(project => [String(project['id']), String(project['title'])]));
  }

  override async loadExportData(userId: string): Promise<AccountExportData> {
    this.assertAccount(userId);
    try {
      const profile=await this.readExportSection('profiles',userId);
      const projects=await this.readExportSection('projects',userId);
      const content:Record<string,readonly unknown[]>={};
      // Bounded fan-out; no burst of sixty simultaneous account-sized reads.
      for(let i=0;i<ACCOUNT_EXPORT_TABLES.length;i+=4){
        const entries=await Promise.all(ACCOUNT_EXPORT_TABLES.slice(i,i+4).map(async table=>[table,await this.readExportSection(table,userId)] as const));
        Object.assign(content,Object.fromEntries(entries));
      }
      this.assertAccount(userId);
      return {profile:profile[0] as Record<string,unknown>??null,projects:projects as Record<string,unknown>[],content,coverage:'DATABASE_CATALOG',limitations:['Proyectos propios; no incluye los proyectos de otros propietarios.','Lecturas paginadas: no es un snapshot transaccional único.','No incluye binarios remotos, credenciales, tokens de acceso ni datos exclusivos de proveedores externos.']};
    }catch(error){
      if((error as {code?:string}).code!=='PGRST202')throw error;
    }
    // Backward compatibility only. Never label the old catalogue as complete.
    const [profile, projects, contentEntries] = await Promise.all([
      this.readSingle('profiles', 'id', userId),
      this.readAll('projects'),
      Promise.all(LEGACY_ACCOUNT_EXPORT_TABLES.map(async table => [table, await this.readAll(table)] as const)),
    ]);
    this.assertAccount(userId);
    const owned=(projects as Record<string,unknown>[]).filter(p=>p['user_id']===userId),ids=new Set(owned.map(p=>p['id']));
    return { profile, projects:owned, content:Object.fromEntries(contentEntries.map(([table,rows])=>[table,(rows as Record<string,unknown>[]).filter(row=>!row['project_id']||ids.has(row['project_id']))])),coverage:'LEGACY_PARTIAL',limitations:['Backend anterior: catálogo parcial. No es una exportación completa.','No incluye binarios remotos ni datos exclusivos de proveedores.']};
  }

  private async readExportSection(section:string,userId:string):Promise<unknown[]>{
    const rows:unknown[]=[];
    for(let offset=0;;offset+=200){
      this.assertAccount(userId);
      const {data,error}=await supabase.rpc('read_my_account_export_page',{section_key:section,page_offset:offset,page_limit:200});
      if(error)throw error;
      this.assertAccount(userId);
      if(!data||data.section!==section||!Array.isArray(data.rows)||typeof data.hasMore!=='boolean'||data.rows.length>200||(data.hasMore&&data.rows.length!==200))throw new Error('La exportación recibió una página incompleta o inválida.');
      rows.push(...data.rows);
      if(!data.hasMore)return rows;
    }
  }

  override async listOwnedStorageObjects(): Promise<OwnedStorageObject[]> {
    const ownerId = this.sessions.user()?.id;
    if (!ownerId) throw new Error('Debes iniciar sesión para eliminar tu cuenta.');
    const [media, files, profile] = await Promise.all([
      this.readAll('media_assets') as Promise<Record<string, unknown>[]>,
      this.readAll('project_files') as Promise<Record<string, unknown>[]>,
      this.readSingle('profiles', 'id', ownerId),
    ]);
    this.assertAccount(ownerId);

    // Reuse the read locator contract. Missing metadata must stop deletion:
    // cascading the row would otherwise erase the only way to locate its bytes.
    const objects: OwnedStorageObject[] = media.map(row => {
      const locator = resolveStorageLocator(row as never);
      // R2 deletion is authorized by the logical media row, never by
      // trusting an object key supplied by the client.
      const value = locator.provider === 'R2'
        ? String(row['id'] ?? '')
        : locator.storagePath;
      if (!value) throw new Error('No se pudo localizar un archivo privado para borrarlo.');
      return { kind: 'MEDIA', ownerId, provider: locator.provider, locator: value };
    });
    for (const file of files) {
      if (['PENDING', 'AVAILABLE', 'DELETE_PENDING'].includes(String(file['status']))) {
        if (!file['id']) throw new Error('No se pudo localizar un archivo Premium.');
        objects.push({ kind: 'PREMIUM_FILE', ownerId, provider: 'R2', locator: String(file['id']) });
      }
    }
    if (profile?.['avatar_object_key']) {
      objects.push({ kind: 'PROFILE_IMAGE', ownerId, provider: 'R2', locator: ownerId });
    }
    return objects;
  }

  override async deleteOwnAccount(confirmation: string): Promise<void> {
    const ownerId=this.sessions.user()?.id;
    if(!ownerId)throw new Error(uiText('Debes iniciar sesión para eliminar tu cuenta.'));
    const billing=await supabase.from('mercadopago_subscriptions').select('id')
      .eq('environment','live').neq('status','CANCELED').maybeSingle();
    this.assertAccount(ownerId);
    // Compatibility with servers predating MP; all other errors fail closed.
    if(billing.error&&!['42P01','PGRST205'].includes(billing.error.code))throw billing.error;
    if(billing.data){
      const canceled=await supabase.functions.invoke('mercadopago-subscription',{body:{action:'cancel',expectedUserId:ownerId}});
      this.assertAccount(ownerId);
      if(canceled.error||canceled.data?.mode!=='live'||!['CANCELED','CANCELED_PAID'].includes(canceled.data?.subscription?.status))
        throw new Error(uiText('No pudimos confirmar la cancelación de la renovación. Conservamos tu cuenta y tus datos; vuelve a intentarlo.'));
    }
    this.assertAccount(ownerId);
    const { error } = await supabase.rpc('delete_my_account_v2', { confirmation_text: confirmation });
    if(error?.code==='PGRST202')throw new Error('El servidor necesita actualizar el borrado seguro de cuentas. No se borraron archivos ni datos locales.');
    if (error) throw error;
  }

  override async removeStoredObjects(objects: readonly OwnedStorageObject[]): Promise<void> {
    const ownerId = this.sessions.user()?.id;
    if (!ownerId) throw new Error('Debes iniciar sesión para eliminar tu cuenta.');
    for (const item of objects) {
      this.assertAccount(ownerId);
      if (item.ownerId && item.ownerId !== ownerId) throw new Error('La cuenta cambió durante el borrado.');
      if (item.kind === 'PREMIUM_FILE') {
        await this.premiumStorage.remove(item.locator);
      } else if (item.kind === 'PROFILE_IMAGE') {
        if (!await this.profileStorage.remove()) throw new Error('No fue posible eliminar el avatar privado.');
      } else {
        const failed = await this.externalStorage.removeMany([{
          id: item.locator,
          provider: item.provider,
          storagePath: item.provider === 'SUPABASE' ? item.locator : null,
          objectKey: null,
        }]);
        if (failed.length) throw new Error('No fue posible eliminar un archivo privado.');
      }
      this.assertAccount(ownerId);
    }
  }

  private assertAccount(ownerId: string): void {
    if (this.sessions.user()?.id !== ownerId) throw new Error('La cuenta cambió durante el borrado.');
  }

  override async signOutLocal(): Promise<void> {
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) throw error;
  }

  private async readSingle(table: string, column: string, value: string): Promise<Record<string, unknown> | null> {
    const { data, error } = await supabase.from(table).select('*').eq(column, value).maybeSingle();
    if (error) throw error;
    return data as Record<string, unknown> | null;
  }

  private async readAll(table: string): Promise<unknown[]> {
    const rows: unknown[] = [];
    const pageSize = 1000;
    for (let from = 0; ; from += pageSize) {
      const { data, error } = await supabase.from(table).select('*').range(from, from + pageSize - 1);
      if (error) throw error;
      const page = data ?? [];
      rows.push(...page);
      if (page.length < pageSize) return rows;
    }
  }
}
