import { describe, expect, it } from 'vitest';

import { EDITOR_EXPERIENCE_REGISTRY, FORMAT_EDITOR_EXPERIENCES, editorExperienceFor, resolveEditorExperience } from './editor-experience.models';
import { FORMAT_DEFINITIONS } from '../../shared/models';

describe('editor experience resolver', () => {
  it('preserves a valid legacy poetry or nonfiction profile when no editor/format existed',()=>{
    expect(resolveEditorExperience({projectType:'BOOK',writingProfile:'POETRY'}).key).toBe('POETRY');
    expect(resolveEditorExperience({projectType:'BOOK',writingProfile:'NONFICTION'}).key).toBe('NON_FICTION');
    expect(resolveEditorExperience({projectType:'COMIC',writingProfile:'COMIC_MANGA'}).key).toBe('COMIC');
  });
  it('uses a valid legacy template when the exposed format is malformed, without overriding explicit choices',()=>{
    expect(resolveEditorExperience({formatKey:'INVALID',templateId:'POEM',projectType:'BOOK'}).key).toBe('POETRY');
    expect(resolveEditorExperience({formatKey:'INVALID',templateId:'POEM',projectType:'BOOK',editorExperience:'NOVEL'}).key).toBe('NOVEL');
    expect(resolveEditorExperience({projectType:'CUSTOM',writingProfile:'constructor'}).key).toBe('NOVEL');
  });
  it.each(FORMAT_DEFINITIONS)('keeps every explicit editor independent of $key',format=>{
    for(const key of Object.keys(EDITOR_EXPERIENCE_REGISTRY)) {
      expect(resolveEditorExperience({formatKey:format.key,projectType:format.projectType,editorExperience:key}).key).toBe(key);
    }
  });
  it('maps persisted format keys to specialized editor experiences', () => {
    expect(resolveEditorExperience({ projectType: 'BOOK', formatKey: 'NOVEL' }).key).toBe('NOVEL');
    expect(resolveEditorExperience({ projectType: 'MANGA', formatKey: 'MANGA' }).key).toBe('MANGA');
    expect(resolveEditorExperience({ projectType: 'COMIC', formatKey: 'COMIC' }).key).toBe('COMIC');
    expect(resolveEditorExperience({ projectType: 'COMIC', formatKey: 'WEBTOON' }).key).toBe('WEBTOON');
    expect(resolveEditorExperience({ projectType: 'SCRIPT', formatKey: 'SCRIPT' }).key).toBe('SCREENPLAY');
    expect(resolveEditorExperience({ projectType: 'SCRIPT', formatKey: 'STAGE_PLAY' }).key).toBe('STAGE_PLAY');
    expect(resolveEditorExperience({ projectType: 'CUSTOM', formatKey: 'PODCAST' }).key).toBe('AUDIO_FICTION');
    expect(resolveEditorExperience({ projectType: 'BOOK', formatKey: 'NON_FICTION' }).key).toBe('NON_FICTION');
    expect(resolveEditorExperience({ projectType: 'BOOK', formatKey: 'MEMOIR' }).key).toBe('MEMOIR');
    expect(resolveEditorExperience({ projectType: 'BOOK', formatKey: 'ESSAYS' }).key).toBe('ESSAY');
    expect(resolveEditorExperience({ projectType: 'CUSTOM', formatKey: 'POEM' }).key).toBe('POETRY');
    expect(resolveEditorExperience({ projectType: 'CUSTOM', formatKey: 'POETRY_COLLECTION' }).key).toBe('POETRY');
    expect(resolveEditorExperience({ projectType: 'CUSTOM', formatKey: 'SONG_LYRICS' }).key).toBe('LYRICS');
  });

  it('separates editor identity from the shared writing profile', () => {
    expect(resolveEditorExperience({ projectType: 'MANGA', formatKey: 'MANGA' }).writingProfile).toBe('COMIC_MANGA');
    expect(resolveEditorExperience({ projectType: 'COMIC', formatKey: 'COMIC' }).writingProfile).toBe('COMIC_MANGA');
    expect(resolveEditorExperience({ projectType: 'SCRIPT', formatKey: 'SCRIPT' }).writingProfile).toBe('SCREENPLAY');
    expect(resolveEditorExperience({ projectType: 'SCRIPT', formatKey: 'STAGE_PLAY' }).writingProfile).toBe('SCREENPLAY');
    expect(resolveEditorExperience({ projectType: 'BOOK', formatKey: 'MEMOIR' }).writingProfile).toBe('NONFICTION');
    expect(resolveEditorExperience({ projectType: 'BOOK', formatKey: 'ESSAYS' }).writingProfile).toBe('NONFICTION');
  });

  it('uses project type and stored writing profile as safe fallbacks', () => {
    expect(resolveEditorExperience({ projectType: 'MANGA' }).key).toBe('MANGA');
    expect(resolveEditorExperience({ projectType: 'COMIC' }).key).toBe('COMIC');
    expect(resolveEditorExperience({ projectType: 'SCRIPT' }).key).toBe('SCREENPLAY');
    expect(resolveEditorExperience({ projectType: 'CUSTOM', writingProfile: 'LYRICS' }).key).toBe('LYRICS');
  });

  it('uses template id as a persisted format fallback when formatKey is not exposed', () => {
    expect(resolveEditorExperience({ projectType: 'SCRIPT', templateId: 'STAGE_PLAY' }).key).toBe('STAGE_PLAY');
    expect(resolveEditorExperience({ projectType: 'BOOK', templateId: 'MEMOIR' }).key).toBe('MEMOIR');
    expect(resolveEditorExperience({ projectType: 'CUSTOM', templateId: 'PODCAST' }).key).toBe('AUDIO_FICTION');
  });

  it('keeps a safe default for unknown legacy projects', () => {
    expect(resolveEditorExperience({ projectType: 'CUSTOM', formatKey: 'UNKNOWN' }).key).toBe('NOVEL');
    expect(resolveEditorExperience({ projectType: 'constructor', formatKey: '__proto__', templateId: 'constructor' }).key).toBe('NOVEL');
    expect(editorExperienceFor('DEFAULT').writingProfile).toBe('NOVEL');
  });

  it('encodes directional differences for sequential art', () => {
    expect(resolveEditorExperience({ projectType: 'MANGA', formatKey: 'MANGA' }).readingDirection).toBe('RTL');
    expect(resolveEditorExperience({ projectType: 'COMIC', formatKey: 'COMIC' }).readingDirection).toBe('LTR');
    expect(resolveEditorExperience({ projectType: 'COMIC', formatKey: 'WEBTOON' }).readingDirection).toBe('VERTICAL');
  });

  it('makes every selectable format declare one allowed default editor', () => {
    for (const format of FORMAT_DEFINITIONS) {
      const selection = FORMAT_EDITOR_EXPERIENCES[format.key];
      expect(selection.allowedEditorExperiences).toContain(selection.defaultEditorExperience);
      expect(resolveEditorExperience({ projectType: format.projectType, formatKey: format.key }).key)
        .toBe(selection.defaultEditorExperience);
    }
  });

  it('honors a valid persisted editor independently of format', () => {
    expect(resolveEditorExperience({
      projectType: 'MANGA', formatKey: 'MANGA', editorExperience: 'MANGA',
    }).key).toBe('MANGA');
    expect(resolveEditorExperience({
      projectType: 'MANGA', formatKey: 'MANGA', editorExperience: 'ESSAY',
    }).key).toBe('ESSAY');
  });

  it('keeps poetry lyric-only and song lyrics music-aware', () => {
    expect(resolveEditorExperience({ projectType: 'CUSTOM', formatKey: 'POEM' }).workspace.workspace).toBe('VERSE');
    expect(resolveEditorExperience({ projectType: 'CUSTOM', formatKey: 'SONG_LYRICS' }).workspace.workspace).toBe('SONG');
  });
});
