import { Injectable, effect, signal, inject } from '@angular/core';
import { SessionService } from '../../core/services';
import { AccountDataRepository } from '../../data/repositories/account-data.repository';
import { OfflineSyncResult, OfflineSyncService } from '../offline/offline-sync.service';
import { OfflineStoreService } from '../offline/offline-store.service';
import { OfflineRecord } from '../offline/offline.models';
import { OfflineLibraryStore } from '../offline/offline-library.store';
import { RewardPersonalizationService } from '../gamification/reward-personalization.service';
import { PushNotificationsService } from '../notifications/push-notifications.service';
import { BillingIdentityService } from '../monetization/billing-identity.service';
import { GlobalSettingsService } from './global-settings.service';
import { OfflineProjectSummary } from './global-settings.models';

export const ACCOUNT_DELETION_PHRASE = 'ELIMINAR MI CUENTA';

export interface GlobalSyncResult extends OfflineSyncResult {
  projects: number;
}

@Injectable({ providedIn: 'root' })
export class AccountMaintenanceService {
  readonly ready = signal(false);
  private synchronization?: Promise<GlobalSyncResult>;
  private deletion?:Promise<{localCleanupComplete:boolean}>;
  private readonly library=inject(OfflineLibraryStore);

  constructor(
    private readonly settings: GlobalSettingsService,
    private readonly offlineStore: OfflineStoreService,
    private readonly offlineSync: OfflineSyncService,
    private readonly sessions: SessionService,
    private readonly rewards: RewardPersonalizationService,
    private readonly accountData: AccountDataRepository,
    private readonly pushNotifications: PushNotificationsService,
    private readonly billingIdentity: BillingIdentityService,
  ) {
    effect(() => {
      if (!this.ready() || !this.settings.settings().automaticSync || !this.offlineSync.online()) return;
      queueMicrotask(() => { void this.synchronizeOfflineProjects(); });
    });
  }

  async initialize(): Promise<void> {
    await Promise.all([this.settings.initialize(), this.offlineSync.initialize()]);
    this.ready.set(true);
    this.rewards.initialize().catch(error => { console.error('[AccountMaintenance] Reward initialization deferred failed:', error); });
  }

  isOnline(): boolean { return this.offlineSync.online(); }

  async offlineProjects(): Promise<OfflineProjectSummary[]> {
    const records = await this.offlineStore.listAll();
    const grouped = groupOfflineRecords(records);
    const projectIds = [...grouped.keys()];
    const titles = await this.accountData.getProjectTitles(projectIds);
    return [...grouped.entries()].map(([projectId, items]) => ({
      projectId,
      title: titles.get(projectId) ?? `Proyecto ${projectId.slice(0, 8)}`,
      records: items.length,
      local: items.filter(item => item.syncState === 'LOCAL').length,
      pending: items.filter(item => item.syncState === 'PENDING').length,
      synced: items.filter(item => item.syncState === 'SYNCED').length,
      conflicts: items.filter(item => item.syncState === 'CONFLICT').length,
      lastEditedAt: items.reduce((latest, item) => item.updatedAt > latest ? item.updatedAt : latest, ''),
    })).sort((a, b) => b.lastEditedAt.localeCompare(a.lastEditedAt));
  }

  async synchronizeOfflineProjects(): Promise<GlobalSyncResult> {
    if (this.synchronization) return this.synchronization;
    this.synchronization = this.runSynchronization();
    try { return await this.synchronization; } finally { this.synchronization = undefined; }
  }

  async removeOfflineProject(projectId: string): Promise<void> {
    await this.offlineStore.clearProject(projectId);
  }

  async clearApplicationCache(): Promise<number> {
    let cleared = 0;
    if (typeof caches !== 'undefined') {
      for (const cacheName of await caches.keys()) {
        if (await caches.delete(cacheName)) cleared++;
      }
    }
    if (typeof localStorage !== 'undefined') {
      const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index))
        .filter((key): key is string => Boolean(key?.startsWith('scriptoria.cache.')));
      for (const key of keys) { localStorage.removeItem(key); cleared++; }
    }
    return cleared;
  }

  async exportAccountData(): Promise<'DATABASE_CATALOG'|'LEGACY_PARTIAL'> {
    const userId = this.sessions.user()?.id;
    if (!userId) throw new Error('Debes iniciar sesión para exportar tu cuenta.');
    const assertAccount = () => {
      if (this.sessions.user()?.id !== userId) throw new Error('La cuenta cambió durante la exportación.');
    };
    await this.settings.flush();
    assertAccount();
    const [accountData, offlineDrafts,media] = await Promise.all([
      this.accountData.loadExportData(userId),
      this.offlineStore.listAll(),
      this.offlineStore.listAllMediaUploads(),
    ]);
    assertAccount();
    if(media.reduce((size,item)=>size+item.file.size,0)>50*1024*1024)throw new Error('Los archivos offline superan 50 MiB. Exporta o sincroniza sus proyectos por separado antes de eliminar la cuenta. No se truncó la copia.');
    const offlineMedia=[];
    for(const item of media){const {file,...metadata}=item;offlineMedia.push({...metadata,encoding:'data-url',data:await blobDataUrl(file)});assertAccount();}
    const localData:Record<string,string>={};
    if(typeof localStorage!=='undefined')for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(key?.startsWith('scriptoria.')&&key.split(/[.:/]/).includes(userId))localData[key]=localStorage.getItem(key)??'';}
    const bundle = {
      format: 'scriptoria-account',
      version: 2,
      exportedAt: new Date().toISOString(),
      profile: accountData.profile,
      identity:{id:userId,email:this.sessions.user()?.email??null},
      coverage:accountData.coverage??'LEGACY_PARTIAL',
      limitations:accountData.limitations??['Catálogo anterior parcial.'],
      preferences: this.settings.settings(),
      projects: accountData.projects,
      content: accountData.content,
      offlineDrafts,
      offlineMedia,
      localData,
      note: 'Incluye los bytes de archivos offline pendientes; los archivos remotos conservan metadatos y rutas, pero sus binarios no están incluidos.',
    };
    this.download(new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json;charset=utf-8' }), `scriptoria-cuenta-${new Date().toISOString().slice(0, 10)}.json`);
    return bundle.coverage;
  }

  /** Server atomically revokes sessions, captures cleanup locators and deletes
   * identity/data. Never delete bytes before its ACK. */
  async deleteAccount(confirmation: string): Promise<{localCleanupComplete:boolean}> {
    if (confirmation !== ACCOUNT_DELETION_PHRASE) throw new Error(`Escribe exactamente ${ACCOUNT_DELETION_PHRASE}.`);
    if(this.deletion)return this.deletion;
    const wasReady=this.ready();this.ready.set(false);
    this.deletion=this.performDeletion(confirmation);
    try{return await this.deletion;}catch(error){this.ready.set(wasReady);throw error;}finally{this.deletion=undefined;}
  }

  private async performDeletion(confirmation:string):Promise<{localCleanupComplete:boolean}>{
    const ownerId = this.sessions.user()?.id;
    if (!ownerId) throw new Error('Debes iniciar sesión para eliminar tu cuenta.');
    const assertAccount = () => {
      if (this.sessions.user()?.id !== ownerId) throw new Error('La cuenta cambió durante el borrado.');
    };
    await this.settings.flush();
    if(this.synchronization)await this.synchronization;
    assertAccount();
    await this.accountData.deleteOwnAccount(confirmation);
    // The ACK is final even if disposable local cleanup later fails. A switched
    // account must never be logged out or have its drafts cleared by this request.
    if(this.sessions.user()?.id!==ownerId)return {localCleanupComplete:false};
    await this.unlinkExternalIdentities();
    const cleanup=await Promise.allSettled([this.offlineStore.clearAll(),this.library.clearUser(ownerId)]);
    let complete=cleanup.every(r=>r.status==='fulfilled');
    try{removeScriptoriaLocalData(ownerId);}catch{complete=false;}
    if(this.sessions.user()?.id===ownerId){
      try{await this.accountData.signOutLocal();}catch{complete=false;}
      this.sessions.session.set(null);
    }
    return {localCleanupComplete:complete};
  }

  private async unlinkExternalIdentities(): Promise<void> {
    const results = await Promise.allSettled([
      this.pushNotifications.unlink(),
      this.billingIdentity.unbind(),
    ]);
    for (const result of results) {
      if (result.status === 'rejected') {
        console.warn('[account] no se pudo confirmar la desvinculación local de un proveedor externo.');
      }
    }
  }

  private async runSynchronization(): Promise<GlobalSyncResult> {
    if(this.deletion)return {projects:0,synced:0,conflicts:0,deferred:0};
    const grouped = groupOfflineRecords(await this.offlineStore.listAll());
    const result: GlobalSyncResult = { projects: 0, synced: 0, conflicts: 0, deferred: 0 };
    for (const projectId of grouped.keys()) {
      await this.offlineStore.enqueueAllLocal(projectId);
      const projectResult = await this.offlineSync.syncProject(projectId);
      result.projects++;
      result.synced += projectResult.synced;
      result.conflicts += projectResult.conflicts;
      result.deferred += projectResult.deferred;
    }
    return result;
  }

  private download(blob: Blob, fileName: string): void {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function groupOfflineRecords(records: readonly OfflineRecord[]): Map<string, OfflineRecord[]> {
  const grouped = new Map<string, OfflineRecord[]>();
  for (const record of records) {
    const values = grouped.get(record.projectId) ?? [];
    values.push(record);
    grouped.set(record.projectId, values);
  }
  return grouped;
}

export function removeScriptoriaLocalData(ownerId: string): void {
  for(const storage of [typeof localStorage==='undefined'?null:localStorage,typeof sessionStorage==='undefined'?null:sessionStorage]){
  if(!storage)continue;
  const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index))
    // Keep other accounts' drafts. Legacy keys without ownership cannot be
    // safely attributed to the account being deleted.
    .filter((key): key is string => Boolean(key?.startsWith('scriptoria.')
      && key.split(/[.:/]/).includes(ownerId)));
  for (const key of keys) storage.removeItem(key);
  }
}

function blobDataUrl(blob:Blob):Promise<string>{
  return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(new Error('No se pudo exportar un archivo offline. No se eliminó.'));reader.onload=()=>resolve(String(reader.result));reader.readAsDataURL(blob);});
}
