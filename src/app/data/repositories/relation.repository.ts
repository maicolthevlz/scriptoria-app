import { CreateRelationInput, EntityRelation, RelationHistoryEntry, UpdateRelationInput } from '../../domains/relations/relation.models';

export abstract class RelationRepository {
  abstract listForEntity(projectId: string, entityId: string): Promise<EntityRelation[]>;
  abstract create(input: CreateRelationInput): Promise<EntityRelation>;
  abstract update(projectId: string, relationId: string, changes: UpdateRelationInput): Promise<EntityRelation>;
  abstract addHistory(projectId: string, relation: EntityRelation, entry: RelationHistoryEntry): Promise<EntityRelation>;
  abstract remove(projectId: string, relationId: string): Promise<void>;
}
