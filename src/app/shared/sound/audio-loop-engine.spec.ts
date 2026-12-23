import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioLoopEngine } from './audio-loop-engine';

const sources: { loop: boolean; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }[] = [];
let contexts = 0;
class Context {
  currentTime = 0; destination = {}; state = 'running';
  constructor() { contexts++; }
  resume = vi.fn(async () => { this.state = 'running'; });
  suspend = vi.fn(async () => { this.state = 'suspended'; });
  close = vi.fn(async () => { this.state = 'closed'; });
  decodeAudioData = vi.fn(async () => ({ length: 22050 * 32, numberOfChannels: 1 } as AudioBuffer));
  createBufferSource() { const source = { loop: false, buffer: null, connect: vi.fn(), start: vi.fn(), stop: vi.fn(), disconnect: vi.fn() }; sources.push(source); return source; }
  createGain() { return { gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), setTargetAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() }; }
}
const layer = (id: string, volume = .2) => ({ id, file: '/assets/audio/' + id + '.ogg', volume });
describe('persistent PCM ambience engine', () => {
  beforeEach(() => {
    sources.length = 0; contexts = 0;
    vi.stubGlobal('AudioContext', Context);
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) })));
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
  it('keeps a sample-clock loop running past the former four-second cutoff', async () => {
    vi.useFakeTimers(); const engine = new AudioLoopEngine(); await engine.mix([layer('rain')]);
    await vi.advanceTimersByTimeAsync(120000);
    expect(sources[0].loop).toBe(true); expect(sources[0].stop).not.toHaveBeenCalled();
    expect(engine.diagnostics.voices).toBe(1); await engine.destroy();
  });
  it('does not restart sources on volume changes, repeated mix commands or route-owner disposal', async () => {
    const engine = new AudioLoopEngine(); await engine.mix([layer('rain')]);
    await engine.mix([layer('rain', .4)]); await engine.mix([layer('rain', .4)]);
    expect(sources).toHaveLength(1); expect(contexts).toBe(1); expect(fetch).toHaveBeenCalledTimes(1);
    await engine.destroy();
  });
  it('mixes five layers, retains unchanged layers and frees removed buffers', async () => {
    const engine = new AudioLoopEngine(); await engine.mix(['ambient','rain','fire','wind','night'].map(id => layer(id)));
    expect(engine.diagnostics).toEqual({ voices: 5, buffers: 5, decodedBytes: 14112000 });
    await engine.mix([layer('ambient'),layer('rain')]);
    expect(engine.diagnostics.voices).toBe(2); expect(engine.diagnostics.buffers).toBe(2);
    expect(sources.filter(source => source.stop.mock.calls.length)).toHaveLength(3); await engine.destroy();
  });
  it('pause suspends the same sources and stop releases all resources', async () => {
    const engine = new AudioLoopEngine(); await engine.mix([layer('rain')]); await engine.pause(); await engine.resume();
    expect(sources[0].start).toHaveBeenCalledTimes(1); await engine.stop();
    expect(sources[0].disconnect).toHaveBeenCalledOnce(); expect(engine.diagnostics.decodedBytes).toBe(0);
  });
  it('an interrupted load cannot resurrect stopped playback', async () => {
    let complete!: (value: unknown) => void;
    vi.stubGlobal('fetch', vi.fn(() => new Promise(resolve => { complete = resolve; })));
    const engine = new AudioLoopEngine(); const pending = engine.mix([layer('rain')]);
    await Promise.resolve(); await engine.stop(); complete({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) }); await pending;
    expect(engine.diagnostics).toEqual({ voices: 0, buffers: 0, decodedBytes: 0 });
  });
  it('rejects missing offline resources and limits decoder allocation', async () => {
    const engine = new AudioLoopEngine(); vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })));
    await expect(engine.mix([layer('rain')])).rejects.toThrow();
    await expect(engine.mix(Array.from({ length: 6 }, (_, i) => layer(String(i))))).rejects.toThrow('Demasiadas');
    await engine.destroy();
  });
});
