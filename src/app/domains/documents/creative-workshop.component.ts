import {uiText} from '../../shared/i18n/ui-locale';
import { NgTemplateOutlet } from '@angular/common';
import { SIMPLE_WORKSHOP_FIELDS } from '../../core/experience-presentation.policy';
import { AdvancedSectionComponent } from '../../shared/components/advanced-section.component';
import {ChangeDetectionStrategy,Component,computed,effect,inject,input,output,signal,untracked} from '@angular/core';
import {RouterLink} from '@angular/router';
import {ProgressionAccessService} from '../gamification/progression-access.service';
import type {CreativeWorkshopFeature} from '../gamification/creative-workshop-features';
import {CREATIVE_WORKSHOP_CATALOG,WORKSHOP_NUMBER_BOUNDS} from './creative-workshop.catalog';
import {runCreativeWorkshop,workshopDefaults,workshopResultText,type WorkshopResult} from './creative-workshop.models';
import {writerToolState,type WriterToolState} from './writing-reward-tools.models';

@Component({selector:'app-creative-workshop',standalone:true,imports:[NgTemplateOutlet,AdvancedSectionComponent, RouterLink],changeDetection:ChangeDetectionStrategy.OnPush,
 template:`<section class="workshop" [attr.data-workshop]="feature()" [attr.aria-label]="tr('Taller creativo')">
  <p>{{definition().description}}</p>
  @if(!access.has(feature())) {<p>{{access.requirement(feature())}} · <a routerLink="/recompensas" [queryParams]="{vista:'tienda'}">{{ tr('Tienda de Tinta') }}</a></p>}
  @else {
   @if(definition().fields.length) {<p class="hint">{{ tr('Los campos iniciales son ejemplos editables. Se guardan en este documento, no en el canon.') }}</p>
    <ng-template #fieldInput let-field>
     <label>{{field.label}}<input [type]="field.type" maxlength="300" [value]="fieldValue(field.key)" (input)="changeField(field.key,$event)" [attr.data-field]="field.key" [attr.min]="bounds[field.key]?.min ?? null" [attr.max]="bounds[field.key]?.max ?? null" [attr.step]="bounds[field.key]?.step ?? null" />
      @if(field.type==='number') {<small class="hint">{{bounds[field.key].min}}–{{bounds[field.key].max}}</small>}
     </label>
    </ng-template>
    <div class="fields">@for(field of simpleFields();track field.key) {<ng-container [ngTemplateOutlet]="fieldInput" [ngTemplateOutletContext]="{$implicit:field}" />}</div>
    @if(advancedFields().length){<scr-advanced-section [label]="tr('Ajustar opciones del taller')"><div class="fields">@for(field of advancedFields();track field.key){<ng-container [ngTemplateOutlet]="fieldInput" [ngTemplateOutletContext]="{$implicit:field}" />}</div></scr-advanced-section>}
   }
   <div class="actions"><button type="button" (click)="calculate()">{{result()?tr('Actualizar resultado'):tr('Calcular / crear resultado')}}</button>
    @if(definition().fields.length) {<button type="button" (click)="reset()">{{ tr('Restablecer ejemplos') }}</button>}
   </div>
   @if(result();as value) {
    <p class="hint">{{value.notice}}</p>
    @if(value.partial) {<p role="status">{{ tr('Muestra parcial: límite de 100.000 caracteres y/o del análisis indicado. No representa todo el documento.') }}</p>}
    @if(value.lines.length) {<ul class="results">@for(line of value.lines;track $index) {<li>{{line}}</li>}</ul>
     <div class="actions"><button type="button" (click)="copy()">{{ tr('Copiar resultado') }}</button><button type="button" (click)="append()">{{ tr('Añadir a notas') }}</button></div>
    }
   }
   <p class="hint">{{ tr('No se cambia tu manuscrito, XP, Tinta, entidades ni findings. Los resultados de texto se recalculan solo al pulsar.') }}</p>
  }
  @if(notice()) {<p role="status">{{tr(notice())}}</p>}
 </section>`,
 styles:[`:host{display:block}.workshop{overflow-wrap:anywhere}.fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.fields label{display:block;font-size:.9rem}input{display:block;box-sizing:border-box;width:100%;min-height:44px;margin-top:6px;padding:8px;border:1px solid var(--scr-border);border-radius:8px;background:var(--scr-bg);color:var(--scr-text-primary);font:inherit}.actions{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}button,a{min-height:44px;padding:8px 12px;border:1px solid var(--scr-border);border-radius:8px;background:var(--scr-panel-strong);color:var(--scr-text-primary);font:inherit}a{color:var(--scr-primary)}button:focus-visible,a:focus-visible,input:focus-visible{outline:2px solid var(--scr-primary);outline-offset:2px}.hint{color:var(--scr-text-secondary);font-size:.85rem}.results{max-height:360px;overflow:auto;padding-left:22px}.results li{margin:8px 0}@media(max-width:480px){.fields{grid-template-columns:minmax(0,1fr)}}`]})
export class CreativeWorkshopComponent {
  readonly tr = uiText;

 readonly access=inject(ProgressionAccessService);
 readonly feature=input.required<CreativeWorkshopFeature>();readonly state=input<WriterToolState>(writerToolState(null));readonly text=input('');readonly words=input(0);readonly notes=input('');
 readonly stateChange=output<WriterToolState>();readonly notesChange=output<string>();
 readonly definition=computed(()=>CREATIVE_WORKSHOP_CATALOG[this.feature()]);readonly result=signal<WorkshopResult|null>(null);readonly notice=signal('');
 readonly simpleFields=computed(()=>{const keys=SIMPLE_WORKSHOP_FIELDS[this.feature()];return keys?this.definition().fields.filter(f=>keys.includes(f.key)):this.definition().fields.slice(0,6);});
 readonly advancedFields=computed(()=>this.definition().fields.filter(f=>!this.simpleFields().includes(f)));
 readonly bounds=WORKSHOP_NUMBER_BOUNDS;
 private seed=0;
 constructor(){effect(()=>{this.feature();this.state();this.text();untracked(()=>{this.result.set(null);this.notice.set('');});});}
 fieldValue(key:string):string{return this.state().workshops[this.feature()]?.[key]??workshopDefaults(this.feature())[key]??'';}
 changeField(key:string,event:Event):void {
  if(!this.access.has(this.feature())||!this.definition().fields.some(field=>field.key===key))return;
  const value=(event.target as HTMLInputElement).value.slice(0,300);
  const workshops={...this.state().workshops,[this.feature()]:{...workshopDefaults(this.feature()),...this.state().workshops[this.feature()],[key]:value}};
  this.stateChange.emit(writerToolState({...this.state(),workshops}));this.result.set(null);
 }
 reset():void{if(!this.access.has(this.feature()))return;this.stateChange.emit(writerToolState({...this.state(),workshops:{...this.state().workshops,[this.feature()]:workshopDefaults(this.feature())}}));this.result.set(null);}
 calculate():void {
  if(!this.access.has(this.feature()))return;
  this.result.set(runCreativeWorkshop(this.feature(),this.state().workshops[this.feature()]??{},this.text(),this.seed++,this.words()));this.notice.set('');
 }
 append():void{
  const result=this.result();if(!this.access.has(this.feature())||!result?.lines.length)return;
  const next=(this.notes()+'\n\nTaller creativo (propuesta / cálculo local, no canon):\n'+workshopResultText(result)).trim();
  if(next.length>10000){this.notice.set(uiText("Superaría 10.000 caracteres de notas. No se recortó ni reemplazó nada; puedes copiar el resultado."));return;}
  this.notesChange.emit(next);this.notice.set(uiText("Añadido por tu solicitud a las notas existentes."));
 }
 async copy():Promise<void>{if(!this.access.has(this.feature())||!this.result()?.lines.length)return;try{await navigator.clipboard.writeText(workshopResultText(this.result()!));this.notice.set(uiText("Resultado copiado."));}catch{this.notice.set(uiText("No se pudo copiar; puedes seleccionar el resultado."));}}
}
