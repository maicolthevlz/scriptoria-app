import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('Ionic cached-page native view transitions', () => {
  const css = readFileSync('src/theme/motion.scss', 'utf8');
  it('does not assign a shared title name to overlapping outgoing/incoming pages', () => {
    const rule = css.match(/\.ion-page:not\(\.ion-page-hidden\) \[data-scr-view='page-title'\]\s*\{([^}]+)\}/u)?.[1];
    expect(rule).toBeDefined();
    expect(rule).toMatch(/view-transition-name:\s*none/u);
    expect(css).not.toMatch(/view-transition-name:\s*scr-page-title\s*;/u);
  });
  it('preserves the router, root and shell native transitions', () => {
    expect(readFileSync('src/main.ts', 'utf8')).toContain('withViewTransitions({ skipInitialTransition: true })');
    expect(css).toContain('view-transition-name: scr-shell-sidebar');
    expect(css).toContain('::view-transition-new(root)');
  });
});
