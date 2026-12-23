const pending=new Map<string,Promise<unknown>>();
/** Same-device foreground/background writes share a lease; Postgres CAS protects other devices. */
export async function withDocumentSaveLock<T>(key:string,task:()=>Promise<T>):Promise<T>{
 const prior=pending.get(key)??Promise.resolve();
 const run=prior.catch(()=>{}).then(()=>typeof navigator!=='undefined'&&navigator.locks?navigator.locks.request('scriptoria-save:'+key,task):task());
 pending.set(key,run);try{return await run;}finally{if(pending.get(key)===run)pending.delete(key);}
}
