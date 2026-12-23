import { FieldDefinition } from '../../domains/entities/entity.models';
import {
  CreateFieldDefinitionInput,
  UpdateFieldDefinitionInput,
} from '../../domains/entities/field-definition.models';

export interface FieldDefinitionListQuery {
  entityTypeId: string;
  sectionKey?: string;
  includeHidden?: boolean;
}

export abstract class FieldDefinitionRepository {
  abstract list(query: FieldDefinitionListQuery): Promise<FieldDefinition[]>;
  abstract create(input: CreateFieldDefinitionInput): Promise<FieldDefinition>;
  abstract update(
    entityTypeId: string,
    fieldDefinitionId: string,
    changes: UpdateFieldDefinitionInput,
  ): Promise<FieldDefinition>;
  abstract reorder(entityTypeId: string, orderedDefinitions: readonly FieldDefinition[]): Promise<FieldDefinition[]>;
  abstract remove(entityTypeId: string, fieldDefinitionId: string): Promise<void>;
}
