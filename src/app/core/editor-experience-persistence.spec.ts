import { describe, expect, it } from 'vitest';

import { ProjectRow, mapProject } from './services';

const row = (config: Record<string, unknown> | null): ProjectRow => ({
  id: 'project-1', user_id: 'user-1', title: 'Proyecto', description: null,
  project_type: 'MANGA', primary_genre: null, secondary_genres: [], custom_genre: null,
  template_mode: 'RECOMMENDED_TEMPLATE', template_id: 'MANGA', cover_config: null,
  cover_media_id: null, representative_media_id: null, primary_color: '#123456',
  icon: 'panels-top-left', tagline: null, writing_locale: 'es-CO', config,
  status: 'ACTIVE', progress: 0, is_favorite: false, last_opened_at: null,
  created_at: '2026-09-01T00:00:00.000Z', updated_at: '2026-09-01T00:00:00.000Z',
});

describe('project editor experience persistence', () => {
  it('restores the persisted, format-compatible editor experience', () => {
    const project = mapProject(row({
      formatKey: 'MANGA', writingProfile: 'COMIC_MANGA', editorExperience: 'MANGA',
    }));

    expect(project.formatKey).toBe('MANGA');
    expect(project.editorExperience).toBe('MANGA');
    expect(project.writingProfile).toBe('COMIC_MANGA');
  });

  it('falls back to the format default for invalid persisted editor data', () => {
    const project = mapProject(row({ formatKey: 'MANGA', editorExperience: 'INVALID' }));
    expect(project.editorExperience).toBe('MANGA');
  });

  it('keeps a legacy project on its format-derived editor when no key was stored', () => {
    const project = mapProject({ ...row({ formatKey: 'MANGA' }), config: { formatKey: 'MANGA' } });
    expect(project.editorExperience).toBe('MANGA');
  });

  it('preserves the recorded profile of a legacy book without another valid editor or format',()=>{
    const project=mapProject({...row({writingProfile:'POETRY'}),project_type:'BOOK',template_id:null});
    expect(project.editorExperience).toBe('POETRY');expect(project.writingProfile).toBe('POETRY');
  });
});
