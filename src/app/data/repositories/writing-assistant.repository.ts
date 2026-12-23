import {
  WritingAssistantRequest,
  WritingAssistantResponse,
} from '../../domains/assistant/writing-assistant.models';
import type { AssistantProviderStatus } from '../../domains/assistant/assistant-provider-status';

/** Data boundary for creative assistance. No provider SDK leaks into the UI. */
export abstract class WritingAssistantRepository {
  abstract assist(request: WritingAssistantRequest, signal?: AbortSignal): Promise<WritingAssistantResponse>;
  abstract providerStatus(): Promise<AssistantProviderStatus>;
  reportResponse(_requestId: string, _reason: string, _detail: string): Promise<void> {
    return Promise.reject(new Error('Reporting is unavailable.'));
  }
}
