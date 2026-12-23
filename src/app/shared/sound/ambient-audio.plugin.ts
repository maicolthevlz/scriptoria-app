import { registerPlugin } from '@capacitor/core';
export interface AudioLayer { id: string; file: string; volume: number; }
export interface NativeAudioState { playing: boolean; interrupted: boolean; ids: string[]; error?: string; }
export interface AmbientAudioPlugin {
  setMix(options: { tracks: AudioLayer[]; sleepAt: number }): Promise<NativeAudioState>;
  pause(): Promise<NativeAudioState>;
  resume(): Promise<NativeAudioState>;
  stop(): Promise<NativeAudioState>;
  getState(): Promise<NativeAudioState>;
}
export const AmbientAudio = registerPlugin<AmbientAudioPlugin>('AmbientAudio');
