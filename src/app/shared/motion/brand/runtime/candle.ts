import { C, rnd } from './motion-runtime';

/**
 * La vela, el halo, el humo y las pavesas — portados literales del original.
 *
 * Todas las medidas salen de `w` (la anchura) y `h` (la altura), como en la
 * pieza: así la vela crece sin deformarse. Los números están copiados, no
 * ajustados; cambiarlos cambia el dibujo de quien lo hizo.
 */

export interface CandleGeometry {
  readonly spillOuter: { cx: number; cy: number; rx: number; ry: number };
  readonly spillInner: { cx: number; cy: number; rx: number; ry: number };
  readonly body: string;
  readonly drips: readonly { d: string; width: number; opacity: number }[];
  readonly shine: { x: number; y: number; width: number; height: number; rx: number };
  readonly wick: { d: string; width: number; opacity: number };
  readonly meltPool: { cx: number; cy: number; rx: number; ry: number; opacity: number };
  readonly topY: number;
}

/**
 * La vela en un instante.
 *
 * `lit` de 0 a 1 enciende el charco de cera fundida de arriba; `dim` apaga el
 * pábilo. Son los dos únicos parámetros que cambian con el tiempo — el resto
 * es geometría pura.
 */
export function candleGeometry(
  x: number, y: number, h: number, w: number, lit: number, dim: number,
): CandleGeometry {
  const topY = y - h;

  return {
    // Cera derramada en la base: dos elipses, la de dentro más clara.
    spillOuter: { cx: x, cy: y, rx: w * 0.95, ry: w * 0.3 },
    spillInner: { cx: x, cy: y - w * 0.06, rx: w * 0.8, ry: w * 0.24 },

    // El cuerpo, con la curva de arriba que le da el borde fundido.
    body: `M ${x - w * 0.5} ${y} L ${x - w * 0.5} ${topY + w * 0.22}`
      + ` Q ${x} ${topY - w * 0.06} ${x + w * 0.5} ${topY + w * 0.22}`
      + ` L ${x + w * 0.5} ${y} Z`,

    // Dos goterones, uno por cada lado y a distinta altura.
    drips: [
      {
        d: `M ${x - w * 0.5} ${topY + h * 0.16} q ${w * 0.1} ${h * 0.1} 0 ${h * 0.2}`,
        width: w * 0.16,
        opacity: 0.55,
      },
      {
        d: `M ${x + w * 0.42} ${topY + h * 0.3} q ${w * 0.12} ${h * 0.08} ${w * 0.02} ${h * 0.16}`,
        width: w * 0.12,
        opacity: 0.4,
      },
    ],

    shine: {
      x: x - w * 0.34,
      y: topY + w * 0.24,
      width: w * 0.16,
      height: h - w * 0.3,
      rx: w * 0.08,
    },

    wick: {
      d: `M ${x} ${topY + w * 0.04} q ${w * 0.08} ${-w * 0.2} ${-w * 0.04} ${-w * 0.34}`,
      width: w * 0.09,
      opacity: 0.9 - dim * 0.3,
    },

    // El charco de cera fundida de arriba brilla con la llama.
    meltPool: {
      cx: x, cy: topY + w * 0.1, rx: w * 0.48, ry: w * 0.16,
      opacity: 0.18 + lit * 0.28,
    },

    topY,
  };
}

/** El anillo de luz del instante «+1 día». */
export interface HaloRing {
  readonly cx: number; readonly cy: number; readonly r: number;
  readonly width: number; readonly color: string; readonly opacity: number;
}

export function haloRings(x: number, y: number, k: number): HaloRing[] {
  if (k <= 0.004) return [];
  const g = 1 - k;
  return [
    { cx: x, cy: y, r: 12 + g * 62, width: 2.2 * k, color: C.warm, opacity: 1 },
    { cx: x, cy: y, r: 8 + g * 38, width: 1.2 * k, color: C.gold, opacity: 0.6 },
  ];
}

export function haloOpacity(k: number): number {
  return k * 0.75;
}

/** El humo de la vela apagada: tres hilos desfasados un tercio de ciclo. */
export interface SmokeThread {
  readonly d: string;
  readonly width: number;
  readonly opacity: number;
}

export function smokeThreads(x: number, y: number, k: number, T: number): SmokeThread[] {
  if (k <= 0.01) return [];
  return [0, 1, 2].map(i => {
    const ph = (T * 0.5 + i * 0.33) % 1;
    const rise = ph * 70;
    // El seno de pi por la fase: nace, crece y se deshace sin cortes.
    const o = Math.sin(Math.PI * ph) * 0.55;
    const wob = Math.sin(T * 2 + i) * 7;
    return {
      d: `M ${x} ${y - rise * 0.2} q ${wob} ${-rise * 0.4} ${wob * 0.3} ${-rise * 0.8}`,
      width: 2 + ph * 5,
      opacity: o,
    };
  });
}

/**
 * La lluvia de pavesas al sumar un día.
 *
 * Veinte partículas con vida propia: cada una nace con un retardo, sale en un
 * ángulo distinto y describe una parábola —sube, frena y cae— porque a la
 * componente vertical se le suma un término cuadrático. Es lo que las hace
 * parecer chispas y no confeti.
 */
export interface Spark {
  readonly x: number; readonly y: number;
  readonly r: number; readonly opacity: number;
  /** Dos de cada tres son cálidas; la tercera, casi blanca. */
  readonly color: string;
}

export function sparksAt(x: number, y: number, k: number, T: number, T0: number): Spark[] {
  if (k <= 0.01) return [];
  const out: Spark[] = [];

  for (let i = 0; i < 20; i++) {
    const born = T - T0 - rnd(i, 1) * 0.3;
    if (born <= 0) continue;
    const life = 0.8 + rnd(i, 2) * 0.9;
    const j = born / life;
    if (j > 1) continue;

    const a = -Math.PI / 2 + (rnd(i, 3) - 0.5) * 1.9;
    const v = 30 + rnd(i, 4) * 62;
    const px = x + Math.cos(a) * v * j + Math.sin(T * 5 + i) * 3.5;
    const py = y + Math.sin(a) * v * j + 78 * j * j * (0.4 + rnd(i, 8) * 0.9);
    const o = Math.min(1, (1 - j) * 1.6) * (0.5 + rnd(i, 7) * 0.5);
    const r = (0.9 + rnd(i, 5) * 1.7) * (1 - j * 0.4);

    out.push({ x: px, y: py, r, opacity: o, color: i % 3 ? C.warm : '#FFF3D0' });
  }

  return out;
}

/**
 * La altura de la vela según los días.
 *
 * `54 + días · 3.1`, tal cual venía. Treinta días son 147: la pieza está
 * dibujada para que quepa hasta ahí, y por eso el original acota en 30.
 */
export function candleHeight(days: number): number {
  const safe = Math.max(1, Math.min(30, Math.floor(days) || 1));
  return 54 + safe * 3.1;
}
