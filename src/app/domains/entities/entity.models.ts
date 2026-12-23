export type EntityStatus = 'ACTIVE' | 'DRAFT' | 'ARCHIVED' | 'TRASHED';
export type FieldType =
  | 'SHORT_TEXT' | 'LONG_TEXT' | 'RICH_TEXT' | 'NUMBER' | 'DATE' | 'FICTIONAL_DATE'
  | 'BOOLEAN' | 'SINGLE_SELECT' | 'MULTI_SELECT' | 'COLOR' | 'TAGS' | 'URL' | 'IMAGE'
  | 'ENTITY_REFERENCE' | 'ENTITY_REFERENCE_LIST' | 'RATING' | 'RANGE' | 'CHECKLIST';

export interface EntityTypeDefinition {
  id: string;
  projectId: string;
  typeKey: string;
  displayName: string;
  singularName: string;
  description: string | null;
  icon: string | null;
  colorToken: string | null;
  isSystem: boolean;
  isEnabled: boolean;
  position: number;
  schemaVersion: number;
  config: Record<string, unknown>;
}

export interface CreateEntityTypeInput {
  projectId: string;
  typeKey: string;
  displayName: string;
  singularName: string;
  description?: string;
  icon?: string;
  colorToken?: string;
  config?: Record<string, unknown>;
}

export interface FieldDefinition {
  id: string;
  entityTypeId: string;
  sectionKey: string;
  fieldKey: string;
  label: string;
  description: string | null;
  fieldType: FieldType;
  placeholder: string | null;
  isRequired: boolean;
  isSystem: boolean;
  isVisible: boolean;
  position: number;
  options: unknown[];
  validation: Record<string, unknown>;
}

export interface NarrativeEntity {
  id: string;
  projectId: string;
  entityTypeId: string;
  typeKey: string;
  name: string;
  /**
   * Otras formas de nombrar a esta entidad en el manuscrito: «Roiz», «la
   * capitana». Alimenta el reconocimiento de menciones — el dictado y las
   * menciones sin enlazar — y no se muestra como dato de ficha.
   */
  aliases: string[];
  slug: string | null;
  subtitle: string | null;
  summary: string | null;
  status: EntityStatus;
  coverMediaId: string | null;
  sortOrder: number;
  data: Record<string, unknown>;
  isFavorite: boolean;
  isArchived: boolean;
  createdAt: Date;
  updatedAt: Date;
  /** Exact server revision, including PostgreSQL microseconds. Local edits retain it. */
  serverRevision?: string;
}

export interface CreateEntityInput {
  aliases?: string[];
  isFavorite?: boolean;
  /** Lo genera el cliente para poder crear sin conexión. */
  id?: string;
  projectId: string;
  entityTypeId: string;
  typeKey: string;
  name: string;
  subtitle?: string;
  summary?: string;
  coverMediaId?: string | null;
  data?: Record<string, unknown>;
}

export interface EntityPage {
  items: NarrativeEntity[];
  page: number;
  pageSize: number;
  hasMore: boolean;
}

/* ══════════════════════════════════════════════════════════════════
   Alias
   ══════════════════════════════════════════════════════════════════ */

/** Tope de la restricción de la base. Más allá, la escritura falla. */
export const MAX_ALIASES = 12;
const MIN_ALIAS_LENGTH = 2;
const MAX_ALIAS_LENGTH = 60;

/**
 * De lo que escribe el autor a lo que acepta la base.
 *
 * Se separa por comas porque es lo que la gente hace sin que se lo pidan, y
 * porque un alias con coma dentro no existe en la práctica. Todo lo que la
 * columna rechazaría se descarta aquí: es preferible ignorar un alias vacío en
 * silencio que devolverle al escritor un error de restricción por haber dejado
 * una coma de más.
 */
export function parseAliases(input: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of input.split(',')) {
    const alias = raw.trim().replace(/\s+/gu, ' ');
    if (alias.length < MIN_ALIAS_LENGTH || alias.length > MAX_ALIAS_LENGTH) continue;
    // Sin distinguir mayúsculas: «Roiz» y «roiz» son el mismo alias, y
    // guardarlos por duplicado solo gasta uno de los doce.
    const key = alias.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(alias);
    if (out.length === MAX_ALIASES) break;
  }
  return out;
}

/** Y de vuelta, para el campo de texto. */
export function formatAliases(aliases: readonly string[] | null | undefined): string {
  return (aliases ?? []).join(', ');
}
