import {uiText} from '../../shared/i18n/ui-locale';
import { FieldDefinition, FieldType } from './entity.models';

export const CUSTOM_FIELD_SECTION = 'CUSTOM';

export const CUSTOM_FIELD_TYPES: readonly { value: FieldType; label: string }[] = [
  { value: 'SHORT_TEXT', get label(){return uiText("Texto corto");} },
  { value: 'LONG_TEXT', get label(){return uiText("Texto largo");} },
  { value: 'NUMBER', get label(){return uiText("Número");} },
  { value: 'DATE', get label(){return uiText("Fecha");} },
  { value: 'FICTIONAL_DATE', get label(){return uiText("Fecha ficticia");} },
  { value: 'BOOLEAN', get label(){return uiText("Sí / no");} },
  { value: 'SINGLE_SELECT', get label(){return uiText("Selección única");} },
  { value: 'MULTI_SELECT', get label(){return uiText("Selección múltiple");} },
  { value: 'COLOR', get label(){return uiText("Color");} },
  { value: 'TAGS', get label(){return uiText("Etiquetas");} },
  { value: 'URL', get label(){return uiText("Enlace");} },
  { value: 'RATING', get label(){return uiText("Valoración");} },
  { value: 'RANGE', get label(){return uiText("Rango");} },
  { value: 'CHECKLIST', get label(){return uiText("Lista de verificación");} },
];

export interface FieldDefinitionRow {
  id: string;
  entity_type_id: string;
  section_key: string;
  field_key: string;
  label: string;
  description: string | null;
  field_type: FieldType;
  placeholder: string | null;
  is_required: boolean;
  is_system: boolean;
  is_visible: boolean;
  position: number;
  options: unknown;
  validation: unknown;
}

export interface CreateFieldDefinitionInput {
  entityTypeId: string;
  sectionKey: string;
  fieldKey: string;
  label: string;
  description?: string | null;
  fieldType: FieldType;
  placeholder?: string | null;
  isRequired?: boolean;
  isSystem?: boolean;
  isVisible?: boolean;
  position?: number;
  options?: unknown[];
  validation?: Record<string, unknown>;
}

export type UpdateFieldDefinitionInput = Partial<Pick<
  FieldDefinition,
  'label' | 'description' | 'fieldType' | 'placeholder' | 'isRequired' | 'isVisible' | 'position' | 'options' | 'validation'
>>;

const asObject = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};

export function mapFieldDefinitionRow(row: FieldDefinitionRow): FieldDefinition {
  return {
    id: row.id,
    entityTypeId: row.entity_type_id,
    sectionKey: row.section_key,
    fieldKey: row.field_key,
    label: row.label,
    description: row.description,
    fieldType: row.field_type,
    placeholder: row.placeholder,
    isRequired: row.is_required,
    isSystem: row.is_system,
    isVisible: row.is_visible,
    position: row.position,
    options: Array.isArray(row.options) ? row.options : [],
    validation: asObject(row.validation),
  };
}

export function toFieldDefinitionRow(definition: FieldDefinition, position = definition.position): FieldDefinitionRow {
  return {
    id: definition.id,
    entity_type_id: definition.entityTypeId,
    section_key: definition.sectionKey,
    field_key: definition.fieldKey,
    label: definition.label,
    description: definition.description,
    field_type: definition.fieldType,
    placeholder: definition.placeholder,
    is_required: definition.isRequired,
    is_system: definition.isSystem,
    is_visible: definition.isVisible,
    position,
    options: definition.options,
    validation: definition.validation,
  };
}

export function normalizeCustomFieldOptions(value: string | readonly unknown[]): string[] {
  const candidates = typeof value === 'string' ? value.split(',') : value;
  const result: string[] = [];
  const seen = new Set<string>();
  for (const candidate of candidates) {
    const option = String(candidate).trim();
    const identity = option.toLocaleLowerCase('es');
    if (!option || seen.has(identity)) continue;
    seen.add(identity);
    result.push(option);
  }
  return result;
}

export function buildCustomFieldKey(label: string, usedKeys: Iterable<string>): string {
  const slug = label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'FIELD';
  const base = `CUSTOM_${slug}`.slice(0, 50).replace(/_+$/g, '');
  const used = new Set(Array.from(usedKeys, key => key.toUpperCase()));
  if (!used.has(base)) return base;

  let sequence = 2;
  while (true) {
    const suffix = `_${sequence}`;
    const candidate = `${base.slice(0, 50 - suffix.length).replace(/_+$/g, '')}${suffix}`;
    if (!used.has(candidate)) return candidate;
    sequence += 1;
  }
}

export function moveFieldDefinition(
  definitions: readonly FieldDefinition[],
  from: number,
  to: number,
): FieldDefinition[] {
  if (from < 0 || to < 0 || from >= definitions.length || to >= definitions.length || from === to) {
    return definitions.map((definition, position) => ({ ...definition, position }));
  }
  const reordered = [...definitions];
  const [moved] = reordered.splice(from, 1);
  reordered.splice(to, 0, moved);
  return reordered.map((definition, position) => ({ ...definition, position }));
}

export function fieldDefinitionOptions(definition: Pick<FieldDefinition, 'options'>): string[] {
  return normalizeCustomFieldOptions(definition.options);
}

export function coerceCustomFieldValue(fieldType: FieldType, raw: unknown): unknown {
  if (fieldType === 'BOOLEAN') return raw === true || raw === 'true' || raw === 1;
  if (fieldType === 'NUMBER' || fieldType === 'RATING' || fieldType === 'RANGE') {
    if (raw === '' || raw === null || raw === undefined) return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  }
  if (fieldType === 'TAGS' || fieldType === 'MULTI_SELECT' || fieldType === 'CHECKLIST' || fieldType === 'ENTITY_REFERENCE_LIST') {
    return normalizeCustomFieldOptions(typeof raw === 'string' || Array.isArray(raw) ? raw : []);
  }
  return raw === null || raw === undefined ? '' : String(raw);
}

export function fieldTypeNeedsOptions(fieldType: FieldType): boolean {
  return fieldType === 'SINGLE_SELECT' || fieldType === 'MULTI_SELECT' || fieldType === 'CHECKLIST';
}
