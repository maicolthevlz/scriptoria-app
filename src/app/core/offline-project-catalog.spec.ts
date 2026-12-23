import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProjectRepository, SessionService, supabase } from './services';
import { ClientReadCacheService } from './client-read-cache.service';
import { ProjectReadInvalidationService } from '../data/project-read-invalidation.service';
import { OfflineLibraryStore } from '../domains/offline/offline-library.store';
import { MediaStoragePort } from '../domains/media/media-storage.port';

function setup() {
  let owner = 'writer';
  const entries = [
    { userId: 'writer', kind: 'PROJECT', projectId: 'one', payload: { project: { id: 'one', title: 'Alpha', projectType: 'BOOK', status: 'ACTIVE', isFavorite: true, updatedAt: '2026-10-21', lastOpenedAt: null } } },
    { userId: 'writer', kind: 'PROJECT', projectId: 'two', payload: { id: 'two', title: 'Beta', projectType: 'CUSTOM', status: 'ARCHIVED', updatedAt: '2026-10-22', lastOpenedAt: null } },
    { userId: 'other', kind: 'PROJECT', projectId: 'secret', payload: { id: 'secret', title: 'Never expose', status: 'ACTIVE' } },
  ];
  const library = { listByUser: vi.fn(async () => entries) };
  const cache = { getOrLoad: vi.fn(async () => { throw { status: 503 }; }) };
  const sessions = { user: () => ({ id: owner }), localAuthState: () => 'SESSION_EXPIRED_OFFLINE' };
  const repository = new ProjectRepository(cache as unknown as ClientReadCacheService,
    {} as ProjectReadInvalidationService, {} as MediaStoragePort,
    library as unknown as OfflineLibraryStore, sessions as unknown as SessionService);
  return { repository, library, cache, sessions, setOwner: (id: string) => { owner = id; } };
}
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
describe('durable library project catalogue', () => {
  it('lists legacy and workspace snapshots with date revival and account boundaries', async () => {
    const { repository } = setup();
    const projects = await repository.listLocal();
    expect(projects.map(p => p.id)).toEqual(['one']);
    expect(projects[0].updatedAt).toBeInstanceOf(Date);
    expect((await repository.listLocal({ status: 'ARCHIVED' })).map(p => p.id)).toEqual(['two']);
  });
  it('does not start network when offline, including an empty filtered page', async () => {
    const { repository, cache } = setup();
    vi.stubGlobal('navigator', { onLine: false });
    const from = vi.spyOn(supabase, 'from');
    expect((await repository.listPage({ search: 'missing' })).items).toEqual([]);
    expect((await repository.listPage({ favoritesOnly: true })).items.map(p => p.id)).toEqual(['one']);
    expect(cache.getOrLoad).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalled();
  });
  it('fails closed on an account switch during a local read', async () => {
    const { repository, library, setOwner } = setup();
    library.listByUser.mockImplementation(async () => { setOwner('other'); return []; });
    await expect(repository.listLocal()).rejects.toMatchObject({ code: '42501' });
  });
  it('does not turn a remote 403 into authority from the local catalogue', async () => {
    const { repository, cache, sessions } = setup();
    sessions.localAuthState = () => 'AUTHENTICATED_ONLINE';
    cache.getOrLoad.mockRejectedValue({ status: 403 });
    await expect(repository.list()).rejects.toMatchObject({ status: 403 });
  });
});
