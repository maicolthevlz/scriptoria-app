import '@angular/compiler';
import {describe,expect,it} from 'vitest';
import {PROGRESSION_FEATURES} from './progression-catalog';
import {PROGRESSION_FEATURE_KEYS,isProgressionFeature} from './progression-feature-keys';
import {SMART_WRITER_FEATURES} from './smart-writer-features';
import {EDITOR_REWARD_TOOL_KEYS} from '../documents/progression-tools.component';
describe('smart tools extend existing entitlements without another progression policy',()=>{
 it('keeps the lightweight validation identity identical to the display catalog',()=>expect(new Set(PROGRESSION_FEATURE_KEYS)).toEqual(new Set(Object.keys(PROGRESSION_FEATURES))));
 it('implements every feature deep-link in the existing tool panel',()=>expect(new Set(EDITOR_REWARD_TOOL_KEYS)).toEqual(new Set(PROGRESSION_FEATURE_KEYS)));
 it('adds exactly three early-level optional enhancements, preserving manual integrity operations',()=>{expect(Object.values(SMART_WRITER_FEATURES).map(f=>f.level)).toEqual([2,3,4]);expect(PROGRESSION_FEATURES.NAMES.level).toBe(5);expect(PROGRESSION_FEATURES.GEMINI.level).toBe(40);});
 it('validates the new keys and rejects inherited properties or invented entitlements',()=>{expect(isProgressionFeature('SMART_LINKS')).toBe(true);expect(isProgressionFeature('UNIVERSE_AUTOCOMPLETE')).toBe(true);expect(isProgressionFeature('constructor')).toBe(false);expect(isProgressionFeature('FREE_GEMINI')).toBe(false);});
});
