import {uiText} from '../../shared/i18n/ui-locale';
import {ChangeDetectionStrategy,Component,computed,effect,input,output,signal} from '@angular/core';
import type {RichReplacePreview} from './rich-replace-preview';
@Component({selector:'app-replacement-preview',standalone:true,changeDetection:ChangeDetectionStrategy.OnPush,
 template:`<section class="preview" [attr.aria-label]="tr('Vista previa de reemplazo')">
 <header><h4>{{ tr('Revisa antes de reemplazar') }}</h4><p>{{ tr('Solo documento actual. Referencias confirmadas y elementos atómicos protegidos; no atraviesa bloques ni cambios de formato.') }}</p></header>
 @if(preview().error){<p role="alert">{{preview().error}}</p>}
 @else{
 <div class="toolbar"><strong>{{ tr('{p0} coincidencias · {p1} seleccionadas', {p0: (preview().rows.length), p1: (selected().size)}) }}</strong><button type="button" (click)="all(true)">{{ tr('Seleccionar todas') }}</button><button type="button" (click)="all(false)">{{ tr('Ninguna') }}</button></div>
 @for(row of pageRows();track row.index){<article><label><input type="checkbox" [checked]="selected().has(row.index)" (change)="toggle(row.index)"/>{{ tr('Coincidencia {p0}', {p0: (row.index+1)}) }}</label><div class="comparison"><div><small>{{ tr('ANTES') }}</small><pre>{{row.before}}</pre></div><div><small>{{ tr('DESPUÉS') }}</small><pre>{{row.after}}</pre></div></div></article>}
 @if(preview().rows.length>20){<nav [attr.aria-label]="tr('Páginas de coincidencias')"><button type="button" [disabled]="page()===0" (click)="page.set(page()-1)">{{ tr('Anterior') }}</button><span>{{page()+1}} / {{pages()}}</span><button type="button" [disabled]="page()+1>=pages()" (click)="page.set(page()+1)">{{ tr('Siguiente') }}</button></nav>}
 <p>{{ tr('Una sola operación deshacible desde el editor. Si cambia el documento, vuelve a preparar la vista previa.') }}</p><button type="button" class="confirm" [disabled]="!selected().size" (click)="confirmed.emit(selection())">{{ tr('Confirmar {p0} reemplazos', {p0: (selected().size)}) }}</button>
 }
 @if(preview().skippedReferences){<p>{{ tr('{p0} fragmentos con referencias confirmadas excluidos.', {p0: (preview().skippedReferences)}) }}</p>}
 </section>`,
 styles:[`:host{display:block;min-width:0}.preview{margin:12px 0;padding:12px;border:1px solid var(--scr-violet-strong);border-radius:12px;background:var(--scr-bg-sunken);color:var(--scr-text-primary)}h4{font:22px Georgia,serif;margin:4px 0}p,small{font-size:12px;color:var(--scr-text-secondary);line-height:1.6}.toolbar,nav{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:12px 0}button{min-height:44px;padding:8px 12px;color:inherit;background:var(--scr-panel-strong);border:1px solid var(--scr-violet-strong);border-radius:7px;cursor:pointer}button:disabled{opacity:.5}.confirm{background:var(--scr-accent);color:var(--scr-text-on-accent)}article{padding:10px 0;border-top:1px solid var(--scr-violet-glow)}label{display:flex;gap:10px;align-items:center;min-height:44px}input{width:20px;height:20px}.comparison{display:grid;grid-template-columns:1fr 1fr;gap:10px}.comparison>div{min-width:0;padding:8px;background:var(--scr-panel-inset);border-radius:6px}pre{font:13px/1.6 var(--scr-font-reading,Georgia,serif);white-space:pre-wrap;overflow-wrap:anywhere;margin:4px 0;max-height:160px;overflow:auto}button:focus-visible{outline:2px solid var(--scr-accent-contrast);outline-offset:2px}@media(max-width:600px){.comparison{grid-template-columns:1fr}.toolbar strong{flex-basis:100%}}`]})
export class ReplacementPreviewComponent{
  readonly tr = uiText;

 readonly preview=input.required<RichReplacePreview>();readonly confirmed=output<number[]>();readonly selected=signal<ReadonlySet<number>>(new Set());readonly page=signal(0);
 readonly pages=computed(()=>Math.max(1,Math.ceil(this.preview().rows.length/20)));
 readonly pageRows=computed(()=>this.preview().rows.slice(this.page()*20,(this.page()+1)*20).map((row,i)=>({...row,index:this.page()*20+i})));
 constructor(){effect(()=>{this.preview();this.selected.set(new Set());this.page.set(0);});}
 selection():number[]{return [...this.selected()];}
 all(enabled:boolean):void{this.selected.set(new Set(enabled?this.preview().rows.map((_,i)=>i):[]));}
 toggle(index:number):void{this.selected.update(previous=>{const next=new Set(previous);next.has(index)?next.delete(index):next.add(index);return next;});}
}
