import {uiText} from '../i18n/ui-locale';
import { Injectable, OnDestroy, computed, effect, inject, signal, untracked } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { SessionService } from '../../core/services';
import { GlobalSettingsService } from '../../domains/settings/global-settings.service';
import { ProgressionAccessService } from '../../domains/gamification/progression-access.service';
import { AUDIO_CATALOG, AudioTrack } from './audio-catalog';
import { AudioLoopEngine } from './audio-loop-engine';
import { AmbientAudio, AudioLayer } from './ambient-audio.plugin';
import { MAX_AMBIENT_LAYERS, audioVolume } from './audio-mix';
import { AudioFocusBookmark, captureAudioFocus, restoreAudioFocus } from './audio-focus-bookmark';

/** The only persistent music/ambience owner. UI cues remain in SoundService. */
@Injectable({ providedIn: 'root' })
export class AmbienceService implements OnDestroy {
  private readonly settings = inject(GlobalSettingsService);
  private readonly access = inject(ProgressionAccessService);
  private readonly session = inject(SessionService);
  private readonly engine = new AudioLoopEngine();
  private readonly native = Capacitor.getPlatform() === 'android';
  readonly catalog = AUDIO_CATALOG;
  readonly inFocus = signal(false); // Legacy focus callers do not own playback lifetime.
  readonly playing = signal(false);
  readonly interrupted = signal(false);
  readonly error = signal('');
  readonly busy = signal(false);
  readonly mix = computed(() => this.settings.settings().audioMix);
  readonly activeIds = signal<string[]>([]);
  readonly sleepAt = signal(0);
  private actor: string | null | undefined;
  private revision = 0;
  private previewTimer?: ReturnType<typeof setTimeout>;
  private sleepTimer?: ReturnType<typeof setTimeout>;
  private stateTimer?: ReturnType<typeof setInterval>;
  private previewing = false;
  private previousFocus: HTMLElement | null = null;
  private previousSelection: Range | null = null;
  private editorBookmark: AudioFocusBookmark | null = null;
  private readonly visibility = (): void => {
    if (document.visibilityState !== 'visible') return;
    if (this.native) void this.readNative();
    else if (this.sleepAt() && Date.now() >= this.sleepAt()) void this.stop();
  };
  private renderKey = '';
  private renderPromise?: Promise<void>;

  constructor() {
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.visibility);
    if (!this.access.snapshot()) void this.access.refresh();
    effect(() => {
      const actor = this.session.user()?.id ?? null;
      if (this.actor !== undefined && actor !== this.actor) untracked(() => { void this.stop(); });
      this.actor = actor;
    });
    effect(() => {
      const mix = this.mix(); this.access.snapshot();
      if (this.playing() && !this.previewing) untracked(() => { void this.applyMix(); });
    });
  }
  canPlay(track: AudioTrack): boolean { return track.starter || this.access.hasSound(track.unlockKey); }
  requirement(track: AudioTrack): string {
    return track.starter ? 'Inicial · sin conexión' : this.canPlay(track) ? 'Disponible' : 'Desbloquea este ambiente en Recompensas';
  }
  rememberFocus(): void {
    this.previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const selection = document.getSelection();
    this.previousSelection = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
    this.editorBookmark = captureAudioFocus(this.previousFocus, selection);
  }
  restoreFocus(): void {
    if (this.previousFocus?.isConnected) this.previousFocus.focus({ preventScroll: true });
    if (this.editorBookmark) restoreAudioFocus(this.editorBookmark);
    else if (this.previousSelection?.commonAncestorContainer.isConnected) {
      const selection = document.getSelection(); selection?.removeAllRanges(); selection?.addRange(this.previousSelection);
    }
    this.previousFocus = null; this.previousSelection = null; this.editorBookmark = null;
  }
  select(track: AudioTrack): void {
    if (!this.canPlay(track)) { this.error.set(this.requirement(track)); void this.access.refresh(); return; }
    this.cancelPreview();
    const mix = this.mix();
    if (track.kind === 'music') this.settings.update({ audioMix: { ...mix, music: track.id } });
    else {
      const ambient = { ...mix.ambient };
      if (Object.hasOwn(ambient, track.id)) delete ambient[track.id];
      else if (Object.keys(ambient).length >= MAX_AMBIENT_LAYERS) { this.error.set(uiText("Puedes mezclar hasta cuatro ambientes y una pista musical.")); return; }
      else ambient[track.id] = 40;
      this.settings.update({ audioMix: { ...mix, ambient } });
    }
    if (!this.mix().music && !Object.keys(this.mix().ambient).length) void this.stop();
    else void this.play();
  }
  removeMusic(): void { this.settings.update({ audioMix: { ...this.mix(), music: null } }); }
  setVolume(id: string, value: number): void {
    const mix = this.mix(), volume = audioVolume(value);
    this.settings.update({ audioMix: id === mix.music ? { ...mix, musicVolume: volume } : { ...mix, ambient: { ...mix.ambient, [id]: volume } } });
  }
  async play(): Promise<void> {
    this.cancelPreview(); this.error.set('');
    if (!this.mix().music && !Object.keys(this.mix().ambient).length) {
      this.settings.update({ audioMix: { ...this.mix(), ambient: { rain: this.settings.settings().ambienceVolume } } });
    }
    this.armSleep(); await this.applyMix();
  }
  async pause(): Promise<void> {
    ++this.revision; this.renderPromise = undefined; this.renderKey = ''; this.busy.set(false);
    this.cancelPreview(); this.playing.set(false); this.interrupted.set(false);
    try { if (this.native) await AmbientAudio.pause(); else await this.engine.pause(); }
    catch { this.error.set(uiText("No se pudo pausar el audio.")); }
  }
  async stop(): Promise<void> {
    ++this.revision; this.renderPromise = undefined; this.renderKey = ''; this.busy.set(false);
    this.cancelPreview(); clearTimeout(this.sleepTimer); clearInterval(this.stateTimer);
    this.sleepAt.set(0); this.playing.set(false); this.activeIds.set([]); this.interrupted.set(false);
    try { if (this.native) await AmbientAudio.stop(); else await this.engine.stop(); }
    catch { this.error.set(uiText("No se pudo detener el audio.")); }
  }
  next(): void {
    const music = this.catalog.filter(track => track.kind === 'music' && this.canPlay(track));
    if (music.length) this.select(music[(music.findIndex(track => track.id === this.mix().music) + 1) % music.length]);
  }
  setSleep(minutes: number): void {
    this.settings.update({ audioMix: { ...this.mix(), sleepMinutes: minutes } });
    this.armSleep(); if (this.playing()) void this.applyMix();
  }
  /** Explicit short audition, never used by the persistent editor player. */
  preview(key: string, volume: number): void {
    const track = this.catalog.find(item => item.kind === 'asmr' && item.id === key);
    if (!track || !this.canPlay(track)) return;
    this.cancelPreview();
    // Auditioning must not replace an existing writing mix or its timer.
    if (this.playing()) { this.error.set(uiText("Pausa tu mezcla antes de escuchar una muestra.")); return; }
    this.previewing = true;
    void this.render([{ id: track.id, file: track.file, volume: this.gain(volume) }]);
    this.previewTimer = setTimeout(() => { if (this.previewing) void this.stop(); }, 4000);
  }
  stopPreview(): void { if (this.previewing) void this.stop(); }
  /** Settings is a real play control, not an expiring audition. */
  playAmbient(key: string, volume: number): void {
    const track = this.catalog.find(item => item.kind === 'asmr' && item.id === key);
    if (!track || !this.canPlay(track)) return;
    this.settings.update({ audioMix: { ...this.mix(), ambient: { [track.id]: audioVolume(volume) } } });
    void this.play();
  }
  get diagnostics() { return this.engine.diagnostics; }
  private gain(value: number): number { return Math.pow(audioVolume(value) / 100, 2) * 0.55; }
  private async applyMix(): Promise<void> {
    const mix = this.mix();
    const layers: AudioLayer[] = this.catalog.filter(track => this.canPlay(track) &&
      (track.kind === 'music' ? track.id === mix.music : Object.hasOwn(mix.ambient, track.id)))
      .map(track => ({ id: track.id, file: track.file, volume: this.gain(track.kind === 'music' ? mix.musicVolume : mix.ambient[track.id]) }));
    if (!layers.length) { await this.stop(); return; }
    await this.render(layers);
  }
  private async render(layers: AudioLayer[]): Promise<void> {
    const key = JSON.stringify([layers, this.sleepAt()]);
    if (this.renderPromise && key === this.renderKey) return this.renderPromise;
    if (this.playing() && key === this.renderKey && this.activeIds().length) return;
    this.renderKey = key;
    const work = this.renderLayers(layers);
    this.renderPromise = work;
    try { await work; } finally { if (this.renderPromise === work) this.renderPromise = undefined; }
  }
  private async renderLayers(layers: AudioLayer[]): Promise<void> {
    const revision = ++this.revision; this.busy.set(true);
    try {
      if (this.native) {
        const state = await AmbientAudio.setMix({ tracks: layers, sleepAt: this.sleepAt() });
        if (revision !== this.revision) return;
        this.playing.set(state.playing); this.interrupted.set(state.interrupted);
        this.activeIds.set(state.ids); this.error.set(state.error ?? '');
        clearInterval(this.stateTimer);
        this.stateTimer = setInterval(() => { if (document.visibilityState === 'visible') void this.readNative(); }, 1500);
      } else {
        await this.engine.mix(layers); if (revision !== this.revision) return;
        this.activeIds.set(layers.map(layer => layer.id)); this.playing.set(true);
        this.installMediaSession();
      }
    } catch {
      if (revision === this.revision) {
        this.playing.set(false); this.error.set(uiText("No se pudo reproducir el audio. Pulsa Reproducir para reintentar; tu manuscrito sigue disponible."));
        if (!this.native) await this.engine.stop();
      }
    } finally { if (revision === this.revision) this.busy.set(false); }
  }
  private async readNative(): Promise<void> {
    const revision = this.revision;
    try {
      const state = await AmbientAudio.getState(); if (revision !== this.revision || this.busy()) return;
      this.playing.set(state.playing); this.interrupted.set(state.interrupted); this.activeIds.set(state.ids);
      if (state.error) this.error.set(state.error);
      if (!state.ids.length) { clearInterval(this.stateTimer); this.sleepAt.set(0); }
    }
    catch { /* A suspended WebView is not a playback failure. */ }
  }
  private armSleep(): void {
    clearTimeout(this.sleepTimer);
    const deadline = this.mix().sleepMinutes ? Date.now() + this.mix().sleepMinutes * 60000 : 0;
    this.sleepAt.set(deadline);
    // Native service owns its own deadline while JS is suspended.
    if (deadline && !this.native) this.sleepTimer = setTimeout(() => { void this.stop(); }, deadline - Date.now());
  }
  private cancelPreview(): void { clearTimeout(this.previewTimer); this.previewing = false; }
  private installMediaSession(): void {
    if (typeof navigator === 'undefined' || !navigator.mediaSession) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title: 'Ambiente de escritura', artist: 'Scriptoria' });
    navigator.mediaSession.setActionHandler('play', () => { void this.play(); });
    navigator.mediaSession.setActionHandler('pause', () => { void this.pause(); });
    navigator.mediaSession.setActionHandler('stop', () => { void this.stop(); });
    navigator.mediaSession.setActionHandler('nexttrack', () => this.next());
  }
  ngOnDestroy(): void {
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.visibility);
    void this.stop(); void this.engine.destroy();
    if (typeof navigator !== 'undefined' && navigator.mediaSession) {
      for (const action of ['play', 'pause', 'stop', 'nexttrack'] as const) navigator.mediaSession.setActionHandler(action, null);
      navigator.mediaSession.metadata = null;
    }
  }
}
