import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {uploadLocalFirstMedia} from './local-first-media-upload';
import {OfflineMediaUploadQueued} from '../../domains/offline/offline.models';
const gate=vi.hoisted(()=>({unlock:vi.fn(),platform:vi.fn()}));
vi.mock('@capacitor/core',()=>({Capacitor:{getPlatform:gate.platform}}));
vi.mock('../../domains/monetization/image-upload-gate.service',()=>({ImageUploadGateService:class ImageUploadGateService{}}));
const file=new File([new Uint8Array([255,216,255,1])],'camera.jpg',{type:'image/jpeg'});
const optimized=new File([new Uint8Array([4,5,6])],'optimized.webp',{type:'image/webp'});
function fixture(){
 const capture=vi.fn(async(input)=>({id:input.mediaId,input,file:input.file}));const mark=vi.fn(),remove=vi.fn(),upload=vi.fn(),kick=vi.fn(),watch=vi.fn(async()=>{});
 const deps={session:{user:()=>({id:'actor'})},imageCompression:{compress:async()=>({file:optimized,width:1,height:1,originalWidth:1,originalHeight:1,compressed:true})},globalSettings:{settings:()=>({imageQuality:'balanced'})},offline:{captureMediaUpload:capture,markMediaUnlockState:mark,removeMediaUpload:remove},sync:{kick,watch},remote:{upload},injector:{get:()=>({unlock:gate.unlock})}} as unknown as Parameters<typeof uploadLocalFirstMedia>[1];
 return {deps,capture,mark,remove,upload,kick};
}
beforeEach(()=>{vi.resetAllMocks();vi.stubGlobal('navigator',{onLine:true});gate.platform.mockReturnValue('web');});
afterEach(()=>vi.unstubAllGlobals());
describe('all narrative photos are durable before monetization',()=>{
 const input={projectId:'project',mediaId:'stable-media',file,category:'OTHER' as const};
 it('keeps selected bytes and pending state after explicit cancellation',async()=>{
  const f=fixture();gate.unlock.mockImplementation(async()=>{expect(f.capture).toHaveBeenCalledOnce();expect(f.mark).toHaveBeenCalledWith('stable-media','pending_unlock');return false;});
  await expect(uploadLocalFirstMedia(input,f.deps)).rejects.toBeInstanceOf(OfflineMediaUploadQueued);expect(f.upload).not.toHaveBeenCalled();expect(f.remove).not.toHaveBeenCalled();expect(f.capture.mock.calls[0][0].file).toBe(optimized);
 });
 it('preserves the image without opening ads or uploading while offline',async()=>{
  vi.stubGlobal('navigator',{onLine:false});const f=fixture();
  await expect(uploadLocalFirstMedia(input,f.deps)).rejects.toBeInstanceOf(OfflineMediaUploadQueued);expect(f.capture).toHaveBeenCalledOnce();expect(gate.unlock).not.toHaveBeenCalled();expect(f.upload).not.toHaveBeenCalled();expect(f.remove).not.toHaveBeenCalled();
 });
 it('retains bytes when the ad provider fails',async()=>{
  const f=fixture();gate.unlock.mockRejectedValue(Error('no fill'));await expect(uploadLocalFirstMedia(input,f.deps)).rejects.toBeInstanceOf(OfflineMediaUploadQueued);expect(f.remove).not.toHaveBeenCalled();expect(f.upload).not.toHaveBeenCalled();
 });
 it('queues an unlocked photo after a backend failure using the same stable id',async()=>{
  const f=fixture();gate.unlock.mockResolvedValue(true);f.upload.mockRejectedValue({status:503});await expect(uploadLocalFirstMedia(input,f.deps)).rejects.toBeInstanceOf(OfflineMediaUploadQueued);expect(f.mark).toHaveBeenCalledWith('stable-media','unlocked');expect(f.remove).not.toHaveBeenCalled();expect(f.kick).toHaveBeenCalledOnce();
 });
 it('only removes local bytes after confirmed upload',async()=>{
  const f=fixture();gate.unlock.mockResolvedValue(true);f.upload.mockResolvedValue({id:'stable-media'});expect(await uploadLocalFirstMedia(input,f.deps)).toEqual({id:'stable-media'});expect(f.remove).toHaveBeenCalledWith('stable-media');expect(f.upload.mock.invocationCallOrder[0]).toBeLessThan(f.remove.mock.invocationCallOrder[0]);
 });
});
