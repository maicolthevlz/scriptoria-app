import type {Transaction} from '@tiptap/pm/state';
export interface AnnotationAnchor {id:string;from:number;to:number;quote:string;detached?:boolean;}
/** Positions move with editor transactions; changed/deleted text is never
 * silently reassigned to another identical occurrence. No manuscript copy. */
export function mapAnnotationAnchors(anchors:readonly AnnotationAnchor[],transaction:Transaction):AnnotationAnchor[]{
 if(!transaction.docChanged)return [...anchors];
 return anchors.map(anchor=>{
  const from=transaction.mapping.mapResult(anchor.from,1),to=transaction.mapping.mapResult(anchor.to,-1);
  const lower=Math.max(0,Math.min(from.pos,transaction.doc.content.size)),upper=Math.max(lower,Math.min(to.pos,transaction.doc.content.size));
  return {...anchor,from:lower,to:upper,detached:anchor.detached||from.deleted||to.deleted||transaction.doc.textBetween(lower,upper,'\n','\ufffc')!==anchor.quote};
 });
}
