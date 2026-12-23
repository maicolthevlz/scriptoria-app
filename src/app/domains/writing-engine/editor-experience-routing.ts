import { DocumentType } from '../documents/document.models';
import { EditorExperienceKey } from './editor-experience.models';

export interface DocumentExperienceRouteInput {
  readonly projectId: string;
  readonly documentId: string;
  readonly documentType: DocumentType;
  readonly parentId: string | null;
  readonly experienceKey: EditorExperienceKey;
}

export interface DocumentExperienceRoute {
  readonly commands: readonly string[];
  readonly queryParams?: Readonly<Record<string, string>>;
}

const MANGA_TYPES: readonly DocumentType[] = ['ARC', 'VOLUME', 'CHAPTER', 'PAGE', 'PANEL'];

export function resolveDocumentExperienceRoute(input: DocumentExperienceRouteInput): DocumentExperienceRoute {
  if ((input.experienceKey === 'MANGA' || input.experienceKey === 'COMIC') && MANGA_TYPES.includes(input.documentType)) {
    if (input.documentType === 'PANEL') {
      return { commands: ['/projects', input.projectId, 'manga', input.documentId] };
    }

    return {
      commands: ['/projects', input.projectId, 'manga'],
      queryParams: { parentId: input.documentId },
    };
  }

  return { commands: ['/projects', input.projectId, 'documents', input.documentId, 'write'] };
}
