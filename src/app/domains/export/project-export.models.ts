import { Project, ProjectModule } from '../../shared/models';
import {uiText,formatUiNumber} from '../../shared/i18n/ui-locale';

export interface ProjectExportEntityTypeDefinition {
  id: string;
  type_key: string;
  display_name: string;
  singular_name: string;
  description: string | null;
  icon: string | null;
  color_token: string | null;
  is_system: boolean;
  is_enabled: boolean;
  position: number;
  schema_version: number;
  config: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface ProjectExportFieldDefinition {
  id: string;
  entity_type_id: string;
  section_key: string;
  field_key: string;
  label: string;
  description: string | null;
  field_type: string;
  placeholder: string | null;
  is_required: boolean;
  is_system: boolean;
  is_visible: boolean;
  position: number;
  options: unknown;
  validation: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface ProjectExportEntity {
  id:string;entity_type_id:string;type_key:string;name:string;slug:string|null;subtitle:string|null;summary:string|null;status:string;cover_media_id:string|null;data:Record<string,unknown>;is_favorite:boolean;is_archived:boolean;sort_order:number;created_at:string;updated_at:string;
}
export interface ProjectExportDocument {
  id:string;parent_id:string|null;document_type:string;title:string;summary:string|null;content_json:Record<string,unknown>;plain_text:string|null;status:string;writing_status:string;position:number;word_count:number;estimated_reading_minutes:number;metadata:Record<string,unknown>;version:number;created_at:string;updated_at:string;
}
export interface ProjectExportDocumentVersion {
  id: string;
  document_id: string;
  version: number;
  title: string;
  summary: string | null;
  content_json: Record<string, unknown>;
  plain_text: string | null;
  status: string;
  writing_status: string;
  metadata: Record<string, unknown>;
  word_count: number;
  created_at: string;
}
export interface ProjectExportMediaAsset {
  id: string;
  entity_id: string | null;
  document_id: string | null;
  storage_bucket: string;
  storage_path: string | null;
  storage_provider: 'SUPABASE' | 'R2';
  object_key: string | null;
  variants: Record<string, unknown>;
  checksum: string | null;
  mime_type: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
  title: string | null;
  description: string | null;
  category: string;
  alt_text: string | null;
  artist_name: string | null;
  source_url: string | null;
  copyright_note: string | null;
  story_date: string | null;
  sort_order: number;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}
export interface ProjectExportIdea { id:string;title:string|null;content:string;idea_type:string;status:string;media_asset_id:string|null;converted_entity_id:string|null;converted_document_id:string|null;converted_event_id:string|null;created_at:string;updated_at:string; }
export interface ProjectExportEvent { id:string;title:string;description:string|null;display_date:string|null;sort_value:number|null;duration_value:number|null;duration_unit:string|null;importance:string;location_entity_id:string|null;document_id:string|null;metadata:Record<string,unknown>;created_at:string;updated_at:string; }
export interface ProjectExportThread { id:string;title:string;thread_type:string;description:string|null;status:string;color_token:string|null;position:number;metadata:Record<string,unknown>;created_at:string;updated_at:string; }
export interface ProjectExportBeat { id:string;story_thread_id:string;document_id:string|null;timeline_event_id:string|null;caused_by_beat_id:string|null;beat_type:string;description:string|null;position:number;created_at:string;updated_at:string; }
export interface ProjectExportEntityRelation { id:string;source_entity_id:string;target_entity_id:string;relation_type:string;source_label:string;target_label:string|null;description:string|null;status:string|null;strength:number|null;metadata:Record<string,unknown>;created_at:string;updated_at:string; }
export interface ProjectExportLink { [key:string]:unknown; }

export interface ProjectExportBundle {
  format:'scriptoria-project';
  version:3;
  exportedAt:string;
  project:Project;
  modules:ProjectModule[];
  definitions:{
    entityTypes:ProjectExportEntityTypeDefinition[];
    fields:ProjectExportFieldDefinition[];
  };
  entities:ProjectExportEntity[];
  documents:ProjectExportDocument[];
  documentVersions:ProjectExportDocumentVersion[];
  writing:{
    sessions:ProjectExportLink[];
    revisionMarks:ProjectExportLink[];
  };
  media:{
    binaryFilesIncluded:false;
    restoreNote:string;
    assets:ProjectExportMediaAsset[];
  };
  ideas:ProjectExportIdea[];
  timeline:{events:ProjectExportEvent[];participations:ProjectExportLink[];continuityStates:ProjectExportLink[]};
  plot:{threads:ProjectExportThread[];beats:ProjectExportBeat[];entityLinks:ProjectExportLink[]};
  relations:{entities:ProjectExportEntityRelation[];documents:ProjectExportLink[]};
}

export interface OrderedExportDocument { document:ProjectExportDocument;depth:number; }
/** Public exports omit private annotations. loadBundle remains lossless for
 * private .scriptoria backups/autobackups and version restoration. */
export {withoutPrivateAnchoredNotes} from './private-annotations-export';

const MANUSCRIPT_TYPES = new Set(['SERIES','BOOK','PART','ACT','ARC','VOLUME','CHAPTER','SEQUENCE','SCENE','PAGE','PANEL']);

export function orderedManuscript(documents:readonly ProjectExportDocument[]):OrderedExportDocument[]{
  const eligible=documents.filter(document=>document.status!=='TRASHED'&&MANUSCRIPT_TYPES.has(document.document_type));
  const byId=new Map(eligible.map(document=>[document.id,document]));
  const compare=(a:ProjectExportDocument,b:ProjectExportDocument)=>a.position-b.position||a.title.localeCompare(b.title)||a.id.localeCompare(b.id);
  const children=new Map<string,ProjectExportDocument[]>();
  for(const document of eligible){if(document.parent_id&&document.parent_id!==document.id&&byId.has(document.parent_id)){const siblings=children.get(document.parent_id)??[];siblings.push(document);children.set(document.parent_id,siblings);}}
  for(const siblings of children.values())siblings.sort(compare);
  const roots=eligible.filter(document=>!document.parent_id||document.parent_id===document.id||!byId.has(document.parent_id)).sort(compare);
  const ordered:OrderedExportDocument[]=[];const visited=new Set<string>();
  const visit=(document:ProjectExportDocument,depth:number)=>{if(visited.has(document.id))return;visited.add(document.id);ordered.push({document,depth});for(const child of children.get(document.id)??[])visit(child,depth+1);};
  for(const root of roots)visit(root,0);
  for(const orphan of [...eligible].sort(compare))visit(orphan,0);
  return ordered;
}

export function projectExportFileBase(title:string):string{return title.normalize('NFKD').replace(/[\u0300-\u036f]/gu,'').replace(/[^A-Za-z0-9_-]+/gu,'-').replace(/^-+|-+$/gu,'').slice(0,80)||'proyecto-scriptoria';}

function readableType(value:string):string{return value.replaceAll('_',' ').toLocaleLowerCase();}
function valueOrDash(value:string|null|undefined):string{return value?.trim()||uiText('Sin especificar');}

export function projectBundleToMarkdown(bundle:ProjectExportBundle):string{
  const lines:string[]=[`# ${bundle.project.title}`,'',bundle.project.description?.trim()||'', '',`${uiText('Exportado desde Scriptoria')}: ${bundle.exportedAt}`,''];
  lines.push('## '+uiText('Manuscrito'),'');
  const manuscript=orderedManuscript(bundle.documents);
  if(!manuscript.length)lines.push('_'+uiText('El proyecto todavía no tiene manuscrito.')+'_','');
  for(const {document,depth} of manuscript){const level=Math.min(6,3+depth);lines.push(`${'#'.repeat(level)} ${document.title}`,'',`_${readableType(document.document_type)} · ${readableType(document.status)} · ${formatUiNumber(document.word_count)} ${uiText('palabras')}_`,'');if(document.summary?.trim())lines.push(document.summary.trim(),'');if(document.plain_text?.trim())lines.push(document.plain_text.trim(),'');}
  lines.push('## '+uiText('Enciclopedia narrativa'),'');
  if(!bundle.entities.length)lines.push('_'+uiText('Sin fichas.')+'_','');
  for(const entity of bundle.entities){lines.push(`### ${entity.name}`,'',`**${uiText('Tipo')}:** ${readableType(entity.type_key)}  `,`**${uiText('Estado')}:** ${readableType(entity.status)}  `,`**${uiText('Subtítulo')}:** ${valueOrDash(entity.subtitle)}`,'');if(entity.summary?.trim())lines.push(entity.summary.trim(),'');if(Object.keys(entity.data??{}).length)lines.push('```json',JSON.stringify(entity.data,null,2),'```','');}
  lines.push('## '+uiText('Ideas'),'');
  if(!bundle.ideas.length)lines.push('_'+uiText('Sin ideas guardadas.')+'_','');
  for(const idea of bundle.ideas)lines.push(`### ${idea.title?.trim()||uiText('Idea sin título')}`,'',`_${readableType(idea.idea_type)} · ${readableType(idea.status)}_`,'',idea.content.trim(),'');
  lines.push('## '+uiText('Cronología'),'');
  if(!bundle.timeline.events.length)lines.push('_'+uiText('Sin eventos.')+'_','');
  for(const event of bundle.timeline.events){lines.push(`### ${event.title}`,'',`**${uiText('Fecha ficticia')}:** ${valueOrDash(event.display_date)}  `,`**${uiText('Importancia')}:** ${readableType(event.importance)}`,'');if(event.description?.trim())lines.push(event.description.trim(),'');}
  lines.push('## '+uiText('Trama'),'');
  if(!bundle.plot.threads.length)lines.push('_'+uiText('Sin hilos de trama.')+'_','');
  const beatsByThread=new Map<string,ProjectExportBeat[]>();for(const beat of bundle.plot.beats){const beats=beatsByThread.get(beat.story_thread_id)??[];beats.push(beat);beatsByThread.set(beat.story_thread_id,beats);}for(const beats of beatsByThread.values())beats.sort((a,b)=>a.position-b.position);
  for(const thread of bundle.plot.threads){lines.push(`### ${thread.title}`,'',`_${readableType(thread.thread_type)} · ${readableType(thread.status)}_`,'');if(thread.description?.trim())lines.push(thread.description.trim(),'');for(const beat of beatsByThread.get(thread.id)??[])lines.push(`- **${readableType(beat.beat_type)}:** ${beat.description?.trim()||uiText('Sin descripción')}`);lines.push('');}
  lines.push('## '+uiText('Relaciones'),'');
  if(!bundle.relations.entities.length)lines.push('_'+uiText('Sin relaciones entre fichas.')+'_','');
  const names=new Map(bundle.entities.map(entity=>[entity.id,entity.name]));
  for(const relation of bundle.relations.entities){const source=names.get(relation.source_entity_id)??uiText('Ficha eliminada');const target=names.get(relation.target_entity_id)??uiText('Ficha eliminada');lines.push(`- **${source} → ${target}:** ${relation.source_label}${relation.target_label?` / ${relation.target_label}`:''}${relation.description?` — ${relation.description}`:''}`);}
  lines.push('');return lines.join('\n').replace(/\n{4,}/gu,'\n\n\n');
}
