import {uiText} from '../../shared/i18n/ui-locale';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { IonContent, IonSpinner } from '@ionic/angular/standalone';

import { ProjectRepository, humanError } from '../../core/services';
import { DocumentRepository } from '../../data/repositories/document.repository';
import { resolveDocumentExperienceRoute } from '../writing-engine/editor-experience-routing';
import { resolveEditorExperience } from '../writing-engine/editor-experience.models';
import { isProgressionFeature } from '../gamification/progression-catalog';

@Component({
  standalone: true,
  imports: [CommonModule, IonContent, IonSpinner],
  template: `
    <ion-content [fullscreen]="true">
      <div class="page center entry-page">
        <ion-spinner *ngIf="!error()" [attr.aria-label]="tr('Abriendo editor')" />
        <p class="error" *ngIf="error()">{{ tr(error()) }}</p>
      </div>
    </ion-content>
  `,
  styles: [`
    .entry-page { min-height: 55vh; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DocumentExperienceEntryPage implements OnInit {
  readonly tr = uiText;

  readonly error = signal('');

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly projects = inject(ProjectRepository);
  private readonly documents = inject(DocumentRepository);

  async ngOnInit(): Promise<void> {
    const projectId = this.route.snapshot.paramMap.get('projectId') ?? '';
    const documentId = this.route.snapshot.paramMap.get('documentId') ?? '';
    if (!projectId || !documentId) {
      this.error.set(uiText("No se pudo identificar el documento."));
      return;
    }

    try {
      const [projectResult, document] = await Promise.all([
        this.projects.get(projectId),
        this.documents.get(projectId, documentId),
      ]);
      const project = projectResult.project;
      const experience = resolveEditorExperience({
        projectType: project.projectType,
        formatKey: project.formatKey,
        templateId: project.templateId,
        writingProfile: project.writingProfile,
        editorExperience: project.editorExperience,
      });
      const target = resolveDocumentExperienceRoute({
        projectId,
        documentId,
        documentType: document.documentType,
        parentId: document.parentId,
        experienceKey: experience.key,
      });

      await this.router.navigate(target.commands, {
        queryParams: {...target.queryParams,...(isProgressionFeature(this.route.snapshot.queryParamMap.get('herramienta')) ? {herramienta:this.route.snapshot.queryParamMap.get('herramienta')} : {})},
        replaceUrl: true,
      });
    } catch (error) {
      this.error.set(humanError(error));
    }
  }
}
