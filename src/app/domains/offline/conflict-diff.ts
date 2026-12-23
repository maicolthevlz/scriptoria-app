/**
 * Ver las dos versiones antes de elegir.
 *
 * Hasta ahora un conflicto ofrecía «reemplazar la del servidor con esta» a
 * ciegas. Es una decisión imposible: nadie recuerda qué escribió el martes en
 * el metro frente a lo que escribió el miércoles en casa, y elegir sin mirar
 * significa perder trabajo sin enterarse.
 *
 * Se compara por **párrafos y no por palabras** a propósito. Un diff de
 * palabras sobre prosa produce un mosaico de fragmentos coloreados que no se
 * puede leer; el párrafo es la unidad en la que un escritor piensa, y ver «este
 * párrafo es solo tuyo» es una frase que se entiende de un vistazo.
 */

export type DiffKind =
  /** En las dos versiones. */
  | 'SAME'
  /** Solo en la copia de este dispositivo. */
  | 'LOCAL'
  /** Solo en la del servidor. */
  | 'REMOTE';

export interface DiffPart {
  readonly kind: DiffKind;
  readonly text: string;
}

export interface DiffSummary {
  readonly same: number;
  readonly local: number;
  readonly remote: number;
  /** Las dos versiones son idénticas: el conflicto era de metadatos. */
  readonly identical: boolean;
  /** Los textos eran demasiado largos para compararlos párrafo a párrafo. */
  readonly truncated: boolean;
}

/**
 * Tope de párrafos que se comparan.
 *
 * La comparación es cuadrática: seiscientos por seiscientos son trescientas
 * sesenta mil celdas, que se calculan sin que se note. Un capítulo de tres mil
 * párrafos bloquearía la pestaña justo cuando alguien está intentando salvar
 * su trabajo, así que por encima del tope se dice que no se pudo comparar en
 * vez de colgar la aplicación.
 */
export const MAX_DIFF_PARAGRAPHS = 600;

/** Los párrafos con contenido. Las líneas en blanco no son unidades. */
export function paragraphs(text: string): string[] {
  return text
    .split(/\n{2,}|\r\n{2,}/u)
    .map(part => part.trim())
    .filter(Boolean);
}

/**
 * Las dos versiones, párrafo a párrafo.
 *
 * El orden importa: se devuelve una secuencia leíble de arriba abajo, con lo
 * común en su sitio y lo propio de cada versión donde estaba. Un listado de
 * «añadidos» y «quitados» por separado obligaría a reconstruir mentalmente el
 * texto para entender qué pasó.
 */
export function diffParagraphs(local: string, remote: string): DiffPart[] {
  const mine = paragraphs(local);
  const theirs = paragraphs(remote);

  if (mine.length > MAX_DIFF_PARAGRAPHS || theirs.length > MAX_DIFF_PARAGRAPHS) {
    return [
      ...mine.map<DiffPart>(text => ({ kind: 'LOCAL', text })),
      ...theirs.map<DiffPart>(text => ({ kind: 'REMOTE', text })),
    ];
  }

  // Subsecuencia común más larga. Es el algoritmo clásico y aquí basta: la
  // entrada está acotada y el resultado es exacto.
  const rows = mine.length;
  const columns = theirs.length;
  const table: number[][] = Array.from({ length: rows + 1 }, () => new Array<number>(columns + 1).fill(0));

  for (let i = rows - 1; i >= 0; i--) {
    for (let j = columns - 1; j >= 0; j--) {
      table[i]![j] = mine[i] === theirs[j]
        ? table[i + 1]![j + 1]! + 1
        : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
    }
  }

  const parts: DiffPart[] = [];
  let i = 0, j = 0;
  while (i < rows && j < columns) {
    if (mine[i] === theirs[j]) {
      parts.push({ kind: 'SAME', text: mine[i]! });
      i++; j++;
    } else if (table[i + 1]![j]! >= table[i]![j + 1]!) {
      parts.push({ kind: 'LOCAL', text: mine[i]! });
      i++;
    } else {
      parts.push({ kind: 'REMOTE', text: theirs[j]! });
      j++;
    }
  }
  while (i < rows) parts.push({ kind: 'LOCAL', text: mine[i++]! });
  while (j < columns) parts.push({ kind: 'REMOTE', text: theirs[j++]! });

  return parts;
}

export function summarizeDiff(parts: readonly DiffPart[], local: string, remote: string): DiffSummary {
  const count = (kind: DiffKind) => parts.filter(part => part.kind === kind).length;
  const truncated = paragraphs(local).length > MAX_DIFF_PARAGRAPHS
    || paragraphs(remote).length > MAX_DIFF_PARAGRAPHS;

  return {
    same: count('SAME'),
    local: count('LOCAL'),
    remote: count('REMOTE'),
    // Se compara el texto normalizado, no los párrafos contados: dos versiones
    // iguales con distinto espaciado no son un conflicto que merezca elegir.
    identical: !truncated && paragraphs(local).join('\n') === paragraphs(remote).join('\n'),
    truncated,
  };
}

/**
 * La frase que resume el conflicto.
 *
 * Se escribe en términos de lo que se **pierde** con cada opción, que es la
 * pregunta que de verdad se está haciendo quien mira esta pantalla.
 */
export function describeDiff(summary: DiffSummary): string {
  if (summary.identical) return 'Las dos versiones dicen lo mismo. Elige cualquiera.';
  if (summary.truncated) return 'El capítulo es demasiado largo para compararlo párrafo a párrafo.';

  const mine = summary.local === 1 ? '1 párrafo solo tuyo' : `${summary.local} párrafos solo tuyos`;
  const theirs = summary.remote === 1 ? '1 solo del servidor' : `${summary.remote} solo del servidor`;

  if (!summary.local) return `El servidor tiene ${theirs}; tu copia no añade nada.`;
  if (!summary.remote) return `Tu copia tiene ${mine}; el servidor no añade nada.`;
  return `${mine} y ${theirs}.`;
}
