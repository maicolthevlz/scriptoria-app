export type ProjectFileStatus =
  | 'PENDING'
  | 'AVAILABLE'
  | 'DELETE_PENDING'
  | 'DELETED'
  | 'REJECTED';

export const MAX_PROJECT_FILE_BYTES = 5 * 1024 * 1024;

export interface ProjectFile {
  readonly id: string;
  readonly projectId: string;
  readonly filename: string;
  readonly extension: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly status: ProjectFileStatus;
  readonly createdAt: Date;
  readonly completedAt: Date | null;
}

export interface PremiumStorageUsage {
  readonly usedBytes: number;
  readonly quotaBytes: number;
}

export interface PremiumFileUploadTicket {
  readonly fileId: string;
  readonly intentId: string;
  readonly uploadUrl: string;
  readonly contentType: string;
  readonly expiresAt: Date;
}

export class PremiumFileStorageError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = 'PremiumFileStorageError';
  }
}
