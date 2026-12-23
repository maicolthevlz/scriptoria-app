import { C } from './motion-runtime';

/**
 * La llama del original, portada literal.
 *
 * Tres osciladores independientes a 8.3, 13.9 y 21.4 Hz para el perfil, más
 * dos a 10.7 y 17.1 para el vaivén y uno a 5.9 para la inclinación. Esa mezcla
 * de frecuencias no armónicas es lo que hace que el fuego nunca repita la
 * misma forma — y es exactamente lo que se pierde traduciéndolo a
 * `@keyframes`, que por definición se repite.
 *
 * Los números son los de la pieza. No están afinados por mí y no deberían
 * tocarse sin mirar el original.
 */

export interface FlameFrame {
  /** Altura y anchura de la llama en este instante. */
  readonly h: number;
  readonly w: number;
  /** Vaivén lateral y inclinación. */
  readonly sway: number;
  readonly lean: number;
  readonly opacity: number;
  /** Los ruidos crudos: la tarjeta los usa para respirar con la llama. */
  readonly n1: number;
  readonly n2: number;
  readonly n3: number;
}

/**
 * El estado de la llama en el segundo `T`.
 *
 * `lit` va de 0 a 1 y es lo que apaga la vela; `s` es la escala; `out` la
 * opacidad de salida.
 */
export function flameAt(T: number, lit: number, s = 1, out = 1): FlameFrame | null {
  if (lit <= 0.01) return null;

  const n1 = Math.sin(T * 8.3) * 0.5 + Math.sin(T * 13.9 + 0.7) * 0.28 + Math.sin(T * 21.4) * 0.12;
  const n2 = Math.sin(T * 10.7 + 1.4) * 0.5 + Math.sin(T * 17.1 + 2.2) * 0.22;
  const n3 = Math.sin(T * 5.9 + 0.3) * 0.5;

  return {
    h: 27 * s * lit * (1 + n1 * 0.07),
    w: 9.6 * s * lit * (1 - n1 * 0.09 + n2 * 0.04),
    sway: n2 * 2.4 * s,
    lean: n3 * 1.4 * s,
    opacity: lit * out,
    n1, n2, n3,
  };
}

/**
 * Un pétalo de la llama.
 *
 * La misma curva del original: dos béziers que salen de la base, se abren y se
 * cierran en la punta desplazada por el vaivén.
 */
export function petal(h: number, w: number, dx: number, tipx: number, lean: number): string {
  return `M ${dx} 0 C ${dx - w} ${-h * 0.3} ${dx - w * 0.66 + lean} ${-h * 0.74} ${dx + tipx} ${-h}`
    + ` C ${dx + w * 0.66 + lean} ${-h * 0.74} ${dx + w} ${-h * 0.3} ${dx} 0 Z`;
}

/** Las cinco capas de la llama, en el orden en que se dibujan. */
export interface FlameLayers {
  readonly halo: string;
  readonly body: string;
  readonly tongue: string;
  readonly core: string;
  readonly heat: string;
  readonly frame: FlameFrame;
}

export function flameLayers(frame: FlameFrame): FlameLayers {
  const { h, w, sway, lean, n2, n3 } = frame;
  return {
    halo: petal(h * 1.2, w * 1.5, 0, sway * 1.3, lean),
    body: petal(h, w, 0, sway, lean),
    tongue: petal(h * 0.66, w * 0.52, sway * 0.2, sway * 1.8, lean),
    core: petal(h * 0.34, w * 0.3, sway * 0.3, sway * 1.2, lean),
    // El aire caliente sobre la punta: un trazo que se retuerce con el ruido.
    heat: `M ${sway} ${-h * 1.05} q ${n2 * 6} ${-h * 0.4} ${n3 * 5} ${-h * 0.85}`,
    frame,
  };
}

/** Los colores de la llama, literales del original. */
export const FLAME_COLORS = {
  halo: '#FF8A2A',
  core: C.flameCore,
  tip: '#FFFFFF',
  combustion: '#5A7FD6',
  combustionInner: '#9FC0FF',
  heat: C.warm,
} as const;
