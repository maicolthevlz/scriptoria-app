import { describe, expect, it } from 'vitest';
import { inferActivityAction, resolveModuleSource } from './supabase-project-insights.repository';

describe('project insight mapping', () => {
  it('maps built-in modules to their persisted data sources', () => {
    expect(resolveModuleSource({ module_key: 'CHARACTERS' })).toEqual({
      kind: 'ENTITY', sourceTypes: ['CHARACTER'], entityTypeId: null,
    });
    expect(resolveModuleSource({ module_key: 'CHAPTERS' })).toEqual({
      kind: 'DOCUMENT', sourceTypes: ['CHAPTER'], entityTypeId: null,
    });
    expect(resolveModuleSource({ module_key: 'TIMELINE' }).kind).toBe('TIMELINE');
  });

  it('uses the dynamic entity type before a built-in module key', () => {
    expect(resolveModuleSource({ module_key: 'NOTES', entity_type_id: 'type-id' })).toEqual({
      kind: 'ENTITY', sourceTypes: [], entityTypeId: 'type-id',
    });
  });

  it('keeps duplicated specialized views connected to their original engine', () => {
    expect(resolveModuleSource({ module_key: 'CHAPTERS_COPY_1234', template_key: 'CHAPTERS' })).toEqual({
      kind: 'DOCUMENT', sourceTypes: ['CHAPTER'], entityTypeId: null,
    });
  });

  it('infers real create/add versus update actions from database timestamps', () => {
    expect(inferActivityAction('2026-07-19T10:00:00.000Z', '2026-07-19T10:00:00.500Z')).toBe('CREATED');
    expect(inferActivityAction('2026-07-19T10:00:00.000Z', '2026-07-19T10:00:00.500Z', 'ADDED')).toBe('ADDED');
    expect(inferActivityAction('2026-07-19T10:00:00.000Z', '2026-07-19T10:01:00.000Z')).toBe('UPDATED');
  });
});
