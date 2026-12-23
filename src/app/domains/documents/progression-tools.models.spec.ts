import { describe,expect,it } from 'vitest';
import { creativeNames,literalMatches,paragraphRhythm } from './progression-tools.models';
describe('bounded local writing tools',()=>{
 it('literal matching never executes a regular expression',()=>{expect(literalMatches('a.*b a.*b','a.*b')).toEqual([0,5]);});
 it('distinguishes case optionally',()=>{expect(literalMatches('Ána ána','ána')).toEqual([0,4]);expect(literalMatches('Ána ána','ána',true)).toEqual([4]);});
 it('preserves Unicode offsets and non-overlapping matches',()=>{expect(literalMatches('İ🙂aaaa','aa')).toEqual([3,5]);});
 it('rejects oversized sets without partially modifying text',()=>{expect(literalMatches('x'.repeat(1001),'x')).toBeNull();expect(literalMatches('x'.repeat(1000),'x')?.length).toBe(1000);});
 it('ignores empty searches',()=>{expect(literalMatches('text','')).toEqual([]);});
 it('shows real paragraph lengths without assigning literary quality',()=>{expect(paragraphRhythm('uno dos\n\n tres')).toEqual([{index:1,words:2},{index:2,words:1}]);});
 it('makes eight distinct offline suggestions for every seed',()=>{for(let seed=0;seed<64;seed++)expect(new Set(creativeNames(seed)).size).toBe(8);});
});
