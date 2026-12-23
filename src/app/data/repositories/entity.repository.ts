import { CreateEntityInput, CreateEntityTypeInput, EntityPage, EntityStatus, EntityTypeDefinition, NarrativeEntity } from '../../domains/entities/entity.models';

export const DEFAULT_ENTITY_PAGE_SIZE = 20;
export const MAX_ENTITY_PAGE_SIZE = 50;

export interface EntityPagination {
  page: number;
  pageSize: number;
  from: number;
  /** Inclusive PostgREST range end. Includes one look-ahead row. */
  to: number;
}

export function normalizeEntityPagination(requestedPage?: number, requestedPageSize?: number): EntityPagination {
  const page = Number.isSafeInteger(requestedPage) && requestedPage! >= 0 ? requestedPage! : 0;
  const pageSize = Number.isSafeInteger(requestedPageSize)
    ? Math.min(MAX_ENTITY_PAGE_SIZE, Math.max(1, requestedPageSize!))
    : DEFAULT_ENTITY_PAGE_SIZE;
  const from = page * pageSize;
  const to = from + pageSize;
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to)) {
    throw new RangeError('Entity pagination range exceeds the safe integer limit.');
  }
  return { page, pageSize, from, to };
}

export interface EntityListQuery {
  projectId: string;
  typeKey?: string;
  search?: string;
  page?: number;
  pageSize?: number;
  status?: EntityStatus;
  favoritesOnly?: boolean;
  /** @deprecated Prefer an explicit status. Retained for existing generic callers. */
  includeArchived?: boolean;
}

export type EntityStatusFilter = EntityStatus | 'NON_TRASHED';

export function resolveEntityStatusFilter(query: Pick<EntityListQuery, 'status' | 'includeArchived'>): EntityStatusFilter {
  if (query.status) return query.status;
  return query.includeArchived ? 'NON_TRASHED' : 'ACTIVE';
}

export function isEntityDataPatch(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export interface EntityGetOptions {
  typeKey?: string;
  status?: EntityStatus;
}

export interface EntityPatchOptions {
  typeKey?: string;
}

export type EntityUpdate = Partial<Pick<NarrativeEntity,
  'name' | 'aliases' | 'subtitle' | 'summary' | 'data' | 'isFavorite' | 'coverMediaId'
>>;

export abstract class EntityRepository {
  abstract list(query: EntityListQuery): Promise<EntityPage>;
  abstract get(projectId: string, entityId: string, options?: EntityGetOptions): Promise<NarrativeEntity>;
  abstract create(input: CreateEntityInput): Promise<NarrativeEntity>;
  abstract update(projectId: string, entityId: string, changes: EntityUpdate): Promise<NarrativeEntity>;
  abstract patchData(projectId: string, entityId: string, patch: Record<string, unknown>, options?: EntityPatchOptions): Promise<NarrativeEntity>;
  abstract moveToTrash(projectId: string, entityId: string): Promise<void>;
  abstract restore(projectId: string, entityId: string): Promise<void>;
  abstract listTypes(projectId: string): Promise<EntityTypeDefinition[]>;
  abstract createType(input: CreateEntityTypeInput): Promise<EntityTypeDefinition>;
  abstract ensureSystemType(projectId: string, typeKey: string): Promise<EntityTypeDefinition>;
}
