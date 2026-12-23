/** Preferences only: playback never autostarts after a cold launch. */
export interface AudioMixPreferences {
  music: string | null;
  musicVolume: number;
  ambient: Record<string, number>;
  sleepMinutes: number;
}
export const EMPTY_AUDIO_MIX: AudioMixPreferences = { music: null, musicVolume: 35, ambient: {}, sleepMinutes: 0 };
export const MAX_AMBIENT_LAYERS = 4;
export function audioVolume(value: unknown, fallback = 40): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : fallback;
}
export function normalizeAudioMix(value: unknown): AudioMixPreferences {
  const row = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const ambient: Record<string, number> = {};
  if (row['ambient'] && typeof row['ambient'] === 'object') {
    for (const [id, volume] of Object.entries(row['ambient']).slice(0, MAX_AMBIENT_LAYERS)) {
      if (/^[a-z][a-z0-9-]{0,60}$/.test(id)) ambient[id] = audioVolume(volume);
    }
  }
  return { music: typeof row['music'] === 'string' && /^[a-z][a-z0-9-]{0,60}$/.test(row['music']) ? row['music'] : null,
    musicVolume: audioVolume(row['musicVolume'], 35), ambient,
    sleepMinutes: [0, 15, 30, 45, 60, 90].includes(Number(row['sleepMinutes'])) ? Number(row['sleepMinutes']) : 0 };
}
