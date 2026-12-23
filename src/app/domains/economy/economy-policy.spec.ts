import {describe,expect,it} from 'vitest';
import {parseEconomyPolicy} from './economy-policy';
const policy={version:'1.0',userId:'a',freeImagesPerCategory:4,unverifiedLegacyRewards:2,essentialAccess:'ALWAYS',transferable:false};
describe('verified economy policy',()=>{
 it('accepts only bounded server configuration',()=>{expect(parseEconomyPolicy(policy)?.freeImagesPerCategory).toBe(4);});
 it.each([0,-1,101,1.5,'4',Infinity])('rejects invalid capacity %s',freeImagesPerCategory=>{expect(parseEconomyPolicy({...policy,freeImagesPerCategory})).toBeNull();});
 it('cannot present gated essentials or transferable currency as V1',()=>{expect(parseEconomyPolicy({...policy,essentialAccess:'PREMIUM'})).toBeNull();expect(parseEconomyPolicy({...policy,transferable:true})).toBeNull();});
});
