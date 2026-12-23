import { C, M, MARK_PATH, clamp01, lerp, rnd } from './motion-runtime';

/**
 * «El libro que se enciende» — la pieza de la primera vez, portada literal.
 *
 * El tomo aparece cerrado, se abre, sale luz del pliegue, cinco hojas pasan
 * solas y las letras se despegan del papel para formar SCRIPTORIA. Igual que
 * el sello, no son `@keyframes`: cada valor se calcula en función de `T`.
 *
 * Lo que se perdería al reinterpretarla:
 *
 * - **El bloque de hojas es una pila real**, quince por lado apiladas de abajo
 *   arriba, cada una un poco más ancha y más clara que la de debajo. Una sola
 *   página plana no tiene grosor y el libro parece una cartulina doblada.
 * - **Las hojas que pasan tienen dorso.** A mitad del giro `cos` cambia de
 *   signo y el relleno cambia con él: se ve el revés del papel, más apagado.
 * - **De canto casi desaparecen.** `edgeOn` las apaga cuando están
 *   perpendiculares, que es lo que hace un papel de verdad al ponerse de perfil.
 * - **El libro respira** con un seno lentísimo de amplitud 0,008. Se nota al
 *   quitarlo, no al ponerlo.
 *
 * Las medidas salen todas de la caja `B` —centro, anchura y altura del tomo—
 * para que escale sin deformarse, y `B` sale del viewport de móvil del
 * original, que es el formato para el que está dibujada.
 */

/** El lienzo del original en formato móvil: 9:19.5 sobre 700 de alto. */
const VIEW_H = 700;
export const BOOK_STAGE = { W: Math.round((VIEW_H * 9) / 19.5), H: VIEW_H } as const;

export interface BookBox {
  /** Centro del tomo. */
  readonly cx: number;
  readonly cy: number;
  /** Media anchura de la página abierta y altura del bloque. */
  readonly W: number;
  readonly H: number;
}

/** La caja del tomo dentro del lienzo, con las proporciones del original. */
export const BOOK_BOX: BookBox = {
  cx: BOOK_STAGE.W / 2,
  cy: BOOK_STAGE.H * 0.6,
  W: BOOK_STAGE.W * 0.36,
  H: BOOK_STAGE.H * 0.3,
};

/** Cuánto dura la pieza entera. */
export const BOOK_DURATION = 6.0;

/**
 * El fotograma que se enseña a quien pide menos movimiento.
 *
 * Es el del original —4,7 s—, no el último: en 6,0 el libro ya se ha ido y no
 * quedaría nada que mirar. A los 4,7 el libro está abierto, la luz encendida y
 * la palabra puesta. Es la pieza entera dicha en una imagen.
 */
export const BOOK_FALLBACK_T = 4.7;

export const WORD = 'SCRIPTORIA';

/**
 * Los colores que el original escribe a pelo dentro de la pieza.
 *
 * Los degradados viven en el `<defs>` de la plantilla —un degradado no cabe en
 * un atributo—, así que aquí solo están las tintas planas.
 */
const B_C = {
  /** El canto de las hojas y su rayado. */
  edge: '#8E7B5C',
  /** El renglón manuscrito. */
  rule: '#6B5B45',
  /** La capitular. */
  cap: '#4A3A28',
  /** El papel de las hojas que no son la de arriba. */
  stack: '#B8A484',
  /** El borde de la hoja que gira. */
  turnEdge: '#9E8A6C',
  /** La ranura del lomo. */
  seam: '#0F0A0D',
} as const;

export interface BookEllipse {
  readonly cx: number; readonly cy: number;
  readonly rx: number; readonly ry: number;
  readonly fill: string; readonly opacity: number;
}

export interface BookRect {
  readonly x: number; readonly y: number;
  readonly width: number; readonly height: number;
  readonly rx: number;
  readonly fill: string; readonly stroke: string;
  readonly strokeWidth: number; readonly opacity: number;
}

export interface BookLine {
  readonly x1: number; readonly y1: number;
  readonly x2: number; readonly y2: number;
  readonly stroke: string; readonly strokeWidth: number; readonly opacity: number;
}

export interface BookPath {
  readonly d: string;
  readonly fill: string;
  readonly stroke: string;
  readonly strokeWidth: number;
  readonly strokeOpacity: number;
  readonly opacity: number;
}

/* ═════════════ el instante ═════════════ */

export interface BookFrame {
  /** El tomo entrando y saliendo; su producto es la opacidad del conjunto. */
  readonly bookIn: number;
  readonly bookOut: number;
  readonly presence: number;
  /** De 0 (cerrado) a 1 (abierto del todo). */
  readonly open: number;
  /** La luz del pliegue: entra despacio y se apaga al final. */
  readonly glow: number;
  /** El respiro: un seno lentísimo alrededor de 1. */
  readonly breathe: number;
  /** Cuánto se ve el tomo cerrado y cuánto el abierto — se cruzan. */
  readonly closed: number;
  readonly opened: number;
  /** Las cinco hojas que pasan solas, cada una con su retardo. */
  readonly lift: readonly number[];
  /** La frase de abajo. */
  readonly line: number;
}

/**
 * La pieza en el segundo `T`.
 *
 * Los tramos se solapan a propósito: el libro empieza a abrirse (0,92) antes de
 * terminar de entrar (0,9 justo), la luz sube (1,5) con el libro aún abriéndose
 * y las hojas empiezan a pasar (2,05) mientras la apertura llega a su final
 * (2,15). Las letras se despegan en 2,15 y no se colocan hasta 3,55: ese hueco
 * de metro y medio de segundo es el que las deja flotando.
 */
export function bookAt(T: number): BookFrame {
  const bookIn = M.out({ from: 0, to: 1, start: 0.15, end: 0.9 })(T);
  const open = M.io({ from: 0, to: 1, start: 0.92, end: 2.15 })(T);
  const glow = M.out({ from: 0, to: 1, start: 1.5, end: 3.2 })(T)
    * (1 - M.out({ from: 0, to: 1, start: 5.3, end: 5.95 })(T));
  const bookOut = 1 - M.out({ from: 0, to: 1, start: 5.4, end: 6.0 })(T);

  const lift = Array.from({ length: 5 }, (_, i) => clamp01(
    M.io({ from: 0, to: 1, start: 2.05 + i * 0.26, end: 3.15 + i * 0.26 })(T),
  ));

  const line = Math.max(0,
    M.out({ from: 0, to: 1, start: 4.5, end: 5.05 })(T)
    - M.out({ from: 0, to: 1, start: 5.6, end: 6.0 })(T));

  return {
    bookIn, bookOut, presence: bookIn * bookOut, open, glow,
    breathe: 1 + Math.sin(T * 1.3) * 0.008,
    // El cruce: el cerrado se va en el primer tercio de la apertura y el
    // abierto entra un pelo antes de que el otro termine de irse.
    closed: clamp01(1 - open / 0.34),
    opened: clamp01((open - 0.16) / 0.3),
    lift, line,
  };
}

/* ═════════════ el tomo cerrado ═════════════ */

export interface ClosedBookGeometry {
  readonly shadow: BookEllipse;
  /** El canto de hojas de la derecha y sus dieciséis rayas. */
  readonly edge: BookRect;
  readonly edgeLines: readonly BookLine[];
  readonly cover: BookRect;
  readonly spine: BookRect;
  readonly seam: BookRect;
  /** Los cuatro nervios dorados del lomo. */
  readonly bands: readonly BookRect[];
  /** El filete que enmarca la tapa. */
  readonly frame: BookRect;
  /** El hierro dorado del centro: late despacio. */
  readonly emblem: { readonly transform: string; readonly d: string; readonly opacity: number };
  /** El reflejo de la piel. */
  readonly sheen: string;
}

export function closedBookGeometry(B: BookBox, T: number): ClosedBookGeometry {
  const { cx, cy, W, H } = B;
  const bw = W * 1.05, bh = H * 1.0, sp = bw * 0.11;
  const x0 = cx - bw / 2, y0 = cy - bh * 0.42;

  const rect = (
    x: number, y: number, width: number, height: number,
    fill: string, opacity: number, rx = 0,
  ): BookRect => ({ x, y, width, height, rx, fill, stroke: 'none', strokeWidth: 0, opacity });

  return {
    shadow: {
      cx, cy: y0 + bh + H * 0.05, rx: bw * 0.62, ry: H * 0.07,
      fill: 'url(#bk-shadow)', opacity: 0.6,
    },

    edge: rect(x0 + bw - sp * 0.55, y0 + bh * 0.012, sp * 0.6, bh * 0.976, 'url(#bk-edge)', 1, 1.5),
    // Las rayas del canto: dieciséis, que es lo que hace que se lea como un
    // bloque de papel y no como una barra beige.
    edgeLines: Array.from({ length: 16 }, (_, i) => ({
      x1: x0 + bw - sp * 0.55 + (i / 16) * sp * 0.6, y1: y0 + bh * 0.02,
      x2: x0 + bw - sp * 0.55 + (i / 16) * sp * 0.6, y2: y0 + bh * 0.98,
      stroke: B_C.edge, strokeWidth: 0.4, opacity: 0.35,
    })),

    cover: rect(x0, y0, bw, bh, 'url(#bk-leatherTop)', 1, bw * 0.02),
    spine: rect(x0, y0, sp, bh, 'url(#bk-leather)', 1),
    seam: rect(x0 + sp, y0, 1.6, bh, B_C.seam, 0.5),
    bands: [0.16, 0.4, 0.62, 0.84].map(v =>
      rect(x0 + sp * 0.1, y0 + bh * v, sp * 0.8, 1.4, C.gold, 0.4)),

    frame: {
      x: x0 + sp + bw * 0.07, y: y0 + bh * 0.06,
      width: bw - sp - bw * 0.16, height: bh * 0.88, rx: 0,
      fill: 'none', stroke: C.gold, strokeWidth: 0.9, opacity: 0.32,
    },

    emblem: {
      transform: `translate(${cx + sp * 0.4} ${y0 + bh * 0.5}) scale(${bh * 0.0032})`,
      d: MARK_PATH,
      // El hierro late: 0,55 ± 0,12. No es un brillo, es que el oro tiene luz.
      opacity: 0.55 + Math.sin(T * 2) * 0.12,
    },

    sheen: `M ${x0 + sp} ${y0} L ${x0 + bw * 0.55} ${y0} L ${x0 + sp} ${y0 + bh * 0.7} Z`,
  };
}

/* ═════════════ el tomo abierto ═════════════ */

export interface OpenBookGeometry {
  readonly shadow: BookEllipse;
  /** Tapas y lomo, por debajo del bloque. */
  readonly covers: readonly BookPath[];
  /** El bloque de hojas: quince por lado, de abajo arriba. */
  readonly block: readonly BookPath[];
  /** Los renglones y las dos letras de la página. */
  readonly rows: readonly BookPath[];
  readonly dropCap: { readonly x: number; readonly y: number; readonly size: number };
  readonly folio: { readonly x: number; readonly y: number; readonly size: number };
  readonly contentOpacity: number;
  /** La sombra del pliegue y el volumen de las dos páginas. */
  readonly gutter: { readonly d: string; readonly width: number; readonly opacity: number };
  readonly curves: readonly BookPath[];
  readonly ribbon: { readonly d: string; readonly width: number; readonly opacity: number };
  /** Las hojas que están pasando ahora mismo. */
  readonly turning: readonly BookPath[];
  /** La ventana que recorta el contenido para que no se salga del papel. */
  readonly clip: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
}

export function openBookGeometry(B: BookBox, open: number, lift: readonly number[]): OpenBookGeometry {
  const { cx, cy, W, H } = B;

  const w = W * Math.max(0.02, open);             // media anchura abierta
  const yGT = cy - H * 0.10, yGB = cy + H * 0.34; // pliegue: arriba / abajo
  const oT = lerp(yGT, cy - H * 0.32, open);      // canto exterior arriba
  const oB = lerp(yGB, cy + H * 0.10, open);      // canto exterior abajo
  const sagT = H * 0.075, sagB = H * 0.095;       // comba del papel
  const N = 15;                                   // hojas dibujadas del bloque
  const th = (H * 0.10) * (1 - open * 0.45) + H * 0.035;
  const pad = W * 0.055;                          // vuelo de la cubierta
  const cth = H * 0.035;

  /**
   * El contorno de una página: sube del pliegue al canto exterior con la comba
   * del papel y vuelve. `dy` la baja dentro de la pila.
   */
  const pageD = (dir: number, ww: number, dy: number): string => {
    const x1 = cx + dir * ww;
    const t = oT + dy, b = oB + dy;
    const gt = yGT + dy, gb = yGB + dy;
    return `M ${cx} ${gt} C ${cx + dir * ww * 0.38} ${gt + sagT}, ${cx + dir * ww * 0.76} ${t + sagT * 0.55}, ${x1} ${t}`
      + ` L ${x1} ${b}`
      + ` C ${cx + dir * ww * 0.76} ${b + sagB * 0.6}, ${cx + dir * ww * 0.38} ${gb + sagB}, ${cx} ${gb} Z`;
  };

  const path = (
    d: string, fill: string, opacity: number,
    stroke = 'none', strokeWidth = 0, strokeOpacity = 1,
  ): BookPath => ({ d, fill, stroke, strokeWidth, strokeOpacity, opacity });

  const covers: BookPath[] = [];
  for (const dir of [-1, 1]) {
    covers.push(path(pageD(dir, w + pad, th + cth), 'url(#bk-leather)', 1));
  }
  for (const dir of [-1, 1]) {
    covers.push(path(pageD(dir, w + pad, th + cth * 0.35), 'url(#bk-leatherTop)', 1));
  }
  // El filete dorado solo se ve con el libro abierto: de canto no hay filete.
  for (const dir of [-1, 1]) {
    covers.push(path(
      pageD(dir, (w + pad) * 0.9, th + cth * 0.35 + H * 0.012),
      'none', 0.32 * open, C.gold, 0.7, 1,
    ));
  }

  const block: BookPath[] = [];
  for (const dir of [-1, 1]) {
    for (let j = 0; j < N; j++) {
      const k = j / (N - 1);              // 0 = hoja más baja
      const dy = th * (1 - k);
      const ww = w * (0.982 + k * 0.018);
      const shade = 0.38 + k * 0.62;
      const top = j === N - 1;
      block.push(top
        ? path(pageD(dir, ww, dy), dir < 0 ? 'url(#bk-pageL)' : 'url(#bk-pageR)', 1)
        : path(pageD(dir, ww, dy), B_C.stack, shade, B_C.edge, 0.35, 0.5));
    }
  }

  /** Los renglones siguen la comba de la hoja en vez de ser rectos. */
  const rows: BookPath[] = [];
  for (const dir of [-1, 1]) {
    for (let i = 0; i < 13; i++) {
      const v = 0.16 + i * 0.058;
      const sy = lerp(yGT, yGB, v), ey = lerp(oT, oB, v);
      const sag = lerp(sagT, sagB, v) * 0.85;
      // El último renglón es corto —final de párrafo— y uno de cada cuatro se
      // queda algo más atrás. Es lo que evita el bloque de rayas iguales.
      const len = 0.9 - (i === 12 ? 0.38 : (i % 4) * 0.06) - (i === 0 ? 0.12 : 0);
      const rx0 = cx + dir * w * 0.14, rx1 = cx + dir * w * (0.14 + 0.78 * len);
      rows.push(path(
        `M ${rx0} ${sy} Q ${lerp(rx0, rx1, 0.5)} ${lerp(sy, ey, 0.5) + sag * 0.6} ${rx1} ${lerp(sy, ey, len)}`,
        'none', 0.5, B_C.rule, H * 0.008, 1,
      ));
    }
  }

  const turning: BookPath[] = [];
  for (const k of lift) {
    // Ni pegada al pliegue ni ya caída: fuera de ese margen no hay hoja que
    // dibujar, y dibujarla sería una lámina plana encima del bloque.
    if (k <= 0.02 || k >= 0.98) continue;
    const a = Math.PI * k;
    const s = Math.sin(a);
    const c = Math.cos(a);
    // Al pasar por el centro `cos` se acerca a cero: se le pone un mínimo para
    // que la hoja no se cierre en una línea de anchura nula.
    const px = cx + (Math.abs(c) < 0.16 ? Math.sign(c || 1) * 0.16 : c) * w * 0.99;
    const arc = s * H * 0.30;
    const curl = s * H * 0.15;
    const t = oT - arc, b = oB - arc * 0.5;
    const back = c > 0;
    const edgeOn = 1 - Math.min(1, Math.abs(c) / 0.34);   // 1 = de canto
    turning.push(path(
      `M ${cx} ${yGT} C ${lerp(cx, px, 0.34)} ${t - curl}, ${lerp(cx, px, 0.74)} ${t - curl * 0.45}, ${px} ${t}`
      + ` L ${px} ${b}`
      + ` C ${lerp(cx, px, 0.74)} ${b + curl * 0.5}, ${lerp(cx, px, 0.34)} ${yGB + curl * 0.8}, ${cx} ${yGB} Z`,
      back ? 'url(#bk-turnBack)' : 'url(#bk-turn)',
      (0.2 + s * 0.8) * (1 - edgeOn * 0.72),
      B_C.turnEdge, 0.5, 0.5,
    ));
  }

  return {
    shadow: {
      cx, cy: oB + th + cth + H * 0.05, rx: (w + pad) * 1.25, ry: H * 0.075,
      fill: 'url(#bk-shadow)', opacity: 0.6,
    },
    covers,
    block,
    rows,
    dropCap: { x: cx - w * 0.72, y: lerp(yGT, yGB, 0.3), size: H * 0.13 },
    folio: { x: cx + w * 0.62, y: oB - H * 0.02, size: H * 0.035 },
    // El contenido entra más tarde que el papel: primero se abre, después se lee.
    contentOpacity: Math.max(0, open * 1.2 - 0.25),
    gutter: {
      d: `M ${cx} ${yGT} C ${cx} ${lerp(yGT, yGB, 0.4)}, ${cx} ${lerp(yGT, yGB, 0.6)}, ${cx} ${yGB}`,
      width: w * 0.2,
      opacity: 0.85 * open,
    },
    curves: [
      path(pageD(-1, w, 0), 'url(#bk-curveL)', 0.9),
      path(pageD(1, w, 0), 'url(#bk-curveR)', 0.9),
    ],
    ribbon: {
      d: `M ${cx + w * 0.06} ${yGT + H * 0.02} Q ${cx + w * 0.34} ${lerp(yGT, yGB, 0.55)} ${cx + w * 0.28} ${oB + th * 0.9 + H * 0.09}`,
      width: W * 0.045,
      opacity: 0.9 * open,
    },
    turning,
    clip: { x: cx - W * 1.1, y: cy - H * 0.42, width: W * 2.2, height: H * 0.9 },
  };
}

/* ═════════════ la luz y el polvo ═════════════ */

export interface LightShaft {
  readonly d: string;
  readonly fill: string;
  readonly bloom: BookEllipse;
  readonly opacity: number;
}

/**
 * El haz que sale del pliegue.
 *
 * Se abre y sube con `k`: no es una luz que aparece, es una luz que crece. Nulo
 * antes de existir, para no dejar un polígono degenerado en el árbol.
 */
export function lightShaft(B: BookBox, k: number, warm: boolean): LightShaft | null {
  if (k <= 0.002) return null;
  const { cx, cy, W, H } = B;
  const spread = W * (0.5 + k * 1.5);
  const top = cy - H * (0.3 + k * 1.5);
  return {
    d: `M ${cx - W * 0.08} ${cy} L ${cx - spread} ${top} L ${cx + spread} ${top} L ${cx + W * 0.08} ${cy} Z`,
    fill: warm ? 'url(#bk-shaftW)' : 'url(#bk-shaftV)',
    bloom: {
      cx, cy: cy - H * 0.04,
      rx: W * (0.5 + k * 0.5), ry: H * (0.16 + k * 0.2),
      fill: warm ? 'url(#bk-bloomW)' : 'url(#bk-bloomV)',
      opacity: 0.75,
    },
    opacity: k,
  };
}

export interface DustMote {
  readonly x: number; readonly y: number;
  readonly r: number; readonly opacity: number;
}

/**
 * Las motas del haz. Polvo de papel, no estrellas.
 *
 * Cada una tiene su vida —entre 3 y 6 segundos— y su fase dentro de un ciclo
 * común de 6, así que suben escalonadas en vez de a la vez. Nacen y se
 * deshacen con un seno de pi por la vida consumida: sin cortes en los extremos.
 */
export function dustMotes(B: BookBox, T: number, k: number): DustMote[] {
  if (k <= 0.01) return [];
  const { cx, cy, W, H } = B;
  const out: DustMote[] = [];

  for (let i = 0; i < 26; i++) {
    const life = 3 + rnd(i, 3) * 3;
    const ph = (((T - rnd(i, 4) * 6) % 6) + 6) % 6;
    const j = ph / life;
    if (j > 1) continue;
    out.push({
      x: cx + (rnd(i, 1) - 0.5) * W * 2.1 + Math.sin(T * 0.7 + i) * 12,
      y: cy - j * H * (0.8 + rnd(i, 2) * 1.2),
      r: 0.7 + rnd(i, 6) * 1.4,
      opacity: Math.sin(Math.PI * j) * (0.25 + rnd(i, 5) * 0.5),
    });
  }

  return out;
}

export function dustOpacity(k: number): number {
  return k * 0.8;
}

/* ═════════════ las letras ═════════════ */

export interface FloatingLetter {
  readonly char: string;
  readonly transform: string;
  readonly opacity: number;
  readonly fill: string;
  readonly size: number;
}

/**
 * Las letras que se despegan de la página.
 *
 * Cada una se suelta en su momento (2,15 s + 0,075 por letra) desde un punto
 * disperso del pliegue, flota, y solo a partir de 3,55 empieza a colocarse en
 * su sitio. Mientras flota es del color del papel; al asentarse toma la tinta
 * cálida. El cambio ocurre a mitad del asentamiento (`set > 0.6`), no al
 * final: la letra ya está encendida cuando llega.
 */
export function floatingLetters(B: BookBox, T: number, warm: boolean): FloatingLetter[] {
  const { cx, cy, W, H } = B;
  const size = 30;
  const step = size * 0.98;
  const total = (WORD.length - 1) * step;
  const baseY = cy - H * 0.95;
  const out: FloatingLetter[] = [];

  for (let i = 0; i < WORD.length; i++) {
    const release = 2.15 + i * 0.075;
    const settle = 3.55 + i * 0.055;
    const rel = clamp01((T - release) / 0.55);
    if (rel <= 0) continue;

    const set = M.io({ from: 0, to: 1, start: settle, end: settle + 1.0 })(T);
    const fade = 1 - M.out({ from: 0, to: 1, start: 5.55, end: 6.0 })(T);

    // El origen: del pliegue, con su propia dispersión. Determinista, o cada
    // fotograma saldrían de un sitio distinto.
    const sx = cx + (rnd(i, 7) - 0.5) * W * 1.5;
    const sy = cy - H * 0.1 - rnd(i, 8) * H * 0.5;
    const tx = cx - total / 2 + i * step;

    // El balanceo se apaga con `1 - set`: la letra deja de flotar justo cuando
    // termina de colocarse, no antes.
    const float = Math.sin(T * 1.4 + i) * 8 * (1 - set);
    const x = lerp(sx, tx, set);
    const y = lerp(sy - rel * H * 0.35, baseY, set) + float;
    const rot = lerp((rnd(i, 9) - 0.5) * 90, 0, set);
    const sc = lerp(0.6, 1, set) * rel;

    out.push({
      char: WORD[i]!,
      transform: `translate(${x} ${y}) rotate(${rot}) scale(${sc})`,
      opacity: rel * fade * (0.45 + set * 0.55),
      fill: set > 0.6 ? (warm ? C.warm : C.lav) : C.paper,
      size,
    });
  }

  return out;
}
