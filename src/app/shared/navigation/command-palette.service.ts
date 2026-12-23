import { Injectable, signal } from '@angular/core';

/**
 * Open/close state for the Command Palette.
 *
 * Split from the component so any surface — the mobile top bar, a bottom-nav
 * button, a keyboard shortcut handled elsewhere — can summon it without
 * reaching for a component instance.
 */
@Injectable({ providedIn: 'root' })
export class CommandPaletteService {
  readonly open = signal(false);

  toggle(): void {
    this.open.update(value => !value);
  }

  show(): void {
    this.open.set(true);
  }

  close(): void {
    this.open.set(false);
  }
}
