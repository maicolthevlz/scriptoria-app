import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GLOBAL_SETTINGS,
  imageCompressionForQuality,
  normalizeGlobalSettings,
  normalizeSettingsSnapshot,
} from './global-settings.models';

describe('global settings', () => {
  it('normalizes untrusted values without accepting invalid colors or options', () => {
    expect(normalizeGlobalSettings({ theme: 'neon', accentColor: 'red', textSize: 'huge', reduceMotion: 'yes' }))
      .toEqual(DEFAULT_GLOBAL_SETTINGS);
    expect(normalizeGlobalSettings({ theme: 'dark', accentColor: '#ABCDEF', reduceMotion: true }))
      .toMatchObject({ theme: 'dark', accentColor: '#abcdef', reduceMotion: true });
  });

  it('releases the accent that was only ever the old default', () => {
    // #7c5cff was the app default until the editorial palette, so a stored
    // copy of it is almost always an accident of when the settings were saved,
    // not a choice. It matters because an accent that differs from the default
    // is written inline on <html>, where it outranks tokens.scss *and* every
    // `html[data-reward-theme]` block — pinning the old violet and stopping
    // equipped reward themes from applying their own accent.
    expect(normalizeGlobalSettings({ accentColor: '#7c5cff' }).accentColor)
      .toBe(DEFAULT_GLOBAL_SETTINGS.accentColor);
    expect(normalizeGlobalSettings({ accentColor: '#7C5CFF' }).accentColor)
      .toBe(DEFAULT_GLOBAL_SETTINGS.accentColor);
    // Anything the writer actually picked survives untouched.
    expect(normalizeGlobalSettings({ accentColor: '#2f9f84' }).accentColor).toBe('#2f9f84');
  });

  it('rejects malformed persisted snapshots', () => {
    expect(normalizeSettingsSnapshot({ version: 2, updatedAt: new Date().toISOString(), settings: {} })).toBeNull();
    expect(normalizeSettingsSnapshot({ version: 1, updatedAt: 'not-a-date', settings: {} })).toBeNull();
    expect(normalizeSettingsSnapshot({ version: 1, updatedAt: '2026-07-19T10:00:00.000Z', settings: { theme: 'light' } }))
      .toMatchObject({ version: 1, settings: { theme: 'light' } });
  });

  it('keeps interface, regional and timezone preferences independent', () => {
    expect(normalizeGlobalSettings({
      interfaceLocale: 'en-US',
      regionLocale: 'pt-BR',
      timezone: 'America/Sao_Paulo',
    })).toMatchObject({
      interfaceLocale: 'en-US',
      regionLocale: 'pt-BR',
      timezone: 'America/Sao_Paulo',
    });
    expect(normalizeGlobalSettings({ interfaceLocale: 'ja-JP', timezone: 'not/a-zone' }))
      .toMatchObject({ interfaceLocale: 'es-CO', timezone: 'America/Bogota' });
  });

  it('migrates legacy presentation preferences to the single Scriptoria experience', () => {
    expect(normalizeGlobalSettings({ interfaceMode: 'classic', theme: 'dark' })).toEqual(DEFAULT_GLOBAL_SETTINGS);
    expect(normalizeSettingsSnapshot({
      version: 1,
      updatedAt: '2026-07-19T10:00:00.000Z',
      settings: { interfaceMode: 'studio', theme: 'light' },
    })).toMatchObject({ settings: { theme: 'light' } });
  });

  it('maps image quality to real compression limits', () => {
    expect(imageCompressionForQuality('economy')).toEqual({ maxWidth: 1280, maxHeight: 1280, quality: 0.68 });
    expect(imageCompressionForQuality('balanced')).toEqual({ maxWidth: 2048, maxHeight: 2048, quality: 0.82 });
    expect(imageCompressionForQuality('high')).toEqual({ maxWidth: 3200, maxHeight: 3200, quality: 0.92 });
  });

  it('normalizes the independent background readability controls', () => {
    expect(normalizeGlobalSettings({
      backgroundIntensity: 'high',
      reduceBackgroundEffects: true,
      pauseBackgroundAnimation: true,
      staticBackground: true,
    })).toMatchObject({
      backgroundIntensity: 'high',
      reduceBackgroundEffects: true,
      pauseBackgroundAnimation: true,
      staticBackground: true,
    });
    expect(normalizeGlobalSettings({ backgroundIntensity: 'extreme' }).backgroundIntensity)
      .toBe(DEFAULT_GLOBAL_SETTINGS.backgroundIntensity);
  });
});
