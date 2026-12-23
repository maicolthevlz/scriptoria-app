import { Injectable } from '@angular/core';

/**
 * Haptic feedback, degraded gracefully.
 *
 * `@capacitor/haptics` is imported lazily and every call is best-effort: on
 * web, on a device that denies vibration, or if the plugin is simply absent
 * from a build, the gesture must still work — silently. A navigation that
 * throws because a phone would not buzz is worse than no buzz at all.
 */
@Injectable({ providedIn: 'root' })
export class HapticsAdapter {
  private plugin: Promise<HapticsPlugin | null> | null = null;
  private unavailable = false;

  /**
   * The single tick fired when a drag crosses the completion threshold, so
   * the writer knows releasing will navigate before they let go.
   */
  async threshold(): Promise<void> {
    const haptics = await this.load();
    if (!haptics) return;
    try {
      await haptics.impact({ style: 'LIGHT' });
    } catch {
      // A denied or unsupported vibration is not an error worth surfacing.
      this.unavailable = true;
    }
  }

  private async load(): Promise<HapticsPlugin | null> {
    if (this.unavailable) return null;
    this.plugin ??= import('@capacitor/haptics')
      .then(module => ({
        impact: (options: { style: string }) =>
          module.Haptics.impact({ style: options.style as never }),
      }))
      .catch(() => {
        this.unavailable = true;
        return null;
      });
    return this.plugin;
  }
}

interface HapticsPlugin {
  impact(options: { style: string }): Promise<void>;
}
