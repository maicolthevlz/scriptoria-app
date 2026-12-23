import { Injectable } from '@angular/core';

import { Project } from '../../shared/models';
import { WritingWorkspaceConfig, resolveWritingProfile, workspaceFor } from './writing-engine.models';

/** Shared decision point; future workspace components compose from this config. */
@Injectable({ providedIn: 'root' })
export class WritingEngineService {
  workspaceFor(project: Pick<Project, 'projectType' | 'writingProfile'>): WritingWorkspaceConfig {
    return workspaceFor(project.writingProfile ?? resolveWritingProfile({ projectType: project.projectType }));
  }
}
