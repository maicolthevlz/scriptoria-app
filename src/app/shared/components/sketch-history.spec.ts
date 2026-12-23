import { describe, expect, it } from 'vitest';
import { SketchOperation, SketchStroke, hasVisibleContent, parseSketchDraft, pointerToCanvas, visibleStrokes } from './sketch-history';

const stroke = (x: number): SketchStroke => ({ kind: 'stroke', points: [{ x, y: 0 }, { x: x + 1, y: 1 }], color: '#1a1a1a', width: 3, isEraser: false });

describe('sketch history', () => {
  it('QA-02: the pointer maps to CSS pixels, not to the DPR-scaled backing store', () => {
    // Antes se multiplicaba por canvas.width/rect.width (=2) sobre un contexto ya escalado ×2.
    expect(pointerToCanvas(60, 309, { left: 10, top: 100 })).toEqual({ x: 50, y: 209 });
  });

  it('QA-03: clearing is an operation, so undoing it brings the drawing back', () => {
    const ops: SketchOperation[] = [stroke(1), stroke(2), { kind: 'clear' }];
    expect(hasVisibleContent(ops)).toBe(false);
    ops.pop(); // Deshacer
    expect(visibleStrokes(ops)).toHaveLength(2);
  });

  it('keeps every stroke: long drawings are never trimmed from the bottom', () => {
    const ops = Array.from({ length: 120 }, (_, i) => stroke(i));
    expect(visibleStrokes(ops)).toHaveLength(120);
  });

  it('only shows strokes after the last clear', () => {
    const ops: SketchOperation[] = [stroke(1), { kind: 'clear' }, stroke(2), { kind: 'clear' }, stroke(3)];
    expect(visibleStrokes(ops).map(s => s.points[0].x)).toEqual([3]);
  });

  it('QA-01: a stored draft round-trips and malformed entries are dropped', () => {
    const draft = { version: 1, template: 'manga', updatedAt: '2026-11-30T00:00:00.000Z', operations: [stroke(1), { kind: 'clear' }, stroke(2)] };
    expect(parseSketchDraft(JSON.parse(JSON.stringify(draft)))).toEqual(draft);
    const dirty = parseSketchDraft({ version: 1, operations: [null, { kind: 'stroke', points: [{ x: 1, y: NaN }] }, { kind: 'x' }, stroke(4)] });
    expect(dirty?.operations).toEqual([stroke(4)]);
    expect(dirty?.template).toBe('blank');
    expect(parseSketchDraft({ version: 2, operations: [] })).toBeNull();
    expect(parseSketchDraft('nope')).toBeNull();
  });
});
