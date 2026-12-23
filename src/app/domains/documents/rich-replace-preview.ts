import type {Node as ProseMirrorNode} from '@tiptap/pm/model';
import {literalMatches} from './progression-tools.models';

export interface ReplaceRequest {query:string;replacement:string;sensitive:boolean;wholeWord?:boolean;}
export interface ReplaceOccurrence {from:number;to:number;before:string;after:string;}
/** Ephemeral immutable document identity. Never serialize a preview into metadata. */
export interface RichReplacePreview {readonly source:ProseMirrorNode;readonly request:ReplaceRequest;readonly rows:readonly ReplaceOccurrence[];readonly error:string|null;readonly skippedReferences:number;}
export const REPLACE_TEXT_BUDGET=200_000,REPLACE_NODE_BUDGET=20_000,REPLACE_MATCH_BUDGET=1000;
const word=(value:string)=>/[\p{L}\p{N}\p{M}_]/u.test(value);
export function prepareRichReplacement(source:ProseMirrorNode,request:ReplaceRequest):RichReplacePreview{
 const rows:ReplaceOccurrence[]=[];let error:string|null=null,characters=0,nodes=0,skippedReferences=0;
 if(!request.query||request.query.length>500||request.replacement.length>2000)error='Escribe una búsqueda válida (hasta 500 caracteres) y un reemplazo de hasta 2.000.';
 source.descendants((node,at)=>{
  if(error)return false;
  if(++nodes>REPLACE_NODE_BUDGET){error='Documento demasiado grande para esta operación local. Busca en una unidad más pequeña; no se aplicó ningún reemplazo.';return false;}
  if(!node.isText||!node.text)return true;
  characters+=node.text.length;if(characters>REPLACE_TEXT_BUDGET){error='El documento supera 200.000 caracteres. La vista previa no es completa y se bloquea el reemplazo; el original permanece intacto.';return false;}
  if(node.marks.some(mark=>mark.type.name==='narrativeReference')){skippedReferences++;return false;}
  const offsets=literalMatches(node.text,request.query,request.sensitive,REPLACE_MATCH_BUDGET);
  if(offsets===null){error='Más de 1.000 coincidencias literales antes del filtro de palabra completa. Acota la búsqueda; no se aplicó ningún reemplazo.';return false;}
  for(const offset of offsets){
   const end=offset+request.query.length;
   if(request.wholeWord){
    const from=at+offset,to=at+end;
    const before=source.textBetween(Math.max(0,from-2),from,'\n','\ufffc');
    const after=source.textBetween(to,Math.min(source.content.size,to+2),'\n','\ufffc');
    if(word([...before].at(-1)??'')||word([...after].at(0)??''))continue;
   }
   if(rows.length>=REPLACE_MATCH_BUDGET){error='Más de 1.000 coincidencias. Acota la búsqueda; no se aplicó ningún reemplazo.';return false;}
   const prefix=node.text.slice(Math.max(0,offset-45),offset),suffix=node.text.slice(end,end+45);
   rows.push({from:at+offset,to:at+end,before:prefix+node.text.slice(offset,end)+suffix,after:prefix+request.replacement+suffix});
  }
  return true;
 });
 if(rows.length*request.replacement.length>1_000_000)error='El reemplazo produciría más de un millón de caracteres. Acota la operación antes de confirmar.';
 return {source,request:{...request},rows:error?[]:rows,error,skippedReferences};
}
/** Reject stale, fabricated or duplicate selections; never adjust offsets heuristically. */
export function selectedReplacementRanges(preview:RichReplacePreview,current:ProseMirrorNode,indices:readonly number[]):readonly ReplaceOccurrence[]|null{
 if(preview.error||preview.source!==current||!indices.length||indices.length>REPLACE_MATCH_BUDGET||new Set(indices).size!==indices.length)return null;
 if(indices.some(i=>!Number.isInteger(i)||i<0||i>=preview.rows.length))return null;
 return indices.map(i=>preview.rows[i]).sort((a,b)=>b.from-a.from);
}
