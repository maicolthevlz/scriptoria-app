import { MediaStorageTarget } from '../../domains/media/media-storage.port';

export interface ProjectModuleMediaAsset extends MediaStorageTarget {}

/** Database boundary for module-specific mutations and maintenance. */
export abstract class ProjectModuleDataRepository {
  abstract appendModule(projectId: string, moduleData: Record<string, unknown>): Promise<string>;
  abstract createCustomModule(projectId: string, moduleData: Record<string, unknown>, fieldsData: readonly Record<string, unknown>[]): Promise<string>;
  abstract getEntityTypeSingularName(projectId: string, entityTypeId: string): Promise<string | null>;
  abstract applyProjectTemplate(projectId: string, templateId: string, modulesData: readonly object[]): Promise<void>;
  abstract deleteCustomModule(projectId: string, moduleId: string): Promise<void>;
  abstract updateTemplateConfig(projectId: string, templateConfig: Record<string, unknown>): Promise<void>;
  abstract bindEntityType(projectId: string, moduleId: string, entityTypeId: string, config: Record<string, unknown>): Promise<boolean>;
  abstract listMediaForEntityType(projectId: string, entityTypeId: string): Promise<ProjectModuleMediaAsset[]>;
  abstract cleanupModuleMedia(projectId: string, assets: readonly ProjectModuleMediaAsset[]): Promise<readonly unknown[]>;
}
