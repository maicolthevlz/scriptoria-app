import type {OmnisSource} from './omnis.models';

export interface OmnisMemoryNode {
 readonly id:string;readonly level:'UNIVERSE'|'BOOK'|'CHAPTER'|'ENTITY';readonly title:string;
 readonly projectIds:readonly string[];readonly sourceIds:readonly string[];readonly children:readonly string[];
 readonly provenance:'EXTRACTIVE_INDEX';
}
/** A navigational hierarchy, never an automatically established canon or AI summary. */
export function buildOmnisMemory(sources:readonly OmnisSource[],universeId:string):readonly OmnisMemoryNode[]{
 const nodes:OmnisMemoryNode[]=[],books=new Map<string,OmnisSource[]>(),chapters=new Map<string,OmnisSource[]>(),entities=new Map<string,OmnisSource[]>();
 for(const source of sources){
  const book=source.projectId+':'+source.bookId;books.set(book,[...(books.get(book)??[]),source]);
  if(source.documentId){const doc=source.projectId+':'+source.documentId;chapters.set(doc,[...(chapters.get(doc)??[]),source]);}
  for(const id of source.entityIds){const key=source.projectId+':'+id;entities.set(key,[...(entities.get(key)??[]),source]);}
 }
 const node=(id:string,level:OmnisMemoryNode['level'],group:readonly OmnisSource[],children:readonly string[]=[])=>({id,level,title:level==='CHAPTER'?group[0]?.title??id:id,
  projectIds:[...new Set(group.map(s=>s.projectId))],sourceIds:[...new Set(group.map(s=>s.id))],children,provenance:'EXTRACTIVE_INDEX' as const});
 for(const [id,group]of chapters)nodes.push(node('chapter:'+id,'CHAPTER',group));
 for(const [id,group]of entities)nodes.push(node('entity:'+id,'ENTITY',group));
 for(const [id,group]of books)nodes.push(node('book:'+id,'BOOK',group,[...new Set(group.filter(s=>s.documentId).map(s=>'chapter:'+s.projectId+':'+s.documentId))]));
 nodes.push(node('universe:'+universeId,'UNIVERSE',sources,[...books.keys()].map(id=>'book:'+id)));
 return nodes;
}
