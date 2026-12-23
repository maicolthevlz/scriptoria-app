import { describe, expect, it } from 'vitest';
import { characterExportFileBase, characterRecord } from './character-export.service';
import { NarrativeEntity } from '../entities/entity.models';

describe('character export', () => {
  it('builds a portable file name', () => { expect(characterExportFileBase('María / La Elegida')).toBe('Maria-La-Elegida'); });
  it('serializes dates and keeps profile data', () => {
    const date = new Date('2026-07-19T12:00:00.000Z');
    const entity = { id: 'e', projectId: 'p', entityTypeId: 't', typeKey: 'CHARACTER', name: 'A', slug: null, subtitle: null, summary: null, status: 'ACTIVE', coverMediaId: null, sortOrder: 0, data: { identity: { age: 20 } }, isFavorite: false, isArchived: false, createdAt: date, updatedAt: date } satisfies NarrativeEntity;
    expect(characterRecord(entity)['profile']).toEqual({ identity: { age: 20 } }); expect(characterRecord(entity)['updatedAt']).toBe(date.toISOString());
  });
});
