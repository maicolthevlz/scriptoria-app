import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {signal} from '@angular/core';
import { ACCOUNT_DELETION_PHRASE, AccountMaintenanceService, removeScriptoriaLocalData } from './account-maintenance.service';

describe('account maintenance production orchestration', () => {
  let owner: string;
  let service: AccountMaintenanceService;
  let calls: string[];
  const action = (name: string, value?: unknown) => vi.fn(async () => { calls.push(name); return value; });
  let account: Record<string, ReturnType<typeof action>>;
  let offline: Record<string, ReturnType<typeof action>>;

  beforeEach(() => {
    owner = 'user-a'; calls = [];
    account = { listOwnedStorageObjects: action('list', []), removeStoredObjects: action('files'),
      deleteOwnAccount: action('delete'), signOutLocal: action('signout'), loadExportData: action('export', {}) };
    offline = { clearAll: action('clear'), listAll: action('drafts', []),listAllMediaUploads:action('media',[]) };
    const settings = { flush: action('flush'), settings: vi.fn(() => ({})) };
    // Exercise the real methods without starting constructor background sync.
    service = Object.assign(Object.create(AccountMaintenanceService.prototype), {
      sessions: { user: () => owner ? { id: owner } : null, session: { set: vi.fn() } },
      accountData: account, offlineStore: offline, settings,
      ready:signal(true),library:{clearUser:action('clear-library')},
      pushNotifications: { unlink: action('push-unlink') }, billingIdentity: { unbind: action('billing-unbind') },
      download: vi.fn(),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('never destroys storage or local drafts if the atomic account RPC fails', async () => {
    account['deleteOwnAccount'].mockRejectedValue(new Error('RPC unavailable'));
    await expect(service.deleteAccount(ACCOUNT_DELETION_PHRASE)).rejects.toThrow('RPC unavailable');
    expect(account['removeStoredObjects']).not.toHaveBeenCalled();
    expect(offline['clearAll']).not.toHaveBeenCalled();
  });

  it('commits the atomic DB operation before any local cleanup or provider unlink', async () => {
    await service.deleteAccount(ACCOUNT_DELETION_PHRASE);
    expect(calls).toEqual(['flush','delete','push-unlink','billing-unbind','clear','clear-library','signout']);
  });
  it('does not destroy bytes before ACK even when legacy storage would fail', async () => {
    account['removeStoredObjects'].mockRejectedValue(new Error('storage unavailable'));
    await expect(service.deleteAccount(ACCOUNT_DELETION_PHRASE)).resolves.toEqual({localCleanupComplete:true});
    expect(account['removeStoredObjects']).not.toHaveBeenCalled();
  });
  it('stops before deletion if account changes while flushing', async () => {
    (service as unknown as {settings:{flush:ReturnType<typeof action>}}).settings.flush.mockImplementationOnce(async () => { owner = 'user-b'; });
    await expect(service.deleteAccount(ACCOUNT_DELETION_PHRASE)).rejects.toThrow('cuenta');
    expect(account['deleteOwnAccount']).not.toHaveBeenCalled();
    expect(offline['clearAll']).not.toHaveBeenCalled();
  });
  it('reports local cleanup failure after ACK without claiming the server failed',async()=>{
    offline['clearAll'].mockRejectedValue(Error('disk unavailable'));
    await expect(service.deleteAccount(ACCOUNT_DELETION_PHRASE)).resolves.toEqual({localCleanupComplete:false});
    expect(account['signOutLocal']).toHaveBeenCalled();
  });
  it('coalesces concurrent deletion requests',async()=>{
    await Promise.all([service.deleteAccount(ACCOUNT_DELETION_PHRASE),service.deleteAccount(ACCOUNT_DELETION_PHRASE)]);
    expect(account['deleteOwnAccount']).toHaveBeenCalledTimes(1);
  });
  it('does not touch another session after the server ACK',async()=>{
    account['deleteOwnAccount'].mockImplementationOnce(async()=>{owner='user-b';});
    await expect(service.deleteAccount(ACCOUNT_DELETION_PHRASE)).resolves.toEqual({localCleanupComplete:false});
    expect(offline['clearAll']).not.toHaveBeenCalled();expect(account['signOutLocal']).not.toHaveBeenCalled();
  });
  it('exports exact offline text and makes partial coverage explicit',async()=>{
    const text='P09 🌌 e\u0301\r\n終  ';
    offline['listAll'].mockResolvedValue([{userId:'user-a',payload:{content:text}}]);
    account['loadExportData'].mockResolvedValue({profile:{},projects:[],content:{},coverage:'LEGACY_PARTIAL',limitations:['legacy']});
    await expect(service.exportAccountData()).resolves.toBe('LEGACY_PARTIAL');
    const download=(service as unknown as {download:ReturnType<typeof vi.fn>}).download;
    const bundle=JSON.parse(await (download.mock.calls[0][0] as Blob).text());
    expect(bundle.offlineDrafts[0].payload.content).toBe(text);expect(bundle.version).toBe(2);expect(bundle.coverage).toBe('LEGACY_PARTIAL');
  });
  it('rejects mixed-account export after an in-flight account change', async () => {
    account['loadExportData'].mockImplementationOnce(async () => { owner = 'user-b'; return {}; });
    await expect(service.exportAccountData()).rejects.toThrow('exportación');
  });
  it('refuses oversized offline media without truncating or deleting the only copy',async()=>{
    offline['listAllMediaUploads'].mockResolvedValue([{file:{size:51*1024*1024}}]);
    await expect(service.exportAccountData()).rejects.toThrow('50 MiB');
    expect(offline['clearAll']).not.toHaveBeenCalled();expect(account['deleteOwnAccount']).not.toHaveBeenCalled();
    expect((service as unknown as {download:ReturnType<typeof vi.fn>}).download).not.toHaveBeenCalled();
  });
  it('preserves other accounts and unowned legacy local data', () => {
    const entries = new Map([
      ['scriptoria.continuity-notes.v1:user-a', 'a'], ['scriptoria.session-intent.v1:user-b', 'b'],
      ['scriptoria.continuity-notes.v1', 'legacy'], ['unrelated:user-a', 'unrelated'],
      ['scriptoria.test:user-aa', 'different owner'],
    ]);
    vi.stubGlobal('localStorage', { get length() { return entries.size; },
      key: (i: number) => [...entries.keys()][i], removeItem: (k: string) => entries.delete(k) });
    removeScriptoriaLocalData('user-a');
    expect([...entries.values()]).toEqual(['b', 'legacy', 'unrelated', 'different owner']);
  });
});
