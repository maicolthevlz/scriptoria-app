import { Injector,runInInjectionContext } from '@angular/core';
import {afterEach,expect,it,vi} from 'vitest';
import {ProjectRepository} from '../../core/services';
import {ProjectExportService} from '../export/project-export.service';
import {ScriptoriaArchiveService} from './scriptoria-archive.service';
import {AutoBackupService} from './auto-backup.service';
const disk=vi.hoisted(()=>({files:new Map<string,string>(),corrupt:false}));
vi.mock('@capacitor/core',()=>({Capacitor:{isNativePlatform:()=>true,getPlatform:()=> 'web'}}));
vi.mock('@capacitor/filesystem',()=>({Directory:{Documents:'DOCUMENTS'},Encoding:{UTF8:'utf8'},Filesystem:{writeFile:vi.fn(async(o:{path:string;data:string})=>{disk.files.set(o.path,o.data);}),readFile:vi.fn(async(o:{path:string})=>({data:disk.corrupt?'TRUNCATED':disk.files.get(o.path)}))}}));
afterEach(()=>{disk.files.clear();disk.corrupt=false;vi.clearAllMocks();});
function fixture(){const mergeConfig=vi.fn(async()=>{});const injector=Injector.create({providers:[{provide:ProjectRepository,useValue:{mergeConfig}},{provide:ScriptoriaArchiveService,useValue:{buildFor:async()=>({manifest:{createdAt:'2026-10-24T00:00:00Z'},project:{identity:{title:'Synthetic'}}})}},{provide:ProjectExportService,useValue:{loadBundle:async()=>{throw Error('Optional markdown unavailable');}}}]});return {service:runInInjectionContext(injector,()=>new AutoBackupService()),mergeConfig};}
it('does not acknowledge a truncated native read-back as a successful backup',async()=>{const {service,mergeConfig}=fixture();disk.corrupt=true;await expect(service.backupNow('dbf05000-0000-4000-8000-000000000020')).rejects.toThrow('verificar');expect(mergeConfig).not.toHaveBeenCalled();expect(service.lastBackupAt()).toBeNull();});
it('writes a new immutable revision on retry and preserves the previous bytes',async()=>{const {service,mergeConfig}=fixture();await service.backupNow('dbf05000-0000-4000-8000-000000000020');const previous=[...disk.files.entries()][0];await service.backupNow('dbf05000-0000-4000-8000-000000000020');expect(disk.files.size).toBe(2);expect(disk.files.get(previous[0])).toBe(previous[1]);expect(mergeConfig).toHaveBeenCalledTimes(2);});
