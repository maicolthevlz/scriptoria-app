import { M, clamp01, rnd } from './motion-runtime';

/**
 * «Intro de bienvenida» — la chispa que se vuelve pluma, portada literal.
 *
 * Una estrella entra arriba a la derecha, cruza la pantalla dejando estela y
 * chispas, en pleno vuelo se convierte en pluma, el gato-constelación se
 * enciende y la recibe. Cinco tramos encadenados: 0,9 · 1,8 · 1,3 · 1,4 · 0,6.
 *
 * Lo que se perdería al reinterpretarla:
 *
 * - **El vuelo es una cúbica de Bézier**, y la estela se construye tomando
 *   cuarenta y seis muestras a lo largo de esa curva con el grosor afinándose
 *   por `k^1.7`. Una cola de cometa no es un degradado: es un cuerpo que se
 *   estrecha.
 * - **La pluma se dibuja sola**: el raquis se traza con un `stroke-dashoffset`
 *   y cada una de las veinticuatro barbas aparece cuando el trazo llega a su
 *   altura. No es un fundido, es una escritura.
 * - **El gato se enciende nodo a nodo y arista a arista**, cada uno con su
 *   retardo según su índice, y las estrellas centellean a frecuencias
 *   distintas. Encenderlo entero de golpe sería un logotipo.
 * - **Parpadea dos veces**, a los 4,2 y a los 4,98 segundos, ochenta y sesenta
 *   milisegundos. Es lo único que lo convierte en un animal.
 */

/** El lienzo del original en formato móvil, el mismo de las otras piezas. */
export const INTRO_STAGE = { W: 323, H: 700 } as const;

export const INTRO_DURATION = 6.0;

/**
 * El fotograma quieto del original: 5,3 s.
 *
 * La pluma ya está en la mano del gato, el destello acaba de pasar y la frase
 * está puesta. Sin estrellas ni polvo, que es lo que el original apaga en el
 * fallback: sin movimiento, un campo de estrellas es ruido.
 */
export const INTRO_FALLBACK_T = 5.3;

/**
 * El instante en que la estrella se vuelve pluma.
 *
 * Sale de las escenas del guion —Chispa 0,9 + Viaje 1,8—, no de un número
 * elegido: mover una escena movía este punto y todo lo que cuelga de él.
 */
export const CUE_PLUMA = 2.7;

/** La paleta de la pieza, literal. */
export const I_C = {
  violet: '#6D2EFF', lav: '#B89AFF', pearl: '#E9DFFF', white: '#F5F5F7',
  gold: '#D4AF37', cyan: '#8FD8FF', rose: '#FFB9E6',
} as const;

/* ═════════════ el vuelo ═════════════ */

/**
 * La trayectoria, en fracciones del lienzo.
 *
 * Entra por arriba a la derecha, baja cruzando, se va a la izquierda y sube:
 * la ese que hace que el recorrido se lea como un vuelo y no como un traslado.
 */
const PATH: readonly (readonly [number, number])[] = [
  [0.94, 0.13], [0.72, 0.48], [0.26, 0.50], [0.44, 0.25],
];

function bez(p: number, i: 0 | 1): number {
  const u = 1 - p;
  return u * u * u * PATH[0]![i] + 3 * u * u * p * PATH[1]![i]
    + 3 * u * p * p * PATH[2]![i] + p * p * p * PATH[3]![i];
}

/** La tangente: de ella sale hacia dónde mira el cometa. */
function bezT(p: number, i: 0 | 1): number {
  const u = 1 - p;
  return 3 * u * u * (PATH[1]![i] - PATH[0]![i]) + 6 * u * p * (PATH[2]![i] - PATH[1]![i])
    + 3 * p * p * (PATH[3]![i] - PATH[2]![i]);
}

export function pathAt(p: number): { x: number; y: number } {
  return { x: bez(p, 0) * INTRO_STAGE.W, y: bez(p, 1) * INTRO_STAGE.H };
}

export function pathAngle(p: number): number {
  return Math.atan2(bezT(p, 1) * INTRO_STAGE.H, bezT(p, 0) * INTRO_STAGE.W) * 180 / Math.PI;
}

/**
 * La estrella de cuatro puntas, con la cintura como parámetro.
 *
 * `waist` es lo cóncavo que se hunden los lados: 0,09 en el resplandor grande
 * y 0,18 en las chispas. Es la misma figura de la marca, más o menos afilada.
 */
export function starPath(R: number, waist = 0.13): string {
  const k = R * waist;
  return `M 0 ${-R} Q ${k} ${-k} ${R} 0 Q ${k} ${k} 0 ${R} Q ${-k} ${k} ${-R} 0 Q ${-k} ${-k} 0 ${-R} Z`;
}

/* ═════════════ el instante ═════════════ */

export interface IntroFrame {
  /** El avance por la trayectoria, de 0 a 1. */
  readonly p: number;
  /** El fondo cósmico entrando y apagándose. */
  readonly cosmicFade: number;
  /** La estela, que se retira antes que el resto. */
  readonly trailFade: number;
  /** La frase de cierre. */
  readonly line: number;
  /** El cometa, o nada cuando ya se ha vuelto pluma. */
  readonly comet: {
    readonly x: number; readonly y: number;
    readonly scale: number; readonly rot: number;
    readonly angle: number; readonly opacity: number;
  } | null;
  /** La pluma, o nada antes de existir. */
  readonly quill: {
    readonly x: number; readonly y: number;
    readonly rot: number; readonly scale: number;
    readonly opacity: number;
    /** Cuánto lleva dibujado el raquis, de 0 a 1. */
    readonly drawn: number;
  } | null;
}

/** Dónde tiene la mano el gato: adonde va la pluma. */
export const HAND = {
  x: INTRO_STAGE.W * 0.30 + 62 * ((INTRO_STAGE.H * 0.34) / 200),
  y: INTRO_STAGE.H * 0.46 + 116 * ((INTRO_STAGE.H * 0.34) / 200),
} as const;

/**
 * La pieza en el segundo `T`.
 *
 * `trazo` es la variante del guion: la estrella no se disuelve en la pluma,
 * se convierte en ella de un trazo —la estrella se apaga en 0,34 s y el raquis
 * empieza a escribirse antes de que termine de irse—. La otra variante,
 * `disolución`, hace un fundido más largo y sigue portada por si se prefiere.
 */
export function introAt(T: number, trazo = true): IntroFrame {
  const p = M.io({ from: 0, to: 1, start: 0.82, end: 3.5 })(T);
  const hover = Math.sin(T * 2.1) * 5;
  const flight = pathAt(p);

  const starOut = trazo
    ? M.out({ from: 1, to: 0, start: CUE_PLUMA - 0.14, end: CUE_PLUMA + 0.2 })(T)
    : M.out({ from: 1, to: 0, start: CUE_PLUMA - 0.2, end: CUE_PLUMA + 0.5 })(T);
  const quillIn = trazo
    ? M.out({ from: 0, to: 1, start: CUE_PLUMA + 0.08, end: CUE_PLUMA + 0.26 })(T)
    : M.out({ from: 0, to: 1, start: CUE_PLUMA - 0.05, end: CUE_PLUMA + 0.65 })(T);
  const drawn = trazo
    ? M.io({ from: 0, to: 1, start: CUE_PLUMA + 0.12, end: CUE_PLUMA + 1.05 })(T)
    : M.out({ from: 0.5, to: 1, start: CUE_PLUMA, end: CUE_PLUMA + 0.75 })(T);

  // La entrega: la pluma deja de volar y se va a la mano del gato.
  const give = M.io({ from: 0, to: 1, start: 4.25, end: 5.1 })(T);
  const cometIn = M.pop({ from: 0, to: 1, start: 0.14, end: 0.72 })(T);
  const cometOpacity = starOut * cometIn;
  const quillOpacity = quillIn * (1 - M.out({ from: 0, to: 1, start: 5.62, end: 6.0 })(T));

  return {
    p,
    cosmicFade: M.out({ from: 0, to: 1, start: 0.2, end: 1.4 })(T)
      * (1 - M.out({ from: 0, to: 1, start: 5.3, end: 5.95 })(T)),
    trailFade: 1 - M.out({ from: 0, to: 1, start: 3.35, end: 4.3 })(T),
    line: Math.max(0,
      M.out({ from: 0, to: 1, start: 4.95, end: 5.45 })(T)
      - M.out({ from: 0, to: 1, start: 5.72, end: 6.0 })(T)),

    comet: cometOpacity <= 0.002 ? null : {
      x: flight.x,
      // El cometa flota sobre la trayectoria: la curva marca el rumbo, no la
      // altura exacta.
      y: flight.y + hover,
      scale: cometIn * (1 + Math.sin(T * 5) * 0.045),
      rot: T * 40,
      angle: pathAngle(p),
      opacity: cometOpacity,
    },

    quill: quillOpacity <= 0.002 ? null : {
      x: flight.x + (HAND.x - flight.x) * give,
      // La cuenta del original deja vivo el flotar en vertical: al entregarse
      // la pluma queda en `HAND.y - hover`, respirando en la mano en vez de
      // clavarse en ella. El giro sí se endereza del todo.
      y: flight.y + hover * (1 - give) + (HAND.y - (flight.y + hover)) * give,
      rot: -24 + (trazo ? 0 : 10 * (1 - quillIn)) + give * 16 + Math.sin(T * 1.6) * (1 - give) * 4,
      scale: 1.06 - give * 0.2,
      opacity: quillOpacity,
      drawn,
    },
  };
}

/* ═════════════ el fondo ═════════════ */

export interface Star {
  readonly cx: number; readonly cy: number;
  readonly r: number; readonly opacity: number;
}

/**
 * El campo de estrellas: tres capas con paralaje.
 *
 * Las de atrás son pequeñas, tenues y se mueven poco; las de delante son
 * grandes, brillantes y se desplazan cuatro veces más. Esa diferencia es toda
 * la profundidad que tiene la pieza. Y cada una centellea a su frecuencia
 * —entre 0,7 y 2,3 Hz—, así que el campo nunca se sincroniza consigo mismo.
 */
export function starField(T: number): Star[] {
  const layers = [
    { n: 34, r: 0.55, sp: 3, o: 0.30 },
    { n: 20, r: 0.95, sp: 7, o: 0.5 },
    { n: 9, r: 1.5, sp: 12, o: 0.75 },
  ];
  const out: Star[] = [];

  layers.forEach((L, li) => {
    for (let i = 0; i < L.n; i++) {
      const id = li * 100 + i;
      const x = rnd(id, 1) * INTRO_STAGE.W, y = rnd(id, 2) * INTRO_STAGE.H;
      const tw = 0.55 + 0.45 * Math.sin(T * (0.7 + rnd(id, 3) * 1.6) + rnd(id, 4) * 6.28);
      out.push({
        cx: x + Math.sin(T * 0.16 + id) * L.sp,
        // Suben en bucle: el módulo las devuelve abajo sin cortes.
        cy: y - (T * L.sp * 0.5) % INTRO_STAGE.H,
        r: L.r,
        opacity: L.o * tw,
      });
    }
  });

  return out;
}

export interface NebulaCloud {
  readonly cx: number; readonly cy: number;
  readonly rx: number; readonly ry: number;
  readonly fill: string; readonly opacity: number;
}

/** Tres nubes que derivan en sentidos contrarios, muy despacio. */
export function nebula(T: number): NebulaCloud[] {
  const { W, H } = INTRO_STAGE;
  const drift = Math.sin(T * 0.22) * 26;
  return [
    { cx: W * 0.66 + drift, cy: H * 0.24, rx: W * 0.52, ry: H * 0.3, fill: 'url(#in-neb-v)', opacity: 1 },
    { cx: W * 0.28 - drift, cy: H * 0.56, rx: W * 0.46, ry: H * 0.26, fill: 'url(#in-neb-c)', opacity: 1 },
    { cx: W * 0.5, cy: H * 0.44, rx: W * 0.3, ry: H * 0.34, fill: 'url(#in-neb-r)', opacity: 0.5 },
  ];
}

export function nebulaOpacity(fade: number): number {
  return fade * 0.85;
}

export interface Mote {
  readonly cx: number; readonly cy: number;
  readonly r: number; readonly opacity: number;
}

/** El polvo estelar de primer plano: veintidós motas con vida propia. */
export function motes(T: number): Mote[] {
  const { W, H } = INTRO_STAGE;
  const out: Mote[] = [];

  for (let i = 0; i < 22; i++) {
    const bx = rnd(i, 1) * W, by = rnd(i, 2) * H;
    const life = 2.4 + rnd(i, 3) * 2.4;
    const ph = (((T - rnd(i, 4) * 6) % 6) + 6) % 6;
    const k = ph / life;
    if (k > 1) continue;
    out.push({
      cx: bx + Math.sin((T + i) * 0.5) * 12,
      cy: by - ph * (10 + rnd(i, 7) * 26),
      r: 0.6 + rnd(i, 6) * 1.6,
      opacity: Math.sin(Math.PI * k) * (0.2 + rnd(i, 5) * 0.45),
    });
  }

  return out;
}

/* ═════════════ la estela ═════════════ */

export interface TrailSegment {
  readonly x1: number; readonly y1: number;
  readonly x2: number; readonly y2: number;
  /** 1 en la cabeza, 0 en la punta de la cola. */
  readonly taper: number;
}

/**
 * La cola del cometa, muestreada sobre la propia trayectoria.
 *
 * Cuarenta y seis tramos que cubren el último tercio del recorrido, cada uno
 * más fino y más apagado que el anterior. El afinado va con `k^1.7` y no
 * lineal: por eso el grueso se concentra junto a la cabeza en vez de repartirse.
 *
 * Se pinta tres veces —violeta ancho y difuminado, lavanda medio, blanco
 * fino—, que es lo que da el núcleo caliente dentro del resplandor.
 */
export function trail(p: number, fade: number): TrailSegment[] {
  if (fade <= 0.002 || p <= 0.001) return [];
  const L = 0.34, N = 46;
  const out: TrailSegment[] = [];

  for (let i = 0; i < N; i++) {
    const a = Math.max(0, p - L * (i + 1) / N), b = Math.max(0, p - L * i / N);
    // Ya no queda cola que dibujar por este lado: los tramos degenerados
    // dejarían puntos sueltos en el origen de la curva.
    if (b - a < 0.0004) continue;
    const A = pathAt(a), B = pathAt(b);
    out.push({ x1: A.x, y1: A.y, x2: B.x, y2: B.y, taper: Math.pow(1 - i / N, 1.7) });
  }

  return out;
}

export interface Sparkle {
  readonly d: string;
  readonly transform: string;
  readonly fill: string;
  readonly opacity: number;
}

/**
 * Las chispas que se desprenden de la estela.
 *
 * Nacen en once puntos fijos del recorrido —no al azar—, salen
 * perpendiculares a la curva alternando lado, giran mientras se alejan y caen
 * un poco. Una de cada tres es cian: si fueran todas del mismo color parecería
 * una sola cosa rota en trozos.
 */
export function sparkles(p: number): Sparkle[] {
  const marks = [0.1, 0.18, 0.26, 0.34, 0.42, 0.5, 0.58, 0.66, 0.74, 0.82, 0.9];
  const out: Sparkle[] = [];

  marks.forEach((m, i) => {
    const born = p - m;
    if (born <= 0) return;
    const life = 1.1 + rnd(i, 12) * 0.9;
    const k = born / life;
    if (k > 1) return;

    const pt = pathAt(m);
    const ang = (pathAngle(m) + 90 + (i % 2 ? 20 : -20)) * Math.PI / 180;
    const dist = born * (36 + rnd(i, 13) * 60);
    const R = 2 + rnd(i, 10) * 3.6;

    out.push({
      d: starPath(R * (1 - k * 0.5), 0.18),
      transform: `translate(${pt.x + Math.cos(ang) * dist} ${pt.y + Math.sin(ang) * dist + born * 12})`
        + ` rotate(${i * 31 + born * 90})`,
      fill: i % 3 === 0 ? I_C.cyan : I_C.pearl,
      opacity: Math.sin(Math.PI * Math.min(1, k)) * 0.9,
    });
  });

  return out;
}

/* ═════════════ la pluma ═════════════ */

/** El raquis: la cúbica sobre la que se cuelgan las barbas. */
const RACHIS: readonly (readonly [number, number])[] = [[0, 0], [6, -16], [16, -40], [30, -68]];

function cub(t: number, i: 0 | 1): number {
  const u = 1 - t;
  return u * u * u * RACHIS[0]![i] + 3 * u * u * t * RACHIS[1]![i]
    + 3 * u * t * t * RACHIS[2]![i] + t * t * t * RACHIS[3]![i];
}

function cubTan(t: number, i: 0 | 1): number {
  const u = 1 - t;
  return 3 * u * u * (RACHIS[1]![i] - RACHIS[0]![i]) + 6 * u * t * (RACHIS[2]![i] - RACHIS[1]![i])
    + 3 * t * t * (RACHIS[3]![i] - RACHIS[2]![i]);
}

export interface Barb {
  readonly d: string;
  readonly stroke: string;
  readonly opacity: number;
}

export interface QuillGeometry {
  readonly shaft: string;
  readonly vane: string;
  readonly vaneOpacity: number;
  readonly barbs: readonly Barb[];
  /** Lo que le queda por dibujarse al raquis. */
  readonly dashOffset: number;
  readonly nibOpacity: number;
}

/**
 * La pluma, dibujándose.
 *
 * Las barbas no aparecen todas a la vez: cada una espera a que el trazo llegue
 * a su altura (`drawn - 0.15 - t·0.5`), y salen a los dos lados con longitudes
 * distintas —el lado corto es 0,42 del largo— porque una pluma no es simétrica.
 * El perfil de longitud es un seno elevado a 0,72: ancha en el medio, afilada
 * en los extremos.
 */
export function quillGeometry(drawn: number): QuillGeometry {
  const shaft = `M ${RACHIS[0]![0]} ${RACHIS[0]![1]}`
    + ` C ${RACHIS[1]![0]} ${RACHIS[1]![1]}, ${RACHIS[2]![0]} ${RACHIS[2]![1]}, ${RACHIS[3]![0]} ${RACHIS[3]![1]}`;

  const NB = 24;
  const barbs: Barb[] = [];

  for (let i = 0; i < NB; i++) {
    const t0 = 0.3 + (i / (NB - 1)) * 0.68;
    const x = cub(t0, 0), y = cub(t0, 1);
    const tx = cubTan(t0, 0), ty = cubTan(t0, 1);
    const m = Math.hypot(tx, ty) || 1;
    const nx = -ty / m, ny = tx / m;
    const prof = Math.sin(Math.PI * Math.pow((t0 - 0.3) / 0.68, 0.72)) * 15;
    const appear = clamp01((drawn - 0.15 - t0 * 0.5) * 4);
    if (appear <= 0.01) continue;

    for (const side of [1, -0.42]) {
      const len = prof * (side > 0 ? 1 : 0.72) * appear;
      const ex = x + nx * len * side + tx / m * len * 0.5;
      const ey = y + ny * len * side + ty / m * len * 0.5;
      barbs.push({
        d: `M ${x} ${y} Q ${x + nx * len * side * 0.6} ${y + ny * len * side * 0.6} ${ex} ${ey}`,
        stroke: side > 0 ? I_C.pearl : I_C.lav,
        opacity: (side > 0 ? 0.72 : 0.5) * appear,
      });
    }
  }

  return {
    shaft,
    vane: `M ${RACHIS[3]![0]} ${RACHIS[3]![1]} C 12 -56, 4 -34, 13 -19 C 30 -31, 38 -50, 30 -68 Z`,
    vaneOpacity: 0.5 * drawn,
    barbs,
    dashOffset: 1 - drawn,
    nibOpacity: drawn,
  };
}

/* ═════════════ el gato ═════════════ */

/** El gato-constelación: trece nodos, la cola aparte y dos ojos. */
const CAT = {
  pts: [
    [40, 16], [27, 50], [50, 70], [43, 100], [56, 150], [33, 159],
    [120, 161], [142, 137], [129, 92], [107, 49], [93, 29], [77, 6], [57, 33],
  ],
  tail: [[142, 137], [166, 118], [173, 80], [151, 55]],
  eyes: [[44, 45], [67, 42]],
} as const;

/**
 * Las aristas: el contorno cerrado más tres cuerdas internas.
 *
 * Sin `[1,9]`, `[2,8]` y `[3,8]` el gato es un polígono; con ellas tiene
 * pecho y lomo.
 */
const CAT_EDGES: readonly (readonly [number, number])[] = (() => {
  const e: [number, number][] = [];
  for (let i = 0; i < CAT.pts.length; i++) e.push([i, (i + 1) % CAT.pts.length]);
  e.push([1, 9], [2, 8], [3, 8]);
  return e;
})();

const CAT_SCALE = (INTRO_STAGE.H * 0.34) / 200;
const CAT_OX = INTRO_STAGE.W * 0.30;
const CAT_OY = INTRO_STAGE.H * 0.46;

function catPoint(i: number): [number, number] {
  return [CAT_OX + CAT.pts[i]![0] * CAT_SCALE, CAT_OY + CAT.pts[i]![1] * CAT_SCALE];
}

/** Catmull-Rom cerrada, la misma curva del charco de lacre. */
function smoothClosed(pts: readonly (readonly [number, number])[]): string {
  const n = pts.length;
  let d = `M ${pts[0]![0]} ${pts[0]![1]}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n]!, p1 = pts[i]!, p2 = pts[(i + 1) % n]!, p3 = pts[(i + 2) % n]!;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C ${c1[0]} ${c1[1]}, ${c2[0]} ${c2[1]}, ${p2[0]} ${p2[1]}`;
  }
  return `${d} Z`;
}

export interface CatEdge {
  readonly x1: number; readonly y1: number;
  readonly x2: number; readonly y2: number;
}

export interface CatNode {
  readonly cx: number; readonly cy: number;
  readonly r: number;
  /** Cuánto lleva encendido este nodo. */
  readonly k: number;
  /** El centelleo, que cambia el tamaño del destello. */
  readonly twinkle: number;
  readonly star: string;
  readonly halo: number;
}

export interface CatEye {
  readonly cx: number; readonly cy: number;
  readonly opacity: number;
  readonly halo: number;
  /** El resplandor dorado alrededor del ojo. */
  readonly haloR: number;
  /** 1 abierto, 0,12 cerrado. Es una escala vertical, no una opacidad. */
  readonly blink: number;
}

export interface Mascot {
  readonly transform: string;
  readonly opacity: number;
  readonly lit: number;
  readonly pulse: number;
  readonly silhouette: string;
  readonly whiskers: readonly string[];
  readonly edges: readonly CatEdge[];
  readonly tail: string;
  readonly tailDashOffset: number;
  readonly nodes: readonly CatNode[];
  readonly eyes: readonly CatEye[];
}

/**
 * El gato en el segundo `T`.
 *
 * Devuelve nulo antes de encenderse y después de irse: entre medias respira
 * —un seno de amplitud 0,012—, mueve la cola, y a los 5,05 s da un latido
 * corto que engorda las líneas y los nodos a la vez. Ese latido es el «te he
 * visto».
 */
export function mascotAt(T: number, T0 = 3.7, minima = false): Mascot | null {
  const lit = M.out({ from: 0, to: 1, start: T0, end: T0 + 1.2 })(T);
  const pulse = Math.max(0,
    M.out({ from: 0, to: 1, start: 5.05, end: 5.22 })(T)
    - M.out({ from: 0, to: 1, start: 5.22, end: 5.8 })(T));
  const out = 1 - M.out({ from: 0, to: 1, start: 5.6, end: 6.0 })(T);
  if (lit <= 0.002 || out <= 0.002) return null;

  // La variante mínima se queda con la cabeza y la cola: el gato insinuado.
  const edgeList = minima
    ? CAT_EDGES.filter(([a, b]) => a >= 9 || b >= 9 || (a < 3 && b < 3))
    : CAT_EDGES;
  const nodeList = minima
    ? CAT.pts.map((_, i) => i).filter(i => i >= 9 || i < 3)
    : CAT.pts.map((_, i) => i);

  const breathe = 1 + Math.sin(T * 1.5) * 0.012;
  const s = CAT_SCALE;

  const tailPts = CAT.tail.map(([x, y]) =>
    [CAT_OX + x * s, CAT_OY + (y + Math.sin(T * 1.2) * 6) * s] as [number, number]);

  const whiskers: string[] = [];
  for (const dir of [-1, 1]) {
    const bx = CAT_OX + 55 * s, by = CAT_OY + 56 * s;
    for (const k of [0, 1, 2]) {
      whiskers.push(`M ${bx} ${by + k * 4} Q ${bx + dir * 22} ${by + k * 5 - 6} ${bx + dir * 44} ${by + k * 8 - 10}`);
    }
  }

  return {
    transform: `translate(${CAT_OX} ${CAT_OY + 8}) scale(${breathe}) translate(${-CAT_OX} ${-(CAT_OY + 8)})`,
    opacity: out,
    lit,
    pulse,

    silhouette: smoothClosed(CAT.pts.map(([x, y]) => [CAT_OX + x * s, CAT_OY + y * s])),
    whiskers,

    // Cada arista se dibuja de su nodo de origen hacia el siguiente, y cada
    // una espera su turno: el trazo recorre el gato en vez de aparecer entero.
    edges: edgeList.map(([a, b], i) => {
      const k = clamp01((lit - i / edgeList.length * 0.7) * 3.2);
      const A = catPoint(a), B = catPoint(b);
      return { x1: A[0], y1: A[1], x2: A[0] + (B[0] - A[0]) * k, y2: A[1] + (B[1] - A[1]) * k };
    }),

    tail: `M ${tailPts[0]![0]} ${tailPts[0]![1]} C ${tailPts[1]![0]} ${tailPts[1]![1]},`
      + ` ${tailPts[2]![0]} ${tailPts[2]![1]}, ${tailPts[3]![0]} ${tailPts[3]![1]}`,
    tailDashOffset: 1 - clamp01((lit - 0.45) * 2.2),

    nodes: nodeList.map(i => {
      const A = catPoint(i);
      const k = clamp01((lit - i / CAT.pts.length * 0.68) * 3);
      const tw = 0.75 + 0.25 * Math.sin(T * (1.8 + rnd(i, 14) * 1.4) + i);
      const R = (1.5 + rnd(i, 11) * 1.5) * (1 + pulse * 0.8) * tw;
      return {
        cx: A[0], cy: A[1], r: R, k, twinkle: tw,
        star: starPath(R * 2.6, 0.1),
        halo: 0.3 + pulse * 0.32,
      };
    }),

    eyes: CAT.eyes.map(([x, y]) => ({
      cx: CAT_OX + x * s,
      cy: CAT_OY + y * s,
      opacity: M.out({ from: 0, to: 1, start: T0 + 0.6, end: T0 + 1.0 })(T),
      halo: 0.45 + pulse * 0.4,
      haloR: 30 * s,
      // Dos parpadeos, de ochenta y sesenta milisegundos. Es lo único que lo
      // convierte en un animal en vez de un dibujo de estrellas.
      blink: (T > 4.98 && T < 5.06) || (T > 4.2 && T < 4.26) ? 0.12 : 1,
    })),
  };
}

/* ═════════════ el destello ═════════════ */

export interface Flash {
  readonly cx: number; readonly cy: number;
  readonly r: number;
  readonly opacity: number;
  readonly rays: readonly { readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number }[];
}

/**
 * El destello de la entrega.
 *
 * Sube en 0,12 s y tarda 0,6 en irse: un golpe de luz. El radio crece
 * **mientras** la opacidad baja —`r = 30 + (1-o)·300`—, así que el anillo se
 * expande al desvanecerse en vez de hincharse y quedarse.
 */
export function flashAt(T: number): Flash | null {
  const o = Math.max(0,
    M.out({ from: 0, to: 1, start: 5.06, end: 5.18 })(T)
    - M.out({ from: 0, to: 1, start: 5.18, end: 5.78 })(T));
  if (o <= 0.003) return null;

  const g = 1 - o;
  const r = 30 + g * 300;
  const L = 40 + g * 150;

  return {
    cx: HAND.x, cy: HAND.y, r, opacity: o,
    rays: Array.from({ length: 8 }, (_, i) => {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      return {
        x1: HAND.x + Math.cos(a) * 14, y1: HAND.y + Math.sin(a) * 14,
        x2: HAND.x + Math.cos(a) * L, y2: HAND.y + Math.sin(a) * L,
      };
    }),
  };
}
