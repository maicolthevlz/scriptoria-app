import {Extension} from '@tiptap/core';
import {Plugin,PluginKey} from '@tiptap/pm/state';
import {Decoration,DecorationSet,type EditorView} from '@tiptap/pm/view';
import type {ReferenceCandidate} from './writing-surface.models';
import {smartMentionOptions,type SmartMention} from './smart-mention.models';
export interface SmartMentionActivation extends SmartMention {rect:{left:number;top:number;bottom:number};}
export interface SmartMentionHandlers {
  enabled():boolean;candidates():readonly ReferenceCandidate[];ignored():readonly string[];
  activate(mention:SmartMentionActivation):void;
}
export const smartMentionKey=new PluginKey<DecorationSet>('scriptoriaSmartMentions');
/** Decorations are non-persistent suggestions. Only the current/visible text
 * blocks are rescanned after idle. Mapping existing ranges costs no lexing. */
export function createSmartMentionExtension(handlers:SmartMentionHandlers):Extension {
  return Extension.create({name:'scriptoriaSmartMentions',addProseMirrorPlugins(){
    let timer:ReturnType<typeof setTimeout>|undefined,hoverTimer:ReturnType<typeof setTimeout>|undefined,hovered:HTMLElement|null=null,view:EditorView|undefined,disposed=false;
    let matches=new Map<string,SmartMention>(),serial=0,lastCatalogue:readonly ReferenceCandidate[]|undefined;
    function scan(){
      if(!view||disposed)return;
      const decorations:Decoration[]=[];matches=new Map();lastCatalogue=handlers.candidates();
      if(handlers.enabled()){
        const state=view.state,selection=state.selection.$from;
        let budget=8000;
        const dom=view.dom.getBoundingClientRect();
        const top=Math.max(0,dom.top),bottom=Math.min(typeof innerHeight==='number'?innerHeight:dom.bottom,dom.bottom);
        const first=view.posAtCoords({left:dom.left+12,top:top+12})?.pos??selection.pos;
        const last=view.posAtCoords({left:dom.left+12,top:Math.max(top+12,bottom-12)})?.pos??selection.pos;
        const lo=Math.min(first,last,selection.pos),hi=Math.max(first,last,selection.pos);
        state.doc.nodesBetween(Math.max(0,lo-2000),Math.min(state.doc.content.size,hi+2000),(node,pos)=>{
          if(node.type.spec.code)return false;
          if(!node.isTextblock||budget<=0)return budget>0;
          const text=node.textBetween(0,node.content.size,'\ufffc','\ufffc').slice(0,Math.min(budget,3200));budget-=text.length;
          for(const found of smartMentionOptions(text,handlers.candidates(),handlers.ignored())){
            const from=pos+1+found.from,to=pos+1+found.to;
            let alreadyLinked=false;state.doc.nodesBetween(from,to,child=>{if(child.marks.some(m=>m.type.name==='narrativeReference'))alreadyLinked=true;});
            if(alreadyLinked)continue;
            const id=String(++serial);matches.set(id,{...found,from,to});
            decorations.push(Decoration.inline(from,to,{class:'scr-smart-mention','data-smart-mention':id,role:'button',tabindex:'0','aria-label':`${found.matched}: revisar referencia narrativa`},{key:id}));
          }
          return false;
        });
      }
      view.dispatch(view.state.tr.setMeta(smartMentionKey,DecorationSet.create(view.state.doc,decorations)).setMeta('addToHistory',false));
    }
    function schedule(){clearTimeout(timer);timer=setTimeout(scan,450);}
    function activate(event:Event):boolean {
      clearTimeout(hoverTimer);
      const target=(event.target as HTMLElement|null)?.closest<HTMLElement>('[data-smart-mention],[data-narrative-entity-id],[data-entity-id]');
      if(!target||!view)return false;
      const id=target.dataset['smartMention'];let mention:SmartMention|undefined;
      if(id){const range=smartMentionKey.getState(view.state)?.find(undefined,undefined,spec=>spec.key===id)[0],saved=matches.get(id);
        if(range&&saved&&view.state.doc.textBetween(range.from,range.to)===saved.matched)mention={...saved,from:range.from,to:range.to};
      }else{
        const entityId=target.dataset['narrativeEntityId']??target.dataset['entityId'];
        const candidate=handlers.candidates().find(c=>c.entityId===entityId);
        const from=view.posAtDOM(target,0),node=view.state.doc.nodeAt(from),isAtom=node?.type.name==='entityReference';
        if(entityId)mention={from,to:isAtom?from+1:from+(target.textContent?.length??0),matched:target.textContent??'',candidates:candidate?[candidate]:[{entityId,name:target.textContent??'',kind:'OBJECT',typeKey:target.dataset['typeKey']??target.dataset['narrativeType']??'OBJECT',summary:'Fuente no disponible en el catálogo actual',thumbnailUrl:null}],existing:true};
      }
      if(!mention)return false;
      const rect=target.getBoundingClientRect();handlers.activate({...mention,rect:{left:rect.left,top:rect.top,bottom:rect.bottom}});return true;
    }
    return [new Plugin<DecorationSet>({key:smartMentionKey,state:{init:()=>DecorationSet.empty,apply(tr,previous){const next=tr.getMeta(smartMentionKey);if(next==='refresh')schedule();return next instanceof DecorationSet?next:previous.map(tr.mapping,tr.doc);}},
      props:{decorations:state=>smartMentionKey.getState(state),handleDOMEvents:{click:(_view,event)=>activate(event),mouseover:(_view,event)=>{const target=(event.target as HTMLElement)?.closest<HTMLElement>('[data-smart-mention],[data-narrative-entity-id],[data-entity-id]');if(target&&target!==hovered){hovered=target;clearTimeout(hoverTimer);hoverTimer=setTimeout(()=>{if(!disposed&&hovered===target)activate(event);},250);}return false;},mouseout:(_view,event)=>{if(hovered&&!hovered.contains(event.relatedTarget as Node|null)){hovered=null;clearTimeout(hoverTimer);}return false;},keydown:(_view,event)=>['Enter',' '].includes(event.key)&&activate(event)}},
      view:initial=>{view=initial;schedule();initial.dom.ownerDocument.addEventListener('scroll',schedule,true);return {update(next,previous){view=next;if(!next.state.doc.eq(previous.doc)||next.state.selection.from!==previous.selection.from||handlers.candidates()!==lastCatalogue)schedule();},destroy(){disposed=true;clearTimeout(timer);clearTimeout(hoverTimer);hovered=null;initial.dom.ownerDocument.removeEventListener('scroll',schedule,true);view=undefined;}};},
    })];
  }});
}
