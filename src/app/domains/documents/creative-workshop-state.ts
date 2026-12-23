import {isCreativeWorkshopFeature, type CreativeWorkshopFeature} from '../gamification/creative-workshop-features';
export type WorkshopDraft=Record<string,string>;
export type WorkshopDrafts=Partial<Record<CreativeWorkshopFeature,WorkshopDraft>>;
/** Small author-entered planning drafts, not a second canon or notes store. */
export function normalizeWorkshopDrafts(value:unknown):WorkshopDrafts {
 const result:WorkshopDrafts={};
 if(!value || typeof value!=='object' || Array.isArray(value))return result;
 for(const [feature,draft] of Object.entries(value)){
  if(!isCreativeWorkshopFeature(feature)||!draft||typeof draft!=='object'||Array.isArray(draft))continue;
  const fields:WorkshopDraft={};
  for(const [key,text] of Object.entries(draft).slice(0,10)){
   if(/^[a-z][a-zA-Z]{0,30}$/u.test(key)&&typeof text==='string')fields[key]=text.slice(0,300);
  }
  result[feature]=fields;
 }
 return result;
}
