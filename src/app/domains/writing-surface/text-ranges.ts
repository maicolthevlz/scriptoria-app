/**
 * Dónde está cada aparición, y en qué orden sustituirlas.
 *
 * Vive aparte del editor porque es la parte que de verdad se puede equivocar,
 * y la única que se puede razonar sin un documento de TipTap delante: buscar
 * las posiciones, descartar solapes y ordenarlas para que sustituir no
 * invalide las siguientes.
 */

export interface TextChunk {
  /** Posición del primer carácter del fragmento dentro del documento. */
  readonly at: number;
  readonly text: string;
}

export interface TextRange {
  readonly from: number;
  readonly to: number;
}

/**
 * Todas las apariciones de esas formas, listas para sustituir.
 *
 * Dos decisiones cargan el peso:
 *
 *   · **De atrás hacia delante.** Cada sustitución mueve todo lo que viene
 *     después, así que recorrer en orden natural dejaría las siguientes
 *     apuntando a un sitio equivocado. Yendo del final al principio, lo ya
 *     hecho queda detrás y las posiciones pendientes siguen siendo válidas.
 *   · **La forma más larga gana.** «comandante Vega» y «Vega» pueden coincidir
 *     en el mismo tramo; si ganase la corta, quedaría un «comandante» suelto
 *     delante de la referencia.
 */
export function findTextRanges(
  chunks: readonly TextChunk[],
  forms: readonly string[],
): TextRange[] {
  const needles = [...new Set(forms.map(form => form.trim()).filter(Boolean))]
    .sort((a, b) => b.length - a.length);
  if (!needles.length) return [];

  const ranges: TextRange[] = [];
  for (const chunk of chunks) {
    for (const needle of needles) {
      let index = chunk.text.indexOf(needle);
      while (index >= 0) {
        const from = chunk.at + index;
        const to = from + needle.length;
        if (!ranges.some(range => from < range.to && to > range.from)) ranges.push({ from, to });
        index = chunk.text.indexOf(needle, index + 1);
      }
    }
  }

  return ranges.sort((a, b) => b.from - a.from);
}
