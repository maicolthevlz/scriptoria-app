import '@angular/compiler';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ManuscriptCollaborationRepository, isManuscriptRole, newInvitationCode } from '../../data/repositories/manuscript-collaboration.repository';
import { SessionService } from '../../core/services';
import { ProjectReadInvalidationService } from '../../data/project-read-invalidation.service';
const api = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), channel: vi.fn(), removeChannel: vi.fn() }));
vi.mock('../../core/services', () => ({ SessionService: class {}, supabase: api }));

let userId: string | undefined;
let accountChanged: (user: { id: string } | null) => void;
const detached = vi.fn();
const sessions = { user: () => userId ? { id: userId } : null,
  onUserChange: (callback: typeof accountChanged) => { accountChanged = callback; callback(userId ? { id: userId } : null); return detached; } };
const invalidation = { projectLibraryChanged: vi.fn(), projectChanged: vi.fn() };
const make = () => new ManuscriptCollaborationRepository(sessions as unknown as SessionService, invalidation as unknown as ProjectReadInvalidationService);
beforeEach(() => { vi.clearAllMocks(); userId = 'author'; });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('manuscript collaboration, native permission boundary', () => {
  it('uses only exact server roles, never user metadata', async () => {
    api.rpc.mockResolvedValue({ data: 'EDITOR', error: null });
    expect(await make().role('project')).toBe('EDITOR');
    expect(api.rpc).toHaveBeenCalledWith('project_access_role', { target_project_id: 'project' });
    expect(isManuscriptRole('admin')).toBe(false); expect(isManuscriptRole('OWNER')).toBe(true);
  });
  it('does not turn a collaborator network failure into editing rights', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    api.rpc.mockResolvedValue({ error: { message: 'Failed to fetch' } });
    await expect(make().role('project', 'someone-else')).rejects.toMatchObject({ message: 'Failed to fetch' });
    expect(await make().role('project', 'author')).toBe('OWNER');
  });
  it('does not use an owner cache to bypass explicit revocation or auth expiry', async () => {
    for (const code of ['42501', 'PGRST301']) {
      api.rpc.mockResolvedValue({ error: { code } });
      await expect(make().role('project', 'author')).rejects.toMatchObject({ code });
    }
    api.rpc.mockResolvedValue({ data: null, error: null });
    expect(await make().role('project', 'author')).toBeNull();
  });
  it('does not conceal a missing RPC behind inferred owner permissions', async () => {
    api.rpc.mockResolvedValue({ error: { code: 'PGRST202' } });
    await expect(make().role('project', 'author')).rejects.toMatchObject({ code: 'PGRST202' });
    await expect(make().role('project', 'other')).rejects.toMatchObject({ code: 'PGRST202' });
  });
  it('coalesces concurrent roles for one account/project, but never caches resolved rights', async () => {
    let resolve!: (value: { data: string; error: null }) => void;
    api.rpc.mockReturnValueOnce(new Promise(done => { resolve = done; }));
    const repository = make();
    const first = repository.role('project');
    const second = repository.role('project', 'author');
    expect(api.rpc).toHaveBeenCalledTimes(1);
    resolve({ data: 'EDITOR', error: null });
    expect(await Promise.all([first, second])).toEqual(['EDITOR', 'EDITOR']);
    api.rpc.mockResolvedValueOnce({ data: null, error: null });
    expect(await repository.role('project')).toBeNull();
    expect(api.rpc).toHaveBeenCalledTimes(2);
  });
  it('does not merge role queries between projects or accounts and retries failures', async () => {
    const repository = make();
    api.rpc.mockResolvedValue({ data: 'READER', error: null });
    await Promise.all([repository.role('a'), repository.role('b')]);
    expect(api.rpc).toHaveBeenCalledTimes(2);
    userId = 'second';
    await repository.role('a');
    expect(api.rpc).toHaveBeenCalledTimes(3);
    api.rpc.mockResolvedValueOnce({ data: null, error: { code: 'PGRST202' } });
    await expect(repository.role('a')).rejects.toMatchObject({ code: 'PGRST202' });
    expect(await repository.role('a')).toBe('READER');
  });
  it('rejects a late permission response from another account', async () => {
    let resolve!: (value: unknown) => void;
    api.rpc.mockReturnValue(new Promise(r => resolve = r));
    const pending = make().role('project'); userId = 'second';
    resolve({ data: 'OWNER', error: null });
    expect(await pending).toBeNull();
  });
  it('invalidates an in-flight permission even after logout/relogin to the same UID', async () => {
    let resolve!: (value: unknown) => void;
    api.rpc.mockReturnValueOnce(new Promise(done => { resolve = done; }));
    const repository = make();
    const pending = repository.role('project');
    accountChanged(null); accountChanged({ id: 'author' });
    resolve({ data: 'OWNER', error: null });
    expect(await pending).toBeNull();
    api.rpc.mockResolvedValueOnce({ data: 'READER', error: null });
    expect(await repository.role('project')).toBe('READER');
  });
  it('creates independent 256-bit invitation codes', () => {
    const a = newInvitationCode(), b = newInvitationCode();
    expect(a).toMatch(/^[a-f0-9]{64}$/); expect(b).not.toBe(a);
  });
  it('rejects malformed invitation codes without a request', async () => {
    await expect(make().accept('wrong')).rejects.toThrow('código');
    expect(api.rpc).not.toHaveBeenCalled();
  });
  it('accepts via existing Auth/RPC and invalidates the real library', async () => {
    api.rpc.mockResolvedValue({ data: 'shared-project', error: null });
    expect(await make().accept('A'.repeat(64))).toBe('shared-project');
    expect(invalidation.projectLibraryChanged).toHaveBeenCalledWith('shared-project');
  });
  it('rejects through the native invitation lifecycle, without granting access',async()=>{
    api.rpc.mockResolvedValue({data:null,error:null});
    await make().reject('  '+ 'A'.repeat(64)+'  ');
    expect(api.rpc).toHaveBeenCalledWith('reject_project_invitation',{invitation_code:'a'.repeat(64)});
    expect(invalidation.projectLibraryChanged).not.toHaveBeenCalled();
  });
  it('does not fake a successful rejection when the server denies it',async()=>{
    api.rpc.mockResolvedValue({data:null,error:{code:'42501'}});
    await expect(make().reject('b'.repeat(64))).rejects.toEqual({code:'42501'});
    api.rpc.mockClear();await expect(make().reject('bad')).rejects.toThrow('código');expect(api.rpc).not.toHaveBeenCalled();
  });
  it('disposes channel, poll and listeners on account change and drops late updates', () => {
    vi.useFakeTimers(); vi.stubGlobal('window', new EventTarget()); vi.stubGlobal('document', new EventTarget());
    let revision!: (payload: { new: Record<string, unknown> }) => void;
    const channel = { on: vi.fn().mockImplementation((_name, _filter, callback) => { revision = callback; return channel; }), subscribe: vi.fn().mockImplementation(() => channel) };
    api.channel.mockReturnValue(channel);
    const changed = vi.fn(), role = vi.fn();
    const dispose = make().watch('project', 'doc', changed, role, vi.fn());
    revision({ new: { project_id: 'project', version: 2 } });
    expect(changed).toHaveBeenCalledWith(2);
    userId = 'second'; accountChanged({ id: 'second' });
    revision({ new: { project_id: 'project', version: 3 } });
    expect(changed).toHaveBeenCalledTimes(1); expect(role).toHaveBeenCalledWith(null);
    expect(api.removeChannel).toHaveBeenCalledTimes(1); expect(detached).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0); dispose(); expect(api.removeChannel).toHaveBeenCalledTimes(1);
  });
});
