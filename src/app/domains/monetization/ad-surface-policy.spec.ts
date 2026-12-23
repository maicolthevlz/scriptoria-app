import {afterEach,describe,it,expect,vi} from 'vitest';
import {automaticAdSurfaceSafe,browsingAdRoute} from './ad-surface-policy';
import {nativeAdFrame} from './native-ad-host';
afterEach(()=>vi.unstubAllGlobals());
describe('advertising never overlays writing or inaccessible geometry',()=>{
 it.each(['/projects/p/documents/d/write','/projects/new','/projects/p/settings','/auth/login','/export','/compiler'])('excludes %s',path=>expect(browsingAdRoute(path)).toBe(false));
 it.each(['/home','/projects','/recompensas?vista=tienda'])('permits browsing surface %s',path=>expect(browsingAdRoute(path)).toBe(true));
 it('blocks fullscreen while any editor/dialog is focused or the app is hidden',()=>{
  vi.stubGlobal('location',{pathname:'/home'});vi.stubGlobal('document',{visibilityState:'visible',querySelector:()=>({})});expect(automaticAdSurfaceSafe()).toBe(false);
  vi.stubGlobal('document',{visibilityState:'hidden',querySelector:()=>null});expect(automaticAdSurfaceSafe()).toBe(false);
 });
 it('only reveals fully visible native placements outside navigation and header',()=>{
  const rect={left:10,top:100,width:300,height:440};expect(nativeAdFrame(rect,390,844,true).visible).toBe(true);
  expect(nativeAdFrame({...rect,top:20},390,844,true).visible).toBe(false);expect(nativeAdFrame({...rect,left:-1},390,844,true).visible).toBe(false);
  expect(nativeAdFrame(rect,320,600,true).visible).toBe(false);expect(nativeAdFrame(rect,390,844,false).visible).toBe(false);expect(nativeAdFrame({...rect,width:NaN},390,844,true).visible).toBe(false);
 });
});
