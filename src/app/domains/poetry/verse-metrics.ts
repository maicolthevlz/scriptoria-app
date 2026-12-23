import {
  WordStress,
  cleanWord,
  isFinalVowelSound,
  isUnstressedWord,
  isVowel,
  scanWord,
  stressedVowelIndex,
  stripAccent,
  syllabify,
} from './spanish-syllables';

/**
 * La medida del verso castellano.
 *
 * Scriptoria mide todo en palabras y minutos de lectura a 220 ppm. A una
 * novela eso le sirve; a un poema le dice «142 palabras · 1 min», que no es
 * poco útil sino directamente otra cosa. Un poema se mide en **versos y
 * sílabas métricas**, y esas dos no son las sílabas que se escriben.
 *
 * Tres reglas separan lo escrito de lo medido, y son las tres calculables:
 *
 * **Sinalefa.** Vocal final de palabra y vocal inicial de la siguiente se
 * funden en una sola sílaba métrica. «Cuando_a mirar» son cinco, no seis. Sin
 * esto ningún endecasílabo cuenta once, y es exactamente donde fallan las
 * herramientas que cuentan sílabas ortográficas y ya.
 *
 * **Ley del acento final.** Si el verso acaba en palabra aguda se suma una
 * sílaba; si acaba en esdrújula se resta. Un octosílabo acabado en «cantó»
 * tiene siete sílabas escritas.
 *
 * **La rima empieza en la tónica.** No en la última sílaba: desde la última
 * vocal acentuada hasta el final.
 *
 * Todo puro y síncrono, como los demás motores.
 */

export type VerseEnding = WordStress;
export type RhymeKind = 'CONSONANTE' | 'ASONANTE';

export interface VerseScan {
  /** El verso tal cual, recortado. */
  readonly line: string;
  /** Sílabas contadas ya con sinalefa, antes de la ley del acento final. */
  readonly rawSyllables: number;
  /** La medida de verdad: la que decide si es un endecasílabo. */
  readonly metre: number;
  /** Cómo acaba: aguda suma, esdrújula resta. */
  readonly ending: VerseEnding;
  /** Cuántas sinalefas se aplicaron; útil para explicar la cuenta. */
  readonly sinalefas: number;
  /** Desde la última vocal tónica, con consonantes: rima consonante. */
  readonly rhymeConsonant: string;
  /** Lo mismo, solo vocales: rima asonante. */
  readonly rhymeAssonant: string;
}

/**
 * Cómo se llama cada medida.
 *
 * Decirle a un poeta «endecasílabo» en vez de «11» es la diferencia entre una
 * herramienta que entiende lo que tiene delante y una que sabe contar.
 */
const NOMBRES: Readonly<Record<number, string>> = {
  2: 'bisílabo', 3: 'trisílabo', 4: 'tetrasílabo', 5: 'pentasílabo',
  6: 'hexasílabo', 7: 'heptasílabo', 8: 'octosílabo', 9: 'eneasílabo',
  10: 'decasílabo', 11: 'endecasílabo', 12: 'dodecasílabo',
  13: 'tridecasílabo', 14: 'alejandrino',
};

export function metreName(metre: number): string {
  if (metre <= 0) return '';
  return NOMBRES[metre] ?? `${metre} sílabas`;
}

/**
 * Arte menor hasta ocho, arte mayor de nueve en adelante.
 *
 * No es una etiqueta decorativa: marca dos tradiciones distintas —el romance y
 * la copla frente al soneto y la silva— y quien escribe sabe en cuál está.
 */
export function metreRange(metre: number): 'MENOR' | 'MAYOR' | '' {
  if (metre <= 0) return '';
  return metre <= 8 ? 'MENOR' : 'MAYOR';
}

/** Separa el verso en palabras, quedándose solo con las que tienen letras. */
function words(line: string): string[] {
  return line.split(/[\s—–-]+/u).map(cleanWord).filter(Boolean);
}

/**
 * Si entre dos palabras hay sinalefa.
 *
 * La primera ha de acabar en vocal y la segunda empezar por vocal — o por
 * `h`, que no suena y por tanto no estorba: «la hora» se mide como una sola
 * sílaba en «la_ho».
 */
function joins(previous: string, next: string): boolean {
  // `isFinalVowelSound` y no `isVowel`: la `y` final suena /i/ y hace sinalefa
  // como cualquier vocal. Sin esto «y a ver los pasos…» sale de doce sílabas y
  // deja de ser un endecasílabo.
  const final = previous[previous.length - 1] ?? '';
  if (!isFinalVowelSound(final)) return false;
  const inicio = next.startsWith('h') ? next[1] ?? '' : next[0] ?? '';
  return isVowel(inicio);
}

/** Mide un verso entero. */
export function scanVerse(rawLine: string): VerseScan {
  const line = rawLine.trim();
  const palabras = words(line);

  if (!palabras.length) {
    return {
      line, rawSyllables: 0, metre: 0, ending: 'LLANA',
      sinalefas: 0, rhymeConsonant: '', rhymeAssonant: '',
    };
  }

  let sueltas = 0;
  let sinalefas = 0;
  for (let at = 0; at < palabras.length; at++) {
    sueltas += syllabify(palabras[at]!).length;
    if (at > 0 && joins(palabras[at - 1]!, palabras[at]!)) sinalefas++;
  }
  const rawSyllables = sueltas - sinalefas;

  // La ley del acento final mira la última palabra con acento propio: un verso
  // que acabe en «de» o «la» se apoya en la anterior.
  const ultimaTonica = lastStressedWord(palabras);
  const ending = scanWord(ultimaTonica).stress;
  const ajuste = ending === 'AGUDA' ? 1 : ending === 'ESDRUJULA' ? -1 : 0;

  return {
    line,
    rawSyllables,
    metre: Math.max(0, rawSyllables + ajuste),
    ending,
    sinalefas,
    rhymeConsonant: rhymeKey(ultimaTonica, 'CONSONANTE'),
    rhymeAssonant: rhymeKey(ultimaTonica, 'ASONANTE'),
  };
}

/**
 * La última palabra del verso que lleva acento propio.
 *
 * Si todas son átonas —un verso que sea solo «de la» y poco más— se usa la
 * última de todas: mejor medir algo que no medir nada.
 */
function lastStressedWord(palabras: readonly string[]): string {
  for (let at = palabras.length - 1; at >= 0; at--) {
    if (!isUnstressedWord(palabras[at]!)) return palabras[at]!;
  }
  return palabras[palabras.length - 1]!;
}

/**
 * La clave de rima de una palabra: desde su vocal tónica hasta el final.
 *
 * En consonante cuentan todas las letras; en asonante solo las vocales. Y hay
 * una particularidad que casi nadie implementa: en la rima asonante de las
 * **esdrújulas** solo cuentan la primera y la última vocal — «pájaro» rima con
 * «cántaro» porque las dos hacen á-o, saltándose la del medio. («Ánfora» no
 * entra en ese grupo: es á-o-a y rima con «lágrima».)
 */
export function rhymeKey(rawWord: string, kind: RhymeKind): string {
  const { syllables, stressIndex } = scanWord(rawWord);
  if (!syllables.length || stressIndex < 0) return '';

  // Desde la vocal TÓNICA de la sílaba acentuada, no desde la primera que
  // aparezca: en «viento» la rima empieza en la `e` de «vien», no en la `i`.
  const tonica = syllables[stressIndex]!;
  const dentro = stressedVowelIndex(tonica);
  if (dentro < 0) return '';

  const desdeTonica = tonica.slice(dentro) + syllables.slice(stressIndex + 1).join('');
  const cola = [...desdeTonica].map(stripAccent);

  if (kind === 'CONSONANTE') {
    // La rima no distingue b de v ni g de j ante e/i, pero sí conserva el
    // resto: normalizar de más convertiría la consonante en asonante.
    return cola.join('');
  }

  const vocales = cola.filter(isVowel);
  // Esdrújula: la vocal del medio no rima. Son tres o más y se toman los extremos.
  const esEsdrujula = syllables.length - 1 - stressIndex >= 2;
  return esEsdrujula && vocales.length > 2
    ? `${vocales[0]}${vocales[vocales.length - 1]}`
    : vocales.join('');
}

/** Si dos versos riman, y de qué manera. */
export function rhymesWith(first: VerseScan, second: VerseScan): RhymeKind | null {
  if (!first.rhymeConsonant || !second.rhymeConsonant) return null;
  if (first.rhymeConsonant === second.rhymeConsonant) return 'CONSONANTE';
  if (first.rhymeAssonant === second.rhymeAssonant) return 'ASONANTE';
  return null;
}

export interface PoemScan {
  readonly verses: readonly VerseScan[];
  /** Versos con contenido, sin contar los blancos que separan estrofas. */
  readonly verseCount: number;
  readonly stanzaCount: number;
  /** La medida que más se repite: el metro al que tiende el poema. */
  readonly dominantMetre: number;
  /** Versos que se salen de esa medida. */
  readonly offMetre: readonly VerseScan[];
  /** El esquema en letras: `ABBA`, `abab`… Mayúscula en arte mayor. */
  readonly rhymeScheme: string;
}

/**
 * Mide un poema entero.
 *
 * Las líneas en blanco separan estrofas y no cuentan como verso. El metro
 * dominante se saca por mayoría, no por la primera línea: quien escribe puede
 * arrancar tanteando y asentarse después.
 */
export function scanPoem(text: string): PoemScan {
  const lineas = text.split('\n');
  const verses: VerseScan[] = [];
  let stanzaCount = 0;
  let dentroDeEstrofa = false;

  for (const linea of lineas) {
    if (!linea.trim()) { dentroDeEstrofa = false; continue; }
    if (!dentroDeEstrofa) { stanzaCount++; dentroDeEstrofa = true; }
    verses.push(scanVerse(linea));
  }

  const cuenta = new Map<number, number>();
  for (const verso of verses) {
    if (verso.metre > 0) cuenta.set(verso.metre, (cuenta.get(verso.metre) ?? 0) + 1);
  }
  const dominantMetre = [...cuenta.entries()]
    .sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? 0;

  return {
    verses,
    verseCount: verses.length,
    stanzaCount,
    dominantMetre,
    offMetre: verses.filter(verso => verso.metre > 0 && verso.metre !== dominantMetre),
    rhymeScheme: rhymeScheme(verses),
  };
}

/**
 * El esquema de rima en letras.
 *
 * Cada sonido nuevo recibe la siguiente letra; los que repiten reutilizan la
 * suya. Mayúscula para arte mayor y minúscula para arte menor, que es como se
 * anota de toda la vida — así un soneto sale `ABBA ABBA` y un romance `abcb`.
 * Un verso suelto, sin pareja, se marca con guion.
 */
function rhymeScheme(verses: readonly VerseScan[]): string {
  const letras = 'abcdefghijklmnopqrstuvwxyz';
  const asignadas = new Map<string, string>();
  const salida: string[] = [];

  for (const verso of verses) {
    if (!verso.rhymeAssonant) { salida.push('-'); continue; }
    // Se agrupa por rima consonante cuando la hay; sirve para las dos, porque
    // dos versos con la misma consonante comparten también la asonante.
    const clave = verso.rhymeConsonant;
    let letra = asignadas.get(clave);
    if (!letra) {
      letra = letras[asignadas.size] ?? '?';
      asignadas.set(clave, letra);
    }
    salida.push(metreRange(verso.metre) === 'MAYOR' ? letra.toUpperCase() : letra);
  }

  return salida.join('');
}
