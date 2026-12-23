import type {WorkshopDraft} from './creative-workshop-state';
/** Shared existing forge algorithm: one implementation for both entrypoints. */
export function phoneticNames(draft:WorkshopDraft,seed:number):string[]{
 const list=(value:string)=>[...new Set(value.split(/[,;\n]/u).map(v=>v.trim().slice(0,40)).filter(Boolean))].slice(0,16);
 const starts=list(draft['starts']??''),middles=list(draft['middles']??''),ends=list(draft['ends']??'');
 if(!starts.length||!ends.length)return [];
 const middle=middles.length?middles:[''];const size=starts.length*middle.length*ends.length;
 const offset=Number.isFinite(seed)?Math.abs(Math.trunc(seed))%size:0;
 const output=new Set<string>();
 for(let i=0;i<Math.min(size,128)&&output.size<12;i++){
  const index=(offset+i)%size;
  const name=starts[Math.floor(index/(middle.length*ends.length))]+middle[Math.floor(index/ends.length)%middle.length]+ends[index%ends.length];
  output.add(name.charAt(0).toLocaleUpperCase('es')+name.slice(1));
 }
 return [...output];
}
