import {AccessibleTablistDirective} from '../accessibility/tablist.directive';
import {AccessibleDialogDirective} from '../accessibility/dialog.directive';
import {uiText} from '../i18n/ui-locale';
import { Component, ElementRef, ViewChild, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AmbienceService } from './ambience.service';
import type { AudioTrack } from './audio-catalog';

@Component({
  selector: 'app-ambience-panel', standalone: true, imports: [AccessibleDialogDirective, AccessibleTablistDirective, RouterLink],
  template: `
    <button type="button" class="audio-trigger" (pointerdown)="remember($event)" (click)="open()" aria-haspopup="dialog" [attr.aria-label]="audio.playing() ? tr('Ambiente reproduciéndose. Abrir mezcla') : tr('Abrir música y ambiente')">{{ tr('♫ Ambiente') }} <span [class.on]="audio.playing()" aria-hidden="true">●</span></button>
    <dialog #sheet scrDialog [scrDialogNative]="true" (scrDialogDismiss)="close()" aria-labelledby="audio-panel-title" (close)="audio.restoreFocus()" (click)="backdrop($event)">
      <section class="audio-sheet">
        <header><div><small>{{ tr('TU ESPACIO PARA ESCRIBIR') }}</small><h2 id="audio-panel-title">{{ tr('Música y ambiente') }}</h2></div><button type="button" [attr.aria-label]="tr('Cerrar reproductor')" (click)="close()">✕</button></header>
        <p class="hint">{{ tr('Una melodía y hasta cuatro ambientes. Cerrar mantiene tu mezcla.') }}</p>
        <div class="transport">
          <button type="button" [disabled]="audio.busy()" (click)="audio.playing() ? audio.pause() : audio.play()">{{ audio.playing() ? tr('Pausar') : tr('Reproducir') }}</button>
          <button type="button" (click)="audio.next()" [attr.aria-label]="tr('Siguiente pista musical')">{{ tr('Siguiente') }}</button><button type="button" (click)="audio.stop()">{{ tr('Detener') }}</button>
          <span role="status">{{ audio.busy() ? tr('Preparando…') : audio.interrupted() ? tr('Audio interrumpido') : audio.playing() ? tr('Reproduciendo · bucle continuo') : tr('En pausa') }}</span>
        </div>
        @if (audio.error()) { <p class="audio-error" role="alert">{{ tr(audio.error()) }}</p> }
        <div class="audio-tabs" role="tablist" scrTablist [attr.aria-label]="tr('Tipo de audio')">
          <button type="button" id="audio-tab-music" role="tab" [attr.aria-selected]="tab() === 'music'" aria-controls="audio-tracks" (click)="tab.set('music')" (keydown.arrowRight)="switchTab($event)">{{ tr('Música') }}</button>
          <button type="button" id="audio-tab-asmr" role="tab" [attr.aria-selected]="tab() === 'asmr'" aria-controls="audio-tracks" (click)="tab.set('asmr')" (keydown.arrowLeft)="switchTab($event)">ASMR</button>
        </div>
        <div id="audio-tracks" role="tabpanel" [attr.aria-labelledby]="'audio-tab-' + tab()" class="audio-tracks">
          @for (track of audio.catalog; track track.id) { @if (track.kind === tab()) {
            <article [class.selected]="selected(track)">
              <button type="button" class="track-choice" [attr.aria-pressed]="selected(track)" (click)="audio.select(track)" [disabled]="!audio.canPlay(track)">
                <span class="track-symbol" aria-hidden="true">{{ audio.canPlay(track) ? selected(track) ? '♪' : '♫' : '🔒' }}</span>
                <span class="track-copy"><strong>{{ track.label }}</strong><small>{{ tr('{p0} · {p1} · bucle', {p0: (track.genre), p1: (duration(track.duration))}) }}</small><small>{{ audio.requirement(track) }}</small></span>
                @if (selected(track)) { <span class="track-status">{{ audio.playing() && audio.activeIds().includes(track.id) ? tr('Sonando') : tr('Seleccionada') }}</span> }
              </button>
              @if (!audio.canPlay(track)) { <a routerLink="/recompensas" (click)="close()">{{ tr('Ver requisito y desbloquear') }}</a> }
              @if (selected(track)) {
                <label class="track-volume">{{ tr('Volumen {p0} %', {p0: (volume(track))}) }}<input type="range" min="0" max="100" [value]="volume(track)" [attr.aria-label]="tr('Volumen de {p0}', {p0: (track.label)})" (input)="audio.setVolume(track.id, number($event))"></label>
                @if (track.kind === 'music') { <button type="button" class="remove" (click)="audio.removeMusic()">{{ tr('Quitar música') }}</button> }
              }
              <details class="credit"><summary>{{ tr('Créditos · {p0}', {p0: (track.license)}) }}</summary>{{ track.author }} · <a [href]="track.source.startsWith('https:') ? track.source : 'https://creativecommons.org/publicdomain/zero/1.0/'" target="_blank" rel="noopener noreferrer">{{ tr('Fuente y licencia') }}</a>  {{ tr('· Adaptación y bucle: Scriptoria.') }} <a href="/assets/audio/CREDITS.txt" target="_blank" rel="noopener">{{ tr('Créditos completos') }}</a></details>
            </article>
          } }
        </div>
        <footer><label>{{ tr('Apagar después de') }}<select [value]="audio.mix().sleepMinutes" (change)="audio.setSleep(number($event))"><option value="0">{{ tr('Sin temporizador') }}</option><option value="15">{{ tr('15 minutos') }}</option><option value="30">{{ tr('30 minutos') }}</option><option value="45">{{ tr('45 minutos') }}</option><option value="60">{{ tr('60 minutos') }}</option><option value="90">{{ tr('90 minutos') }}</option></select></label><small>{{ tr('Archivos incluidos · disponibles sin conexión') }}</small></footer>
      </section>
    </dialog>
  `,
  styleUrl: './ambience-panel.component.scss',
})
export class AmbiencePanelComponent {
  readonly tr = uiText;

  readonly audio = inject(AmbienceService);
  readonly tab = signal<'music' | 'asmr'>('music');
  @ViewChild('sheet') sheet?: ElementRef<HTMLDialogElement>;
  remember(event: PointerEvent): void { this.audio.rememberFocus(); if (event.pointerType === 'mouse') event.preventDefault(); }
  open(): void { this.sheet?.nativeElement.showModal(); }
  close(): void { this.sheet?.nativeElement.close(); }
  backdrop(event: MouseEvent): void { if (event.target === this.sheet?.nativeElement) this.close(); }
  selected(track: AudioTrack): boolean { return track.kind === 'music' ? this.audio.mix().music === track.id : Object.hasOwn(this.audio.mix().ambient, track.id); }
  volume(track: AudioTrack): number { return track.kind === 'music' ? this.audio.mix().musicVolume : this.audio.mix().ambient[track.id] ?? 40; }
  number(event: Event): number { return Number((event.target as HTMLInputElement).value); }
  duration(seconds: number): string { return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0'); }
  switchTab(event: Event): void { this.tab.set(this.tab() === 'music' ? 'asmr' : 'music'); (this.sheet?.nativeElement.querySelector('#audio-tab-' + this.tab()) as HTMLElement)?.focus(); event.preventDefault(); }
}
