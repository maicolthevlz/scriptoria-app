import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';

import { SprintService } from './sprint.service';
import { SPRINT_DURATIONS, countdownLabel } from './sprint';

/**
 * La sala de sprint, dentro del sitio donde se escribe.
 *
 * Ocupa una línea cuando no hay sala. Es deliberado: un panel grande
 * anunciando «¡escribe con otros!» encima del manuscrito compite con lo único
 * que importa en esa pantalla, que es el texto.
 *
 * Recibe las palabras del editor y las declara. No las cuenta: contar palabras
 * dos veces, con dos criterios, terminaría con dos números distintos en la
 * misma pantalla.
 */
@Component({
  selector: 'app-sprint-room',
  standalone: true,
  template: `
    @if (sprints.room(); as room) {
      <section class="sprint" [attr.data-phase]="room.phase" [attr.aria-label]="tr('Sprint de escritura')">
        <header>
          <span class="sprint-code">{{ sprints.code() }}</span>
          <strong class="sprint-clock">
            @switch (room.phase) {
              @case ('WAITING') { {{ tr('Empieza en {p0}', {p0: (label(room.secondsLeft))}) }}}
              @case ('RUNNING') { {{ label(room.secondsLeft) }} }
              @default {  {{ tr('Terminado') }} }
            }
          </strong>
          <button type="button" class="sprint-leave" (click)="sprints.leave()">{{ tr('Salir') }}</button>
        </header>

        @if (room.phase !== 'WAITING') {
          <span class="sprint-bar" aria-hidden="true"><span [style.width.%]="room.percent"></span></span>
        }

        <!-- El número grande es el del grupo: la sala es una sala, no un duelo. -->
        <p class="sprint-total">
          <strong>{{ room.totalWritten }}</strong>
          {{ tr('palabras entre {p0} {p1}', {p0: (room.participants.length), p1: (room.participants.length === 1 ? tr('persona') : tr('personas'))}) }}</p>

        <ol class="sprint-people">
          @for (person of room.participants; track person.userId) {
            <li>
              <span class="scr-truncate">{{ person.displayName }}</span>
              <span class="sprint-words">{{ person.written }}</span>
            </li>
          }
        </ol>
      </section>
    } @else {
      <div class="sprint-start">
        @if (opening()) {
          <div class="sprint-open">
            <div class="sprint-durations" role="group" [attr.aria-label]="tr('Duración del sprint')">
              @for (minutes of durations; track minutes) {
                <button type="button" [disabled]="sprints.busy()" (click)="create(minutes)">
                  {{ tr('{p0} min', {p0: (minutes)}) }}</button>
              }
            </div>
            <div class="sprint-join">
              <input
                type="text"
                maxlength="4"
                [placeholder]="tr('CÓDIGO')"
                [value]="code()"
                (input)="setCode($event)"
                [attr.aria-label]="tr('Código de sala')"
              />
              <button type="button" [disabled]="sprints.busy()" (click)="join()">{{ tr('Entrar') }}</button>
            </div>
            @if (sprints.error(); as error) { <p class="sprint-error" role="alert">{{ error }}</p> }
          </div>
        } @else {
          <button type="button" class="sprint-cta" (click)="opening.set(true)">
            
            {{ tr('Escribir con alguien') }}
          </button>
        }
      </div>
    }
  `,
  styles: [`
    :host { display: block; }
    .sprint, .sprint-open {
      display: grid;
      gap: var(--scr-space-2);
      padding: var(--scr-space-3) var(--scr-space-4);
      border: 1px solid var(--writer-line, var(--scr-border-subtle));
      border-radius: var(--scr-radius-lg);
      background: var(--scr-panel-bg);
    }
    .sprint header { display: flex; align-items: center; gap: var(--scr-space-3); }
    .sprint-code {
      padding: 2px 8px;
      border-radius: var(--scr-radius-sm);
      background: color-mix(in srgb, var(--scr-primary) 18%, transparent);
      font-family: var(--scr-font-mono, monospace);
      letter-spacing: .16em;
      font-size: var(--scr-type-micro);
    }
    .sprint-clock { margin-left: auto; font-variant-numeric: tabular-nums; }
    .sprint[data-phase='RUNNING'] .sprint-clock { color: var(--scr-primary); }
    .sprint-leave, .sprint-cta, .sprint-durations button, .sprint-join button {
      min-height: var(--scr-touch-target, 44px);
      padding: 0 14px;
      border: 1px solid var(--writer-line, var(--scr-border-subtle));
      border-radius: var(--scr-radius-pill);
      background: transparent;
      color: inherit;
      font-size: var(--scr-type-small);
    }
    .sprint-leave { min-height: 32px; padding: 0 10px; color: var(--scr-text-muted); font-size: var(--scr-type-micro); }
    .sprint-bar { display: block; height: 3px; border-radius: 2px; background: color-mix(in srgb, var(--scr-text-muted) 20%, transparent); overflow: hidden; }
    .sprint-bar > span { display: block; height: 100%; background: var(--scr-primary); transition: width 1s linear; }
    .sprint-total { margin: 0; color: var(--scr-text-secondary); font-size: var(--scr-type-small); }
    .sprint-total strong { color: var(--scr-text-primary); font-size: 1.35rem; }
    .sprint-people { display: grid; gap: 4px; margin: 0; padding: 0; list-style: none; }
    .sprint-people li { display: flex; justify-content: space-between; gap: var(--scr-space-3); color: var(--scr-text-secondary); font-size: var(--scr-type-micro); }
    .sprint-words { font-variant-numeric: tabular-nums; color: var(--scr-text-primary); }
    .sprint-durations, .sprint-join { display: flex; gap: 6px; flex-wrap: wrap; }
    .sprint-join input {
      width: 96px;
      min-height: var(--scr-touch-target, 44px);
      padding: 0 10px;
      border: 1px solid var(--writer-line, var(--scr-border-subtle));
      border-radius: var(--scr-radius-sm);
      background: var(--scr-surface);
      color: inherit;
      font-family: var(--scr-font-mono, monospace);
      letter-spacing: .16em;
      text-transform: uppercase;
    }
    .sprint-error { margin: 0; color: var(--scr-danger, #d9534f); font-size: var(--scr-type-micro); }
    .sprint-cta { width: 100%; color: var(--scr-text-muted); }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SprintRoomComponent {
  readonly tr = uiText;

  readonly sprints = inject(SprintService);

  /** Las palabras del documento, que las cuenta el editor. */
  readonly words = input(0);

  readonly durations = SPRINT_DURATIONS;
  readonly opening = signal(false);
  readonly code = signal('');

  constructor() {
    // Cada cambio de la cuenta del editor se declara. El servidor descarta lo
    // que llegue fuera del sprint, así que no hay que vigilar la fase aquí.
    effect(() => {
      const words = this.words();
      if (this.sprints.active()) void this.sprints.report(words);
    });
  }

  label(seconds: number): string {
    return countdownLabel(seconds);
  }

  setCode(event: Event): void {
    this.code.set((event.target as HTMLInputElement).value.toUpperCase());
  }

  async create(minutes: number): Promise<void> {
    if (await this.sprints.create(minutes, this.words())) this.opening.set(false);
  }

  async join(): Promise<void> {
    if (await this.sprints.join(this.code(), this.words())) {
      this.opening.set(false);
      this.code.set('');
    }
  }
}
