import {describe,it,expect} from 'vitest';
import {withDocumentSaveLock} from './document-save-lock';
describe('foreground/background same-device save lease',()=>{
 it('serializes simultaneous saves and releases after a failure',async()=>{
  const calls:string[]=[];let release!:()=>void;
  const first=withDocumentSaveLock('p:d',async()=>{calls.push('A');await new Promise<void>(r=>release=r);throw new Error('500');});
  const observed=first.catch(()=>{}),second=withDocumentSaveLock('p:d',async()=>calls.push('B'));
  await Promise.resolve();await Promise.resolve();expect(calls).toEqual(['A']);release();await observed;await second;expect(calls).toEqual(['A','B']);
 });
});
