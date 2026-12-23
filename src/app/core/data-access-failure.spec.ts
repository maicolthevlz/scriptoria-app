import {describe,it,expect} from 'vitest';
import {dataFailureKind,mayUseLocalAfter} from './data-access-failure';
describe('failure handling never substitutes cached authorization for revocation',()=>{
 it.each(['SQLite database is locked','SQLite connection failed','SQLite disk full','IndexedDB unavailable',{name:'QuotaExceededError'},{message:'database is locked'}])('does not claim corruption for storage availability failures: %j',error=>{
  expect(dataFailureKind(error)).toBe('STORAGE');expect(mayUseLocalAfter(error)).toBe(false);
 });
 it.each(['database disk image is malformed','file is not a database',{code:'SQLITE_CORRUPT'}])('recognizes actual database integrity failures: %j',error=>expect(dataFailureKind(error)).toBe('CORRUPTION'));
 it('does not mistake malformed JWTs for a damaged manuscript',()=>expect(dataFailureKind({status:401,message:'malformed JWT'})).toBe('AUTH'));
 it.each([[{status:401},'AUTH'],[{code:'PGRST301'},'AUTH'],[{code:'42501',message:'Session verification required'},'AUTH'],[{status:403},'PERMISSION'],[{code:'42501',message:'Document not accessible'},'PERMISSION'],[{code:'PT404'},'NOT_FOUND'],[{code:'PGRST002'},'SERVER'],[new Error('Failed to fetch'),'NETWORK'],[new Error('IndexedDB corrupta'),'CORRUPTION']])('classifies %j', (failure,expected)=>expect(dataFailureKind(failure)).toBe(expected));
 it('denies fallback after actual permission/not-found responses',()=>{expect(mayUseLocalAfter({status:403})).toBe(false);expect(mayUseLocalAfter({code:'PT404'})).toBe(false);expect(mayUseLocalAfter({status:503})).toBe(true);});
});
