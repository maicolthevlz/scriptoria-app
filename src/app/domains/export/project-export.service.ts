import { Injectable } from '@angular/core';
import { uiText } from '../../shared/i18n/ui-locale';
import { ProjectRepository } from '../../core/services';
import { ProjectExportRepository } from '../../data/repositories/project-export.repository';
import {
  ProjectExportBundle, projectBundleToMarkdown,
  projectExportFileBase,
} from './project-export.models';

@Injectable({ providedIn: 'root' })
export class ProjectExportService {
  constructor(
    private readonly projects: ProjectRepository,
    private readonly exports: ProjectExportRepository,
  ) {}

  async loadBundle(projectId:string):Promise<ProjectExportBundle>{
    const [{ project, modules }, data] = await Promise.all([
      this.projects.get(projectId),
      this.exports.loadProjectData(projectId),
    ]);

    const portableProject={...project,coverUrl:null,representativeImageUrl:null};
    return {
      format:'scriptoria-project',
      version:3,
      exportedAt:new Date().toISOString(),
      project:portableProject,
      modules,
      definitions:{entityTypes:data.entityTypes,fields:data.fields},
      entities:data.entities,
      documents:data.documents,
      documentVersions:data.documentVersions,
      writing:{sessions:data.writingSessions,revisionMarks:data.revisionMarks},
      media:{
        binaryFilesIncluded:false,
        restoreNote:uiText('Este respaldo conserva metadatos y rutas privadas de almacenamiento. Los archivos binarios del bucket project-media no están incluidos.'),
         assets:data.mediaAssets,
       },
      ideas:data.ideas,
      timeline:{events:data.events,participations:data.participations,continuityStates:data.continuityStates},
      plot:{threads:data.threads,beats:data.beats,entityLinks:data.threadEntities},
      relations:{entities:data.entityRelations,documents:data.documentRelations},
    };
  }

  async downloadJson(projectId:string):Promise<void>{const {withoutPrivateAnchoredNotes}=await import('./private-annotations-export');const bundle=withoutPrivateAnchoredNotes(await this.loadBundle(projectId));this.downloadBlob(new Blob([JSON.stringify(bundle,null,2)],{type:'application/json;charset=utf-8'}),`${projectExportFileBase(bundle.project.title)}.json`);}
  async downloadMarkdown(projectId:string):Promise<void>{const bundle=await this.loadBundle(projectId);this.downloadBlob(new Blob([projectBundleToMarkdown(bundle)],{type:'text/markdown;charset=utf-8'}),`${projectExportFileBase(bundle.project.title)}.md`);}
  async downloadPdf(projectId:string):Promise<void>{const bundle=await this.loadBundle(projectId);const {jsPDF: JsPdfClass}=await import('jspdf');const pdf=new JsPdfClass({unit:'mm',format:'a4'});const margin=17;const width=210-margin*2;let y=18;
    const ensure=(height:number)=>{if(y+height>281){pdf.addPage();y=18;}};
    for(const sourceLine of projectBundleToMarkdown(bundle).split('\n')){const line=sourceLine.trimEnd();if(line==='```json'||line==='```')continue;if(!line.trim()){y+=2.5;continue;}const heading=/^(#{1,6})\s+(.+)$/u.exec(line);const level=heading?heading[1].length:0;const text=this.pdfText(heading?heading[2]:line);const fontSize=level?Math.max(11,23-level*2):9.5;const lineHeight=level?fontSize*.47:4.3;pdf.setFont('helvetica',level?'bold':'normal');pdf.setFontSize(fontSize);const wrapped=pdf.splitTextToSize(text,width) as string[];ensure(wrapped.length*lineHeight+2);for(const row of wrapped){ensure(lineHeight);pdf.text(row,margin,y);y+=lineHeight;}y+=level?2.5:1;}
    pdf.setProperties({title:bundle.project.title,subject:uiText('Proyecto narrativo exportado desde Scriptoria'),creator:'Scriptoria'});pdf.save(`${projectExportFileBase(bundle.project.title)}.pdf`);
  }

  private downloadBlob(blob:Blob,fileName:string):void{const url=URL.createObjectURL(blob);const anchor=document.createElement('a');anchor.href=url;anchor.download=fileName;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  private pdfText(value:string):string{return value.replace(/^[-*]\s+/u,'- ').replace(/\*\*|__|`/gu,'').replaceAll('→','->').replaceAll('—','-').replaceAll('·','-');}
}
