import type { SessionService } from '../../core/services';
import type { OfflineLibraryStore } from '../../domains/offline/offline-library.store';
import type { FieldDefinition } from '../../domains/entities/entity.models';
import type { FieldDefinitionListQuery } from '../repositories/field-definition.repository';

export async function cachedFieldDefinitions(query:FieldDefinitionListQuery,library:OfflineLibraryStore,session:SessionService):Promise<FieldDefinition[]>{
 const owner=session.user()?.id;
 if(!owner)throw new Error('Inicia sesión para abrir los campos descargados.');
 const entry=await library.get(owner,'FIELD_DEFINITIONS',query.entityTypeId);
 if(session.user()?.id!==owner)throw Object.assign(new Error('La cuenta cambió durante la lectura de campos.'),{code:'42501'});
 const missing=()=>Object.assign(new Error('Esta copia no incluye todos los campos personalizados. Actualiza la descarga cuando tengas conexión; los valores locales se conservan.'),{context:'OFFLINE_DATA'});
 if(!entry||entry.userId!==owner||!Array.isArray(entry.payload))throw missing();
 const fields=entry.payload as FieldDefinition[];
 if(fields.some(field=>!field||field.entityTypeId!==query.entityTypeId||typeof field.id!=='string'||typeof field.fieldKey!=='string'||typeof field.label!=='string'))throw missing();
 return fields.filter(field=>(!query.sectionKey||field.sectionKey===query.sectionKey)&&(query.includeHidden||field.isVisible))
  .sort((a,b)=>a.position-b.position).map(field=>({...field}));
}
