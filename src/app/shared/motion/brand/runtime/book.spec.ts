import { describe, expect, it } from 'vitest';

import {
  BOOK_BOX,
  BOOK_DURATION,
  bookAt,
  closedBookGeometry,
  dustMotes,
  floatingLetters,
  lightShaft,
  openBookGeometry,
} from './book';

/**
 * El libro que se enciende.
 *
 * Como en el sello, lo que se fija aquí es el **solapamiento**: el libro se
 * abre mientras todavía entra, la luz sube con el libro aún abriéndose, las
 * hojas pasan mientras las letras ya flotan. Puestos en fila serían seis pasos;
 * solapados son un gesto.
 *
 * Y se fija el volumen: la pila de quince hojas, el dorso de la que gira y que
 * de canto casi desaparece. Es lo que separa un libro de una cartulina.
 */

const B = BOOK_BOX;

/** Los transforms se emiten como cadena, así que se leen como cadena. */
function translationOf(transform: string): { x: number; y: number } {
  const m = /^translate\((-?[\d.e-]+) (-?[\d.e-]+)\)/u.exec(transform);
  return { x: Number(m![1]), y: Number(m![2]) };
}

describe('la secuencia', () => {
  it('empieza con el tomo cerrado y sin llegar todavía', () => {
    const f = bookAt(0);
    expect(f.presence).toBe(0);
    expect(f.open).toBe(0);
    expect(f.closed).toBe(1);
    expect(f.opened).toBe(0);
  });

  it('termina retirándose', () => {
    const f = bookAt(BOOK_DURATION);
    expect(f.bookOut).toBe(0);
    expect(f.presence).toBe(0);
    expect(f.line).toBe(0);
  });

  it('el tomo cerrado y el abierto se cruzan', () => {
    // Ni corte ni fundido a negro entre los dos: durante un tramo se ven los
    // dos a la vez y por eso parece el mismo libro.
    const f = bookAt(1.44);
    expect(f.closed).toBeGreaterThan(0);
    expect(f.opened).toBeGreaterThan(0);
  });

  it('la luz sale del pliegue con el libro aún abriéndose', () => {
    const f = bookAt(1.8);
    expect(f.glow).toBeGreaterThan(0);
    expect(f.open).toBeLessThan(1);
  });

  it('las hojas empiezan a pasar antes de terminar de abrirse', () => {
    const f = bookAt(2.1);
    expect(f.lift[0]!).toBeGreaterThan(0);
    expect(f.open).toBeLessThan(1);
  });

  it('las cinco hojas van escalonadas', () => {
    const f = bookAt(3.0);
    expect(f.lift[0]!).toBeGreaterThan(f.lift[4]!);
  });

  it('las letras ya flotan mientras las hojas todavía pasan', () => {
    const f = bookAt(3.4);
    const girando = f.lift.some(k => k > 0.02 && k < 0.98);
    expect(girando).toBe(true);
    expect(floatingLetters(B, 3.4, true).length).toBeGreaterThan(0);
  });

  it('el libro respira', () => {
    // Amplitud 0,008: se nota al quitarlo, no al ponerlo.
    const valores = [0, 0.6, 1.2, 1.8, 2.4].map(T => bookAt(T).breathe);
    expect(Math.max(...valores)).toBeGreaterThan(Math.min(...valores));
    for (const v of valores) expect(Math.abs(v - 1)).toBeLessThanOrEqual(0.008);
  });

  it('la frase aparece y se va', () => {
    expect(bookAt(4.4).line).toBe(0);
    expect(bookAt(5.05).line).toBeGreaterThan(0.9);
    expect(bookAt(6.0).line).toBe(0);
  });
});

describe('el tomo cerrado', () => {
  it('tiene el canto rayado y los nervios del lomo', () => {
    const g = closedBookGeometry(B, 0);
    expect(g.edgeLines).toHaveLength(16);
    expect(g.bands).toHaveLength(4);
  });

  it('el hierro dorado late', () => {
    // 0,55 ± 0,12. No es un brillo: es que el oro tiene luz.
    const quieto = closedBookGeometry(B, 0).emblem.opacity;
    const arriba = closedBookGeometry(B, Math.PI / 4).emblem.opacity;
    expect(quieto).toBeCloseTo(0.55, 5);
    expect(arriba).toBeCloseTo(0.67, 5);
  });
});

describe('el bloque de hojas', () => {
  const g = openBookGeometry(B, 1, [0, 0, 0, 0, 0]);

  it('es una pila de verdad, quince por lado', () => {
    expect(g.block).toHaveLength(30);
  });

  it('las de abajo son más oscuras que la de arriba', () => {
    // Sin ese degradado la pila es un bloque plano de color papel.
    expect(g.block[0]!.opacity).toBeLessThan(g.block[14]!.opacity);
    expect(g.block[14]!.opacity).toBe(1);
  });

  it('solo la hoja de arriba lleva el degradado del papel', () => {
    expect(g.block[14]!.fill).toBe('url(#bk-pageL)');
    expect(g.block[29]!.fill).toBe('url(#bk-pageR)');
    expect(g.block[0]!.fill).not.toContain('url(');
  });

  it('trece renglones por página', () => {
    expect(g.rows).toHaveLength(26);
  });

  it('el filete dorado no existe con el libro cerrado', () => {
    const cerrado = openBookGeometry(B, 0, []);
    for (const c of cerrado.covers) {
      if (c.stroke !== 'none') expect(c.opacity).toBe(0);
    }
  });

  it('el contenido entra después del papel', () => {
    // Primero se abre, después se lee.
    expect(openBookGeometry(B, 0.2, []).contentOpacity).toBe(0);
    expect(openBookGeometry(B, 1, []).contentOpacity).toBeGreaterThan(0.9);
  });
});

describe('la hoja que pasa', () => {
  it('no se dibuja pegada al pliegue ni ya caída', () => {
    expect(openBookGeometry(B, 1, [0, 0.01, 0.99, 1]).turning).toHaveLength(0);
  });

  it('enseña el dorso en la primera mitad del giro y la cara en la segunda', () => {
    expect(openBookGeometry(B, 1, [0.3]).turning[0]!.fill).toBe('url(#bk-turnBack)');
    expect(openBookGeometry(B, 1, [0.7]).turning[0]!.fill).toBe('url(#bk-turn)');
  });

  it('de canto casi desaparece', () => {
    // Un papel perpendicular no se ve. Sin esto la hoja parece una lámina
    // opaca girando sobre sí misma.
    const canto = openBookGeometry(B, 1, [0.5]).turning[0]!.opacity;
    const abierta = openBookGeometry(B, 1, [0.25]).turning[0]!.opacity;
    expect(canto).toBeLessThan(abierta);
  });

  it('nunca se cierra en una línea sin anchura', () => {
    // En el centro `cos` pasa por cero y sin el mínimo la hoja desaparecería
    // en una raya.
    for (const k of [0.48, 0.5, 0.52]) {
      const d = openBookGeometry(B, 1, [k]).turning[0]!.d;
      expect(d).not.toMatch(/NaN/u);
      expect(d.endsWith('Z')).toBe(true);
    }
  });
});

describe('la luz y el polvo', () => {
  it('el haz no existe antes de encenderse', () => {
    expect(lightShaft(B, 0, true)).toBeNull();
  });

  it('el haz se abre y sube al crecer', () => {
    const poco = lightShaft(B, 0.2, true)!;
    const mucho = lightShaft(B, 1, true)!;
    expect(mucho.bloom.rx).toBeGreaterThan(poco.bloom.rx);
    expect(mucho.opacity).toBeGreaterThan(poco.opacity);
  });

  it('la luz violeta es una variante, no otra pieza', () => {
    expect(lightShaft(B, 1, false)!.bloom.fill).toBe('url(#bk-bloomV)');
  });

  it('no hay polvo sin haz', () => {
    expect(dustMotes(B, 2, 0)).toHaveLength(0);
  });

  it('las motas suben y se deshacen', () => {
    const antes = dustMotes(B, 2, 1);
    const despues = dustMotes(B, 3, 1);
    expect(antes.length).toBeGreaterThan(0);
    expect(JSON.stringify(antes)).not.toBe(JSON.stringify(despues));
  });

  it('el polvo es el mismo cada vez que se pinta el mismo instante', () => {
    // Con `Math.random` cada fotograma sería nieve de televisor.
    expect(dustMotes(B, 2.5, 1)).toEqual(dustMotes(B, 2.5, 1));
  });
});

describe('las letras', () => {
  it('no hay ninguna antes de soltarse la primera', () => {
    expect(floatingLetters(B, 2.1, true)).toHaveLength(0);
  });

  it('se despegan en orden', () => {
    expect(floatingLetters(B, 2.5, true).length)
      .toBeLessThan(floatingLetters(B, 2.9, true).length);
    expect(floatingLetters(B, 2.9, true)).toHaveLength(10);
  });

  it('acaban todas en la misma línea y en orden', () => {
    const puestas = floatingLetters(B, 5.2, true).map(l => translationOf(l.transform));
    expect(puestas).toHaveLength(10);
    for (let i = 1; i < puestas.length; i++) {
      expect(puestas[i]!.x).toBeGreaterThan(puestas[i - 1]!.x);
      expect(puestas[i]!.y).toBeCloseTo(puestas[0]!.y, 6);
    }
  });

  it('deletrean la palabra', () => {
    expect(floatingLetters(B, 5.2, true).map(l => l.char).join('')).toBe('SCRIPTORIA');
  });

  it('son papel mientras flotan y tinta al asentarse', () => {
    expect(floatingLetters(B, 3.0, true)[0]!.fill).toBe('#F4EBDC');
    expect(floatingLetters(B, 5.0, true)[0]!.fill).toBe('#FFDFA6');
    expect(floatingLetters(B, 5.0, false)[0]!.fill).toBe('#B89AFF');
  });

  it('se apagan al final', () => {
    expect(floatingLetters(B, 6.0, true)[0]!.opacity).toBe(0);
  });
});

describe('lo que no debe romperse', () => {
  it('ningún instante produce números inválidos', () => {
    for (let i = 0; i <= 60; i++) {
      const T = (i / 60) * BOOK_DURATION;
      const f = bookAt(T);
      const pintado = JSON.stringify([
        f,
        closedBookGeometry(B, T),
        openBookGeometry(B, f.open, f.lift),
        lightShaft(B, f.glow, true),
        dustMotes(B, T, f.glow),
        floatingLetters(B, T, true),
      ]);
      expect(pintado).not.toMatch(/NaN|Infinity/u);
    }
  });

  it('las páginas siempre son figuras cerradas', () => {
    for (const open of [0, 0.3, 0.7, 1]) {
      for (const p of openBookGeometry(B, open, [0.4]).block) {
        expect(p.d.startsWith('M ')).toBe(true);
        expect(p.d.endsWith('Z')).toBe(true);
      }
    }
  });
});
