import {
  ProjectExportBeat,
  ProjectExportDocument,
  ProjectExportDocumentVersion,
  ProjectExportEntity,
  ProjectExportEntityRelation,
  ProjectExportEntityTypeDefinition,
  ProjectExportEvent,
  ProjectExportFieldDefinition,
  ProjectExportIdea,
  ProjectExportLink,
  ProjectExportMediaAsset,
  ProjectExportThread,
} from '../../domains/export/project-export.models';

/** Raw project-scoped records required to build a portable export. */
export interface ProjectExportData {
  readonly entityTypes: ProjectExportEntityTypeDefinition[];
  readonly fields: ProjectExportFieldDefinition[];
  readonly entities: ProjectExportEntity[];
  readonly documents: ProjectExportDocument[];
  readonly documentVersions: ProjectExportDocumentVersion[];
  readonly mediaAssets: ProjectExportMediaAsset[];
  readonly ideas: ProjectExportIdea[];
  readonly events: ProjectExportEvent[];
  readonly participations: ProjectExportLink[];
  readonly continuityStates: ProjectExportLink[];
  readonly threads: ProjectExportThread[];
  readonly beats: ProjectExportBeat[];
  readonly threadEntities: ProjectExportLink[];
  readonly entityRelations: ProjectExportEntityRelation[];
  readonly documentRelations: ProjectExportLink[];
  readonly writingSessions: ProjectExportLink[];
  readonly revisionMarks: ProjectExportLink[];
}

/** Data boundary for exports; domain code must not assemble Supabase queries. */
export abstract class ProjectExportRepository {
  abstract loadProjectData(projectId: string): Promise<ProjectExportData>;
}
