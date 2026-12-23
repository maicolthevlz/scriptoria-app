import { describe, expect, it } from 'vitest';
import { ProjectConnection, connectionMatches } from './connection.models';

const connection: ProjectConnection = {
  id: '1', projectId: 'p', kind: 'DOCUMENT', sourceId: 'e', sourceName: 'Ágata', sourceType: 'CHARACTER',
  sourceNavigation: { workspace: 'CHARACTERS', moduleId: null },
  targetId: 'd', targetName: 'Capítulo del puerto', targetType: 'CHAPTER', targetNavigation: null, forwardLabel: 'PRESENT', reverseLabel: null,
  description: null, updatedAt: new Date('2026-01-01'),
};

describe('connectionMatches', () => {
  it('busca sin depender de mayúsculas ni tildes', () => expect(connectionMatches(connection, 'agata', 'ALL')).toBe(true));
  it('respeta el filtro de destino', () => expect(connectionMatches(connection, '', 'EVENT')).toBe(false));
});
