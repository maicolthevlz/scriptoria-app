/** Read-only projections of existing writing_sessions/document_revision_marks. */
export const PRODUCTIVITY_FEATURES=['WRITING_RECORDS','HEATMAP','SESSION_INSIGHTS','WEEKLY_REVIEW','FAVORITE_HOUR','COMEBACK_PLAN'] as const;
export type ProductivityFeature=typeof PRODUCTIVITY_FEATURES[number];
export function isProductivityFeature(value:string):value is ProductivityFeature{return (PRODUCTIVITY_FEATURES as readonly string[]).includes(value);}
export interface ProductivitySession {id:string;projectId:string;documentId:string;projectTitle:string|null;words:number;seconds:number;startedAt:string;endedAt:string;}
export interface ProductivityRevision {id:string;projectId:string;documentId:string;resolvedAt:string;}
export interface ProductivitySample {sessions:readonly ProductivitySession[];revisions:readonly ProductivityRevision[];from:string;through:string;loadedAt:string;capped:boolean;}
export interface ProductivityQuery {userId:string;projectId?:string;from:string;through:string;}
export interface ProductivityDay {date:string;words:number;seconds:number;sessions:number;revisions:number;}
export interface ProductivityRecord {label:string;value:number;previous:number;date:string;projectId:string|null;documentId:string|null;projectTitle:string|null;unit:string;}
const count=(value:number)=>Number.isFinite(value)?Math.max(0,Math.floor(value)):0;
const instant=(value:string)=>/T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:\d{2})$/u.test(value)&&Number.isFinite(Date.parse(value));
export function activityWindow(days:number,now=new Date()):{from:string;through:string}{
 const end=new Date(now),start=new Date(now);start.setUTCDate(start.getUTCDate()-Math.min(366,Math.max(7,Math.trunc(days)||28)));start.setUTCHours(0,0,0,0);return {from:start.toISOString(),through:end.toISOString()};
}
function dateFormatter(zone:string):Intl.DateTimeFormat{try{return new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'});}catch{return new Intl.DateTimeFormat('en-CA',{timeZone:'UTC',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'});}}
function dateParts(formatter:Intl.DateTimeFormat,value:string){const parts=Object.fromEntries(formatter.formatToParts(new Date(value)).map(p=>[p.type,p.value]));return {date:`${parts['year']}-${parts['month']}-${parts['day']}`,hour:Number(parts['hour'])};}
export function productivityDate(value:string,zone:string):string{return instant(value)?dateParts(dateFormatter(zone),value).date:'';}
export function mondayKey(date:string):string{const day=new Date(date+'T00:00:00Z');day.setUTCDate(day.getUTCDate()-(day.getUTCDay()+6)%7);return day.toISOString().slice(0,10);}
/** Metrics follow the existing significant-session rule, not a new XP formula. */
export function productivityAnalysis(sample:ProductivitySample,zone='UTC'){
 const formatter=dateFormatter(zone),days=new Map<string,ProductivityDay>();
 const day=(key:string)=>{if(!days.has(key))days.set(key,{date:key,words:0,seconds:0,sessions:0,revisions:0});return days.get(key)!;};
 const from=Date.parse(sample.from),through=Date.parse(sample.through);
 const sessions=[...new Map(sample.sessions.filter(s=>instant(s.startedAt)&&instant(s.endedAt)&&Date.parse(s.endedAt)>=Date.parse(s.startedAt)&&Date.parse(s.endedAt)>=from&&Date.parse(s.endedAt)<=through&&(count(s.words)>=100||count(s.seconds)>=300)).map(s=>[s.id,s])).values()].sort((a,b)=>Date.parse(a.endedAt)-Date.parse(b.endedAt)||a.id.localeCompare(b.id));
 const hours=Array.from({length:24},(_,hour)=>({hour,sessions:0,words:0,seconds:0}));
 const projects=new Map<string,{id:string;title:string|null;words:number;sessions:number;lastAt:string}>();
 for(const s of sessions){const end=dateParts(formatter,s.endedAt),start=dateParts(formatter,s.startedAt),bucket=day(end.date);bucket.words+=count(s.words);bucket.seconds+=count(s.seconds);bucket.sessions++;
  const hour=hours[start.hour];hour.sessions++;hour.words+=count(s.words);hour.seconds+=count(s.seconds);
  const project=projects.get(s.projectId)??{id:s.projectId,title:s.projectTitle,words:0,sessions:0,lastAt:s.endedAt};project.words+=count(s.words);project.sessions++;project.lastAt=s.endedAt;projects.set(s.projectId,project);
 }
 const revisions=[...new Map(sample.revisions.filter(r=>instant(r.resolvedAt)&&Date.parse(r.resolvedAt)>=from&&Date.parse(r.resolvedAt)<=through).map(r=>[r.id,r])).values()];
 for(const revision of revisions)day(dateParts(formatter,revision.resolvedAt).date).revisions++;
 const ordered=[...days.values()].sort((a,b)=>a.date.localeCompare(b.date));
 const grouped=(key:(date:string)=>string)=>{const groups=new Map<string,ProductivityDay>();for(const d of ordered){const id=key(d.date),g=groups.get(id)??{date:id,words:0,seconds:0,sessions:0,revisions:0};g.words+=d.words;g.seconds+=d.seconds;g.sessions+=d.sessions;g.revisions+=d.revisions;groups.set(id,g);}return [...groups.values()];};
 const weeks=grouped(mondayKey),months=grouped(d=>d.slice(0,7));
 const maxima=(values:readonly {value:number;date:string;source?:ProductivitySession}[],label:string,unit:string):ProductivityRecord=>{let best=0,previous=0,winner:typeof values[number]|undefined;for(const value of values){if(value.value>best){previous=best;best=value.value;winner=value;}}return {label,unit,value:best,previous,date:winner?.date??'',projectId:winner?.source?.projectId??null,documentId:winner?.source?.documentId??null,projectTitle:winner?.source?.projectTitle??null};};
 const records=[maxima(ordered.map(d=>({value:d.words,date:d.date})),'Mejor día','palabras'),maxima(sessions.map(s=>({value:count(s.words),date:s.endedAt,source:s})),'Más palabras por sesión','palabras'),maxima(sessions.map(s=>({value:count(s.seconds),date:s.endedAt,source:s})),'Sesión más larga','segundos'),maxima(weeks.map(d=>({value:d.words,date:d.date})),'Mejor semana de la muestra','palabras'),maxima(months.map(d=>({value:d.words,date:d.date})),'Mejor mes de la muestra','palabras'),maxima(ordered.map(d=>({value:d.revisions,date:d.date})),'Revisiones resueltas en un día','revisiones')];
 const maxHour=Math.max(0,...hours.map(h=>h.sessions)),winners=hours.filter(h=>h.sessions===maxHour);
 const favoriteHour=sessions.length>=3&&winners.length===1?winners[0]:null;
 const weekdayTotals=Array.from({length:7},(_,weekday)=>({weekday,words:0,sessions:0,days:0}));for(const d of ordered){const row=weekdayTotals[(new Date(d.date+'T00:00:00Z').getUTCDay()+6)%7];row.words+=d.words;row.sessions+=d.sessions;row.days++;}
 return {days:ordered,weeks,months,hours,records,sessions:sessions.map(s=>({...s,day:dateParts(formatter,s.endedAt).date})),projects:[...projects.values()],weekdayTotals,favoriteHour,totals:{words:ordered.reduce((n,d)=>n+d.words,0),seconds:ordered.reduce((n,d)=>n+d.seconds,0),sessions:sessions.length,revisions:revisions.length}};
}
export type ProductivityAnalysis=ReturnType<typeof productivityAnalysis>;
export function calendarMonth(days:readonly ProductivityDay[],month:string){
 const first=new Date(month+'-01T00:00:00Z');if(!/^\d{4}-\d{2}$/u.test(month)||!Number.isFinite(first.getTime())||first.toISOString().slice(0,7)!==month)return [];
 const total=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate(),pad=(first.getUTCDay()+6)%7,byDate=new Map(days.map(d=>[d.date,d]));
 return Array.from({length:Math.ceil((pad+total)/7)*7},(_,i)=>{const number=i-pad+1;if(number<1||number>total)return null;const date=`${month}-${String(number).padStart(2,'0')}`;return byDate.get(date)??{date,words:0,seconds:0,sessions:0,revisions:0};});
}
export function sessionPulse(words:number,seconds:number,goal:number|null){const written=count(words),active=count(seconds);return {words:written,seconds:active,pace:active>=60?Math.round(written*60/active):null,percent:goal&&goal>0?Math.min(100,Math.floor(written*100/goal)):null,remaining:goal&&goal>0?Math.max(0,goal-written):null};}
