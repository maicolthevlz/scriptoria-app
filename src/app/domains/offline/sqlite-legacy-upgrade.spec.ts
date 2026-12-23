import {afterEach,describe,expect,it,vi} from 'vitest';
import {DatabaseSync} from 'node:sqlite';
import {AndroidSqliteOfflinePersistence} from './android-sqlite-offline.persistence';

const fixture=vi.hoisted(()=>({connection:null as unknown,failAlter:false,failConnect:false}));
vi.mock('@capacitor-community/sqlite',()=>({CapacitorSQLite:{},SQLiteConnection:class{
 async checkConnectionsConsistency(){if(fixture.failConnect){fixture.failConnect=false;throw Error('Transient SQLite connection');}}
 async isConnection(){return {result:true};}
 async retrieveConnection(){return fixture.connection;}
}}));

const text='LEGACY 🪶 e\u0301\r\n終  ';
let database:DatabaseSync|undefined;
afterEach(()=>{database?.close();database=undefined;fixture.failAlter=false;fixture.failConnect=false;});
function legacy(withOwner=false){
 const db=database=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE offline_records(local_id TEXT PRIMARY KEY NOT NULL,${withOwner?'user_id TEXT,':''}project_id TEXT NOT NULL,remote_id TEXT,kind TEXT NOT NULL,title TEXT NOT NULL,payload TEXT NOT NULL,base_version INTEGER,server_updated_at TEXT,sync_state TEXT NOT NULL,last_error TEXT,updated_at TEXT NOT NULL);
 CREATE TABLE sync_queue(id TEXT PRIMARY KEY NOT NULL,local_id TEXT NOT NULL,${withOwner?'user_id TEXT,':''}project_id TEXT NOT NULL,operation TEXT NOT NULL,force INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL);`);
 const payload=JSON.stringify({content:text,metadata:{unknown:{preserve:'終'},specialized:{panels:[{id:'old-panel'}]}}});
 db.prepare(`INSERT INTO offline_records(local_id,${withOwner?'user_id,':''}project_id,remote_id,kind,title,payload,base_version,sync_state,updated_at) VALUES('legacy',${withOwner?"'owner',":''}'project','remote','CHAPTER','Old',?,3,'PENDING','2026-01-01')`).run(payload);
 db.exec(`INSERT INTO sync_queue(id,local_id,${withOwner?'user_id,':''}project_id,operation,created_at) VALUES('legacy','legacy',${withOwner?"'owner',":''}'project','UPSERT','2026-01-01');`);
 const execute=(sql:string)=>{if(fixture.failAlter&&/^ALTER TABLE/i.test(sql)){fixture.failAlter=false;throw Error('Interrupted schema upgrade');}db.exec(sql);return {};};
 fixture.connection={isDBOpen:async()=>({result:true}),query:async(sql:string,args:unknown[]=[])=>({values:db.prepare(sql).all(...args as [])}),
  execute:async(sql:string)=>execute(sql),executeTransaction:async(statements:{statement:string;values?:unknown[]}[])=>{
   db.exec('BEGIN');try{for(const s of statements){if(s.values)db.prepare(s.statement).run(...s.values as []);else execute(s.statement);}db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}return {};
  }};
 return new AndroidSqliteOfflinePersistence();
}

describe('actual SQLite legacy schema upgrade through the production adapter',()=>{
 it('preserves exact legacy text, metadata and pending outbox while adding columns',async()=>{
  const adapter=legacy();const record=await adapter.getRecord('legacy');
  expect(record?.payload['content']).toBe(text);expect(record?.payload['metadata']).toEqual({unknown:{preserve:'終'},specialized:{panels:[{id:'old-panel'}]}});
  expect(record?.userId).toBeNull();expect(record?.localRevision).toBeUndefined();
  expect((await adapter.listQueue('project'))[0]).toMatchObject({localId:'legacy',operation:'UPSERT',userId:null});
  expect(database!.prepare('PRAGMA table_info(offline_records)').all().map(r=>r['name'])).toContain('local_revision');
 });
 it('reopening is idempotent and preserves an already established owner',async()=>{
  const first=legacy(true);await first.getRecord('legacy');
  const second=new AndroidSqliteOfflinePersistence();expect((await second.getRecord('legacy'))?.userId).toBe('owner');
  expect((await second.getRecord('legacy'))?.payload['content']).toBe(text);expect(await second.listQueue('project')).toHaveLength(1);
 });
 it('can retry an interrupted additive upgrade without losing the legacy row',async()=>{
  const adapter=legacy();fixture.failAlter=true;
  await expect(adapter.getRecord('legacy')).rejects.toThrow('Interrupted schema upgrade');
  expect(database!.prepare('SELECT payload FROM offline_records').get()?.['payload']).toContain('LEGACY');
  expect((await adapter.getRecord('legacy'))?.payload['content']).toBe(text);
 });
 it('can retry a transient connection failure on the same adapter',async()=>{
  const adapter=legacy();fixture.failConnect=true;
  await expect(adapter.getRecord('legacy')).rejects.toThrow('Transient SQLite connection');
  expect((await adapter.getRecord('legacy'))?.payload['content']).toBe(text);
 });
});
