import { describe, expect, it } from 'vitest';

import {
  CommandDescriptor,
  DEFAULT_EDGE_SWIPE,
  canStartEdgeSwipe,
  commandMatches,
  edgeSwipeProgress,
  foldSearchText,
  groupCommands,
  rankCommands,
  shouldCompleteEdgeSwipe,
} from './navigation-intent';

describe('canStartEdgeSwipe', () => {
  const viewportWidth = 390;

  it('accepts a touch from the leading edge in LTR', () => {
    expect(canStartEdgeSwipe({ clientX: 8, viewportWidth, direction: 'ltr', touchCount: 1 }))
      .toEqual({ allowed: true, reason: null });
  });

  it('rejects a touch from the middle of the manuscript', () => {
    const result = canStartEdgeSwipe({ clientX: 180, viewportWidth, direction: 'ltr', touchCount: 1 });
    expect(result.allowed).toBe(false);
    expect(result.reason).toBe('NOT_FROM_EDGE');
  });

  it('mirrors the edge in RTL', () => {
    expect(canStartEdgeSwipe({ clientX: 384, viewportWidth, direction: 'rtl', touchCount: 1 }).allowed)
      .toBe(true);
    expect(canStartEdgeSwipe({ clientX: 8, viewportWidth, direction: 'rtl', touchCount: 1 }).allowed)
      .toBe(false);
  });

  it('ignores multi-touch so pinch-zoom never navigates away', () => {
    const result = canStartEdgeSwipe({ clientX: 4, viewportWidth, direction: 'ltr', touchCount: 2 });
    expect(result.allowed).toBe(false);
    expect(result.reason).toBe('MULTI_TOUCH');
  });
});

describe('edgeSwipeProgress', () => {
  it('measures travel toward the back gesture in LTR', () => {
    expect(edgeSwipeProgress({ startX: 0, currentX: 195, viewportWidth: 390, direction: 'ltr' }))
      .toBeCloseTo(0.5);
  });

  it('measures the mirrored direction in RTL', () => {
    expect(edgeSwipeProgress({ startX: 390, currentX: 195, viewportWidth: 390, direction: 'rtl' }))
      .toBeCloseTo(0.5);
  });

  it('reports zero when the finger moves the wrong way', () => {
    expect(edgeSwipeProgress({ startX: 100, currentX: 40, viewportWidth: 390, direction: 'ltr' }))
      .toBe(0);
  });

  it('clamps at fully dragged', () => {
    expect(edgeSwipeProgress({ startX: 0, currentX: 900, viewportWidth: 390, direction: 'ltr' }))
      .toBe(1);
  });
});

describe('shouldCompleteEdgeSwipe', () => {
  it('springs back a short slow drag', () => {
    expect(shouldCompleteEdgeSwipe({ progress: 0.2, velocity: 0.05 })).toBe(false);
  });

  it('completes past the distance threshold', () => {
    expect(shouldCompleteEdgeSwipe({ progress: DEFAULT_EDGE_SWIPE.completionRatio, velocity: 0 }))
      .toBe(true);
  });

  it('completes a fast flick that barely moved', () => {
    expect(shouldCompleteEdgeSwipe({ progress: 0.08, velocity: 1.2 })).toBe(true);
  });

  it('does not complete a fling that never actually moved', () => {
    expect(shouldCompleteEdgeSwipe({ progress: 0, velocity: 5 })).toBe(false);
  });
});

describe('foldSearchText', () => {
  it('ignores accents and case so Spanish titles are findable', () => {
    expect(foldSearchText('Cronología')).toBe('cronologia');
    expect(foldSearchText('ÉLENA')).toBe('elena');
  });
});

describe('command matching', () => {
  const commands: readonly CommandDescriptor[] = [
    { id: 'a', group: 'ACTION', label: 'Crear capítulo', detail: 'En el proyecto actual', icon: 'plus', route: null },
    { id: 'b', group: 'NAVIGATION', label: 'Cronología', detail: 'Eventos del proyecto', icon: 'timeline', route: ['/x'] },
    { id: 'c', group: 'CHARACTER', label: 'Elena', detail: 'Protagonista · La obra', icon: 'user', route: ['/y'] },
    { id: 'd', group: 'ACTION', label: 'Descargar respaldo', detail: 'Archivo .scriptoria', icon: 'download', route: null, keywords: ['backup', 'scriptoria'] },
  ];

  it('matches every term, in any order', () => {
    expect(commandMatches(commands[0], 'capitulo crear')).toBe(true);
    expect(commandMatches(commands[0], 'capitulo eliminar')).toBe(false);
  });

  it('matches hidden keywords without displaying them', () => {
    expect(commandMatches(commands[3], 'backup')).toBe(true);
  });

  it('returns everything for an empty query', () => {
    expect(rankCommands(commands, '   ')).toHaveLength(4);
  });

  it('ranks a label prefix above a substring or keyword hit', () => {
    const ranked = rankCommands(commands, 'cron');
    expect(ranked[0].id).toBe('b');
  });

  it('keeps caller order for equally good matches', () => {
    const ranked = rankCommands(commands, 'a');
    expect(ranked.map(command => command.id)).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('groupCommands', () => {
  it('orders groups with actions first and drops empty groups', () => {
    const sections = groupCommands([
      { id: 'c', group: 'CHARACTER', label: 'Elena', detail: '', icon: 'user', route: null },
      { id: 'a', group: 'ACTION', label: 'Crear', detail: '', icon: 'plus', route: null },
    ]);

    expect(sections.map(section => section.group)).toEqual(['ACTION', 'CHARACTER']);
  });
});
