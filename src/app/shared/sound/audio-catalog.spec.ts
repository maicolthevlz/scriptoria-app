import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { AUDIO_CATALOG } from './audio-catalog';
import { normalizeAudioMix } from './audio-mix';
import { normalizeGlobalSettings } from '../../domains/settings/global-settings.models';

describe('packaged audio, ownership and preferences', () => {
  it('ships nine music styles, all twelve requested ASMR types and the original brown starter', () => {
    expect(AUDIO_CATALOG.filter(track => track.kind === 'music')).toHaveLength(9);
    for (const id of ['rain','storm','fire','forest','wind','waves','cafe','library','quill','pages','keyboard','night','brown']) expect(AUDIO_CATALOG.some(track => track.id === id)).toBe(true);
    expect(new Set(AUDIO_CATALOG.map(track => track.id)).size).toBe(AUDIO_CATALOG.length);
  });
  it.each(AUDIO_CATALOG)('$id contains real Vorbis audio with exact integrity and attributable provenance', track => {
    const file = readFileSync('public' + track.file);
    expect(file.subarray(0,4).toString()).toBe('OggS'); expect(file.length).toBe(track.bytes);
    expect(createHash('sha256').update(file).digest('hex')).toBe(track.sha256);
    expect(['CC0-1.0','CC-BY-3.0']).toContain(track.license); expect(track.author.length).toBeGreaterThan(3);
    expect(track.duration).toBeGreaterThan(1); expect(track.duration).toBeLessThanOrEqual(90);
  });
  it('retains only explicit free starters; all other assets use existing sound entitlements', () => {
    expect(AUDIO_CATALOG.filter(track => track.starter).map(track => track.id)).toEqual(['ambient','focus','rain','brown']);
    for (const track of AUDIO_CATALOG.filter(track => !track.starter)) expect(['rain','fire','wind','waves','cafe','library','night']).toContain(track.unlockKey);
  });
  it('roundtrips selection and independent volumes through the existing account-scoped settings', () => {
    const mix = { music: 'piano', musicVolume: 27, ambient: { rain: 39, fire: 22 }, sleepMinutes: 30 };
    expect(normalizeGlobalSettings(JSON.parse(JSON.stringify({ audioMix: mix }))).audioMix).toEqual(mix);
  });
  it('migrates the selected legacy ambience without discarding preferences or starting playback', () => {
    expect(normalizeGlobalSettings({ ambienceSound: 'fire', ambienceVolume: 28, ambienceEnabled: true }).audioMix)
      .toEqual({ music: null, musicVolume: 35, ambient: { fire: 28 }, sleepMinutes: 0 });
  });
  it('sanitizes old/corrupt preferences without autostart or arbitrary source URLs', () => {
    expect(normalizeAudioMix(null)).toEqual({ music: null, musicVolume: 35, ambient: {}, sleepMinutes: 0 });
    const mix = normalizeAudioMix({ music: 'https://untrusted', musicVolume: Infinity, ambient: { rain: -1, fire: 900, wind: 45, night: 20, cafe: 30 }, sleepMinutes: -4 });
    expect(mix.music).toBe(null); expect(mix.musicVolume).toBe(35); expect(Object.keys(mix.ambient)).toHaveLength(4);
    expect(mix.ambient.rain).toBe(0); expect(mix.ambient.fire).toBe(100); expect(mix.sleepMinutes).toBe(0);
  });
});
