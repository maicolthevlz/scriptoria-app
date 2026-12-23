import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * The manuscript column must survive a narrow screen.
 *
 * Reproduced on an Android device at a 320px viewport (the width you get on a
 * 1080p phone with Android's display size turned up): the manuscript collapsed
 * to 13px and the editor could not be typed into at all.
 *
 * The cause was specificity, not a missing breakpoint. Both media queries match
 * below 980px, and the wider one writes `grid-template-columns` through
 * `.writer-grid:not(:has(.writer-structure))` — two class-level components
 * against one, so it outranked the bare `.writer-grid` in the narrow block and
 * kept a two-column grid whose rail demanded 280px.
 */

const source = readFileSync(
  join(process.cwd(), 'src', 'app', 'domains', 'documents', 'document-editor.page.ts'),
  'utf8',
);

/**
 * Every `@media (max-width: <width>px)` body, concatenated.
 *
 * The component declares the same breakpoint more than once, so taking only
 * the first match silently skipped the block that carries the grid rules.
 */
function mediaBlock(width: number): string {
  const opener = `@media (max-width: ${width}px) {`;
  const blocks: string[] = [];
  let from = 0;

  for (;;) {
    const start = source.indexOf(opener, from);
    if (start === -1) break;
    let depth = 1;
    let index = start + opener.length;
    while (index < source.length && depth > 0) {
      if (source[index] === '{') depth++;
      else if (source[index] === '}') depth--;
      index++;
    }
    blocks.push(source.slice(start, index));
    from = index;
  }
  return blocks.join('\n');
}

describe('writer grid on narrow screens', () => {
  it('still has the breakpoints this depends on', () => {
    // Guards the parser: an empty block would make everything below vacuous.
    expect(mediaBlock(1180)).not.toBe('');
    expect(mediaBlock(980)).not.toBe('');
  });

  it('collapses to a single column below 980px', () => {
    expect(mediaBlock(980)).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\);/u);
  });

  it('overrides the wider rule at equal specificity', () => {
    // The narrow block must repeat the :not(:has(...)) selector, or the 1180px
    // two-column rule wins and the manuscript loses its width.
    const narrow = mediaBlock(980);
    const wide = mediaBlock(1180);

    const wideUsesHas = /\.writer-grid:not\(:has\(\.writer-structure\)\)\s*\{[^}]*grid-template-columns/su.test(wide)
      || /\.writer-grid,\s*\.writer-grid:not\(:has\(\.writer-structure\)\)\s*\{[^}]*grid-template-columns/su.test(wide);
    expect(wideUsesHas).toBe(true);

    expect(narrow).toMatch(
      /\.writer-grid,\s*\.writer-grid:not\(:has\(\.writer-structure\)\)\s*\{\s*grid-template-columns:\s*minmax\(0,\s*1fr\);/su,
    );
  });

  it('keeps no 280px rail demand in the narrow layout', () => {
    // A minimum wider than a small phone's content box cannot coexist with the
    // manuscript on one row.
    expect(mediaBlock(980)).not.toMatch(/grid-template-columns:[^;]*minmax\(280px/u);
  });

  it('puts every writer-grid child back in column one', () => {
    expect(mediaBlock(980)).toMatch(
      /\.manuscript-column,[\s\S]{0,400}grid-column:\s*1;/u,
    );
  });

  it('matches the three-class selector that places children in column two', () => {
    // The base rules use `.writer-grid:not(:has(.writer-structure)) > .session-bar`
    // — three class components. A plain `.writer-grid > .session-bar` loses to
    // it whatever the order, so the narrow block has to repeat the shape.
    // When it did not, session-bar stayed in column 2, the grid created an
    // implicit track for it, and that track consumed the entire row.
    const narrow = mediaBlock(980);
    expect(source).toMatch(
      /\.writer-grid:not\(:has\(\.writer-structure\)\) > \.session-bar,[\s\S]{0,120}grid-column:\s*2;/u,
    );
    expect(narrow).toMatch(
      /\.writer-grid:not\(:has\(\.writer-structure\)\) > \.session-bar,[\s\S]{0,200}grid-column:\s*1;/u,
    );
  });

  it('leaves no child of the narrow grid in an implicit column', () => {
    // Any `grid-column: 2` still winning below 980px reintroduces the bug.
    const narrow = mediaBlock(980);
    const placements = [...narrow.matchAll(/grid-column:\s*(\d+)/gu)].map(m => m[1]);
    expect(placements.every(column => column === '1')).toBe(true);
  });
});
