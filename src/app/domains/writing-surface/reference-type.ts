import {uiText} from '../../shared/i18n/ui-locale';
import type {EntityRepository} from '../../data/repositories/entity.repository';
import {REFERENCE_KIND_LABELS,typeKeyForKind,type ReferenceKind} from './writing-surface.models';
/** Reuse a project's actual definition before asking for system defaults.
 * New compatible named-reference kinds use the existing custom type store. */
export async function ensureReferenceType(repository:EntityRepository,projectId:string,kind:ReferenceKind,stillCurrent=()=>true){
 const typeKey=typeKeyForKind(kind),types=await repository.listTypes(projectId);
 if(!stillCurrent())throw new Error('La cuenta o el contexto cambió; no se creó la ficha.');
 const existing=types.find(type=>type.typeKey===typeKey&&type.isEnabled);
 if(existing)return existing;
 if(['EVENT','LORE','CONCEPT'].includes(typeKey))return repository.createType({projectId,typeKey,displayName:kind==='LORE'?'Notas de universo':REFERENCE_KIND_LABELS[kind]+'s',singularName:REFERENCE_KIND_LABELS[kind],get description(){return uiText("Referencias declaradas por el escritor.");},config:{worldbuilding:true}});
 return repository.ensureSystemType(projectId,typeKey);
}
