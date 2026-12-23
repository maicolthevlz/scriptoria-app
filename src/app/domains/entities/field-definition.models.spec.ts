import { describe, expect, it } from 'vitest';
import {
  buildCustomFieldKey,
  coerceCustomFieldValue,
  mapFieldDefinitionRow,
  moveFieldDefinition,
  normalizeCustomFieldOptions,
  toFieldDefinitionRow,
} from './field-definition.models';
import { FieldDefinition } from './entity.models';

const definition = (id: string, position: number): FieldDefinition => ({
  id,
  entityTypeId: 'character-type',
  sectionKey: 'CUSTOM',
  fieldKey: `CUSTOM_${id.toUpperCase()}`,
  label: `Campo ${id}`,
  description: null,
  fieldType: 'SHORT_TEXT',
  placeholder: null,
  isRequired: false,
  isSystem: false,
  isVisible: true,
  position,
  options: [],
  validation: {},
});

describe('field definition mappers', () => {
  it('maps Supabase snake case and protects malformed JSON values', () => {
    const mapped = mapFieldDefinitionRow({
      id: 'field-1',
      entity_type_id: 'character-type',
      section_key: 'CUSTOM',
      field_key: 'CUSTOM_FAVORITE_FOOD',
      label: 'Comida favorita',
      description: null,
      field_type: 'SINGLE_SELECT',
      placeholder: null,
      is_required: true,
      is_system: false,
      is_visible: true,
      position: 3,
      options: 'not-an-array',
      validation: [],
    });

    expect(mapped.entityTypeId).toBe('character-type');
    expect(mapped.fieldType).toBe('SINGLE_SELECT');
    expect(mapped.options).toEqual([]);
    expect(mapped.validation).toEqual({});
  });

  it('maps a definition back to a complete atomic reorder row', () => {
    const row = toFieldDefinitionRow({ ...definition('one', 8), options: ['A', 'B'] }, 1);
    expect(row.entity_type_id).toBe('character-type');
    expect(row.field_key).toBe('CUSTOM_ONE');
    expect(row.position).toBe(1);
    expect(row.options).toEqual(['A', 'B']);
  });
});

describe('custom field helpers', () => {
  it('builds schema-safe keys, removes accents and resolves collisions', () => {
    expect(buildCustomFieldKey('Comida favorita', [])).toBe('CUSTOM_COMIDA_FAVORITA');
    expect(buildCustomFieldKey('Emoción central', ['CUSTOM_EMOCION_CENTRAL']))
      .toBe('CUSTOM_EMOCION_CENTRAL_2');
  });

  it('normalizes comma options and removes case-insensitive duplicates', () => {
    expect(normalizeCustomFieldOptions(' Aliado, Rival, aliado, , Mentor '))
      .toEqual(['Aliado', 'Rival', 'Mentor']);
  });

  it('coerces persisted values according to field type', () => {
    expect(coerceCustomFieldValue('NUMBER', '42')).toBe(42);
    expect(coerceCustomFieldValue('NUMBER', '')).toBeNull();
    expect(coerceCustomFieldValue('BOOLEAN', 'true')).toBe(true);
    expect(coerceCustomFieldValue('TAGS', 'heroína, líder')).toEqual(['heroína', 'líder']);
  });

  it('moves fields without mutating the source and normalizes positions', () => {
    const source = [definition('one', 4), definition('two', 7), definition('three', 9)];
    const moved = moveFieldDefinition(source, 2, 0);

    expect(moved.map(field => field.id)).toEqual(['three', 'one', 'two']);
    expect(moved.map(field => field.position)).toEqual([0, 1, 2]);
    expect(source.map(field => field.id)).toEqual(['one', 'two', 'three']);
    expect(source.map(field => field.position)).toEqual([4, 7, 9]);
  });
});
