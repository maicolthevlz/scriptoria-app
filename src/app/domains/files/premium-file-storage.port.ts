import { ProjectFile, PremiumStorageUsage } from './premium-file-storage.models';

/** Application boundary for Premium project files stored in private R2. */
export abstract class PremiumFileStoragePort {
  abstract list(projectId: string): Promise<readonly ProjectFile[]>;
  abstract usage(): Promise<PremiumStorageUsage | null>;
  abstract upload(projectId: string, file: File): Promise<ProjectFile>;
  abstract downloadUrl(fileId: string): Promise<string>;
  abstract download(fileId: string): Promise<Blob>;
  abstract remove(fileId: string): Promise<void>;
}
