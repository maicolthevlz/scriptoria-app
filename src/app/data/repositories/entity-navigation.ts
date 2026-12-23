export type EntityWorkspace = 'CHARACTERS' | 'WORLDBUILDING' | 'MODULE' | 'UNRESOLVED';

export interface EntityNavigation {
  workspace: EntityWorkspace;
  moduleId: string | null;
}

export interface EntityNavigationContext {
  moduleByEntityType: ReadonlyMap<string, string>;
  worldbuildingEntityTypeIds: ReadonlySet<string>;
}

const SPECIALIZED_WORLDBUILDING_TYPES = new Set([
  'PLACE',
  'LOCATION',
  'OBJECT',
  'POWER',
  'ABILITY',
  'ORGANIZATION',
  'CULTURE',
  'SPECIES',
  'RELIGION',
  'CREATURE',
]);

export function resolveEntityNavigation(
  typeKey: string,
  entityTypeId: string,
  context: EntityNavigationContext,
): EntityNavigation {
  const normalizedType = typeKey.trim().toLocaleUpperCase();
  if (normalizedType === 'CHARACTER') return { workspace: 'CHARACTERS', moduleId: null };
  if (
    SPECIALIZED_WORLDBUILDING_TYPES.has(normalizedType) ||
    context.worldbuildingEntityTypeIds.has(entityTypeId)
  ) {
    return { workspace: 'WORLDBUILDING', moduleId: null };
  }
  const moduleId = context.moduleByEntityType.get(entityTypeId) ?? null;
  return moduleId
    ? { workspace: 'MODULE', moduleId }
    : { workspace: 'UNRESOLVED', moduleId: null };
}

export function entityNavigationRoute(
  projectId: string,
  entityId: string,
  navigation: EntityNavigation,
): readonly string[] | null {
  switch (navigation.workspace) {
    case 'CHARACTERS':
      return ['/projects', projectId, 'characters', entityId];
    case 'WORLDBUILDING':
      return ['/projects', projectId, 'worldbuilding', entityId];
    case 'MODULE':
      return navigation.moduleId
        ? ['/projects', projectId, 'modules', navigation.moduleId, 'entities', entityId]
        : null;
    case 'UNRESOLVED':
      return null;
  }
}

export function moduleByEntityType(
  rows: readonly {
    id: string;
    entity_type_id: string | null;
  }[],
): ReadonlyMap<string, string> {
  const modules = new Map<string, string>();
  for (const row of rows) {
    if (!row.entity_type_id || modules.has(row.entity_type_id)) continue;
    modules.set(row.entity_type_id, row.id);
  }
  return modules;
}

export function worldbuildingEntityTypeIds(
  rows: readonly { id: string; config: Record<string, unknown> | null }[],
): ReadonlySet<string> {
  return new Set(
    rows
      .filter(row => row.config?.['worldbuilding'] === true)
      .map(row => row.id),
  );
}
