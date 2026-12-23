import { describe, expect, it } from 'vitest';

import { EMBLEM_FIGURES, emblemStrokes } from './emblem';

/** Fija los emblemas del original: quince figuras, cada una con su relieve. */

describe('los emblemas', () => {
  it('existen las quince del original', () => {
    expect(EMBLEM_FIGURES).toHaveLength(15);
  });

  it.each(EMBLEM_FIGURES)('«%s» dibuja algo', (fig) => {
    const strokes = emblemStrokes(fig, 40, '#FFF', 1);
    expect(strokes.length).toBeGreaterThan(0);
    for (const s of strokes) {
      expect(JSON.stringify(s)).not.toMatch(/NaN|Infinity/u);
    }
  });

  it.each(EMBLEM_FIGURES)('«%s» escala con el radio sin deformarse', (fig) => {
    const chico = emblemStrokes(fig, 20, '#FFF', 1);
    const grande = emblemStrokes(fig, 40, '#FFF', 1);
    expect(chico).toHaveLength(grande.length);
    // Los grosores doblan al doblar el radio; los que son cero siguen a cero.
    for (let i = 0; i < chico.length; i++) {
      if (chico[i].strokeWidth > 0) {
        expect(grande[i].strokeWidth / chico[i].strokeWidth).toBeCloseTo(2, 5);
      }
    }
  });

  it('la opacidad atraviesa todos los trazos', () => {
    // El sello los revela subiendo `o` de 0 a 1 al levantarse el cuño: si
    // alguno la ignorara, aparecería antes que los demás.
    for (const fig of EMBLEM_FIGURES) {
      const apagado = emblemStrokes(fig, 40, '#FFF', 0);
      expect(apagado.every(s => s.opacity === 0)).toBe(true);
    }
  });

  it('varias figuras llevan sombra interior', () => {
    // Es lo que da el relieve de haber sido presionado en la cera.
    for (const fig of ['rombo', 'doble'] as const) {
      expect(emblemStrokes(fig, 40, '#FFF', 1).some(s => s.fill === '#000')).toBe(true);
    }
  });

  it('el sol tiene ocho rayos', () => {
    const strokes = emblemStrokes('sol', 40, '#FFF', 1);
    expect(strokes.filter(s => s.kind === 'line')).toHaveLength(8);
  });

  it('la corona es la figura por defecto', () => {
    const corona = emblemStrokes('corona', 40, '#FFF', 1);
    const desconocida = emblemStrokes('nada' as never, 40, '#FFF', 1);
    expect(desconocida).toEqual(corona);
  });

  it('el color llega a donde debe', () => {
    for (const fig of EMBLEM_FIGURES) {
      const strokes = emblemStrokes(fig, 40, '#ABCDEF', 1);
      expect(strokes.some(s => s.fill === '#ABCDEF' || s.stroke === '#ABCDEF')).toBe(true);
    }
  });
});
