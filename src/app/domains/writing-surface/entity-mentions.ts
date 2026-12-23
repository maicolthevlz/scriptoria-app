/**
 * Reconocer los nombres de una obra dentro de un texto.
 *
 * Vivía dentro del dictado, y ahí estaba mal puesto: nunca supo que hablaba de
 * voz. Es coincidencia de texto contra el reparto del proyecto, y sirve igual
 * para una transcripción que para un capítulo entero. De hecho lo segundo vale
 * más: es lo que encuentra los nombres que el escritor escribió sin enlazar,
 * que son justo los que ciegan al motor de continuidad.
 *
 * Todo es texto puro, sin red ni reloj, para poder razonarlo en un test.
 */

export interface MentionCandidate {
  readonly entityId: string;
  readonly name: string;
  /** Otras formas de nombrarla. «Roiz», «la capitana», «el comandante». */
  readonly aliases?: readonly string[];
}

export interface EntityMention {
  readonly entityId: string;
  /** Nombre canónico de la ficha, no lo que ponía el texto. */
  readonly name: string;
  /** Exactamente como aparecía escrito. */
  readonly matched: string;
  readonly start: number;
  readonly end: number;
}

/**
 * Minúsculas y sin acentos, con un mapa de vuelta a las posiciones originales.
 *
 * Se pliega carácter a carácter y no de golpe porque `normalize('NFD')` puede
 * cambiar la longitud: un punto de código se convierte en base más marca. Una
 * posición hallada en el texto plegado no sería una posición del original, y
 * cortar por ahí devolvería la mención partida por la mitad. Hoy, con el
 * borrado de marcas, ningún carácter latino cambia de longitud — el mapa está
 * para que eso deje de ser algo de lo que fiarse.
 */
export function foldWithIndex(value: string): { folded: string; map: number[] } {
  // In this restricted alphabet folding preserves every UTF-16 position.
  // Other scripts/combining marks keep the original per-character algorithm:
  // lowercasing entire Greek words, for example, changes final sigma semantics.
  if (IDENTITY_FOLD_ALPHABET.test(value)) {
    const map = new Array<number>(value.length + 1);
    for (let index = 0; index <= value.length; index++) map[index] = index;
    return { folded: foldLatin(value), map };
  }
  let folded = '';
  const map: number[] = [];
  for (let index = 0; index < value.length; index++) {
    const piece = value[index]!
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/gu, '')
      .toLowerCase();
    for (const character of piece) {
      folded += character;
      map.push(index);
    }
  }
  map.push(value.length);
  return { folded, map };
}

export function foldName(value: string): string {
  return IDENTITY_FOLD_ALPHABET.test(value) ? foldLatin(value) : foldWithIndex(value).folded;
}

const IDENTITY_FOLD_ALPHABET = /^[\u0000-\u00ff\u2000-\u206f]*$/u;
function foldLatin(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/gu, '').toLowerCase();
}

/** Letras de cualquier alfabeto, para saber si algo cae dentro de una palabra. */
const LETTER = /\p{L}/u;

/** Un nombre de una sola letra coincidiría en todas partes. */
const MIN_NAME_LENGTH = 2;

/**
 * Encuentra cada nombre del reparto dicho en el texto.
 *
 * Dos reglas cargan el peso:
 *
 *   · **El más largo primero.** Con «Roiz» y «Comandante Roiz» en el reparto,
 *     leer el segundo debe dar una mención al comandante, nunca además una
 *     suelta a Roiz dentro de ella.
 *   · **Palabras completas.** «Elena» no dispara dentro de «Elenamar» ni —el
 *     caso que muerde en español— sobre el posesivo «Elenas».
 *
 * Las menciones no se solapan: una vez tomado un tramo, nadie más lo reclama.
 */
export function findEntityMentions(
  text: string,
  catalogue: readonly MentionCandidate[],
): EntityMention[] {
  if (!text.trim() || !catalogue.length) return [];

  const { folded: haystack, map } = foldWithIndex(text);

  // Cada alias entra como una forma más de la misma entidad, y toda la lista
  // se ordena por longitud junta: si no, un alias corto de una entidad podría
  // ganarle a un nombre largo de otra.
  const forms: { entityId: string; name: string; needle: string }[] = [];
  for (const candidate of catalogue) {
    for (const form of [candidate.name, ...(candidate.aliases ?? [])]) {
      const trimmed = form?.trim() ?? '';
      if (trimmed.length < MIN_NAME_LENGTH) continue;
      forms.push({ entityId: candidate.entityId, name: candidate.name, needle: foldName(trimmed) });
    }
  }
  // A homonym is not evidence of identity. Keep longer, unambiguous aliases,
  // but never let input order silently decide which Rosa the writer meant.
  const owners=new Map<string,Set<string>>();
  for(const form of forms){const ids=owners.get(form.needle)??new Set<string>();ids.add(form.entityId);owners.set(form.needle,ids);}
  const ambiguous=new Set([...owners].filter(([,ids])=>ids.size>1).map(([needle])=>needle));
  forms.sort((a, b) => b.needle.length - a.needle.length);

  const taken: boolean[] = new Array(haystack.length).fill(false);
  const mentions: EntityMention[] = [];

  for (const form of forms) {
    if (!form.needle || ambiguous.has(form.needle)) continue;
    let from = 0;
    for (;;) {
      const at = haystack.indexOf(form.needle, from);
      if (at < 0) break;
      const end = at + form.needle.length;
      from = at + 1;

      if (!isWholeWord(haystack, at, end)) continue;
      if (overlaps(taken, at, end)) continue;

      for (let index = at; index < end; index++) taken[index] = true;
      const start0 = map[at]!;
      const end0 = map[end]!;
      mentions.push({
        entityId: form.entityId,
        name: form.name,
        matched: text.slice(start0, end0),
        start: start0,
        end: end0,
      });
    }
  }

  return mentions.sort((a, b) => a.start - b.start);
}

function isWholeWord(haystack: string, start: number, end: number): boolean {
  const before = start > 0 ? haystack[start - 1]! : '';
  const after = end < haystack.length ? haystack[end]! : '';
  return !LETTER.test(before) && !LETTER.test(after);
}

function overlaps(taken: readonly boolean[], start: number, end: number): boolean {
  for (let index = start; index < end; index++) if (taken[index]) return true;
  return false;
}

/* ══════════════════════════════════════════════════════════════════
   Menciones sin enlazar
   ══════════════════════════════════════════════════════════════════ */

export interface UnlinkedMention {
  readonly entityId: string;
  readonly name: string;
  /** Cuántas veces aparece sin enlazar en este capítulo. */
  readonly count: number;
  /** Las formas concretas que se encontraron: «Roiz», «la capitana». */
  readonly forms: readonly string[];
  /** Una frase de ejemplo, para que el escritor decida sin abrir nada. */
  readonly excerpt: string;
}

/**
 * Lo que el escritor nombró pero no enlazó.
 *
 * Este es el hueco que ciega al motor de continuidad: la revisión solo ve las
 * aristas del grafo, y un personaje nombrado sin `@` no tiene ninguna. Aquí se
 * cierra, y de la única forma honesta — proponiendo, nunca enlazando solo. Un
 * enlace que el escritor no puso es una afirmación sobre su obra, y esas las
 * hace él.
 */
export function findUnlinkedMentions(
  text: string,
  catalogue: readonly MentionCandidate[],
  linkedEntityIds: readonly string[],
): UnlinkedMention[] {
  const linked = new Set(linkedEntityIds);
  const pending = catalogue.filter(candidate => !linked.has(candidate.entityId));
  if (!pending.length) return [];

  const grouped = new Map<string, { name: string; forms: Set<string>; count: number; excerpt: string }>();
  for (const mention of findEntityMentions(text, catalogue)) {
    if(linked.has(mention.entityId))continue;
    const entry = grouped.get(mention.entityId)
      ?? { name: mention.name, forms: new Set<string>(), count: 0, excerpt: '' };
    entry.count++;
    entry.forms.add(mention.matched);
    if (!entry.excerpt) entry.excerpt = excerptAround(text, mention.start, mention.end);
    grouped.set(mention.entityId, entry);
  }

  return [...grouped.entries()]
    .map(([entityId, entry]) => ({
      entityId,
      name: entry.name,
      count: entry.count,
      forms: [...entry.forms],
      excerpt: entry.excerpt,
    }))
    // Lo más repetido primero: enlazar a quien sale doce veces cambia más el
    // grafo que enlazar a quien sale una.
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'es'));
}

/** La frase que contiene la mención, recortada por los bordes. */
function excerptAround(text: string, start: number, end: number, radius = 60): string {
  const from = Math.max(0, start - radius);
  const to = Math.min(text.length, end + radius);
  const slice = text.slice(from, to).replace(/\s+/gu, ' ').trim();
  return `${from > 0 ? '…' : ''}${slice}${to < text.length ? '…' : ''}`;
}
