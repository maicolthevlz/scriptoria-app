import '@angular/compiler';
import {signal} from '@angular/core';
import {describe,expect,it,vi} from 'vitest';
vi.mock('@ionic/angular/standalone',()=>({IonContent:class {},IonSpinner:class {}}));
import {DocumentEditorPage} from './document-editor.page';
function setup(){
 const page=Object.create(DocumentEditorPage.prototype) as DocumentEditorPage;
 const document=signal({version:3,plainText:'LOCAL ÚNICO 🌌 e\u0301\r\n終  '}),remoteRevision=signal<number|null>(null),collaborationNotice=signal('');
 Object.assign(page,{document,remoteRevision,collaborationNotice});
 const observe=(value?:number)=>(page as unknown as {observeRemoteRevision(value?:number):void}).observeRemoteRevision(value);
 return {page,document,remoteRevision,collaborationNotice,observe};
}
describe('actual editor remote revision high-water and local draft fence',()=>{
 it('never replaces text or regresses an announced revision on duplicate/out-of-order events',()=>{
  const {document,remoteRevision,observe}=setup(),original=document();
  for(const v of [9,7,9,6])observe(v);expect(remoteRevision()).toBe(9);expect(document()).toBe(original);
 });
 it('rejects invalid, already saved and older revisions',()=>{
  const {remoteRevision,observe,collaborationNotice}=setup();
  for(const v of [undefined,0,-1,NaN,Infinity,2.5,Number.MAX_SAFE_INTEGER+1,2,3])observe(v);
  expect(remoteRevision()).toBeNull();expect(collaborationNotice()).toBe('');observe(4);expect(remoteRevision()).toBe(4);
 });
 it('flushes typing before deciding whether remote preview is safe',async()=>{
  const {page,document}=setup(),original=document(),getPersistedDocument=vi.fn();
  const saveState=signal('saved');Object.assign(page,{saveState,manuscriptRole:signal('EDITOR'),repository:{getPersistedDocument},structuredEditor:{flushPendingChange:()=>saveState.set('dirty')}});
  await page.loadRemoteRevision();expect(getPersistedDocument).not.toHaveBeenCalled();expect(document()).toBe(original);
 });
 it('never reads/replaces remote text while a durable local operation is pending',async()=>{
  const {page,document}=setup(),original=document(),getPersistedDocument=vi.fn();
  Object.assign(page,{saveState:signal('saved'),manuscriptRole:signal('EDITOR'),smartSessions:{user:()=>({id:'author'})},localDrafts:{pendingForDocument:async()=>({syncState:'PENDING'})},repository:{getPersistedDocument}});
  await page.loadRemoteRevision();expect(getPersistedDocument).not.toHaveBeenCalled();expect(document()).toBe(original);
 });
});
