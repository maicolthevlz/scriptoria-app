import { describe, expect, it } from 'vitest';
import {
  MODULE_TEMPLATES,
  getModuleTemplate,
  moduleTemplateSeed,
  moduleTemplateUsesDynamicEntities,
} from './module-template.catalog';

describe('module template catalog', () => {
  it('publishes every library template exactly once', () => {
    const keys = MODULE_TEMPLATES.map(template => template.key);

    expect(keys).toHaveLength(32);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toEqual(expect.arrayContaining([
      'CHARACTERS',
      'CHAPTERS',
      'SCENES',
      'LOCATIONS',
      'IDEAS',
      'PLOT',
      'TIMELINE',
      'OBJECTS',
      'POWERS',
      'ORGANIZATIONS',
      'CULTURES',
      'SPECIES',
      'RELIGIONS',
      'CREATURES',
      'SONGS',
      'SCREENPLAY',
      'GALLERY',
      'MANGA',
      'NOTES',
      'CUSTOM_EMPTY',
    ]));
  });

  it('defines stable, non-duplicated initial fields for every ready-made template', () => {
    for (const template of MODULE_TEMPLATES.filter(item => item.key !== 'CUSTOM_EMPTY' && item.engine !== 'TOOL')) {
      expect(template.initialFields.length, template.key).toBeGreaterThan(0);
      expect(
        new Set(template.initialFields.map(field => field.key)).size,
        template.key,
      ).toBe(template.initialFields.length);
      expect(template.initialFields.every(field => Boolean(field.label.trim())), template.key).toBe(true);
    }
  });

  it('materializes notes as editable dynamic entities and keeps the blank template empty', () => {
    const notes = getModuleTemplate('NOTES');
    const blank = getModuleTemplate('CUSTOM_EMPTY');

    expect(moduleTemplateUsesDynamicEntities(notes)).toBe(true);
    expect(notes.initialFields.map(field => field.key)).toEqual([
      'CONTENT',
      'TAGS',
      'PINNED',
      'REMINDER_DATE',
    ]);
    expect(moduleTemplateUsesDynamicEntities(blank)).toBe(true);
    expect(blank.initialFields).toEqual([]);
  });

  it('keeps specialized engines separate from dynamic entity modules', () => {
    expect(moduleTemplateUsesDynamicEntities(getModuleTemplate('CHARACTERS'))).toBe(true);
    expect(moduleTemplateUsesDynamicEntities(getModuleTemplate('CHAPTERS'))).toBe(false);
    expect(moduleTemplateUsesDynamicEntities(getModuleTemplate('GALLERY'))).toBe(false);
  });

  it('persists the selected engine and initial field contract in module seeds', () => {
    const seed = moduleTemplateSeed('NOTES', 7);

    expect(seed.position).toBe(7);
    expect(seed.template_key).toBe('NOTES');
    expect(seed.config['engine']).toBe('NOTE');
    expect(seed.config['initialFields']).toEqual(getModuleTemplate('NOTES').initialFields);
  });
});
