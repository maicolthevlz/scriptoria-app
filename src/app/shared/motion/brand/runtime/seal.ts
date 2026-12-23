import { M, blob, clamp01, lerp } from './motion-runtime';

/**
 * El sello de lacre, portado literal.
 *
 * Los tramos son los del original y su solapamiento es lo que da el gesto: la
 * cera cae mientras el charco todavía se extiende, el cuño empieza a bajar
 * antes de que el charco termine, y el relieve aparece **mientras** el cuño se
 * levanta. Ninguno espera al anterior, y por eso el conjunto parece un
 * movimiento y no cuatro pasos.
 *
 * El detalle que más se notaría al perderse: el impacto sacude el lienzo
 * entero con dos senos a 90 y 78 Hz. Es un golpe, no una transición.
 */

export interface SealFrame {
  /** La gota que cae, de 0 a 1. */
  readonly dropIn: number;
  /** Altura del cuño sobre el charco. */
  readonly cunoY: number;
  /** Cuánto está presionando ahora mismo. */
  readonly press: number;
  /** El pico del golpe, muy corto. */
  readonly impact: number;
  /** El grabado apareciendo. */
  readonly relief: number;
  /** El brillo que recorre el sello al enfriarse. */
  readonly sheen: number;
  /** La frase de abajo. */
  readonly label: number;
  /** Lo caliente que sigue la cera: tiñe el charco. */
  readonly hot: number;
  /** El charco, ya con su radio y su aplastamiento. */
  readonly pool: string;
  readonly radius: number;
  /** Desplazamiento del lienzo por el golpe. */
  readonly shakeX: number;
  readonly shakeY: number;
}

/** Geometría del original: lienzo de 360×300, sello a 178 con radio 54. */
export const SEAL_STAGE = { W: 360, H: 300, cx: 180, cy: 178, R: 54 } as const;

export function sealAt(T: number): SealFrame {
  const { cy, R } = SEAL_STAGE;

  // 1 · la cera cae y se extiende
  const dropIn = M.in_({ from: 0, to: 1, start: 0.08, end: 0.42 })(T);
  const pool = M.out({ from: 0, to: 1, start: 0.38, end: 1.0 })(T);

  // 2 · el cuño baja, presiona y se levanta
  const down = M.in_({ from: 0, to: 1, start: 0.62, end: 1.05 })(T);
  const up = M.out({ from: 0, to: 1, start: 1.52, end: 2.02 })(T);
  const press = clamp01(down - up);

  // El golpe: sube en 0,1 s y cae en 0,38. Es un pico, no una curva.
  const impact = Math.max(0,
    M.out({ from: 0, to: 1, start: 1.02, end: 1.12 })(T)
    - M.out({ from: 0, to: 1, start: 1.12, end: 1.5 })(T));

  // 3 · relieve y enfriado
  const relief = M.out({ from: 0, to: 1, start: 1.55, end: 2.05 })(T);
  const sheen = clamp01((T - 2.0) / 0.85);
  const label = Math.max(0, M.out({ from: 0, to: 1, start: 2.1, end: 2.6 })(T));

  const cunoY = cy - lerp(104, 4, down) - up * 104;
  const hot = 1 - clamp01((T - 1.45) / 1.15);
  const shake = impact * 2.2;
  const squash = press * 0.9 + impact * 0.5;
  const radius = R * (0.35 + pool * 0.65) * (1 + squash * 0.1);

  return {
    dropIn, cunoY, press, impact, relief, sheen, label, hot,
    // Doce lóbulos: bastantes para que el borde sea irregular sin parecer
    // una estrella.
    pool: blob(SEAL_STAGE.cx, cy, radius, 12, 3, squash),
    radius,
    shakeX: Math.sin(T * 90) * shake,
    shakeY: Math.cos(T * 78) * shake * 0.6,
  };
}

/**
 * La gota cayendo antes de tocar el charco.
 *
 * Devuelve nulo cuando ya ha caído: a partir de ahí lo que se ve es el charco,
 * y dejar la gota encima sería una segunda mancha que no existe.
 */
export function dropAt(frame: SealFrame): { cy: number; ry: number; opacity: number } | null {
  if (frame.dropIn >= 1) return null;
  const { cy } = SEAL_STAGE;
  return {
    cy: lerp(cy - 120, cy, frame.dropIn),
    // Se estira al caer, como una gota de verdad.
    ry: lerp(6, 13, frame.dropIn),
    opacity: 1,
  };
}

/** Cuánto dura la pieza entera, del guion: 0,6 + 0,65 + 0,6 + 0,95. */
export const SEAL_DURATION = 2.8;
