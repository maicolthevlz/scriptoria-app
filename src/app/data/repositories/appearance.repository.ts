import { AppearanceOption, CharacterAppearance } from '../../domains/appearances/appearance.models';

export abstract class AppearanceRepository {
  abstract listForEntity(projectId: string, entityId: string): Promise<CharacterAppearance[]>;
  abstract listDocumentOptions(projectId: string): Promise<AppearanceOption[]>;
  abstract listEventOptions(projectId: string): Promise<AppearanceOption[]>;
  abstract linkDocument(projectId: string, documentId: string, entityId: string, role: string): Promise<void>;
  abstract unlinkDocument(projectId: string, linkId: string): Promise<void>;
  abstract linkEvent(projectId: string, eventId: string, entityId: string, role: string): Promise<void>;
  abstract unlinkEvent(projectId: string, eventId: string, entityId: string, role: string): Promise<void>;
}
