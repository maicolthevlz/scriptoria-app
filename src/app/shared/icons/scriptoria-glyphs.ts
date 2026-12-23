/* ═══════════════════════════════════════════════════════════════════
   SCRIPTORIA — GLIFOS DE DOMINIO

   Iconografía propia. No son equivalentes redibujados de una librería:
   cada concepto se reinterpreta dentro del universo gráfico de Scriptoria
   (editorial, literario, ligeramente místico).

   ADN compartido con la marca (`scriptoria-brand.component.ts`):
   estrella de cuatro puntas, nodos de constelación, cantos de página.

   Cuatro sub-familias, para que las siluetas no se confundan entre sí:
     · Manuscrito   — Proyecto, Capítulo, Escena, Revisión
     · Constelación — Personaje, Trama
     · Mundo        — Lugar
     · Prestigio    — Logro

   Reglas de dibujo:
     · retícula 24×24, área de dibujo ~3..21
     · trazo variable (lo fija el componente), uniones y extremos redondeados
     · legible a 16 px: pocos trazos, nada de detalle fino
     · los `dots` son nodos rellenos; los `solid`, formas rellenas

   Cada glifo de esta tabla fue renderizado y revisado a 16/24/48 px antes
   de entrar. Los utilitarios (buscar, cerrar, volver, ajustes…) siguen en
   Lucide a propósito: dominio = Scriptoria, utilidad = librería.
   ═══════════════════════════════════════════════════════════════════ */

export interface ScriptoriaGlyph {
  /** Trazos abiertos, sin relleno. */
  readonly paths: readonly string[];
  /** Formas rellenas con `currentColor`. */
  readonly solid?: readonly string[];
  /** Círculos trazados: [cx, cy, r]. */
  readonly rings?: readonly (readonly [number, number, number])[];
  /** Elipses trazadas: [cx, cy, rx, ry]. */
  readonly ellipses?: readonly (readonly [number, number, number, number])[];
  /** Nodos rellenos: [cx, cy, r]. */
  readonly dots?: readonly (readonly [number, number, number])[];
}

export const SCRIPTORIA_GLYPHS: Readonly<Record<string, ScriptoriaGlyph>> = {
  /** Borrador — goma inclinada sobre la línea de base (herramienta de Bocetos). */
  'scr-eraser': {
    paths: [
      'M7.4 19.5 3.9 16a1.9 1.9 0 0 1 0-2.7l8.6-8.6a1.9 1.9 0 0 1 2.7 0l4.4 4.4a1.9 1.9 0 0 1 0 2.7l-7.9 7.7',
      'M20.5 19.5H7.4',
      'm6.2 10.2 7.6 7.6',
    ],
  },

  /* ── Manuscrito ───────────────────────────────────────────────── */

  /** Proyecto — la obra como universo propio: códice encuadernado + chispa. */
  'scr-project': {
    paths: [
      'M8 4.6h7.5A1.6 1.6 0 0 1 17.1 6.2v13.2H8A1.6 1.6 0 0 1 6.4 17.8V6.2A1.6 1.6 0 0 1 8 4.6Z',
      'M6.4 16.3h10.7',
      'M9.7 4.6v11.7',
    ],
    solid: ['M19.3 3.0l.74 1.55 1.55.74-1.55.74-.74 1.55-.74-1.55L17 5.29l1.56-.74Z'],
  },

  /** Capítulo — hoja de manuscrito con cinta marcadora. */
  'scr-chapter': {
    paths: [
      'M6.5 4.5h7.8L18 8.2v11.3H6.5Z',
      'M14.3 4.5v3.7H18',
      'M9.4 4.5v6.6l1.9-1.4 1.9 1.4V4.5',
    ],
  },

  /** Escena — fragmento de prosa: hoja de canto desigual, no una claqueta. */
  'scr-scene': {
    paths: [
      'M6.6 4.7h10.8v10.9',
      'M6.6 4.7v11c1.3.8 2.2-.7 3.6-.7s2.3 1.3 3.6 1.3 2.3-1.3 3.6-1.3',
      'M9.2 8.4h5.8',
      'M9.2 11.4h3.4',
    ],
  },

  /** Revisión — marca de corrector: una palabra rodeada dentro del renglón. */
  'scr-review': {
    paths: [
      'M5.5 8h13',
      'M5.5 16h9.4',
      'M5.5 12h1.7',
      'M14.1 12h4.4',
    ],
    ellipses: [[10.6, 12, 3.4, 2.35]],
  },

  /* ── Constelación ─────────────────────────────────────────────── */

  /** Personaje — medallón de retrato con nodo en la cima. Nunca un rostro. */
  'scr-character': {
    paths: [
      'M12 6.4c2.6 0 4.6 2.2 4.6 5S14.6 17 12 17s-4.6-2.8-4.6-5.6S9.4 6.4 12 6.4Z',
      'M8.3 19.9c.9-1.6 2.1-2.5 3.7-2.5s2.8.9 3.7 2.5',
    ],
    dots: [[12, 3.4, 1.15]],
  },

  /**
   * Trama — hilo enrollado en laberinto. Cualquier abanico de hilos hacia un
   * nodo se leía como unas tijeras, por simétrico o asimétrico que fuese;
   * `trama` es urdimbre, y un hilo devanado lo dice sin ambigüedad.
   */
  'scr-plot': {
    paths: [
      'M12.2 12.4a2.1 2.1 0 0 1 2.2-2.1 3.6 3.6 0 0 1 3.5 3.6 5.2 5.2 0 0 1-5.3 5.1 6.9 6.9 0 0 1-6.8-7A8.5 8.5 0 0 1 14.4 3.6',
    ],
    dots: [[12.2, 12.4, 1.25]],
  },

  /* ── Mundo ────────────────────────────────────────────────────── */

  /** Lugar — portal y curva de nivel: umbral a un sitio, no un globo web. */
  'scr-place': {
    paths: [
      'M5.5 20V11a6.5 6.5 0 0 1 13 0v9',
      'M8.8 20v-8.4a3.2 3.2 0 0 1 6.4 0V20',
      'M3.6 20h16.8',
    ],
  },

  /** Nota — marginalia: papelito con esquina vuelta, más bajo que un capítulo. */
  'scr-note': {
    paths: [
      'M6.4 6.4h11.2v8.6l-3 3H6.4Z',
      'M17.6 15h-3v3',
      'M9 9.6h6.4',
      'M9 12.2h4.2',
    ],
  },

  /* ── Constelación ─────────────────────────────────────────────── */

  /** Relación — dos estrellas unidas: el lenguaje de constelación de la marca. */
  'scr-relation': {
    paths: ['M10.2 13.8 14.6 10.2'],
    solid: [
      'M8 11.9l1.3 2.7 2.7 1.3-2.7 1.3L8 19.9l-1.3-2.7L4 15.9l2.7-1.3Z',
      'M16.6 5.3l.95 2 2 .95-2 .95-.95 2-.95-2-2-.95 2-.95Z',
    ],
    dots: [[18, 17.8, 0.95]],
  },

  /* ── Mundo ────────────────────────────────────────────────────── */

  /**
   * Cronología — eras apiladas sobre una línea base. Un arco con marcas
   * colgando se leía como un paraguas; los arcos concéntricos apoyados dicen
   * estratos de tiempo.
   */
  'scr-timeline': {
    paths: [
      'M3.6 18.4h16.8',
      'M5.2 18.4a6.8 6.8 0 0 1 13.6 0',
      'M8.6 18.4a3.4 3.4 0 0 1 6.8 0',
    ],
    dots: [[12, 15, 1.15]],
  },

  /** Objeto — relicario facetado con banda de sujeción, no una caja de envío. */
  'scr-object': {
    paths: [
      'M12 3.6l7 4v8.8l-7 4-7-4V7.6Z',
      'M5 11.8h14',
      'M12 3.6v4.2',
    ],
    dots: [[12, 11.8, 1.2]],
  },

  /** Poder — sigilo contenido en un anillo interrumpido, no un rayo. */
  'scr-power': {
    paths: [
      'M17.9 7.6a7.3 7.3 0 1 1-6-3.5',
      'M10.1 15.4l2.5-4.8-1.7-1 2.7-3.5',
    ],
    dots: [[17.9, 7.6, 1.15], [11.9, 4.1, 1.15]],
  },

  /** Organización — estandarte con nodos: gente bajo un símbolo, no una torre. */
  'scr-organization': {
    paths: [
      'M6.6 4.2h10.8v12.4l-5.4-3-5.4 3Z',
      'M12 16.6v3.6',
    ],
    dots: [[12, 8.2, 1.15], [9.8, 11, 1.0], [14.2, 11, 1.0]],
  },

  /** Galería — lámina montada en paspartú, no una pila de fotos del sistema. */
  'scr-gallery': {
    paths: [
      'M4.2 5.6h15.6v12.8H4.2Z',
      'M4.2 14.8c2.4-2.9 4.2-3.5 6.2-1.7s3.7 2.9 6.1-.7h3.3',
    ],
    dots: [[7.6, 9.1, 1.1]],
  },

  /* ── Prestigio ────────────────────────────────────────────────── */

  /** Logro — sello con impronta estrellada y cinta. Editorial, no deportivo. */
  'scr-achievement': {
    paths: ['M9.2 16.4v4.4l2.8-1.7 2.8 1.7v-4.4'],
    rings: [[12, 10.6, 6.6]],
    solid: ['M12 6.6l1.15 2.4 2.4 1.15-2.4 1.15L12 15.2l-1.15-2.4L8.45 10.15l2.4-1.15Z'],
  },

  /** Idea — chispa recién prendida con sus estelas. Nunca una bombilla. */
  'scr-idea': {
    paths: [
      'M6.6 17.4l2.3-2.3',
      'M4.9 13.1l1.9-.8',
      'M9.2 19.2l.8-1.9',
    ],
    solid: ['M13.4 6.2l1.5 3.2 3.2 1.5-3.2 1.5-1.5 3.2-1.5-3.2-3.2-1.5 3.2-1.5Z'],
    dots: [[7.3, 7.5, 1.0]],
  },

  /** Tienda de Tinta — toldo editorial y gota, distinta del cofre de colección. */
  'scr-shop': {
    paths: [
      'M4 10l2-6h12l2 6',
      'M4 10a2 2 0 0 0 4 0 2 2 0 0 0 4 0 2 2 0 0 0 4 0 2 2 0 0 0 4 0',
      'M5 13v7h14v-7',
      'M3 20h18',
      'M12 13c-1 1.3-2 2.3-2 3.3a2 2 0 0 0 4 0c0-1-1-2-2-3.3Z',
    ],
  },
  /**
   * Recompensa — cofre con la estrella emergiendo. Centrada dentro del cofre
   * se leía como una cruz de botiquín; asomando por encima dice colección.
   */
  'scr-reward': {
    paths: [
      'M5.4 11.6h13.2v6.2a1.9 1.9 0 0 1-1.9 1.9H7.3a1.9 1.9 0 0 1-1.9-1.9Z',
      'M4.4 11.6h15.2',
      'M9.9 14.4v2.2',
      'M14.1 14.4v2.2',
    ],
    solid: ['M12 3.4l1.5 3.2 3.2 1.5-3.2 1.5-1.5 3.2-1.5-3.2L7.3 8.1l3.2-1.5Z'],
  },
};

/** Nombres de dominio que ya resuelven a un glifo propio. */
export function hasScriptoriaGlyph(name: string): boolean {
  return name in SCRIPTORIA_GLYPHS;
}

