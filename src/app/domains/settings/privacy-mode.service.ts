import { Injectable, signal } from '@angular/core';

const STORAGE_KEY = 'scriptoria.privacy-mode.v1';

/**
 * Privacy Mode — a fast visual blur for public places.
 *
 * Deliberately **not** security (§12.3). It does not lock the app, encrypt
 * anything or survive a determined viewer with the device in hand; it hides
 * titles, covers and manuscript previews so a shoulder-glance on a train
 * reveals nothing about the story. The Settings copy says exactly that, and
 * so does this comment, because the day someone treats it as protection is
 * the day it becomes dangerous.
 *
 * State lives on `<html data-privacy>` so every surface reacts through CSS
 * rather than each component branching on a signal — a component that forgot
 * to check would leak the very thing the mode exists to hide.
 */
@Injectable({ providedIn: 'root' })
export class PrivacyModeService {
  readonly enabled = signal(readStored());

  constructor() {
    this.applyToDocument();
  }

  toggle(): boolean {
    this.set(!this.enabled());
    return this.enabled();
  }

  set(enabled: boolean): void {
    if (this.enabled() === enabled) return;
    this.enabled.set(enabled);
    this.applyToDocument();

    try {
      localStorage.setItem(STORAGE_KEY, enabled ? '1' : '0');
    } catch {
      // Private browsing: the mode still works, it just will not persist.
    }
  }

  private applyToDocument(): void {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    if (this.enabled()) root.dataset['privacy'] = 'on';
    else delete root.dataset['privacy'];
  }
}

function readStored(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}
