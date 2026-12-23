import { M, rnd } from './motion-runtime';

/**
 * «La página se dobla en la esquina» — el fin de sesión, portado literal.
 *
 * La hoja entra, el cursor deja de parpadear, la esquina se dobla sobre sí
 * misma y la cinta marca el sitio. Es un gesto de sobremesa: nadie cierra un
 * cuaderno de golpe.
 *
 * Lo que se perdería al reinterpretarla:
 *
 * - **El doblez es una solapa con dorso, no un triángulo.** Debajo aparece el
 *   hueco —con los renglones de la hoja siguiente insinuados— y encima la
 *   solapa, con su reverso más oscuro, sus arrugas naciendo del pliegue y un
 *   brillo especular sobre la línea del doblez.
 * - **El papel no es plano**: lleva fibra, viñeta en las esquinas y cinco
 *   manchas de foxing colocadas a mano.
 * - **El cursor no se desvanece: parpadea.** `sin(T·7) > -0.2` es una onda
 *   cuadrada, no un fundido, y por eso parece un cursor y no una luciérnaga.
 * - **La hoja se inclina mientras se dobla.** Un grado y medio escaso, pero es
 *   lo que convierte «se dobla una esquina» en «alguien dobla una esquina».
 */

/** El lienzo del original en formato móvil, el mismo que el del libro. */
export const FOLD_STAGE = { W: 323, H: 700 } as const;

export interface PageBox {
  readonly x: number; readonly y: number;
  readonly w: number; readonly h: number;
  /** El redondeo de las esquinas de la hoja. */
  readonly r: number;
}

/** La hoja dentro del lienzo, con los márgenes del original. */
const PAD = 22;
export const PAGE: PageBox = {
  x: PAD,
  y: 74,
  w: FOLD_STAGE.W - PAD * 2,
  h: FOLD_STAGE.H - 74 - 96,
  r: 10,
};

export const FOLD_DURATION = 3.5;

/**
 * El fotograma quieto del original: 2,5 s.
 *
 * La esquina ya está doblada y la cinta puesta, pero la hoja todavía no se ha
 * retirado. Es el momento que cuenta la pieza entera.
 */
export const FOLD_FALLBACK_T = 2.5;

/**
 * El tamaño del doblez, del panel de ajustes: 130 sobre 100.
 *
 * No es un número decorativo — multiplica el avance del tramo, así que la
 * esquina llega más lejos de lo que llegaría sola. Con 100 el doblez es
 * correcto y anodino; con 130 es el de alguien que doblaría bien la página.
 */
export const FOLD_SIZE = 1.3;

export interface FoldFrame {
  /** La hoja llegando. */
  readonly pageIn: number;
  /** El cursor: se apaga en cuanto se deja de escribir. */
  readonly caret: number;
  /** El doblez, ya con su tamaño aplicado. */
  readonly fold: number;
  /** La cinta, que entra pasándose de largo y vuelve. */
  readonly ribbon: number;
  /** La etiqueta de guardado. */
  readonly label: number;
  /** La hoja retirándose al final. */
  readonly recede: number;
  /** La inclinación mientras se dobla. */
  readonly tilt: number;
  /** El transform del lienzo entero: girar y encoger desde el centro. */
  readonly transform: string;
}

/**
 * La pieza en el segundo `T`.
 *
 * Los tramos se solapan: el cursor se apaga (0,5) antes de que empiece el
 * doblez (0,62), la inclinación sigue corrigiéndose (hasta 1,9) cuando el
 * doblez ya ha terminado (1,75), y la cinta salta (1,72) justo antes. Nada
 * espera a nada.
 */
export function foldAt(T: number, size = FOLD_SIZE, cinta = true): FoldFrame {
  const pageIn = M.out({ from: 0, to: 1, start: 0.05, end: 0.5 })(T);
  const recede = M.io({ from: 0, to: 1, start: 2.75, end: 3.5 })(T);
  const tilt = M.io({ from: 0, to: 1, start: 0.62, end: 1.9 })(T);
  const scale = pageIn * (1 - recede * 0.06);
  const { W, H } = FOLD_STAGE;

  return {
    pageIn,
    caret: 1 - M.out({ from: 0, to: 1, start: 0.5, end: 0.85 })(T),
    fold: M.io({ from: 0, to: 1, start: 0.62, end: 1.75 })(T) * size,
    // `pop` se pasa de largo y vuelve: la cinta cae, no aparece.
    ribbon: cinta
      ? M.pop({ from: 0, to: 1, start: 1.72, end: 2.15 })(T)
        * (1 - M.out({ from: 0, to: 1, start: 3.1, end: 3.5 })(T))
      : 0,
    label: Math.max(0,
      M.out({ from: 0, to: 1, start: 1.85, end: 2.3 })(T)
      - M.out({ from: 0, to: 1, start: 3.15, end: 3.5 })(T)),
    recede,
    tilt,
    transform: `translate(${W / 2} ${H / 2}) rotate(${-tilt * 0.7}) scale(${scale}) translate(${-W / 2} ${-H / 2})`,
  };
}

/* ═════════════ el manuscrito ═════════════ */

/**
 * La prosa de la página.
 *
 * Es el texto del original y se queda: las líneas van justificadas con
 * `textLength`, que estira cualquier renglón hasta el ancho de la caja. Con
 * este texto encaja porque está medido para encajar; con otro se estiraría o
 * se apelmazaría. Cambiarlo por lo que el escritor acaba de escribir no es
 * sustituir un array — es rehacer la justificación.
 */
export const PROSA: readonly string[] = [
  'l jardín se abría siempre a la misma hora, cuando',
  'la luz dejaba de ser blanca y empezaba a ser algo',
  'parecido al ámbar. Camila lo sabía porque llevaba',
  'catorce años anotando la hora exacta en el reverso',
  'de los sobres, y porque el reloj de la cocina había',
  'aprendido a atrasarse justo lo necesario.',
  'Aquella tarde, sin embargo, la puerta del fondo',
  'estaba abierta antes de tiempo. No de par en par:',
  'apenas una rendija, como si alguien hubiera',
  'dudado en el último momento y se hubiera ido.',
  'Camila dejó la regadera en el escalón y se quedó',
  'quieta, escuchando. El jardín tenía un sonido',
  'propio a esa hora, un rumor de hojas que ella',
  'habría reconocido en cualquier parte del mundo.',
  'Esa tarde el rumor no estaba.',
];

export interface ManuscriptLine {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  /** Nulo en la última: un final de párrafo justificado sería un error. */
  readonly textLength: number | null;
  readonly opacity: number;
}

export interface Manuscript {
  /** La capital iluminada y su recuadro. */
  readonly dropCap: { readonly x: number; readonly y: number; readonly size: number };
  readonly dropCapFrame: {
    readonly x: number; readonly y: number;
    readonly width: number; readonly height: number;
  };
  readonly lines: readonly ManuscriptLine[];
  readonly fontSize: number;
  /** El cursor, o nada si ya se apagó. */
  readonly caret: {
    readonly x: number; readonly y: number;
    readonly width: number; readonly height: number;
    readonly opacity: number;
  } | null;
}

/** Las medidas del texto salen de la altura de la hoja, no de la pantalla. */
export function manuscriptMetrics(P: PageBox): { fs: number; lh: number } {
  return { fs: Math.max(8, P.h * 0.0235), lh: P.h * 0.0455 };
}

export function manuscript(P: PageBox, T: number, caret: number): Manuscript {
  const { fs, lh } = manuscriptMetrics(P);
  const x = P.x + P.w * 0.135;
  const y = P.y + P.h * 0.165;
  const w = P.w * 0.73;

  const lines = PROSA.map((text, i) => {
    const last = i === PROSA.length - 1;
    // Las dos primeras entran sangradas: la capital ocupa ese hueco.
    const indent = i < 2 ? lh * 1.75 : 0;
    return {
      text,
      x: x + indent,
      y: y + lh * 0.9 + i * lh,
      textLength: last ? null : w - indent,
      // Tres tonos de tinta rotando: una página escrita de una sentada no
      // tiene todos los renglones igual de cargados.
      opacity: 0.78 - (i % 3) * 0.04,
    };
  });

  return {
    dropCap: { x, y: y + lh * 0.92, size: lh * 1.9 },
    dropCapFrame: { x: x - lh * 0.18, y: y - lh * 0.25, width: lh * 1.55, height: lh * 1.6 },
    lines,
    fontSize: fs,
    caret: caret > 0
      ? {
        x: x + fs * 8.6,
        y: y + lh * 0.9 + (PROSA.length - 1) * lh - fs * 0.78,
        width: Math.max(1, fs * 0.09),
        height: fs,
        // Onda cuadrada, no fundido: un cursor está o no está.
        opacity: caret * (Math.sin(T * 7) > -0.2 ? 0.85 : 0.1),
      }
      : null,
  };
}

/* ═════════════ el doblez ═════════════ */

export interface FoldLine {
  readonly x1: number; readonly y1: number;
  readonly x2: number; readonly y2: number;
}

export interface FoldGeometry {
  /** El lado del triángulo doblado. Por debajo de 0,5 no hay doblez que pintar. */
  readonly s: number;
  /** El hueco que deja la esquina levantada. */
  readonly hole: string;
  /** Los renglones de la hoja siguiente, dentro del hueco. */
  readonly nextLines: readonly FoldLine[];
  /** La sombra de contacto que la solapa arroja sobre la hoja. */
  readonly contact: string;
  /** La solapa, con su comba. */
  readonly flap: string;
  /** El desplazamiento de su sombra propia. */
  readonly flapShadow: string;
  /** La fibra del reverso y las arrugas que nacen del pliegue. */
  readonly grain: readonly FoldLine[];
  readonly creases: readonly string[];
  /** La línea del pliegue y sus dos puntas redondeadas. */
  readonly crease: FoldLine;
  readonly corners: readonly { readonly cx: number; readonly cy: number }[];
}

/**
 * La esquina doblada.
 *
 * Devuelve nulo mientras el doblez no llega a medio punto de lado: pintarlo
 * antes deja un triángulo de un píxel con borde, sombra y brillo, que se ve
 * como suciedad en la esquina.
 */
export function foldGeometry(P: PageBox, fold: number): FoldGeometry | null {
  const { x, y, w, h } = P;
  const x1 = x + w, y1 = y + h;
  const s = fold * Math.min(w, h) * 0.34;
  if (s <= 0.5) return null;

  const curl = s * 0.16;
  const { lh } = manuscriptMetrics(P);
  const hole = `M ${x1 - s} ${y1} L ${x1} ${y1 - s} L ${x1} ${y1} Z`;

  return {
    s,
    hole,
    nextLines: Array.from({ length: 6 }, (_, i) => ({
      x1: x1 - s, y1: y1 - s * 0.1 - i * lh * 0.85,
      x2: x1, y2: y1 - s * 0.1 - i * lh * 0.85,
    })),

    contact: `M ${x1 - s * 1.05} ${y1} L ${x1} ${y1 - s * 1.05} L ${x1} ${y1} Z`,

    // La solapa no es un triángulo: las dos curvas la comban como comba el
    // papel al levantarse.
    flap: `M ${x1 - s} ${y1}`
      + ` C ${x1 - s - curl * 0.5} ${y1 - s * 0.4}, ${x1 - s * 0.7 - curl} ${y1 - s * 0.75}, ${x1 - s} ${y1 - s}`
      + ` C ${x1 - s * 0.72} ${y1 - s - curl * 0.5}, ${x1 - s * 0.35} ${y1 - s - curl * 0.35}, ${x1} ${y1 - s}`
      + ` Z`,
    flapShadow: `translate(${-s * 0.05} ${-s * 0.06})`,

    grain: Array.from({ length: 7 }, (_, i) => ({
      x1: x1 - s * (0.92 - i * 0.11), y1: y1 - s * 0.05,
      x2: x1 - s * 0.05, y2: y1 - s * (0.92 - i * 0.11),
    })),
    creases: [0.28, 0.52, 0.74].map(v =>
      `M ${x1 - s + s * v} ${y1 - s * v * 0.06} Q ${x1 - s * 0.55} ${y1 - s * 0.55} ${x1 - s * v * 0.1} ${y1 - s + s * v}`),

    crease: { x1: x1 - s, y1, x2: x1, y2: y1 - s },
    corners: [{ cx: x1 - s, cy: y1 }, { cx: x1, cy: y1 - s }],
  };
}

/** Las cinco manchas de foxing, colocadas a mano en el original. */
export const FOXING: readonly (readonly [number, number, number])[] = [
  [0.18, 0.31, 5.2], [0.83, 0.14, 3.4], [0.66, 0.72, 6.4], [0.29, 0.88, 4.1], [0.5, 0.55, 2.8],
];

export interface FoxingSpot {
  readonly cx: number; readonly cy: number;
  readonly rx: number; readonly ry: number;
}

export function foxingSpots(P: PageBox): FoxingSpot[] {
  return FOXING.map(([fx, fy, r]) => ({
    cx: P.x + P.w * fx, cy: P.y + P.h * fy, rx: r, ry: r * 0.72,
  }));
}

/* ═════════════ la cinta ═════════════ */

export interface RibbonGeometry {
  readonly band: string;
  readonly tail: string;
  readonly stud: { readonly cx: number; readonly cy: number };
}

/**
 * La cinta que marca el sitio.
 *
 * Sale de la esquina doblada —no de un punto cualquiera de la hoja— y se va
 * por fuera del papel, con la punta cortada en pico y un remache dorado donde
 * nace. Depende del doblez: sin esquina no hay de dónde colgarla.
 */
export function ribbonGeometry(P: PageBox, geo: FoldGeometry): RibbonGeometry {
  const x1 = P.x + P.w, y1 = P.y + P.h;
  const ax = x1 - geo.s * 0.62, ay = y1 - geo.s * 0.62;
  const bx = x1 + 14, by = ay + 9;
  return {
    band: `M ${ax} ${ay} L ${bx} ${by}`,
    tail: `M ${bx} ${by} l -4 5 l 5 1 z`,
    stud: { cx: ax, cy: ay },
  };
}

/* ═════════════ el polvo del papel ═════════════ */

export interface PaperFiber {
  readonly x: number; readonly y: number;
  readonly r: number; readonly opacity: number;
}

/**
 * Las motas que suelta el papel al doblarse.
 *
 * Diez, no más: es un doblez, no una explosión. Salen hacia arriba en un
 * abanico y caen con un término cuadrático, así que describen una parábola
 * corta en vez de irse en línea recta.
 */
export function paperFibers(P: PageBox, T: number, T0 = 0.9): PaperFiber[] {
  const x1 = P.x + P.w, y1 = P.y + P.h;
  const out: PaperFiber[] = [];

  for (let i = 0; i < 10; i++) {
    const born = T - T0 - rnd(i, 1) * 0.2;
    if (born <= 0) continue;
    const life = 0.9 + rnd(i, 2) * 0.7;
    const j = born / life;
    if (j > 1) continue;

    const a = -Math.PI * (0.55 + rnd(i, 3) * 0.5);
    const d = j * (18 + rnd(i, 4) * 40);
    out.push({
      x: x1 - 30 + Math.cos(a) * d,
      y: y1 - 26 + Math.sin(a) * d + j * j * 22,
      r: 0.6 + rnd(i, 5) * 1.1,
      opacity: (1 - j) * 0.6,
    });
  }

  return out;
}
