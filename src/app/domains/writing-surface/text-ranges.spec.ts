import { describe, expect, it } from 'vitest';

import { TextChunk, findTextRanges } from './text-ranges';

/**
 * Esto decide dónde se corta el manuscrito para meter una referencia. Un
 * desplazamiento mal calculado no da un error: parte una palabra por la mitad
 * y deja la prosa rota, que es el peor fallo posible en una app de escribir.
 */

const chunk = (at: number, text: string): TextChunk => ({ at, text });

describe('dónde está cada aparición', () => {
  it('encuentra una', () => {
    expect(findTextRanges([chunk(0, 'Elena cruzó')], ['Elena']))
      .toEqual([{ from: 0, to: 5 }]);
  });

  it('encuentra todas', () => {
    // «Elena … Elena … Elena» en 0, 12 y 24.
    const ranges = findTextRanges([chunk(0, 'Elena calló. Elena miró. Elena')], ['Elena']);
    expect(ranges.map(range => range.from).sort((a, b) => a - b)).toEqual([0, 13, 25]);
  });

  it('respeta el desplazamiento del fragmento', () => {
    // En un documento de TipTap cada nodo de texto empieza en su propia
    // posición; sumarla mal desplaza el corte a otra parte del capítulo.
    expect(findTextRanges([chunk(100, 'dijo Elena')], ['Elena']))
      .toEqual([{ from: 105, to: 110 }]);
  });

  it('recorre varios fragmentos', () => {
    const ranges = findTextRanges(
      [chunk(0, 'Elena entró'), chunk(50, 'y Elena salió')],
      ['Elena'],
    );
    expect(ranges.map(range => range.from).sort((a, b) => a - b)).toEqual([0, 52]);
  });
});

describe('el orden en que se sustituye', () => {
  it('devuelve de atrás hacia delante', () => {
    // Es lo que hace que sustituir la primera no invalide a las siguientes.
    const ranges = findTextRanges([chunk(0, 'Elena, Elena y Elena')], ['Elena']);
    expect(ranges.map(range => range.from)).toEqual([15, 7, 0]);
  });

  it('sigue siendo válido al aplicar los cortes en ese orden', () => {
    // Se simula la sustitución sobre una cadena: si el orden fuese el natural,
    // el segundo corte caería desplazado y la prosa saldría partida.
    const text = 'Elena, Elena y Elena';
    let result = text;
    for (const range of findTextRanges([chunk(0, text)], ['Elena'])) {
      result = result.slice(0, range.from) + '@' + result.slice(range.to);
    }
    expect(result).toBe('@, @ y @');
  });
});

describe('formas que se solapan', () => {
  it('deja ganar a la más larga', () => {
    const ranges = findTextRanges([chunk(0, 'el comandante Vega habló')], ['Vega', 'comandante Vega']);
    expect(ranges).toEqual([{ from: 3, to: 18 }]);
  });

  it('no deja un resto suelto delante de la referencia', () => {
    const text = 'el comandante Vega habló';
    let result = text;
    for (const range of findTextRanges([chunk(0, text)], ['Vega', 'comandante Vega'])) {
      result = result.slice(0, range.from) + '@' + result.slice(range.to);
    }
    expect(result).toBe('el @ habló');
  });

  it('sigue encontrando la forma corta donde aparece sola', () => {
    const ranges = findTextRanges([chunk(0, 'Vega y el comandante Vega')], ['Vega', 'comandante Vega']);
    expect(ranges.map(range => range.from).sort((a, b) => a - b)).toEqual([0, 10]);
  });
});

describe('lo que no hace nada', () => {
  it('devuelve vacío sin formas', () => {
    expect(findTextRanges([chunk(0, 'Elena')], [])).toEqual([]);
    expect(findTextRanges([chunk(0, 'Elena')], ['  ', ''])).toEqual([]);
  });

  it('devuelve vacío sin texto', () => {
    expect(findTextRanges([], ['Elena'])).toEqual([]);
    expect(findTextRanges([chunk(0, '')], ['Elena'])).toEqual([]);
  });

  it('no inventa nada cuando la forma no aparece', () => {
    expect(findTextRanges([chunk(0, 'Marcus entró')], ['Elena'])).toEqual([]);
  });

  it('no repite una forma declarada dos veces', () => {
    expect(findTextRanges([chunk(0, 'Elena')], ['Elena', 'Elena', ' Elena '])).toHaveLength(1);
  });
});
