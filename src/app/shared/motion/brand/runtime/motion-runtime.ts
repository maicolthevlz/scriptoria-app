/**
 * El runtime de las piezas de marca, portado tal cual.
 *
 * Las cuatro animaciones que vinieron de la herramienta de motion **no son
 * CSS**: son procedimentales. Cada propiedad se recalcula por fotograma en
 * función de un tiempo `T` en segundos:
 *
 *     const lit = M.out({ from: 0.72, to: 1, start: 0.5, end: 1.1 })(T);
 *     const amb = lit * (1 + Math.sin(T * 8.3) * 0.06);
 *
 * Traducir eso a `@keyframes` pierde justo lo que las hace suyas: el parpadeo
 * de la llama sale de dos senos desfasados, no de una curva. Así que en vez de
 * reinterpretarlas se porta el motor que las mueve, y las piezas quedan con
 * **los mismos números que traía el original**.
 *
 * El anfitrión daba `animate()` y `Easing` como globales. Aquí están los dos,
 * con la misma semántica: un descriptor `{from, to, start, end}` devuelve una
 * función del tiempo.
 */

export type EasingFn = (k: number) => number;

/** Las curvas que usan las piezas, en su formulación estándar. */
export const Easing = {
  linear: (k: number) => k,
  easeOutCubic: (k: number) => 1 - Math.pow(1 - k, 3),
  easeInQuart: (k: number) => k * k * k * k,
  easeOutQuart: (k: number) => 1 - Math.pow(1 - k, 4),
  easeInOutQuart: (k: number) => (k < 0.5
    ? 8 * k * k * k * k
    : 1 - Math.pow(-2 * k + 2, 4) / 2),
  /**
   * Se pasa de largo y vuelve.
   *
   * `1.70158` no es un número redondo por capricho: es la constante clásica de
   * Penner para que el rebote sea de un 10 % aproximadamente.
   */
  easeOutBack: (k: number) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
  },
} as const;

export interface TrackSpec {
  readonly from: number;
  readonly to: number;
  /** Segundo en que empieza a moverse. */
  readonly start: number;
  /** Segundo en que llega. */
  readonly end: number;
  readonly ease?: EasingFn;
}

export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/**
 * Un tramo animado: devuelve el valor en el segundo `T`.
 *
 * Antes de `start` vale `from`; después de `end`, `to`. Es lo que permite
 * escribir una pieza entera como una lista de tramos superpuestos y evaluarla
 * en cualquier instante — que es exactamente cómo estaban escritas.
 */
export function animate(spec: TrackSpec): (T: number) => number {
  const ease = spec.ease ?? Easing.linear;
  const span = spec.end - spec.start;
  return (T: number) => {
    if (span <= 0) return T >= spec.end ? spec.to : spec.from;
    return lerp(spec.from, spec.to, ease(clamp01((T - spec.start) / span)));
  };
}

/** Los tres atajos que usan todas las piezas. */
export const M = {
  out: (o: TrackSpec) => animate({ ...o, ease: Easing.easeOutCubic }),
  io: (o: TrackSpec) => animate({ ...o, ease: Easing.easeInOutQuart }),
  in_: (o: TrackSpec) => animate({ ...o, ease: Easing.easeInQuart }),
  pop: (o: TrackSpec) => animate({ ...o, ease: Easing.easeOutBack }),
} as const;

/**
 * El ruido determinista de las piezas, tal cual venía.
 *
 * Se usa para repartir pavesas y goterones. Es determinista a propósito: con
 * `Math.random()` cada fotograma recolocaría las partículas y el resultado
 * sería nieve de televisor en vez de una animación.
 */
export function rnd(i: number, s: number): number {
  const v = Math.sin(i * 12.9898 + s * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

/**
 * El charco de cera del sello: un círculo lobulado y suavizado.
 *
 * Portado literal del original. Genera la curva de Catmull-Rom convertida a
 * Bézier que da el borde irregular sin que se note dónde empieza.
 */
export function blob(cx: number, cy: number, r: number, lobes: number, seed: number, squash: number): string {
  const pts: [number, number][] = [];
  for (let i = 0; i < lobes; i++) {
    const a = (i / lobes) * Math.PI * 2;
    const rr = r * (0.9 + rnd(i, seed) * 0.2 + Math.sin(a * 3 + seed) * 0.04)
      * (1 + squash * (0.06 + rnd(i, seed + 1) * 0.16));
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.94]);
  }
  const n = pts.length;
  let d = `M ${pts[0]![0].toFixed(2)} ${pts[0]![1].toFixed(2)}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n]!;
    const p1 = pts[i]!;
    const p2 = pts[(i + 1) % n]!;
    const p3 = pts[(i + 2) % n]!;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C ${c1[0]!.toFixed(2)} ${c1[1]!.toFixed(2)}, ${c2[0]!.toFixed(2)} ${c2[1]!.toFixed(2)}, ${p2[0].toFixed(2)} ${p2[1].toFixed(2)}`;
  }
  return `${d} Z`;
}

/**
 * La marca: la estrella de cuatro puntas cóncavas.
 *
 * Dibujada en una caja de −50 a 50, así que se escala dividiendo por cien: el
 * hierro del libro, el remache de la cinta y el sello de guardado son la misma
 * figura a tres tamaños.
 */
export const MARK_PATH = 'M 0 -44 Q 6 -6 44 0 Q 6 6 0 44 Q -6 6 -44 0 Q -6 -6 0 -44 Z';

/** La paleta de las piezas, literal del original. */
export const C = {
  ink: '#141018', deep: '#0C0A11', card: '#191320', card2: '#120E19',
  paper: '#F4EBDC', gold: '#D9A94A', warm: '#FFDFA6', flame: '#FFC24A',
  flameCore: '#FFF6DC', wax: '#EDE3D2', wax2: '#C9BCA6', wick: '#3A3129',
  violet: '#6D2EFF', lav: '#B89AFF', smoke: '#8E8A99',
} as const;
