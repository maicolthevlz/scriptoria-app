import { describe, expect, it } from 'vitest';
import { MODULE_TEMPLATES, ModuleTemplateKey } from './module-template.catalog';
import {
  PROJECT_TEMPLATES,
  getProjectTemplate,
  missingProjectTemplateModules,
} from './project-template.catalog';

const REQUIRED_MODULES: readonly ModuleTemplateKey[] = [
  'CHARACTERS', 'CHAPTERS', 'SCENES', 'LOCATIONS', 'IDEAS', 'PLOT', 'TIMELINE',
  'OBJECTS', 'POWERS', 'ORGANIZATIONS', 'CULTURES', 'SPECIES', 'RELIGIONS',
  'CREATURES', 'GALLERY', 'MANGA', 'SONGS', 'SCREENPLAY', 'NOTES', 'CUSTOM_EMPTY',
];

describe('project and module template catalogs', () => {
  it('contains the complete module library with distinct Lucide icons', () => {
    expect(MODULE_TEMPLATES.map(template => template.key)).toEqual(expect.arrayContaining(REQUIRED_MODULES));
    expect(new Set(MODULE_TEMPLATES.map(template => template.key)).size).toBe(MODULE_TEMPLATES.length);
    expect(MODULE_TEMPLATES.every(template => Boolean(template.icon))).toBe(true);
    expect(MODULE_TEMPLATES.every(template => !template.icon.toLowerCase().includes('star'))).toBe(true);
  });

  it('ships valid editable field seeds for every concrete module', () => {
    for (const template of MODULE_TEMPLATES) {
      expect(template.color).toMatch(/^#[0-9A-F]{6}$/);
      expect(template.description.trim().length).toBeGreaterThan(10);
      expect(['GRID', 'LIST']).toContain(template.recommendedView);
      expect(['SMALL', 'MEDIUM', 'LARGE']).toContain(template.recommendedCardSize);
      if (template.key !== 'CUSTOM_EMPTY' && template.engine !== 'TOOL') expect(template.initialFields.length).toBeGreaterThan(0);
      const keys = template.initialFields.map(field => field.key);
      expect(new Set(keys).size).toBe(keys.length);
      for (const field of template.initialFields) {
        expect(field.key).toMatch(/^[A-Z][A-Z0-9_]{1,49}$/);
        expect(field.label.trim()).not.toBe('');
      }
    }
  });

  it('defines all project templates and only references known modules', () => {
    const expectedKeys = [
      'NOVEL', 'MANGA', 'COMIC', 'SCRIPT', 'WORLDBUILDING', 'OC_COLLECTION', 'CUSTOM_EMPTY',
      'NOVELETTE', 'SHORT_STORY', 'STORY_COLLECTION', 'FANFICTION', 'WEBNOVEL',
      'POEM', 'POETRY_COLLECTION', 'SONG_LYRICS', 'STAGE_PLAY', 'PODCAST',
      'CHILDRENS_BOOK', 'INTERACTIVE_FICTION', 'NON_FICTION', 'MEMOIR', 'ESSAYS',
    ];
    expect(PROJECT_TEMPLATES.map(template => template.key)).toEqual(expectedKeys);
    expect(PROJECT_TEMPLATES).toHaveLength(22);
    const knownModules = new Set(MODULE_TEMPLATES.map(template => template.key));
    for (const template of PROJECT_TEMPLATES) {
      expect(template.suggestedColors).toHaveLength(3);
      expect(template.recommendedFields.length).toBeGreaterThan(0);
      expect(template.initialFlow.length).toBeGreaterThan(0);
      expect(Object.keys(template.terminology).length).toBeGreaterThan(3);
      expect(template.modules.every(module => knownModules.has(module.key))).toBe(true);
      const keys = template.modules.map(module => module.overrides?.module_key ?? module.key);
      expect(new Set(keys).size).toBe(keys.length);
    }
    expect(getProjectTemplate('CUSTOM_EMPTY').modules).toEqual([]);
  });

  it('changes templates additively without recreating existing modules', () => {
    const full = missingProjectTemplateModules('NOVEL', [], 4);
    const existingKey = full[0].module_key;
    const missing = missingProjectTemplateModules('NOVEL', [existingKey], 20);
    expect(missing.some(module => module.module_key === existingKey)).toBe(false);
    expect(missing[0].position).toBe(20);
    expect(missing.map(module => module.position)).toEqual(missing.map((_, index) => 20 + index));
  });
});
