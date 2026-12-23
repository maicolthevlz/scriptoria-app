import { ConnectionWorkspace, ProjectConnection } from '../../domains/connections/connection.models';

export abstract class ConnectionRepository {
  abstract workspace(projectId: string): Promise<ConnectionWorkspace>;
  abstract connectEntities(input: { projectId: string; sourceId: string; targetId: string; relationType: string; forwardLabel: string; reverseLabel?: string; description?: string; strength?: number }): Promise<ProjectConnection>;
  abstract connectDocument(input: { projectId: string; entityId: string; documentId: string; role: string }): Promise<ProjectConnection>;
  abstract connectEvent(input: { projectId: string; entityId: string; eventId: string; role: string }): Promise<ProjectConnection>;
  abstract remove(projectId: string, connection: Pick<ProjectConnection, 'id' | 'kind'>): Promise<void>;
}
