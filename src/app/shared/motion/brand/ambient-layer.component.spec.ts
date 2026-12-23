import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { backgroundContentSafety } from './background-content-safety';

const root = process.cwd();
const ambientSource = readFileSync(join(root, 'src', 'app', 'shared', 'motion', 'brand', 'ambient-layer.component.ts'), 'utf8');
const appSource = readFileSync(join(root, 'src', 'app', 'app.component.ts'), 'utf8');
const settingsSource = readFileSync(join(root, 'src', 'app', 'domains', 'settings', 'settings.page.ts'), 'utf8');

describe('background content safety', () => {
  it.each([
    ['/projects/p1/documents/d1', 'reading'],
    ['/projects/p1/leer', 'reading'],
    ['/leer-beta/token', 'reading'],
    ['/legal/privacy', 'reading'],
    ['/escribir', 'reading'],
  ] as const)('protects prose route %s', (url, expected) => {
    expect(backgroundContentSafety(url)).toBe(expected);
  });

  it.each([
    ['/projects', 'dense'],
    ['/projects/p1/characters', 'dense'],
    ['/profile', 'dense'],
    ['/recompensas', 'dense'],
    ['/gamification/stats', 'dense'],
    ['/settings?tab=experience', 'dense'],
  ] as const)('protects dense route %s', (url, expected) => {
    expect(backgroundContentSafety(url)).toBe(expected);
  });

  it('leaves low-density landing surfaces at the standard budget', () => {
    expect(backgroundContentSafety('/home')).toBe('standard');
    expect(backgroundContentSafety('/welcome')).toBe('standard');
  });

  it('mounts one click-through global layer below the application shell', () => {
    expect(appSource.match(/<app-ambient-layer-host/g)).toHaveLength(1);
    expect(ambientSource).toContain(':host{position:fixed;inset:0;z-index:0;display:block;pointer-events:none}');
    expect(appSource).toContain('app-shell {');
    expect(appSource).toContain('z-index: 1;');
  });

  it('pauses off-screen and provides static and reduced-motion fallbacks', () => {
    expect(ambientSource).toContain("@HostListener('document:visibilitychange')");
    expect(ambientSource).toContain("[attr.data-active]=\"active()\"");
    expect(ambientSource).toContain("[attr.data-static]=\"staticBackground()\"");
    expect(ambientSource).toContain('@media(prefers-reduced-motion:reduce)');
  });

  it('renders continuous light rain as restrained orbs and streaks', () => {
    expect(ambientSource).toContain("[data-particle-preset='light-orbs-rain']");
    expect(ambientSource).toContain("[data-particle-preset='light-streak-rain']");
    expect(ambientSource).toContain('@keyframes light-orb-rain-fall');
    expect(ambientSource).toContain('@keyframes light-streak-rain-fall');
    expect(ambientSource).toContain("[style.--d]=\"(-detail.delay) + 's'\"");
    expect(ambientSource).toContain("[style.--t]=\"(detail.duration / scene.visualProfile.speed) + 's'\"");
    expect(ambientSource).toContain('animation-duration:var(--t)');
    expect(ambientSource).not.toContain('calc(var(--t) /');
    expect(ambientSource).not.toContain('calc(var(--d) *');
    expect(ambientSource).toContain('transparent 43%,transparent 57%');
  });

  it('keeps all ambient controls in the existing settings surface', () => {
    for (const setting of [
      'ambientEffects',
      'backgroundIntensity',
      'reduceBackgroundEffects',
      'pauseBackgroundAnimation',
      'staticBackground',
    ]) {
      expect(settingsSource).toContain(setting);
    }
  });
});
