import '@angular/compiler';
import type {Injector} from '@angular/core';
import {beforeEach,describe,expect,it,vi} from 'vitest';
import {uploadProfileImage,resumeProfileImage} from './profile-image-upload';
import {OfflineMediaUploadQueued,type OfflineMediaUpload} from '../../domains/offline/offline.models';
import type {ImageCompressionService} from '../../domains/media/image-compression.service';
const mocks=vi.hoisted(()=>({unlock:vi.fn(),profileImage:vi.fn(),capture:vi.fn(),mark:vi.fn(),remove:vi.fn()}));
vi.mock('../../core/services',()=>({SessionService:class SessionService{}}));
vi.mock('../../domains/offline/offline-store.service',()=>({OfflineStoreService:class OfflineStoreService{}}));
vi.mock('../supabase/contextual-rewards.repository',()=>({ContextualRewardsRepository:class ContextualRewardsRepository{}}));
vi.mock('../../domains/monetization/image-upload-gate.service',()=>({ImageUploadGateService:class ImageUploadGateService{}}));
const file=new File([new Uint8Array([0xff,0xd8,0xff,1])],'camera.jpg',{type:'image/jpeg'});
const optimized=new File([new Uint8Array([1,2,3])],'avatar.webp',{type:'image/webp'});
const compression={compress:async()=>({file:optimized,width:1,height:1,originalWidth:1,originalHeight:1,compressed:true})} as unknown as ImageCompressionService;
let queued:OfflineMediaUpload;
const injector={get:()=>({user:()=>({id:'actor'}),captureMediaUpload:mocks.capture,markMediaUnlockState:mocks.mark,removeMediaUpload:mocks.remove,unlock:mocks.unlock,profileImage:mocks.profileImage})} as unknown as Injector;
beforeEach(()=>{
 vi.resetAllMocks();
 mocks.capture.mockImplementation(async(input)=>{queued={id:input.mediaId,userId:'actor',projectId:'actor',input,file:optimized,fileName:optimized.name,fileType:optimized.type,fileLastModified:0,createdAt:new Date().toISOString(),lastError:null};return queued;});
 mocks.profileImage.mockResolvedValue({state:'UNLOCKED',method:'REWARDED_AD'});
});
describe('profile photos use the durable upload queue',()=>{
 it('captures bytes before asking for an ad and keeps them after cancellation',async()=>{
  mocks.unlock.mockImplementation(async()=>{expect(mocks.capture).toHaveBeenCalledOnce();return false;});
  const call=vi.fn();await expect(uploadProfileImage(file,compression,injector,call)).rejects.toBeInstanceOf(OfflineMediaUploadQueued);
  expect(queued.input.profileAvatar).toBe(true);expect(queued.input.unlockState).toBe('pending_unlock');expect(await queued.file.arrayBuffer()).toEqual(await optimized.arrayBuffer());
  expect(call).not.toHaveBeenCalled();expect(mocks.remove).not.toHaveBeenCalled();
 });
 it('preserves the local image when ad loading fails',async()=>{
  mocks.unlock.mockRejectedValue(Error('no fill'));const call=vi.fn();
  await expect(uploadProfileImage(file,compression,injector,call)).rejects.toBeInstanceOf(OfflineMediaUploadQueued);expect(call).not.toHaveBeenCalled();expect(mocks.remove).not.toHaveBeenCalled();
 });
 it('never activates or uploads an unpaid pending photo during background retry',async()=>{
  await mocks.capture({mediaId:'stable',profileAvatar:true});mocks.profileImage.mockResolvedValue({state:'PENDING_UNLOCK'});const call=vi.fn();
  await expect(resumeProfileImage(queued,injector,call)).rejects.toThrow('profile_image_ad_required');expect(call).not.toHaveBeenCalled();
 });
 it('retains unlocked bytes after a backend failure for another retry',async()=>{
  mocks.unlock.mockResolvedValue(true);const call=vi.fn().mockRejectedValue(Error('backend down'));
  await expect(uploadProfileImage(file,compression,injector,call)).rejects.toBeInstanceOf(OfflineMediaUploadQueued);expect(mocks.mark).toHaveBeenCalledWith(queued.id,'unlocked');expect(mocks.remove).not.toHaveBeenCalled();
 });
 it('recovers a lost acknowledgement through the already active server result',async()=>{
  await mocks.capture({mediaId:'stable',profileAvatar:true});mocks.profileImage.mockResolvedValue({state:'CONSUMED'});const call=vi.fn().mockResolvedValue({readUrl:'https://signed.invalid/avatar'});
  expect(await resumeProfileImage(queued,injector,call)).toBe('https://signed.invalid/avatar');expect(call).toHaveBeenCalledOnce();expect(mocks.unlock).not.toHaveBeenCalled();
 });
});
