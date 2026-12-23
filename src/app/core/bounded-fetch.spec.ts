import { afterEach, describe, expect, it, vi } from 'vitest';
import { boundedFetch } from './bounded-fetch';
afterEach(()=>vi.useRealTimers());
describe('bounded Supabase transport',()=>{
  it('releases a hung request and aborts transport so the durable outbox can retry',async()=>{
    vi.useFakeTimers();let signal:AbortSignal|undefined;
    const fetcher=vi.fn((_input:unknown,init?:RequestInit)=>{signal=init?.signal??undefined;return new Promise<Response>(()=>{});});
    const task=boundedFetch(fetcher as typeof fetch,100)('https://example.invalid');
    const rejection=expect(task).rejects.toThrow('Network timeout');
    await vi.advanceTimersByTimeAsync(100);await rejection;expect(signal?.aborted).toBe(true);
  });
  it('preserves an explicit caller cancellation and clears timers after success',async()=>{
    vi.useFakeTimers();const controller=new AbortController();controller.abort();
    const fetcher=vi.fn(async(_input:unknown,init?:RequestInit)=>{expect(init?.signal?.aborted).toBe(true);return new Response('{}');});
    expect((await boundedFetch(fetcher as typeof fetch,100)('https://example.invalid',{signal:controller.signal})).status).toBe(200);
    expect(vi.getTimerCount()).toBe(0);
  });
});
