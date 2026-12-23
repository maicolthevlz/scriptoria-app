import '@angular/compiler';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {createEnvironmentInjector,runInInjectionContext} from '@angular/core';
import {Router} from '@angular/router';
import {ProjectTeamComponent} from './project-team.component';
import {ManuscriptCollaborationRepository} from '../../data/repositories/manuscript-collaboration.repository';
import {SessionService} from '../../core/services';

describe('project team actual component lifecycle',()=>{
 let team:ProjectTeamComponent,changed:()=>void;
 let scope:ReturnType<typeof createEnvironmentInjector>;
 const detach=vi.fn(),navigate=vi.fn();
 const api={invite:vi.fn(),accept:vi.fn(),reject:vi.fn(),role:vi.fn(),team:vi.fn(),changeRole:vi.fn(),revokeInvitation:vi.fn()};
 beforeEach(()=>{
  vi.resetAllMocks();api.role.mockResolvedValue('OWNER');api.team.mockResolvedValue({members:[],invitations:[]});
  scope=createEnvironmentInjector([{provide:SessionService,useValue:{onUserChange:(fn:()=>void)=>{changed=fn;fn();return detach;}}},{provide:Router,useValue:{navigate}},{provide:ManuscriptCollaborationRepository,useValue:api}],null as never);
  team=runInInjectionContext(scope,()=>new ProjectTeamComponent());
 });
 afterEach(()=>{team.ngOnDestroy();scope.destroy();});
 it('clears recipient, code and permissions on account/project changes',()=>{
  team.email='other@example.invalid';team.code='a'.repeat(64);team.createdCode.set(team.code);team.inviteRole='READER';team.role.set('OWNER');
  changed();expect(team.email).toBe('');expect(team.code).toBe('');expect(team.createdCode()).toBe('');expect(team.role()).toBeNull();expect(team.inviteRole).toBe('EDITOR');
 });
 it('retries lost ACK with same code, then creates a fresh invitation after confirmed success',async()=>{
  team.projectId='project';team.email='reader@example.invalid';api.invite.mockRejectedValueOnce(Error('network')).mockResolvedValue(undefined);
  await team.invite();await team.invite();await team.invite();
  const calls=api.invite.mock.calls;expect(calls[0][3]).toBe(calls[1][3]);expect(calls[2][3]).not.toBe(calls[1][3]);expect(team.createdCode()).toBe(calls[2][3]);
 });
 it('never publishes a late code after account switching',async()=>{
  let finish!:()=>void;api.invite.mockReturnValue(new Promise<void>(resolve=>{finish=resolve;}));team.projectId='project';team.email='reader@example.invalid';
  const pending=team.invite();changed();finish();await pending;expect(team.createdCode()).toBe('');expect(team.email).toBe('');
 });
 it('rejects only through the repository ACK and does not navigate to the manuscript',async()=>{
  team.code='b'.repeat(64);api.reject.mockResolvedValue(undefined);await team.reject();
  expect(api.reject).toHaveBeenCalledWith('b'.repeat(64));expect(team.code).toBe('');expect(team.message()).toContain('rechazada');expect(navigate).not.toHaveBeenCalled();
 });
 it('retains a rejection code on network failure for an idempotent retry',async()=>{
  team.code='b'.repeat(64);api.reject.mockRejectedValue(Error('network'));await team.reject();expect(team.code).toBe('b'.repeat(64));expect(team.message()).toBe('');expect(team.error()).not.toBe('');
 });
 it('ignores late rejection success after changing account',async()=>{
  let finish!:()=>void;api.reject.mockReturnValue(new Promise<void>(resolve=>{finish=resolve;}));team.code='b'.repeat(64);
  const pending=team.reject();changed();finish();await pending;expect(team.message()).toBe('');
 });
 it('shows actual expiry without inventing an accepted or granted state',()=>{
  const invite={id:'id',role:'EDITOR',status:'PENDING',expires_at:new Date(Date.now()-1000).toISOString()};
  expect(team.invitationStatus(invite)).toBe('Caducada');expect(team.expired(invite)).toBe(true);
  expect(team.invitationStatus({...invite,status:'REJECTED'})).toBe('Rechazada');expect(team.invitationStatus({...invite,status:'ACCEPTED'})).toBe('Aceptada');
 });
});
