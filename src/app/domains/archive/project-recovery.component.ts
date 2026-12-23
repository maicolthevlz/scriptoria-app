import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, OnInit, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ProjectRecoveryService } from './project-recovery.service';
import { RecoveryJob } from './project-recovery-restore';
import { ProjectRecoveryBackup } from './project-recovery-backup';

@Component({selector:'app-project-recovery',standalone:true,imports:[RouterLink],changeDetection:ChangeDetectionStrategy.OnPush,
 template:`<section class="scr-panel" aria-labelledby="integral-backup-title">
  <h2 id="integral-backup-title">{{ tr('Respaldo integral con imágenes') }}</h2>
  <p>{{ tr('Conserva manuscrito, fichas, campos, relaciones, cronología, tramas, historial de capítulos e imágenes en una copia privada. La restauración crea otra obra y comprueba su contenido.') }}</p>
  <p>{{ tr('Crear una copia actual requiere conexión. Puedes abrir y comprobar un respaldo guardado sin internet; publicar la obra recuperada en tu cuenta requiere conexión.') }}</p>
  <p>{{ tr('Incluye etiquetas, canon y decisiones narrativas. Los archivos adjuntos Premium se respaldan por separado. Los permisos y enlaces compartidos no se trasladan a la obra recuperada.') }}</p>
  <div class="actions">@if(projectId()){<button class="scr-button" [disabled]="busy()" (click)="create()">{{ tr('Crear respaldo integral') }}</button>}
   <label class="scr-button is-secondary">{{ tr('Abrir respaldo integral') }}<input [attr.aria-label]="tr('Abrir respaldo integral')" type="file" accept=".json" [disabled]="busy()" (change)="open($event)" /></label></div>
  @if(error()){<p role="alert">{{tr(error())}}</p>}@if(status()){<p role="status">{{tr(status())}}</p>}
  @for(job of jobs();track job.id){<article><h3>{{title(job)}}</h3><p>{{stateLabel(job)}} · {{job.backup.createdAt}}</p>
   <div class="actions"><button class="scr-button is-ghost" [disabled]="busy()" (click)="inspect(job)">{{ tr('Abrir y verificar copia') }}</button>
   <button class="scr-button is-ghost" [disabled]="busy()" (click)="download(job)">{{ tr('Descargar esta copia') }}</button>
   <button class="scr-button" [disabled]="busy()" (click)="restore(job)">{{job.state==='RESTORING'?tr('Reanudar restauración'):job.state==='VERIFIED'?tr('Restaurar otra copia'):tr('Restaurar en mi cuenta')}}</button>
   <button class="scr-button is-ghost" [disabled]="busy()" (click)="remove(job)">{{ tr('Eliminar copia local') }}</button>
   @if(job.state==='VERIFIED'){<a class="scr-button is-ghost" [routerLink]="['/projects',job.projectId]">{{ tr('Abrir obra restaurada') }}</a>}</div></article>}
  @if(view();as backup){<div class="recovered"><h3>{{ tr('Copia comprobada: {p0}', {p0: (backup.snapshot.project['title'])}) }}</h3>
   <p>{{ tr('{p0} capítulos y escenas · {p1} fichas · {p2} relaciones · {p3} imágenes', {p0: (backup.snapshot.tables.documents.length), p1: (backup.snapshot.tables.entities.length), p2: (backup.snapshot.tables.entity_relations.length), p3: (backup.images.length)}) }}</p>
   @for(doc of backup.snapshot.tables.documents;track doc['id']){<article><h4>{{doc['title']}}</h4><p class="manuscript">{{doc['plain_text']}}</p></article>}
   @for(entity of backup.snapshot.tables.entities;track entity['id']){<article><h4>{{entity['name']}}</h4><p>{{entity['summary']}}</p></article>}
   @for(image of backup.images;track image.id){<img [src]="'data:'+image.mime+';base64,'+image.base64" [alt]="tr('Imagen recuperada del respaldo')" />}
   @if(backup.localCopies?.length || backup.pendingImages?.length){<h3>{{ tr('Trabajo local sin confirmar') }}</h3><p>{{ tr('Estas copias se conservan aparte para comparar y recuperar. No sustituyen automáticamente capítulos ni fichas.') }}</p>
    @for(copy of backup.localCopies;track $index){<article><h4>{{copy['title']}}</h4><pre class="manuscript">{{localContent(copy)}}</pre></article>}
    @for(image of backup.pendingImages;track image.id){<img [src]="'data:'+image.mime+';base64,'+image.base64" [alt]="tr('Imagen local pendiente recuperada')" />}}
  </div>}
 </section>`,styles:[`:host{display:block;margin-block:1.5rem}section{padding:1.25rem}article{border-top:1px solid var(--scr-border,#aaa4);padding-block:1rem}.actions{display:flex;gap:.75rem;flex-wrap:wrap}input{max-width:100%;display:block}img{max-width:100%;max-height:20rem}.manuscript{white-space:pre-wrap;overflow-wrap:anywhere}`]})
export class ProjectRecoveryComponent implements OnInit {
  readonly tr = uiText;

 readonly projectId=input.required<string>();private readonly service=inject(ProjectRecoveryService);
 readonly jobs=signal<RecoveryJob[]>([]);readonly busy=signal(false);readonly error=signal('');readonly status=signal('');readonly view=signal<ProjectRecoveryBackup|null>(null);
 async ngOnInit(){try{await this.refresh();}catch{this.error.set(uiText("No se pudo abrir el almacén de respaldos del dispositivo. Conserva el archivo externo y vuelve a intentarlo."));}}
 private async refresh(){this.jobs.set(await this.service.jobs());}
 title(job:RecoveryJob){return String(job.backup.snapshot.project['title']??'Obra recuperable');}
 localContent(copy:Record<string,unknown>){return JSON.stringify(copy['payload'],null,2);}
 stateLabel(job:RecoveryJob){return job.state==='VERIFIED'?'Restauración verificada':job.state==='RESTORING'?'Restauración interrumpida o pendiente':'Copia local disponible';}
 private async run(action:()=>Promise<void>){if(this.busy())return;this.busy.set(true);this.error.set('');this.status.set('');try{await action();}catch(e){this.error.set(e instanceof Error?e.message:'No se pudo completar la recuperación. Conserva el archivo y reintenta.');}finally{try{await this.refresh();}catch{if(!this.error())this.error.set(uiText("No se pudo comprobar el almacén local. Conserva el archivo externo."));}this.busy.set(false);}}
 create(){return this.run(async()=>{await this.service.download(this.projectId());this.status.set(uiText("Copia creada y guardada localmente. Conserva también el archivo fuera de este dispositivo. Su recuperación se verificará al restaurar."));});}
 open(event:Event){const input=event.target as HTMLInputElement,file=input.files?.[0];input.value='';if(!file)return;return this.run(async()=>{const backup=await this.service.read(file);await this.service.stage(backup);this.view.set(backup);this.status.set(uiText("Integridad del archivo e imágenes comprobada. Puedes leer esta copia sin conexión."));});}
 inspect(job:RecoveryJob){return this.run(async()=>{this.view.set(await this.service.verifyLocal(job));this.status.set(uiText("Copia local e imágenes verificadas."));});}
 download(job:RecoveryJob){return this.run(async()=>this.service.downloadPackage(await this.service.verifyLocal(job)));}
 restore(job:RecoveryJob){return this.run(async()=>{const result=job.state==='VERIFIED'?await this.service.restoreAnother(job):await this.service.restore(job);this.status.set('Restauración verificada: '+result.records+' registros y '+result.images+' imágenes. La obra original se conservó.');});}
 remove(job:RecoveryJob){if(!globalThis.confirm(uiText("¿Eliminar esta copia del dispositivo? Conserva antes un archivo externo. No se borrará la obra de tu cuenta.")))return;return this.run(async()=>{await this.service.removeLocal(job);this.view.set(null);this.status.set(uiText("Copia local eliminada."));});}
}
