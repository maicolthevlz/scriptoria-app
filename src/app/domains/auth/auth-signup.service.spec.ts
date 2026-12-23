import '@angular/compiler';
import {signal} from '@angular/core';
import * as sdk from '@supabase/supabase-js';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {AuthService, SessionService, ProjectDraftStore, supabase} from '../../core/services';

vi.mock('@supabase/supabase-js',async original=>{
  const actual=await original<typeof import('@supabase/supabase-js')>();
  return {...actual,createClient:vi.fn(actual.createClient)};
});
vi.mock('../../../environments/environment',async original=>({
  ...await original<typeof import('../../../environments/environment')>(),
  environment:{supabaseUrl:'https://otp-fixture.supabase.co',supabaseAnonKey:'sb_publishable_fixture'},
}));

const user={id:'signup-fixture',email:'writer@example.invalid',aud:'authenticated',created_at:'',app_metadata:{},user_metadata:{}};
const pendingResult=()=>({data:{user,session:null},error:null});
const activeSession=():sdk.Session=>({user,access_token:'synthetic',refresh_token:'synthetic',expires_in:3600,token_type:'bearer'});

describe('registration cannot authenticate before native email confirmation',()=>{
  let native: {signUp:ReturnType<typeof vi.fn>;signOut:ReturnType<typeof vi.fn>;stopAutoRefresh:ReturnType<typeof vi.fn>};
  const create=vi.mocked(sdk.createClient);
  let service:AuthService;
  let sessions:{session:ReturnType<typeof signal<sdk.Session|null>>};
  beforeEach(()=>{
    vi.stubGlobal('location',{origin:'https://scriptoria.example'});
    native={signUp:vi.fn(async()=>pendingResult()),signOut:vi.fn(async()=>({error:null})),stopAutoRefresh:vi.fn(async()=>{})};
    create.mockReturnValue({auth:native} as unknown as ReturnType<typeof sdk.createClient>);
    sessions={session:signal<sdk.Session|null>(null)};
    service=new AuthService(sessions as unknown as SessionService,{} as ProjectDraftStore);
  });
  afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});

  it('requests native signup once, with no persistent/shared session or login OTP',async()=>{
    const shared=vi.spyOn(supabase.auth,'signUp'),loginOtp=vi.spyOn(supabase.auth,'signInWithOtp');
    await expect(service.signUp(' Writer ',' writer@example.invalid ','fixture-password','captcha')).resolves.toBe(false);
    expect(create).toHaveBeenCalledWith('https://otp-fixture.supabase.co','sb_publishable_fixture',{
      auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,flowType:'implicit'},
      global:{fetch:expect.any(Function)},
    });
    expect(native.signUp).toHaveBeenCalledExactlyOnceWith({email:'writer@example.invalid',password:'fixture-password',options:{
      data:{display_name:'Writer'},emailRedirectTo:'https://scriptoria.example/auth/callback',captchaToken:'captcha',
    }});
    expect(sessions.session()).toBeNull();expect(shared).not.toHaveBeenCalled();expect(loginOtp).not.toHaveBeenCalled();
    expect(native.stopAutoRefresh).toHaveBeenCalledOnce();
  });
  it('rejects accidental server auto-confirmation and disposes that session',async()=>{
    native.signUp.mockResolvedValue({data:{user,session:activeSession()},error:null});
    await expect(service.signUp('Writer',user.email,'fixture-password')).rejects.toThrow('native email confirmation');
    expect(native.signOut).toHaveBeenCalledExactlyOnceWith({scope:'local'});expect(sessions.session()).toBeNull();
  });
  it('does not overwrite the existing account session during signup or error',async()=>{
    const before={...activeSession(),user:{...user,id:'previous-user'}};sessions.session.set(before);
    await service.signUp('Writer',user.email,'fixture-password');expect(sessions.session()).toBe(before);
    native.signUp.mockRejectedValue(new TypeError('Network unavailable'));
    await expect(service.signUp('Writer',user.email,'fixture-password')).rejects.toThrow();expect(sessions.session()).toBe(before);
  });
  it('keeps duplicate-account responses opaque and never authenticates the fake identity',async()=>{
    native.signUp.mockResolvedValue({data:{user:{...user,identities:[]},session:null},error:null});
    await expect(service.signUp('Writer',user.email,'fixture-password')).resolves.toBe(false);expect(sessions.session()).toBeNull();
  });
  it('preserves rate-limit errors and allows recovery after the failed call',async()=>{
    native.signUp.mockResolvedValueOnce({data:{user:null,session:null},error:{status:429,code:'over_email_send_rate_limit'}});
    await expect(service.signUp('Writer',user.email,'fixture-password')).rejects.toMatchObject({status:429});
    await expect(service.signUp('Writer',user.email,'fixture-password')).resolves.toBe(false);
  });
  it('rejects incomplete server responses without access',async()=>{
    native.signUp.mockResolvedValue({data:{user:null,session:null},error:null});
    await expect(service.signUp('Writer',user.email,'fixture-password')).rejects.toThrow('pending identity');expect(sessions.session()).toBeNull();
  });
  it('prevents concurrent duplicate registration requests',async()=>{
    let complete!:(value:ReturnType<typeof pendingResult>)=>void;
    native.signUp.mockImplementation(()=>new Promise(resolve=>{complete=resolve;}));
    const first=service.signUp('Writer',user.email,'fixture-password');
    await expect(service.signUp('Writer',user.email,'fixture-password')).rejects.toThrow('Espera');
    expect(native.signUp).toHaveBeenCalledOnce();complete(pendingResult());await first;
  });
  it('keeps existing password login on the shared native Auth client',async()=>{
    const session=activeSession();const login=vi.spyOn(supabase.auth,'signInWithPassword').mockResolvedValue({data:{session,user},error:null});
    await service.signIn(' writer@example.invalid ','fixture-password','captcha');
    expect(login).toHaveBeenCalledWith({email:user.email,password:'fixture-password',options:{captchaToken:'captcha'}});
    expect(sessions.session()).toBe(session);expect(native.signUp).not.toHaveBeenCalled();
  });
});
