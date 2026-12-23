import { DestroyRef, Injector, runInInjectionContext } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionService } from '../../core/services';
import { PerformanceTelemetryService } from '../../core/performance-telemetry.service';
import { WritingAssistantRepository } from '../../data/repositories/writing-assistant.repository';
import { WritingAssistantService } from './writing-assistant.service';
import type { AssistantProviderStatus } from './assistant-provider-status';
import type { WritingAssistantRequest } from './writing-assistant.models';

const status = (used = 1) => ({ userDaily: { used, limit: 5 } }) as AssistantProviderStatus;
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { resolve, promise };
}
function setup() {
  let user: { id: string } | null = { id: 'user-a' };
  let listener!: (user: { id: string } | null) => void;
  const repository = { providerStatus: vi.fn().mockResolvedValue(status()), assist: vi.fn() };
  const injector = Injector.create({ providers: [
    { provide: WritingAssistantRepository, useValue: repository },
    { provide: SessionService, useValue: { user: () => user, onUserChange: (callback: typeof listener) => { listener = callback; callback(user); return vi.fn(); } } },
    { provide: PerformanceTelemetryService, useValue: { record: vi.fn() } },
    { provide: DestroyRef, useValue: { onDestroy: vi.fn() } },
  ] });
  const service = runInInjectionContext(injector, () => new WritingAssistantService());
  return { service, repository, changeUser: (value: typeof user) => { user = value; listener(user); } };
}
afterEach(() => { vi.unstubAllGlobals();vi.useRealTimers(); });
beforeEach(() => { vi.stubGlobal('navigator', { onLine: true }); });

describe('La Musa provider capacity lifecycle', () => {
  it('loads lazily, coalesces in-flight requests and uses only a short quota cache', async () => {
    const { service, repository } = setup();
    expect(repository.providerStatus).not.toHaveBeenCalled();
    const pending = deferred<AssistantProviderStatus>();
    repository.providerStatus.mockReturnValueOnce(pending.promise);
    const first = service.refreshProviderStatus();
    await service.refreshProviderStatus();
    expect(repository.providerStatus).toHaveBeenCalledTimes(1);
    pending.resolve(status()); await first;
    await service.refreshProviderStatus();
    expect(repository.providerStatus).toHaveBeenCalledTimes(1);
    await service.refreshProviderStatus(true);
    expect(repository.providerStatus).toHaveBeenCalledTimes(2);
  });
  it('discards late quota results from the previous account and resets provider selection', async () => {
    const { service, repository, changeUser } = setup();
    service.providerPreference.set('GROQ');
    const pending = deferred<AssistantProviderStatus>();
    repository.providerStatus.mockReturnValueOnce(pending.promise);
    const first = service.refreshProviderStatus();
    changeUser({ id: 'user-b' });
    expect(service.providerPreference()).toBe('AUTO');
    await service.refreshProviderStatus();
    pending.resolve(status(99)); await first;
    expect(service.providerStatus()?.userDaily.used).toBe(1);
  });
  it('clears usage on logout and cannot request it without a session', async () => {
    const { service, repository, changeUser } = setup();
    await service.refreshProviderStatus(); changeUser(null);
    expect(service.providerStatus()).toBeNull();
    await service.refreshProviderStatus(true);
    expect(repository.providerStatus).toHaveBeenCalledTimes(1);
  });
  it('never displays cached counts as current while offline; reconnect refreshes', async () => {
    const { service, repository } = setup();
    await service.refreshProviderStatus();
    vi.stubGlobal('navigator', { onLine: false });
    await service.refreshProviderStatus();
    expect(service.providerStatus()).toBeNull(); expect(service.statusError()).toContain('Sin conexión');
    vi.stubGlobal('navigator', { onLine: true });
    await service.refreshProviderStatus();
    expect(repository.providerStatus).toHaveBeenCalledTimes(2); expect(service.statusError()).toBeNull();
  });
  it('shows query failures without fabricating available quota', async () => {
    const { service, repository } = setup();
    await service.refreshProviderStatus();
    repository.providerStatus.mockRejectedValueOnce(new Error('No disponible'));
    await service.refreshProviderStatus(true);
    expect(service.providerStatus()).toBeNull(); expect(service.statusError()).toBe('No disponible');
    expect(service.statusLoading()).toBe(false);
  });
  it('sends the chosen provider and refreshes counters after a failed attempt', async () => {
    const { service, repository } = setup();
    repository.assist.mockRejectedValueOnce(new Error('Proveedor ocupado'));
    const request = { requestKey: 'request-12345678', action: 'CONTINUE', providerPreference: 'GROQ',
      projectId: 'p', documentId: 'd', projectTitle: '', documentTitle: '', documentText: 'Lluvia',
      selectedText: null, instruction: '', characterNames: [], locationNames: [], chapterTitles: [], writingLocale: 'es-CO' } as WritingAssistantRequest;
    await service.assist(request);
    expect(repository.assist).toHaveBeenCalledWith(expect.objectContaining({ providerPreference: 'GROQ', documentText: 'Lluvia' }),expect.any(AbortSignal));
    expect(repository.providerStatus).toHaveBeenCalledTimes(1);
  });
  it('cancels the transport on close/context reset and rejects late output',async()=>{
    const {service,repository}=setup(),pending=deferred<any>();repository.assist.mockReturnValueOnce(pending.promise);
    const request={requestKey:'cancel-fixture',action:'CONTINUE',projectId:'p',documentId:'d',projectTitle:'',documentTitle:'',documentText:'Keep me',selectedText:null,instruction:'',characterNames:[],locationNames:[],chapterTitles:[],writingLocale:'es-CO'} as WritingAssistantRequest;
    const running=service.assist(request),signal=repository.assist.mock.calls[0][1] as AbortSignal;
    service.reset();expect(signal.aborted).toBe(true);expect(service.loading()).toBe(false);
    pending.resolve({content:'Late proposal'});expect(await running).toBeNull();expect(service.result()).toBeNull();expect(service.resultRequestKey()).toBeNull();
  });
  it('bounds a stalled transport at 45 seconds and releases loading',async()=>{
    vi.useFakeTimers();const {service,repository}=setup();repository.assist.mockImplementation((_request,signal:AbortSignal)=>new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(new DOMException('Cancelled','AbortError')),{once:true})));
    const request={requestKey:'timeout-fixture',action:'CONTINUE',projectId:'p',documentId:'d',projectTitle:'',documentTitle:'',documentText:'Keep me',selectedText:null,instruction:'',characterNames:[],locationNames:[],chapterTitles:[],writingLocale:'es-CO'} as WritingAssistantRequest;
    const running=service.assist(request);await vi.advanceTimersByTimeAsync(45000);expect(await running).toBeNull();expect(service.loading()).toBe(false);expect(service.error()).not.toBeNull();expect(vi.getTimerCount()).toBe(0);
  });
});
