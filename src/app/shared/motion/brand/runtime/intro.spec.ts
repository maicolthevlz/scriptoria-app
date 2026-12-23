import { describe, expect, it } from 'vitest';

import {
  CUE_PLUMA,
  HAND,
  INTRO_DURATION,
  INTRO_STAGE,
  flashAt,
  introAt,
  mascotAt,
  motes,
  nebula,
  pathAt,
  quillGeometry,
  sparkles,
  starField,
  trail,
} from './intro';

/**
 * La intro de bienvenida.
 *
 * Lo que se fija aquí es la transformación —la estrella todavía apagándose
 * mientras la pluma ya se escribe—, que la pluma se dibuje sola en vez de
 * aparecer, y que el gato se encienda por partes y parpadee. Sin eso son
 * cinco cosas que salen por turnos.
 */

describe('el vuelo', () => {
  it('entra por arriba a la derecha y termina arriba a la izquierda', () => {
    const inicio = pathAt(0), fin = pathAt(1);
    expect(inicio.x).toBeGreaterThan(INTRO_STAGE.W * 0.9);
    expect(inicio.y).toBeLessThan(INTRO_STAGE.H * 0.2);
    expect(fin.x).toBeLessThan(inicio.x);
  });

  it('baja antes de volver a subir', () => {
    // La ese del recorrido: sin ella es un traslado, no un vuelo.
    expect(pathAt(0.5).y).toBeGreaterThan(pathAt(0).y);
    expect(pathAt(1).y).toBeLessThan(pathAt(0.5).y);
  });

  it('empieza quieta y sin cometa', () => {
    const f = introAt(0);
    expect(f.p).toBe(0);
    expect(f.comet).toBeNull();
    expect(f.quill).toBeNull();
    expect(f.line).toBe(0);
  });

  it('termina sin nada en pantalla', () => {
    const f = introAt(INTRO_DURATION);
    expect(f.quill).toBeNull();
    expect(f.line).toBe(0);
    expect(f.cosmicFade).toBe(0);
  });
});

describe('la transformación', () => {
  it('la estrella todavía se apaga cuando la pluma ya se escribe', () => {
    // Es lo que la hace una transformación y no un relevo.
    const f = introAt(CUE_PLUMA + 0.12);
    expect(f.comet).not.toBeNull();
    expect(f.quill).not.toBeNull();
    expect(f.comet!.opacity).toBeLessThan(1);
  });

  it('la estrella ya no está cuando la pluma termina de dibujarse', () => {
    const f = introAt(CUE_PLUMA + 1.05);
    expect(f.comet).toBeNull();
    expect(f.quill!.drawn).toBe(1);
  });

  it('el cometa palpita mientras vuela', () => {
    const escalas = [1.4, 1.5, 1.6, 1.7].map(T => introAt(T).comet!.scale);
    expect(Math.max(...escalas)).toBeGreaterThan(Math.min(...escalas));
  });

  it('la pluma acaba en la mano del gato', () => {
    const q = introAt(5.1).quill!;
    expect(q.x).toBeCloseTo(HAND.x, 6);
    // En vertical se queda flotando: el original deja vivo el balanceo al
    // entregarla, así que la pluma respira en la mano en vez de clavarse.
    expect(Math.abs(q.y - HAND.y)).toBeLessThanOrEqual(5);
  });

  it('y deja de balancearse al entregarse', () => {
    // El balanceo se apaga con `1 - give`, no se corta.
    const giros = [5.1, 5.2, 5.3].map(T => introAt(T).quill!.rot);
    expect(new Set(giros).size).toBe(1);
  });
});

describe('la pluma', () => {
  it('no tiene barbas antes de trazarse', () => {
    const q = quillGeometry(0);
    expect(q.barbs).toHaveLength(0);
    expect(q.dashOffset).toBe(1);
  });

  it('le van saliendo según avanza el trazo', () => {
    // Cada barba espera a que el raquis llegue a su altura.
    expect(quillGeometry(0.4).barbs.length).toBeLessThan(quillGeometry(0.9).barbs.length);
    expect(quillGeometry(1).barbs.length).toBe(48);
    expect(quillGeometry(1).dashOffset).toBe(0);
  });

  it('no es simétrica: un lado es más corto y de otro color', () => {
    const colores = new Set(quillGeometry(1).barbs.map(b => b.stroke));
    expect(colores.size).toBe(2);
  });
});

describe('el gato', () => {
  it('no existe antes de encenderse ni después de irse', () => {
    expect(mascotAt(0)).toBeNull();
    expect(mascotAt(3.6)).toBeNull();
    expect(mascotAt(INTRO_DURATION)).toBeNull();
  });

  it('tiene trece nodos y tres cuerdas además del contorno', () => {
    const cat = mascotAt(5)!;
    expect(cat.nodes).toHaveLength(13);
    expect(cat.edges).toHaveLength(16);
  });

  it('se enciende por partes', () => {
    // A media luz hay aristas empezadas y aristas que aún no existen.
    const cat = mascotAt(3.9)!;
    const sinEmpezar = cat.edges.filter(e => e.x1 === e.x2 && e.y1 === e.y2);
    expect(sinEmpezar.length).toBeGreaterThan(0);
    expect(sinEmpezar.length).toBeLessThan(cat.edges.length);
  });

  it('acaba con todas las aristas trazadas', () => {
    const cat = mascotAt(5)!;
    for (const e of cat.edges) expect(e.x1 === e.x2 && e.y1 === e.y2).toBe(false);
  });

  it('parpadea dos veces', () => {
    expect(mascotAt(4.22)!.eyes[0]!.blink).toBe(0.12);
    expect(mascotAt(5.0)!.eyes[0]!.blink).toBe(0.12);
    expect(mascotAt(4.6)!.eyes[0]!.blink).toBe(1);
  });

  it('late al recibir la pluma', () => {
    expect(mascotAt(5.22)!.pulse).toBeGreaterThan(0.9);
    expect(mascotAt(4.6)!.pulse).toBe(0);
  });

  it('respira y mueve la cola', () => {
    expect(mascotAt(4.5)!.transform).not.toBe(mascotAt(4.9)!.transform);
    expect(mascotAt(4.5)!.tail).not.toBe(mascotAt(4.9)!.tail);
  });

  it('la variante mínima es el gato insinuado', () => {
    const completo = mascotAt(5)!, minimo = mascotAt(5, 3.7, true)!;
    expect(minimo.nodes.length).toBeLessThan(completo.nodes.length);
    expect(minimo.edges.length).toBeLessThan(completo.edges.length);
  });

  it('tiene seis bigotes', () => {
    expect(mascotAt(5)!.whiskers).toHaveLength(6);
  });
});

describe('la estela y el fondo', () => {
  it('no hay estela antes de salir ni después de retirarse', () => {
    expect(trail(0, 1)).toHaveLength(0);
    expect(trail(0.5, 0)).toHaveLength(0);
    expect(introAt(4.4).trailFade).toBe(0);
  });

  it('se afina de la cabeza a la cola', () => {
    const segs = trail(0.6, 1);
    expect(segs).toHaveLength(46);
    expect(segs[0]!.taper).toBe(1);
    expect(segs.at(-1)!.taper).toBeLessThan(0.02);
    for (let i = 1; i < segs.length; i++) {
      expect(segs[i]!.taper).toBeLessThan(segs[i - 1]!.taper);
    }
  });

  it('la cabeza de la estela va donde va el cometa', () => {
    const p = 0.6;
    const cabeza = trail(p, 1)[0]!;
    expect(cabeza.x2).toBeCloseTo(pathAt(p).x, 6);
  });

  it('la cola se acorta al principio del recorrido', () => {
    // Con el cometa recién salido no hay 0,34 de curva por detrás.
    expect(trail(0.05, 1).length).toBeLessThan(46);
  });

  it('las chispas nacen en puntos fijos y en orden', () => {
    expect(sparkles(0.05)).toHaveLength(0);
    expect(sparkles(0.3).length).toBeLessThan(sparkles(0.95).length);
  });

  it('una de cada tres chispas es cian', () => {
    const cian = sparkles(0.95).filter(s => s.fill === '#8FD8FF');
    expect(cian.length).toBeGreaterThan(0);
    expect(cian.length).toBeLessThan(sparkles(0.95).length);
  });

  it('el campo tiene sus tres capas', () => {
    expect(starField(1)).toHaveLength(63);
  });

  it('las estrellas centellean a frecuencias distintas', () => {
    // Si compartieran frecuencia el campo entero latiría a la vez.
    const a = starField(1), b = starField(1.4);
    const cambio = a.filter((s, i) => Math.abs(s.opacity - b[i]!.opacity) > 0.01);
    expect(cambio.length).toBeGreaterThan(40);
  });

  it('el mismo instante pinta siempre lo mismo', () => {
    expect(starField(2.5)).toEqual(starField(2.5));
    expect(motes(2.5)).toEqual(motes(2.5));
  });

  it('las motas son veintidós como mucho y van naciendo', () => {
    expect(motes(2).length).toBeLessThanOrEqual(22);
    expect(JSON.stringify(motes(2))).not.toBe(JSON.stringify(motes(3)));
  });

  it('la nebulosa deriva', () => {
    expect(nebula(0)[0]!.cx).not.toBe(nebula(2)[0]!.cx);
  });
});

describe('el destello', () => {
  it('solo existe en la entrega', () => {
    expect(flashAt(4)).toBeNull();
    expect(flashAt(5.15)).not.toBeNull();
    expect(flashAt(5.9)).toBeNull();
  });

  it('se expande mientras se apaga', () => {
    // El anillo crece al desvanecerse; si creciera y se quedara sería un aro.
    const pronto = flashAt(5.18)!, tarde = flashAt(5.5)!;
    expect(tarde.r).toBeGreaterThan(pronto.r);
    expect(tarde.opacity).toBeLessThan(pronto.opacity);
  });

  it('sale de la mano del gato', () => {
    expect(flashAt(5.18)!.cx).toBeCloseTo(HAND.x, 6);
    expect(flashAt(5.18)!.rays).toHaveLength(8);
  });
});

describe('lo que no debe romperse', () => {
  it('ningún instante produce números inválidos', () => {
    for (let i = 0; i <= 60; i++) {
      const T = (i / 60) * INTRO_DURATION;
      const f = introAt(T);
      const pintado = JSON.stringify([
        f,
        starField(T), nebula(T), motes(T),
        trail(f.p, f.trailFade), sparkles(f.p),
        f.quill ? quillGeometry(f.quill.drawn) : null,
        mascotAt(T), flashAt(T),
      ]);
      expect(pintado).not.toMatch(/NaN|Infinity/u);
    }
  });

  it('la silueta del gato es una figura cerrada', () => {
    const d = mascotAt(5)!.silhouette;
    expect(d.startsWith('M ')).toBe(true);
    expect(d.endsWith(' Z')).toBe(true);
  });
});
