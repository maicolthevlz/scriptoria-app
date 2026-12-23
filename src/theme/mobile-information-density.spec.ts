import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const read = (...segments: string[]) => readFileSync(join(ROOT, ...segments), 'utf8');

/**
 * These assertions pin composition, not decorative spacing. A previous mobile
 * pass reduced padding while leaving every major card stacked, which looked
 * almost identical and did not materially shorten any page.
 */
describe('mobile information density', () => {
  it('puts the writing task before compact Home context and keeps the project horizontal', () => {
    const css = read('src', 'app', 'features', 'home', 'home.page.scss');
    const mobile = css.slice(css.indexOf('@media (max-width: 767px)'));

    expect(mobile).toMatch(/\.home-main\s*\{[^}]*display:\s*contents/u);
    expect(mobile).toMatch(/\.session-strip,[\s\S]*?\.continue\s*\{[^}]*order:\s*1/u);
    expect(mobile).toMatch(/\.home-rail\s*\{[^}]*order:\s*2/u);
    expect(mobile).toMatch(/\.continue\s*\{[^}]*grid-template-columns:\s*88px\s+minmax\(0,\s*1fr\)/u);
    expect(mobile).toContain('.companions-duo { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr));');

    const narrow = css.slice(css.indexOf('@media (max-width: 430px)'));
    expect(narrow).toContain('.home-rail {\n    grid-template-columns: repeat(2, minmax(0, 1fr));');
  });

  it('keeps Profile identity and equipment in compact grids', () => {
    const source = read('src', 'app', 'domains', 'gamification', 'gamification-profile.page.ts');
    const mobile = source.slice(source.indexOf('@media (max-width:700px)'));

    expect(mobile).toContain('grid-template-columns:104px minmax(0,1fr)');
    expect(mobile).toContain('.pe-grid { grid-template-columns:repeat(2,minmax(0,1fr))');
    expect(mobile).toContain('.profile-nav { grid-template-columns:repeat(2,minmax(0,1fr)); grid-auto-flow:row; overflow:visible;');
  });

  it('keeps Progress milestones and related navigation horizontal', () => {
    const level = read('src', 'app', 'domains', 'gamification', 'level-panel.component.ts');
    const dashboard = read('src', 'app', 'domains', 'gamification', 'gamification-dashboard.page.ts');

    expect(level.slice(level.indexOf('@media (max-width: 520px)')))
      .toMatch(/\.sources ul\s*\{[^}]*grid-auto-flow:\s*column/u);
    expect(dashboard.slice(dashboard.indexOf('@media (max-width: 700px)')))
      .toContain('.quick-nav {\n        grid-template-columns: none;\n        grid-auto-flow: column;');
    expect(dashboard).not.toContain('.weekly-grid{grid-template-columns:1fr}');
  });

  it('keeps ordinary reward cards in two columns and Premium in a carousel', () => {
    const source = read('src', 'app', 'domains', 'gamification', 'reward-vault.component.ts');

    expect(source).toContain('.reward-grid{grid-template-columns:repeat(2,minmax(0,1fr))');
    expect(source).toContain('.premium-theme-grid{grid-template-columns:none;grid-auto-flow:column');
  });

  it('keeps Library and Characters in two columns on narrow phones', () => {
    const library = read('src', 'app', 'domains', 'projects', 'projects-home.page.ts');
    const characters = read('src', 'app', 'domains', 'characters', 'characters.page.ts');

    expect(library.slice(library.indexOf('@media (max-width: 380px)')))
      .toContain('grid-template-columns: repeat(2, minmax(0, 1fr))');
    expect(characters.slice(characters.indexOf('@media (max-width: 580px)')))
      .toContain('.character-grid { grid-template-columns:repeat(2,minmax(0,1fr))');
    expect(characters.slice(characters.indexOf('@media (max-width: 380px)')))
      .not.toMatch(/\.characters-summary\s*\{[^}]*grid-template-columns:\s*1fr\b/u);
  });

  it('renders Statistics as compact two-column rows', () => {
    const source = read('src', 'app', 'domains', 'gamification', 'gamification-stats.page.ts');
    const mobile = source.slice(source.indexOf('@media (max-width:600px)'));

    expect(mobile).toContain('.stats-grid{grid-template-columns:repeat(2,minmax(0,1fr))');
    expect(mobile).toContain('.stat-card{grid-template-columns:30px minmax(0,1fr)');
    expect(source).not.toContain('.records-grid{grid-template-columns:1fr}');
  });

  it('keeps Settings controls, themes and status cards side by side', () => {
    const source = read('src', 'app', 'domains', 'settings', 'settings.page.ts');
    const mobile = source.slice(source.indexOf('@media(max-width:650px)'));

    expect(mobile).toContain('.theme-picker{grid-template-columns:repeat(2,minmax(0,1fr))');
    expect(mobile).toContain('.setting-row{grid-template-columns:minmax(0,1fr) minmax(112px,38%)');
    expect(source).not.toContain('.status-card{grid-template-columns:1fr}');
    expect(source).toContain('.settings-tabs{position:sticky;top:0;z-index:3');
  });

  it('gives ordinary long routes the same compact grid behavior', () => {
    const source = read('src', 'global.scss');
    const mobile = source.slice(source.indexOf('/* ── Compact console layout'));

    expect(mobile).toContain('--scr-grid-min: 156px;');
    expect(mobile).toContain('.scr-stack:not(.is-tight) { gap: var(--scr-space-4); }');
    expect(mobile).toContain('.scr-grid,\n  .project-list { gap: var(--scr-space-3); }');
  });

  it('keeps project creation choices dense without shrinking touch targets', () => {
    const source = read('src', 'app', 'features', 'pages.ts');
    const phone = source.slice(source.lastIndexOf('@media (max-width: 520px)'));

    expect(source.slice(source.indexOf('@media (max-width: 760px)')))
      .toMatch(/\.type-grid\s*\{[^}]*repeat\(2,\s*minmax\(0,\s*1fr\)\)/u);
    expect(phone).toMatch(/\.scope-grid,[\s\S]*?\.module-picker\s*\{[^}]*repeat\(2,\s*minmax\(0,\s*1fr\)\)/u);
    expect(phone).toMatch(/\.category-tab\s*\{[^}]*min-height:\s*44px/u);
    expect(phone).toMatch(/\.wizard-footer\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s+auto/u);
  });

  it('keeps the project Hub toolbar, recommended actions and resume cards compact', () => {
    const source = read('src', 'app', 'domains', 'projects', 'project.page.scss');
    const phone = source.slice(source.indexOf('@media (max-width: 600px)'));

    expect(phone).toMatch(/\.hero-toolbar\s*\{[^}]*flex-wrap:\s*nowrap/u);
    expect(phone).toMatch(/\.hero-body\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s+auto/u);
    expect(phone).toMatch(/\.dashboard-sidebar\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/u);
    expect(phone).toMatch(/\.continue-grid\s*\{[^}]*grid-auto-flow:\s*row/u);
    expect(phone).not.toMatch(/\.dashboard-sidebar\s*\{[^}]*overflow-x:\s*auto/u);
    expect(phone).not.toMatch(/\.continue-card\s*\{[^}]*flex-direction:\s*column/u);
  });
});
