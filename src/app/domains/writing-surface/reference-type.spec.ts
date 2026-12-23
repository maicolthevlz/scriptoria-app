import {describe,expect,it,vi} from 'vitest';
import {ensureReferenceType} from './reference-type';
import type {EntityRepository} from '../../data/repositories/entity.repository';
const existing={id:'custom-id',typeKey:'CHARACTER',displayName:'Mis viajeros',isEnabled:true,config:{future:7}};
function repo(types:unknown[]=[]){return {listTypes:vi.fn(async()=>types),createType:vi.fn(async(value)=>({id:'new',...value})),ensureSystemType:vi.fn(async()=>existing)};}
describe('manuscript type creation respects the real project catalog',()=>{
 it('reuses existing custom captions/config rather than upserting default names',async()=>{const repository=repo([existing]);expect(await ensureReferenceType(repository as unknown as EntityRepository,'p','CHARACTER')).toBe(existing);expect(repository.ensureSystemType).not.toHaveBeenCalled();expect(repository.createType).not.toHaveBeenCalled();});
 it.each(['EVENT','LORE','CONCEPT'] as const)('creates compatible %s through the existing type repository',async kind=>{const repository=repo();await ensureReferenceType(repository as unknown as EntityRepository,'p',kind);expect(repository.createType).toHaveBeenCalledWith(expect.objectContaining({projectId:'p',typeKey:kind}));expect(repository.ensureSystemType).not.toHaveBeenCalled();});
 it('retains system defaults only for a truly absent system type',async()=>{const repository=repo();await ensureReferenceType(repository as unknown as EntityRepository,'p','LOCATION');expect(repository.ensureSystemType).toHaveBeenCalledWith('p','PLACE');});
 it('does not create any type after an account/context change',async()=>{const repository=repo();await expect(ensureReferenceType(repository as unknown as EntityRepository,'p','CONCEPT',()=>false)).rejects.toThrow('contexto cambió');expect(repository.createType).not.toHaveBeenCalled();});
});
