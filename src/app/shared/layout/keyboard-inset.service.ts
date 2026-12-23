import { Injectable } from '@angular/core';

export function keyboardInset(layoutHeight:number,height:number,offsetTop:number,scale:number):number {
  if (Math.abs(scale-1)>.02) return 0;
  const covered=layoutHeight-height-offsetTop;
  return covered>80?Math.round(covered):0;
}

/**
 * Publishes the on-screen keyboard's height as a CSS custom property.
 *
 * Measured on an Android 17 emulator (Chrome 149 WebView, Capacitor 7,
 * targetSdk 35), with the IME open:
 *
 *   visualViewport.height   914 -> 578      (the keyboard takes 336px)
 *   window.innerHeight      914 -> 914      (unchanged)
 *   100dvh                  914 -> 914      (unchanged)
 *
 * So neither of the two documented remedies moves the layout viewport here:
 * `windowSoftInputMode="adjustResize"` is inert because from targetSdk 35 the
 * app is edge-to-edge and the system stops resizing the window for the IME,
 * and `interactive-widget=resizes-content` is not honoured by this WebView.
 * `visualViewport` is the only surface that reflects the keyboard, so the
 * layout has to be driven from it explicitly.
 *
 * The value lands on `<html>` as `--scr-keyboard-inset`; stylesheets subtract
 * it where content would otherwise sit underneath the keyboard. It is 0px
 * whenever the keyboard is closed, so nothing changes on desktop.
 */
@Injectable({ providedIn: 'root' })
export class KeyboardInsetService {
  private started = false;
  private frame?: number;

  initialize(): void {
    if (this.started) return;
    if (typeof window === 'undefined' || !window.visualViewport) return;

    this.started = true;
    const viewport = window.visualViewport;

    const apply = (): void => {
      // Coalesce to one write per frame: the viewport fires a burst of resize
      // and scroll events while the keyboard animates in.
      if (this.frame !== undefined) return;
      this.frame = requestAnimationFrame(() => {
        this.frame = undefined;

        // What the keyboard covers at the bottom of the layout viewport.
        // `offsetTop` is non-zero when the page is pinch-zoomed or scrolled
        // within the visual viewport, and must not be counted as keyboard.

        // A few pixels of drift are normal even with no keyboard; treat only a
        // substantial inset as real so a rounding error cannot shift layout.
        const inset = keyboardInset(window.innerHeight,viewport.height,viewport.offsetTop,viewport.scale);

        document.documentElement.style.setProperty('--scr-keyboard-inset', `${inset}px`);
        document.documentElement.classList.toggle('scr-keyboard-open', inset > 0);
      });
    };

    viewport.addEventListener('resize', apply);
    viewport.addEventListener('scroll', apply);
    apply();
  }
}
