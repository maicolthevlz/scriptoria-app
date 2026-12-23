import {findEntityMentions,foldName} from './entity-mentions';
import type {ReferenceCandidate} from './writing-surface.models';
export interface SmartMention {from:number;to:number;matched:string;candidates:readonly ReferenceCandidate[];existing:boolean;}
/** Reuses the existing longest-match / Unicode matcher. Collisions retain all
 * candidates for the writer to choose instead of becoming automatic links. */
export function smartMentionOptions(text:string,catalogue:readonly ReferenceCandidate[],ignored:readonly string[]=[]):SmartMention[]{
  const ignoredForms=new Set(ignored.map(foldName));
  const forms=new Map<string,{label:string;candidates:ReferenceCandidate[]}>();
  for(const entity of catalogue.slice(0,1200))for(const name of [entity.name,...(entity.aliases??[])]){
    const label=name.trim(),key=foldName(label);if(label.length<2||ignoredForms.has(key))continue;
    const entry=forms.get(key)??{label,candidates:[]};if(!entry.candidates.some(c=>c.entityId===entity.entityId))entry.candidates.push(entity);forms.set(key,entry);
  }
  const virtual=[...forms].map(([key,entry])=>({entityId:key,name:entry.label}));
  return findEntityMentions(text,virtual).slice(0,80).map(match=>({from:match.start,to:match.end,matched:match.matched,candidates:forms.get(match.entityId)!.candidates,existing:false}));
}
