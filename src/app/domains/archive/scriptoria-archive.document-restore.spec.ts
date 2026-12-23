import { Injector, runInInjectionContext } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';

import { ProjectRepository, SessionService } from '../../core/services';
import { DocumentRepository } from '../../data/repositories/document.repository';
import { EntityRepository } from '../../data/repositories/entity.repository';
import { PlotRepository } from '../../data/repositories/plot.repository';
import { QuickIdeaRepository } from '../../data/repositories/quick-idea.repository';
import { RelationRepository } from '../../data/repositories/relation.repository';
import { TimelineRepository } from '../../data/repositories/timeline.repository';
import { ProjectExportService } from '../export/project-export.service';
import { CanonicalProject } from './scriptoria-archive.models';
import { ScriptoriaArchiveService } from './scriptoria-archive.service';
import { OfflineStoreService } from '../offline/offline-store.service';

describe('real .scriptoria document restore path', () => {
  it('creates and saves the full canonical document contract', async () => {
    const contentJson = {
      type: 'doc',
      content: [{ type: 'scene', attrs: { slugline: 'INT. ARCHIVO - NOCHE' } }],
    };
    const metadata = {
      specializedEditor: { kind: 'SCREENPLAY', act: 2, sceneNumber: 7 },
      role: 'OPENING_SCENE',
      secret: 'La llave ya estaba allí.',
    };
    const canonical: CanonicalProject = {
      identity: {
        title: 'Obra recuperada', tagline: '', description: '', projectType: 'SCRIPT',
        primaryGenre: '', secondaryGenres: [], writingLocale: 'es-CO',
      },
      dna: null,
      manuscript: [{
        key: 'd1', parentKey: null, kind: 'SCENE', title: 'Escena 7',
        synopsis: 'La revelación', text: 'La puerta se abre.', contentJson, metadata,
        status: 'REVISION', writingStatus: 'IN_REVIEW', order: 7, wordCount: 4,
        estimatedReadingMinutes: 1,
      }],
      encyclopedia: [], relationships: [], timeline: [], plot: [], notes: [],
    };
    const created = {
      id: 'restored-document', projectId: 'restored-project', parentId: null,
      documentType: 'SCENE', title: 'Escena 7', summary: 'La revelación',
      contentJson: {}, plainText: '', status: 'DRAFT', writingStatus: 'DRAFT',
      position: 0, wordCount: 0, estimatedReadingMinutes: 0, metadata, version: 1,
      createdAt: new Date(), updatedAt: new Date(),
    };
    const projects = {
      create: vi.fn().mockResolvedValue('restored-project'),
      mergeConfig: vi.fn().mockResolvedValue(undefined),
    };
    const documents = {
      create: vi.fn().mockResolvedValue(created),
      save: vi.fn().mockResolvedValue({ ...created, version: 2 }),
    };
    const injector = Injector.create({ providers: [
      { provide: ProjectRepository, useValue: projects },
      { provide: ProjectExportService, useValue: {} },
      { provide: OfflineStoreService, useValue: {list:async()=>[]} },
      { provide: DocumentRepository, useValue: documents },
      { provide: EntityRepository, useValue: {} },
      { provide: RelationRepository, useValue: {} },
      { provide: QuickIdeaRepository, useValue: {} },
      { provide: TimelineRepository, useValue: {} },
      { provide: PlotRepository, useValue: {} },
      { provide: SessionService, useValue: { user: () => ({ id: 'writer-1' }) } },
    ] });
    const service = runInInjectionContext(injector, () => new ScriptoriaArchiveService());

    const report = await service.import(canonical);

    expect(report.complete).toBe(true);
    expect(documents.create).toHaveBeenCalledWith(expect.objectContaining({
      projectId: 'restored-project', documentType: 'SCENE', title: 'Escena 7', metadata,
    }));
    expect(documents.save).toHaveBeenCalledWith(expect.objectContaining({
      documentId: 'restored-document',
      title: 'Escena 7',
      summary: 'La revelación',
      plainText: 'La puerta se abre.',
      contentJson,
      status: 'REVISION',
      writingStatus: 'IN_REVIEW',
      metadata,
    }));
  });
});
