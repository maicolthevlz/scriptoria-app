import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProjectRepository, ProjectRow, SessionService, mapProject, supabase } from './services';
import { ClientReadCacheService } from './client-read-cache.service';
import { ProjectReadInvalidationService } from '../data/project-read-invalidation.service';
import { OfflineLibraryStore } from '../domains/offline/offline-library.store';
import { MediaStoragePort } from '../domains/media/media-storage.port';
import { EMPTY_DRAFT } from '../shared/models';
import { experienceConfigPatch, newProjectExperienceMode, projectExperienceMode } from './project-experience.models';
import { matchesToolSearch, SIMPLE_CHARACTER_FIELDS, SIMPLE_WORLD_FIELDS } from './experience-presentation.policy';
import { CHARACTER_PROFILE_SECTIONS } from '../domains/characters/character-profile.catalog';
import { WORLD_TYPES } from '../domains/worldbuilding/worldbuilding.catalog';
import { normalizeGlobalSettings } from '../domains/settings/global-settings.models';

vi.mock('../../environments/environment', () => ({ environment: { production: false, supabaseUrl: 'https://fixture.supabase.co', supabaseAnonKey: 'test-public-key' } }));

const row = (config: Record<string, unknown>): ProjectRow => ({
  id: 'project', user_id: 'author', title: 'Obra', description: null, project_type: 'BOOK',
  primary_genre: null, secondary_genres: [], custom_genre: null,
  template_mode: 'RECOMMENDED_TEMPLATE', template_id: 'NOVEL', cover_config: null,
  cover_media_id: null, representative_media_id: null, primary_color: '#123456', icon: 'BookText',
  tagline: null, status: 'ACTIVE', progress: 0, is_favorite: false, last_opened_at: null,
  config, created_at: '2026-10-22T00:00:00Z', updated_at: '2026-10-22T00:00:00Z',
});
function repository() {
  return new ProjectRepository({} as ClientReadCacheService, { projectLibraryChanged: vi.fn() } as unknown as ProjectReadInvalidationService,
    {} as MediaStoragePort, { get: vi.fn(async () => null) } as unknown as OfflineLibraryStore,
    { user: () => ({ id: 'author' }) } as SessionService);
}
afterEach(() => vi.restoreAllMocks());

describe('project experience: backwards compatibility and P0 no loss', () => {
  it.each([undefined, null, '', 'INVALID', {}])('preserves full existing behavior for %j', value => {
    expect(projectExperienceMode(value)).toBe('ADVANCED');
    expect(mapProject(row({ experienceMode: value })).experienceMode).toBe('ADVANCED');
  });
  it('seeds new projects Simple independently of the existing-project fallback', () => {
    expect(newProjectExperienceMode(undefined)).toBe('SIMPLE');
    expect(normalizeGlobalSettings({}).defaultExperienceMode).toBe('SIMPLE');
    expect(normalizeGlobalSettings({ defaultExperienceMode: 'ADVANCED' }).defaultExperienceMode).toBe('ADVANCED');
  });
  it.each(['SIMPLE', 'ADVANCED'] as const)('creates a project with %s using the existing atomic RPC', async mode => {
    const rpc = vi.spyOn(supabase, 'rpc').mockResolvedValue({ data: 'project', error: null } as never);
    await repository().create('author', { ...EMPTY_DRAFT, title: 'Obra', creationKey: crypto.randomUUID(), projectType: 'BOOK', formatKey: 'NOVEL', experienceMode: mode });
    expect(rpc).toHaveBeenCalledWith('create_project_with_modules', expect.objectContaining({ project_data: expect.objectContaining({ config: expect.objectContaining({ experienceMode: mode }) }) }));
  });
  it('switches Advanced -> Simple -> edits basic title -> Advanced without touching complex data', async () => {
    let config: Record<string, unknown> = { experienceMode: 'ADVANCED', editorExperience: 'NOVEL',
      aliases: ['La capitana'], knowledge: { secret: ['a', 'b'] }, relationships: [{ strength: 80 }], timeline: { state: 'alive' }, metadata: { nested: { preserve: true } } };
    const original = structuredClone(config);
    const mutations: Record<string, unknown>[] = [];
    vi.spyOn(supabase, 'from').mockImplementation((table: string) => {
      expect(table).toBe('projects'); // Neither documents nor entities nor relations may be written.
      let mutation: Record<string, unknown> = {};
      const chain = { select: () => chain, eq: () => chain,
        update: (value: Record<string, unknown>) => { mutation = value; mutations.push(value); return chain; },
        single: async () => ({ data: { config, updated_at: 'revision' }, error: null }),
        maybeSingle: async () => { config = mutation['config'] as Record<string, unknown> ?? config; return { data: { ...row(config), title: mutation['title'] ?? 'Obra' }, error: null }; } };
      return chain as never;
    });
    const repo = repository();
    expect((await repo.update('project', { experienceMode: 'SIMPLE' })).experienceMode).toBe('SIMPLE');
    await repo.update('project', { title: 'Título editado' });
    expect((await repo.update('project', { experienceMode: 'ADVANCED' })).experienceMode).toBe('ADVANCED');
    expect(config).toEqual(original);
    expect(mutations[1]).toEqual({ title: 'Título editado' });
    expect(Object.keys(mutations[0])).toEqual(['config']);
    expect(experienceConfigPatch('SIMPLE')).toEqual({ experienceMode: 'SIMPLE' });
  });
  it('searches specialized tools regardless of accent or case', () => {
    expect(matchesToolSearch('Árbol de consecuencias', 'arbol')).toBe(true);
    expect(matchesToolSearch('Árbol de consecuencias', 'CONSECUENCIAS')).toBe(true);
  });
  it('uses real existing character and world fields, never invented fields', () => {
    for (const [key, fields] of Object.entries(SIMPLE_CHARACTER_FIELDS)) {
      const section = CHARACTER_PROFILE_SECTIONS.find(s => s.key === key)!;
      for (const field of fields) expect(section.fields.some(f => f.key === field)).toBe(true);
    }
    for (const [key, fields] of Object.entries(SIMPLE_WORLD_FIELDS)) {
      const actual = WORLD_TYPES.find(t => t.typeKey === key)!.sections.flatMap(s => s.fields);
      for (const field of fields) expect(actual.some(f => f.key === field)).toBe(true);
    }
  });
});
