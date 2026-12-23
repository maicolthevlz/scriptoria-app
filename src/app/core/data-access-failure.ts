export type DataFailureKind='NETWORK'|'SERVER'|'AUTH'|'PERMISSION'|'NOT_FOUND'|'CORRUPTION'|'STORAGE'|'UNKNOWN';
export function dataFailureKind(error:unknown):DataFailureKind{
 const e=error as {status?:number;statusCode?:number;code?:string;message?:string;name?:string},status=e?.status??e?.statusCode,code=e?.code??'',message=typeof error==='string'?error:error instanceof Error?error.message:e?.message??'';
 // Native bridge errors may be strings. A storage failure is not evidence
 // that the manuscript or SQLite file is corrupt. Never permit cache fallback
 // for these failures: pending local writes still need to be examined.
 if(status===401||code==='PT401'||code==='PGRST301'||code==='PGRST303'||/JWT.*expired|session.*expired|Session verification required|Recent authentication required/i.test(message))return 'AUTH';
 if(status===403||code==='PT403'||code==='42501')return 'PERMISSION';
 if(status===404||code==='PT404'||code==='PGRST116')return 'NOT_FOUND';
 if(/corrupt|(?:database|disk image).*malformed|not a database|SQLITE_CORRUPT|SQLITE_NOTADB/i.test(message+' '+code))return 'CORRUPTION';
 if(/SQLite|IndexedDB|QuotaExceeded|DataError|disk (?:is )?full|database is locked|database.*not open/i.test(message+' '+code+' '+(e?.name??'')))return 'STORAGE';
 if(status&&status>=500)return 'SERVER';
 if(/^PT5\d\d$|^PGRST00[0-3]$|^08|^57P0|^53300$/.test(code)||/\b5\d\d\b|service unavailable|database.*unavailable|server error/i.test(message))return 'SERVER';
 if(/network|fetch|offline|timeout|timed out|gateway|connection/i.test(message))return 'NETWORK';
 return 'UNKNOWN';
}
/** Never turn explicit revocation/not-found into authorization from a cache. */
export function mayUseLocalAfter(error:unknown):boolean{return ['NETWORK','SERVER','AUTH'].includes(dataFailureKind(error));}
