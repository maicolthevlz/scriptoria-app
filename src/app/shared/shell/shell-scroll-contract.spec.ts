import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * The shell's scroll contract, enforced across every routed component.
 *
 * `global.scss` states it directly: "There must be only one vertical scroller
 * per route. Ionic's ion-content is that owner; the shell only supplies it a
 * bounded flex slot."
 *
 * Two facts make this load-bearing rather than stylistic:
 *
 *   - Ionic's structure.css pins the document with
 *     `body { position: fixed; height: 100%; overflow: hidden }`, so the page
 *     itself can never scroll;
 *   - `.shell-content`, the slot a route is mounted into, is `overflow: hidden`.
 *
 * A route with no `ion-content` therefore has no scroller at all: everything
 * past the first viewport is clipped and unreachable. Home, the project
 * library, Escritor Mode and the rewards vault all shipped in that state.
 *
 * This suite reads the router config, so a new route cannot regress silently.
 */

const ROOT = process.cwd();
const read = (...segments: string[]) => readFileSync(join(ROOT, ...segments), 'utf8');

const routesPath = join(ROOT, 'src', 'app', 'app.routes.ts');
const routesSource = readFileSync(routesPath, 'utf8');

interface RoutedComponent {
  readonly path: string;
  readonly symbol: string;
  readonly file: string;
}

/**
 * Routes that legitimately own no scroller.
 *
 * `''` is the splash screen: it renders a logo and immediately redirects, so
 * it has no content to scroll. Anything else added here needs the same
 * justification in writing.
 */
const NO_CONTENT_EXPECTED: ReadonlySet<string> = new Set(['']);

/**
 * Public legal documents deliberately bypass AppShell/Ionic private chrome.
 * They still own exactly one bounded scroller, implemented by their public
 * layout instead of importing private Ionic navigation infrastructure.
 */
const SELF_SCROLLING_ROUTES: ReadonlySet<string> = new Set(['legal/:slug']);

function routedComponents(): RoutedComponent[] {
  const pattern =
    /\{\s*path:\s*'([^']*)'[^}]*?import\('([^']+)'\)\.then\(m\s*=>\s*m\.(\w+)\)/gs;
  const found: RoutedComponent[] = [];

  for (const match of routesSource.matchAll(pattern)) {
    const [, path, specifier, symbol] = match;
    const base = resolve(dirname(routesPath), specifier);
    const file = [`${base}.ts`, join(base, 'index.ts')].find(existsSync);
    if (file) found.push({ path, symbol, file });
  }
  return found;
}

/** The `@Component({...})` block for one exported class in a file. */
function componentBlock(source: string, symbol: string): string {
  const classAt = source.indexOf(`class ${symbol}`);
  if (classAt === -1) return source;
  const decoratorAt = source.lastIndexOf('@Component', classAt);
  return decoratorAt === -1 ? source : source.slice(decoratorAt, classAt);
}

/** Inline template, or the referenced .html file. */
function templateOf(file: string, block: string): string {
  const url = block.match(/templateUrl:\s*'([^']+)'/)?.[1];
  if (!url) return block;
  const path = resolve(dirname(file), url);
  return existsSync(path) ? readFileSync(path, 'utf8') : '';
}

const components = routedComponents();

describe('shell scroll contract — the mechanism', () => {
  it('keeps the routed slot bounded and non-scrolling', () => {
    // If this becomes `auto`, every ion-content page gains a second,
    // competing scroller — the failure the shell comment warns about.
    const shell = read('src', 'app', 'shared', 'shell', 'app-shell.component.ts');
    expect(shell).toMatch(/\.shell-content\s*\{[^}]*overflow:\s*hidden/u);
    expect(shell).toMatch(/\.shell-content\s*\{[^}]*min-height:\s*0/u);
  });

  it('relies on Ionic pinning the document body', () => {
    // The reason a missing ion-content is fatal rather than merely untidy.
    const structure = read('node_modules', '@ionic', 'angular', 'css', 'structure.css');
    expect(structure).toMatch(/body\{[^}]*position:fixed/u);
    expect(structure).toMatch(/body\{[^}]*overflow:hidden/u);
  });

  it('routes the mobile nav offset through ion-content padding', () => {
    // Keeps the last row clear of the fixed bottom navigation, and of the
    // keyboard — which on Android does not shrink the layout viewport, so the
    // inset has to be added here explicitly (see KeyboardInsetService).
    expect(read('src', 'global.scss')).toMatch(
      /--padding-bottom:\s*calc\(\s*var\(--scr-shell-nav-offset, 0px\)\s*\+\s*var\(--scr-keyboard-inset, 0px\)\s*\)/u,
    );
  });

  it('keeps the bottom navigation out of the document flow', () => {
    expect(read('src', 'app', 'shared', 'shell', 'mobile-bottom-nav.component.ts'))
      .toMatch(/position:\s*fixed/u);
  });
});

describe('every routed component', () => {
  it('was discovered from the router config', () => {
    // Guards the parser itself: a regex that silently matches nothing would
    // make every test below vacuously pass.
    expect(components.length).toBeGreaterThan(40);
  });

  for (const { path, symbol, file } of components) {
    const label = `/${path} (${symbol})`;

    it(`${label} owns a vertical scroller`, () => {
      const source = readFileSync(file, 'utf8');
      const template = templateOf(file, componentBlock(source, symbol));

      // Nested public legal routes are intentionally outside AppShell. The
      // parent delegates scrolling to its document; the parser records the
      // child as :slug, not legal/:slug. Verify both rather than requiring Ionic.
      if (symbol === 'PublicLegalLayoutComponent') {
        expect(template).toContain('<router-outlet');
        expect(template).toContain('class="public-legal-content"');
        expect(source).toMatch(/\.public-legal-content\s*\{[^}]*min-height:\s*0/u);
        expect(source).toMatch(/\.public-legal-content\s*\{[^}]*overflow:\s*hidden/u);
        return;
      }
      if (symbol === 'LegalDocumentPage') {
        expect(template).toContain('class="legal-content"');
        expect(source).toMatch(/\.legal-content\s*\{[^}]*overflow:\s*auto/u);
        return;
      }

      if (NO_CONTENT_EXPECTED.has(path)) {
        expect(template).not.toContain('<ion-content');
        return;
      }

      if (SELF_SCROLLING_ROUTES.has(path)) {
        expect(template).toContain('class="legal-content"');
        expect(source).toMatch(/\.legal-content\s*\{[^}]*overflow:\s*auto/u);
        return;
      }

      expect(template).toContain('<ion-content');
      expect(template).toContain('</ion-content>');
      expect(source).toContain('IonContent');
    });
  }
});

describe('horizontal overflow from ambient layers', () => {
  /**
   * These pages place a decorative layer at `inset: -24px -24px`, which
   * widens the page and produces horizontal scroll on a narrow phone unless
   * the container clips it.
   *
   * `clip` and not `hidden`: `hidden` would make the container a scroll box
   * and take the vertical scroll back from ion-content.
   */
  const bleeding: readonly (readonly [string, readonly string[]])[] = [
    ['.library', ['src', 'app', 'domains', 'projects', 'projects-home.page.ts']],
    ['.writer-entry', ['src', 'app', 'domains', 'documents', 'writer-entry.page.ts']],
  ];

  for (const [selector, segments] of bleeding) {
    it(`${selector} clips its ambient bleed`, () => {
      const source = read(...segments);
      const rule = new RegExp(`\\${selector}\\s*\\{[^}]*overflow-x:\\s*clip`, 'u');
      expect(source).toMatch(rule);
      expect(source).not.toMatch(new RegExp(`\\${selector}\\s*\\{[^}]*overflow:\\s*hidden`, 'u'));
    });
  }

  it('home clips its wash the same way', () => {
    expect(read('src', 'app', 'features', 'home', 'home.page.scss'))
      .toMatch(/\.home\s*\{[^}]*overflow-x:\s*clip/u);
  });
});
