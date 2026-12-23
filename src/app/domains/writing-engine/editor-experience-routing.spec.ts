import { describe, expect, it } from 'vitest';

import { resolveDocumentExperienceRoute } from './editor-experience-routing';

describe('document experience routing', () => {
  it('routes manga page documents into the manga studio context', () => {
    expect(resolveDocumentExperienceRoute({
      projectId: 'project-1',
      documentId: 'page-3',
      documentType: 'PAGE',
      parentId: 'chapter-1',
      experienceKey: 'MANGA',
    })).toEqual({
      commands: ['/projects', 'project-1', 'manga'],
      queryParams: { parentId: 'page-3' },
    });
  });

  it('routes manga panels to their panel detail editor', () => {
    expect(resolveDocumentExperienceRoute({
      projectId: 'project-1',
      documentId: 'panel-2',
      documentType: 'PANEL',
      parentId: 'page-3',
      experienceKey: 'MANGA',
    })).toEqual({
      commands: ['/projects', 'project-1', 'manga', 'panel-2'],
    });
  });

  it('keeps prose and unfinished experiences on the legacy writing surface', () => {
    expect(resolveDocumentExperienceRoute({
      projectId: 'project-1',
      documentId: 'chapter-1',
      documentType: 'CHAPTER',
      parentId: null,
      experienceKey: 'NOVEL',
    })).toEqual({
      commands: ['/projects', 'project-1', 'documents', 'chapter-1', 'write'],
    });
  });
});
