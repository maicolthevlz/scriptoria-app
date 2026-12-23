import { EntityNavigation } from '../../data/repositories/entity-navigation';

export type ConnectionKind = 'ENTITY' | 'DOCUMENT' | 'EVENT';

export interface ProjectConnection {
  id: string;
  projectId: string;
  kind: ConnectionKind;
  sourceId: string;
  sourceName: string;
  sourceType: string;
  sourceNavigation: EntityNavigation;
  targetId: string;
  targetName: string;
  targetType: string;
  targetNavigation: EntityNavigation | null;
  forwardLabel: string;
  reverseLabel: string | null;
  description: string | null;
  updatedAt: Date;
}

export interface ConnectionOption {
  id: string;
  name: string;
  type: string;
}

export interface ConnectionWorkspace {
  connections: ProjectConnection[];
  entities: ConnectionOption[];
  documents: ConnectionOption[];
  events: ConnectionOption[];
}

export function connectionMatches(item: ProjectConnection, search: string, kind: ConnectionKind | 'ALL'): boolean {
  if (kind !== 'ALL' && item.kind !== kind) return false;
  const query = search.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es');
  if (!query) return true;
  const value = [item.sourceName, item.targetName, item.forwardLabel, item.reverseLabel, item.description, item.sourceType, item.targetType]
    .filter(Boolean).join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es');
  return value.includes(query);
}
