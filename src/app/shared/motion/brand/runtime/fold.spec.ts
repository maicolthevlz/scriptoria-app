import { describe, expect, it } from 'vitest';

import {
  FOLD_DURATION,
  PAGE,
  PROSA,
  foldAt,
  foldGeometry,
  foxingSpots,
  manuscript,
  paperFibers,
  ribbonGeometry,
} from './fold';

/**
 * El fin de sesión: la página que se dobla.
 *
 * Lo que se fija aquí es que el gesto sea de sobremesa —la hoja se inclina
 * mientras se dobla y sigue corrigiéndose cuando el doblez ya ha terminado— y
 * que el doblez sea una solapa con dorso y no un triángulo pegado encima.
 */

describe('la secuencia', () => {
  it('empieza con la hoja escribiéndose', () => {
    const f = foldAt(0);
    expect(f.pageIn).toBe(0);
    expect(f.fold).toBe(0);
    // No es `toBe(0)` por un pelo: `easeOutBack` en 0 devuelve 2·10⁻¹⁶ por
    // redondeo, y esa constante es del original. Se deja como está.
    expect(f.ribbon).toBeCloseTo(0, 12);
    expect(f.label).toBe(0);
    // El cursor está encendido: alguien acaba de escribir ahí.
    expect(f.caret).toBe(1);
  });

  it('termina retirándose y sin etiqueta', () => {
    const f = foldAt(FOLD_DURATION);
    expect(f.recede).toBe(1);
    expect(f.label).toBe(0);
    expect(f.ribbon).toBe(0);
  });

  it('el cursor se apaga antes de que empiece el doblez', () => {
    // Primero se deja de escribir; después se cierra. No a la vez.
    const f = foldAt(0.85);
    expect(f.caret).toBe(0);
    expect(f.fold).toBeGreaterThan(0);
  });

  it('la hoja sigue enderezándose cuando el doblez ya ha terminado', () => {
    const f = foldAt(1.8);
    expect(f.fold).toBeCloseTo(1.3, 5);
    expect(f.tilt).toBeLessThan(1);
    expect(f.tilt).toBeGreaterThan(0.9);
  });

  it('la cinta se pasa de largo y vuelve', () => {
    // `pop` es easeOutBack: la cinta cae y rebota. Sin el rebote no cae, aparece.
    const maximo = Math.max(...Array.from({ length: 60 }, (_, i) => foldAt(1.7 + i / 300).ribbon));
    expect(maximo).toBeGreaterThan(1);
  });

  it('sin cinta no hay cinta', () => {
    expect(foldAt(2.2, 1.3, false).ribbon).toBe(0);
  });

  it('el tamaño del doblez multiplica el tramo', () => {
    // 130 sobre 100: la esquina llega más lejos de lo que llegaría sola.
    expect(foldAt(2.0, 1).fold).toBeCloseTo(1, 5);
    expect(foldAt(2.0, 1.3).fold).toBeCloseTo(1.3, 5);
  });

  it('gira y encoge desde el centro del lienzo', () => {
    const t = foldAt(2.0).transform;
    expect(t).toMatch(/^translate\(161\.5 350\) rotate\(-0\./u);
    expect(t).toContain('translate(-161.5 -350)');
  });
});

describe('el doblez', () => {
  it('no se pinta mientras no hay esquina que doblar', () => {
    // Un triángulo de un píxel con borde, sombra y brillo se ve como
    // suciedad en la esquina.
    expect(foldGeometry(PAGE, 0)).toBeNull();
    expect(foldGeometry(PAGE, 0.002)).toBeNull();
  });

  it('es una solapa con dorso, no un triángulo', () => {
    const g = foldGeometry(PAGE, 1.3)!;
    // El hueco es el triángulo; la solapa son dos curvas.
    expect(g.hole).not.toContain('C');
    expect(g.flap).toContain('C');
    expect(g.flap.endsWith('Z')).toBe(true);
  });

  it('deja ver los renglones de la hoja siguiente', () => {
    expect(foldGeometry(PAGE, 1.3)!.nextLines).toHaveLength(6);
  });

  it('el reverso tiene fibra y arrugas del pliegue', () => {
    const g = foldGeometry(PAGE, 1.3)!;
    expect(g.grain).toHaveLength(7);
    expect(g.creases).toHaveLength(3);
    expect(g.corners).toHaveLength(2);
  });

  it('la línea del pliegue une las dos puntas', () => {
    const g = foldGeometry(PAGE, 1.3)!;
    expect({ cx: g.crease.x1, cy: g.crease.y1 }).toEqual(g.corners[0]);
    expect({ cx: g.crease.x2, cy: g.crease.y2 }).toEqual(g.corners[1]);
  });

  it('crece con el doblez', () => {
    expect(foldGeometry(PAGE, 0.6)!.s).toBeLessThan(foldGeometry(PAGE, 1.3)!.s);
  });

  it('la hoja tiene sus cinco manchas', () => {
    // Foxing colocado a mano: el papel viejo no se mancha uniformemente.
    expect(foxingSpots(PAGE)).toHaveLength(5);
    for (const s of foxingSpots(PAGE)) {
      expect(s.cx).toBeGreaterThan(PAGE.x);
      expect(s.cx).toBeLessThan(PAGE.x + PAGE.w);
      expect(s.ry).toBeLessThan(s.rx);
    }
  });
});

describe('el manuscrito', () => {
  it('escribe la prosa entera', () => {
    expect(manuscript(PAGE, 0, 1).lines).toHaveLength(PROSA.length);
  });

  it('justifica todas las líneas menos la última', () => {
    const lines = manuscript(PAGE, 0, 1).lines;
    expect(lines.at(-1)!.textLength).toBeNull();
    for (const l of lines.slice(0, -1)) expect(l.textLength).toBeGreaterThan(0);
  });

  it('sangra las dos primeras para dejarle sitio a la capital', () => {
    const lines = manuscript(PAGE, 0, 1).lines;
    expect(lines[0]!.x).toBeGreaterThan(lines[2]!.x);
    expect(lines[1]!.x).toBe(lines[0]!.x);
    // Y la caja de texto se estrecha lo mismo que se sangra.
    expect(lines[0]!.textLength! + (lines[0]!.x - lines[2]!.x))
      .toBeCloseTo(lines[2]!.textLength!, 5);
  });

  it('la tinta no carga igual en todos los renglones', () => {
    const tintas = new Set(manuscript(PAGE, 0, 1).lines.map(l => l.opacity));
    expect(tintas.size).toBe(3);
  });

  it('el cursor parpadea en vez de desvanecerse', () => {
    // `sin(T·7) > -0.2` es una onda cuadrada: un cursor está o no está.
    const vistos = new Set<number>();
    for (let i = 0; i < 200; i++) {
      vistos.add(Number(manuscript(PAGE, i / 40, 1).caret!.opacity.toFixed(4)));
    }
    expect([...vistos].sort()).toEqual([0.1, 0.85]);
  });

  it('el cursor desaparece del todo al dejar de escribir', () => {
    expect(manuscript(PAGE, 1.2, 0).caret).toBeNull();
  });
});

describe('la cinta y el polvo', () => {
  it('la cinta nace de la esquina doblada', () => {
    const g = foldGeometry(PAGE, 1.3)!;
    const r = ribbonGeometry(PAGE, g);
    const x1 = PAGE.x + PAGE.w, y1 = PAGE.y + PAGE.h;
    expect(r.stud.cx).toBeCloseTo(x1 - g.s * 0.62, 5);
    expect(r.stud.cy).toBeCloseTo(y1 - g.s * 0.62, 5);
  });

  it('la cinta se sale de la hoja', () => {
    // Marcar el sitio por dentro no marca nada: se ve al cerrar el cuaderno.
    const r = ribbonGeometry(PAGE, foldGeometry(PAGE, 1.3)!);
    expect(r.band).toContain(`${PAGE.x + PAGE.w + 14}`);
  });

  it('el papel no suelta polvo antes de doblarse', () => {
    expect(paperFibers(PAGE, 0.5)).toHaveLength(0);
  });

  it('diez motas como mucho, y se apagan', () => {
    const motas = paperFibers(PAGE, 1.4);
    expect(motas.length).toBeGreaterThan(0);
    expect(motas.length).toBeLessThanOrEqual(10);
    for (const m of motas) expect(m.opacity).toBeLessThanOrEqual(0.6);
    expect(paperFibers(PAGE, 3.4)).toHaveLength(0);
  });

  it('las mismas motas cada vez que se pinta el mismo instante', () => {
    expect(paperFibers(PAGE, 1.4)).toEqual(paperFibers(PAGE, 1.4));
  });
});

describe('lo que no debe romperse', () => {
  it('ningún instante produce números inválidos', () => {
    for (let i = 0; i <= 60; i++) {
      const T = (i / 60) * FOLD_DURATION;
      const f = foldAt(T);
      const pintado = JSON.stringify([
        f,
        manuscript(PAGE, T, f.caret),
        foldGeometry(PAGE, f.fold),
        paperFibers(PAGE, T),
      ]);
      expect(pintado).not.toMatch(/NaN|Infinity/u);
    }
  });

  it('la hoja cabe en el lienzo', () => {
    expect(PAGE.x + PAGE.w).toBeLessThanOrEqual(323);
    expect(PAGE.y + PAGE.h).toBeLessThanOrEqual(700);
  });
});
