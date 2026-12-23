import { describe, expect, it } from 'vitest';
import {
  entityNavigationRoute,
  moduleByEntityType,
  resolveEntityNavigation,
  worldbuildingEntityTypeIds,
} from './entity-navigation';

describe('entity navigation', () => {
  const context = {
    moduleByEntityType: new Map([['custom-type', 'notes-module']]),
    worldbuildingEntityTypeIds: new Set(['custom-world-type']),
  };

  it('keeps specialized workspaces ahead of module bindings', () => {
    expect(resolveEntityNavigation('CHARACTER', 'character-type', context)).toEqual({
      workspace: 'CHARACTERS',
      moduleId: null,
    });
    expect(resolveEntityNavigation('PLACE', 'place-type', context)).toEqual({
      workspace: 'WORLDBUILDING',
      moduleId: null,
    });
    expect(resolveEntityNavigation('CUSTOM_REGION', 'custom-world-type', context)).toEqual({
      workspace: 'WORLDBUILDING',
      moduleId: null,
    });
  });

  it('routes custom and note entities through their persisted module', () => {
    const navigation = resolveEntityNavigation('MODULE_NOTES', 'custom-type', context);
    expect(navigation).toEqual({ workspace: 'MODULE', moduleId: 'notes-module' });
    expect(entityNavigationRoute('project', 'entity', navigation)).toEqual([
      '/projects',
      'project',
      'modules',
      'notes-module',
      'entities',
      'entity',
    ]);
  });

  it('does not invent a detail route when no owning workspace exists', () => {
    const navigation = resolveEntityNavigation('LEGACY_UNKNOWN', 'orphan-type', context);
    expect(navigation).toEqual({ workspace: 'UNRESOLVED', moduleId: null });
    expect(entityNavigationRoute('project', 'entity', navigation)).toBeNull();
  });

  it('builds deterministic metadata maps from RLS-scoped rows', () => {
    expect(moduleByEntityType([
      { id: 'first', entity_type_id: 'type' },
      { id: 'second', entity_type_id: 'type' },
    ])).toEqual(new Map([['type', 'first']]));
    expect(worldbuildingEntityTypeIds([
      { id: 'world', config: { worldbuilding: true } },
      { id: 'module', config: { engine: 'CUSTOM_ENTITY' } },
    ])).toEqual(new Set(['world']));
  });
});
