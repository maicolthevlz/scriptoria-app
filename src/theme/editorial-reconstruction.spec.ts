import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(path, 'utf8');
const template = (path: string) => read(path).split('template: `')[1]?.split('`')[0] ?? '';

describe('editorial presentation contracts', () => {
  it('exposes theme-relative materials for shared and local surfaces', () => {
    const tokens = read('src/theme/tokens.scss');
    for (const role of ['subtle', 'raised', 'floating', 'selected']) {
      expect(tokens).toContain(`--scr-surface-${role}:`);
    }
    expect(read('src/theme/system-surfaces.scss')).toContain('--background: var(--scr-surface-floating)');
  });

  it('keeps installed-web-app startup aligned with the base palette', () => {
    const manifest = JSON.parse(read('public/manifest.webmanifest'));
    const base = read('src/theme/tokens.scss').match(/--scr-bg:\s*(#[\da-f]{6})/i)?.[1];
    expect(manifest.background_color).toBe(base);
    expect(manifest.theme_color).toBe(base);
  });

  it('does not expose development or sandbox controls in the product', () => {
    for (const [path, className] of [
      ['src/app/domains/gamification/reward-vault.component.ts', 'test-lab'],
      ['src/app/domains/mascots/companions.page.ts', 'test-hatch-lab'],
      ['src/app/domains/assistant/writing-assistant-panel.component.ts', 'context-debugger'],
    ]) {
      const markup = template(path);
      expect(markup.length).toBeGreaterThan(0);
      expect(markup).not.toContain(`class="${className}"`);
    }
  });

  it('does not override equipped UI fonts in media or project chrome', () => {
    for (const path of [
      'src/app/domains/media/project-media.page.scss',
      'src/app/domains/projects/project.page.scss',
    ]) {
      const css = read(path);
      expect(css).not.toMatch(/font-family:\s*(Inter|Georgia)/);
      expect(css).not.toMatch(/font-size:\s*clamp\([^;]*vw/);
    }
  });

  it('keeps a real reading sample in the theme preview', () => {
    const markup = template('src/app/domains/premium-theme/premium-theme.page.ts');
    expect(markup).not.toMatch(/lorem ipsum/i);
    expect(markup).toContain('Cada historia empieza');
  });
});
