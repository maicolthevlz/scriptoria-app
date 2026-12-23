import type { AssistantMemory, UpsertAssistantMemory } from '../../domains/assistant/assistant-memory.models';

export abstract class AssistantMemoryRepository {
  abstract list(projectId: string): Promise<AssistantMemory[]>;
  abstract upsert(input: UpsertAssistantMemory): Promise<AssistantMemory>;
  abstract archive(projectId: string, id: string): Promise<void>;
}

