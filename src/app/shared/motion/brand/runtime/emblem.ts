/**
 * Los emblemas del sello, portados literales.
 *
 * Cada figura se describe en función de `R`, el radio del sello, para que
 * escale sin deformarse. Los números son los del original: `0.42`, `0.58`,
 * `0.07`… no están redondeados por mí y cambiarlos cambia el grabado.
 *
 * Un emblema es una lista de trazos —relleno, línea o círculo— y no un `<path>`
 * suelto, porque varios llevan dos capas: la figura y una sombra interior que
 * le da el relieve de haber sido presionada en la cera.
 */

export type EmblemFigure =
  | 'punto' | 'lineas' | 'rombo' | 'triangulo' | 'circulos' | 'sol'
  | 'chevron' | 'laurel' | 'columna' | 'libro' | 'llave' | 'doble'
  | 'sello' | 'estrella' | 'corona';

export interface EmblemStroke {
  readonly kind: 'path' | 'circle' | 'line' | 'rect';
  readonly d?: string;
  readonly cx?: number; readonly cy?: number; readonly r?: number;
  readonly x1?: number; readonly y1?: number; readonly x2?: number; readonly y2?: number;
  readonly x?: number; readonly y?: number;
  readonly width?: number; readonly height?: number; readonly rx?: number;
  readonly fill: string;
  readonly stroke: string;
  readonly strokeWidth: number;
  readonly opacity: number;
}

/** La estrella de cuatro puntas cóncavas, usada por tres figuras distintas. */
function star(rr: number, k: number): string {
  return `M 0 ${-rr} Q ${k} ${-k} ${rr} 0 Q ${k} ${k} 0 ${rr}`
    + ` Q ${-k} ${k} ${-rr} 0 Q ${-k} ${-k} 0 ${-rr} Z`;
}

/**
 * Los trazos de un emblema, centrados en el origen.
 *
 * `color` es la tinta del relieve y `o` su opacidad; el sello los recibe del
 * tramo de animación para que el grabado aparezca al levantarse el cuño.
 */
export function emblemStrokes(fig: EmblemFigure, R: number, color: string, o: number): EmblemStroke[] {
  const path = (d: string, w: number, opacity = o): EmblemStroke =>
    ({ kind: 'path', d, fill: 'none', stroke: color, strokeWidth: w, opacity });
  const solid = (d: string, opacity = o): EmblemStroke =>
    ({ kind: 'path', d, fill: color, stroke: 'none', strokeWidth: 0, opacity });

  switch (fig) {
    case 'punto':
      return [
        { kind: 'circle', cx: 0, cy: 0, r: R * 0.2, fill: color, stroke: 'none', strokeWidth: 0, opacity: o },
        { kind: 'circle', cx: 0, cy: 0, r: R * 0.5, fill: 'none', stroke: color, strokeWidth: R * 0.06, opacity: o * 0.7 },
      ];

    case 'lineas':
      return [
        path(`M ${-R * 0.42} ${-R * 0.16} L ${R * 0.42} ${-R * 0.16}`, R * 0.13),
        path(`M ${-R * 0.42} ${R * 0.18} L ${R * 0.42} ${R * 0.18}`, R * 0.13),
      ];

    case 'rombo':
      return [
        solid(`M 0 ${-R * 0.52} L ${R * 0.38} 0 L 0 ${R * 0.52} L ${-R * 0.38} 0 Z`),
        // La sombra interior: es lo que da el relieve de presionado.
        { kind: 'path', d: `M 0 ${-R * 0.26} L ${R * 0.19} 0 L 0 ${R * 0.26} L ${-R * 0.19} 0 Z`,
          fill: '#000', stroke: 'none', strokeWidth: 0, opacity: o * 0.25 },
      ];

    case 'triangulo':
      return [
        path(`M 0 ${-R * 0.5} L ${R * 0.46} ${R * 0.34} L ${-R * 0.46} ${R * 0.34} Z`, R * 0.11),
        { kind: 'circle', cx: 0, cy: 0, r: R * 0.1, fill: color, stroke: 'none', strokeWidth: 0, opacity: o },
      ];

    case 'circulos':
      return [-0.28, 0.28].map(dx => ({
        kind: 'circle' as const, cx: R * dx, cy: 0, r: R * 0.3,
        fill: 'none', stroke: color, strokeWidth: R * 0.1, opacity: o,
      }));

    case 'sol':
      return [
        { kind: 'circle', cx: 0, cy: 0, r: R * 0.24, fill: color, stroke: 'none', strokeWidth: 0, opacity: o },
        ...Array.from({ length: 8 }, (_, i) => {
          const a = (i / 8) * Math.PI * 2;
          return {
            kind: 'line' as const,
            x1: Math.cos(a) * R * 0.36, y1: Math.sin(a) * R * 0.36,
            x2: Math.cos(a) * R * 0.56, y2: Math.sin(a) * R * 0.56,
            fill: 'none', stroke: color, strokeWidth: R * 0.08, opacity: o,
          };
        }),
      ];

    case 'chevron':
      return [0, 1].map(i => path(
        `M ${-R * 0.4} ${-R * 0.1 + i * R * 0.34} L 0 ${-R * 0.42 + i * R * 0.34} L ${R * 0.4} ${-R * 0.1 + i * R * 0.34}`,
        R * 0.11,
      ));

    case 'laurel':
      return [
        path(`M ${-R * 0.14} ${R * 0.44} Q ${-R * 0.6} ${R * 0.05} ${-R * 0.2} ${-R * 0.44}`, R * 0.1),
        path(`M ${R * 0.14} ${R * 0.44} Q ${R * 0.6} ${R * 0.05} ${R * 0.2} ${-R * 0.44}`, R * 0.1),
      ];

    case 'columna':
      return [
        { kind: 'rect', x: -R * 0.13, y: -R * 0.34, width: R * 0.26, height: R * 0.68, rx: 0,
          fill: color, stroke: 'none', strokeWidth: 0, opacity: o },
        { kind: 'rect', x: -R * 0.4, y: -R * 0.5, width: R * 0.8, height: R * 0.14, rx: R * 0.05,
          fill: color, stroke: 'none', strokeWidth: 0, opacity: o },
        { kind: 'rect', x: -R * 0.4, y: R * 0.36, width: R * 0.8, height: R * 0.14, rx: R * 0.05,
          fill: color, stroke: 'none', strokeWidth: 0, opacity: o },
      ];

    case 'libro':
      return [
        solid(`M ${-R * 0.46} ${-R * 0.34} L ${-R * 0.02} ${-R * 0.24} L ${-R * 0.02} ${R * 0.42} L ${-R * 0.46} ${R * 0.3} Z`),
        // La página derecha va más apagada: el libro está en perspectiva.
        solid(`M ${R * 0.46} ${-R * 0.34} L ${R * 0.02} ${-R * 0.24} L ${R * 0.02} ${R * 0.42} L ${R * 0.46} ${R * 0.3} Z`, o * 0.75),
      ];

    case 'llave':
      return [
        { kind: 'circle', cx: 0, cy: -R * 0.28, r: R * 0.2, fill: 'none', stroke: color, strokeWidth: R * 0.1, opacity: o },
        { kind: 'line', x1: 0, y1: -R * 0.08, x2: 0, y2: R * 0.5, fill: 'none', stroke: color, strokeWidth: R * 0.1, opacity: o },
        { kind: 'line', x1: 0, y1: R * 0.24, x2: R * 0.26, y2: R * 0.24, fill: 'none', stroke: color, strokeWidth: R * 0.09, opacity: o },
        { kind: 'line', x1: 0, y1: R * 0.42, x2: R * 0.18, y2: R * 0.42, fill: 'none', stroke: color, strokeWidth: R * 0.09, opacity: o },
      ];

    case 'doble':
      return [
        solid(star(R * 0.58, R * 0.05)),
        { kind: 'path', d: star(R * 0.3, R * 0.05), fill: '#000', stroke: 'none', strokeWidth: 0, opacity: o * 0.28 },
      ];

    case 'sello':
      return [
        { kind: 'circle', cx: 0, cy: 0, r: R * 0.56, fill: 'none', stroke: color, strokeWidth: R * 0.07, opacity: o },
        { kind: 'circle', cx: 0, cy: 0, r: R * 0.44, fill: 'none', stroke: color, strokeWidth: R * 0.03, opacity: o * 0.7 },
        solid(star(R * 0.34, R * 0.07)),
      ];

    case 'estrella':
      return [solid(star(R * 0.58, R * 0.08))];

    case 'corona':
    default:
      return [
        solid(`M ${-R * 0.5} ${R * 0.24} L ${-R * 0.5} ${-R * 0.2} L ${-R * 0.24} ${R * 0.02} L 0 ${-R * 0.38}`
          + ` L ${R * 0.24} ${R * 0.02} L ${R * 0.5} ${-R * 0.2} L ${R * 0.5} ${R * 0.24} Z`),
        { kind: 'rect', x: -R * 0.5, y: R * 0.3, width: R, height: R * 0.12, rx: R * 0.05,
          fill: color, stroke: 'none', strokeWidth: 0, opacity: o },
      ];
  }
}

/** Todas las figuras que existen, para recorrerlas en pruebas y catálogos. */
export const EMBLEM_FIGURES: readonly EmblemFigure[] = [
  'punto', 'lineas', 'rombo', 'triangulo', 'circulos', 'sol', 'chevron',
  'laurel', 'columna', 'libro', 'llave', 'doble', 'sello', 'estrella', 'corona',
];
