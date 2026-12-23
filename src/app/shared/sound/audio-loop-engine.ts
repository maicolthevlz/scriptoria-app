import type { AudioLayer } from './ambient-audio.plugin';

interface Voice { source: AudioBufferSourceNode; gain: GainNode; }
/** One context, one source per layer. Decoded PCM loops on the audio thread, not JS timers. */
export class AudioLoopEngine {
  private context: AudioContext | null = null;
  private readonly voices = new Map<string, Voice>();
  private readonly pending = new Map<string, Promise<AudioBuffer>>();
  private readonly buffers = new Map<string, AudioBuffer>();
  private revision = 0;
  private active = false;
  private wanted = new Set<string>();
  get diagnostics(): { voices: number; buffers: number; decodedBytes: number } {
    return { voices: this.voices.size, buffers: this.buffers.size,
      decodedBytes: [...this.buffers.values()].reduce((sum, b) => sum + b.length * b.numberOfChannels * 4, 0) };
  }
  async mix(layers: readonly AudioLayer[]): Promise<void> {
    if (layers.length > 5) throw new Error('Demasiadas capas de audio.');
    const revision = ++this.revision;
    this.context ??= new AudioContext({ latencyHint: 'playback', sampleRate: 22050 });
    const context = this.context;
    // Must happen synchronously with the user's gesture, before fetch/decode.
    await context.resume();
    if (revision !== this.revision) return;
    this.active = true;
    const ids = new Set(layers.map(layer => layer.id));
    this.wanted = ids;
    for (const id of this.voices.keys()) if (!ids.has(id)) this.release(id);
    for (const id of this.buffers.keys()) if (!ids.has(id)) this.buffers.delete(id);
    const decoded = await Promise.all(layers.map(async layer => ({ layer, buffer: await this.load(layer, context) })));
    if (revision !== this.revision || !this.active) {
      for (const { layer } of decoded) if (!this.wanted.has(layer.id)) this.buffers.delete(layer.id);
      return;
    }
    for (const { layer, buffer } of decoded) {
      const existing = this.voices.get(layer.id);
      if (existing) { existing.gain.gain.setTargetAtTime(layer.volume, context.currentTime, 0.08); continue; }
      const source = context.createBufferSource(), gain = context.createGain();
      source.buffer = buffer; source.loop = true;
      gain.gain.setValueAtTime(0, context.currentTime);
      gain.gain.linearRampToValueAtTime(layer.volume, context.currentTime + 0.3);
      source.connect(gain); gain.connect(context.destination); source.start();
      this.voices.set(layer.id, { source, gain });
    }
  }
  async pause(): Promise<void> { this.active = false; ++this.revision; await this.context?.suspend(); }
  async resume(): Promise<void> { await this.context?.resume(); this.active = true; }
  async stop(): Promise<void> {
    this.active = false; ++this.revision;
    this.wanted.clear();
    for (const id of this.voices.keys()) this.release(id);
    this.buffers.clear(); await this.context?.suspend();
  }
  async destroy(): Promise<void> { await this.stop(); await this.context?.close(); this.context = null; }
  private release(id: string): void {
    const voice = this.voices.get(id); if (!voice) return;
    voice.source.stop(); voice.source.disconnect(); voice.gain.disconnect(); this.voices.delete(id);
  }
  private load(layer: AudioLayer, context: AudioContext): Promise<AudioBuffer> {
    const cached = this.buffers.get(layer.id); if (cached) return Promise.resolve(cached);
    let pending = this.pending.get(layer.id);
    if (!pending) {
      pending = fetch(layer.file).then(response => {
        if (!response.ok) throw new Error('No se pudo abrir el audio descargado.');
        return response.arrayBuffer();
      }).then(bytes => context.decodeAudioData(bytes)).then(buffer => {
        if (this.wanted.has(layer.id)) this.buffers.set(layer.id, buffer); return buffer;
      }).finally(() => this.pending.delete(layer.id));
      this.pending.set(layer.id, pending);
    }
    return pending;
  }
}
