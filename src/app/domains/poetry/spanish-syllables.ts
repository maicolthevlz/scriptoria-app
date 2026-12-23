/**
 * Sílabas y acento en castellano.
 *
 * La base de todo lo demás: sin partir bien una palabra no hay métrica, y sin
 * saber dónde cae el acento no hay ni ley del acento final ni rima.
 *
 * Las reglas están fijadas desde hace siglos y son enteramente calculables —
 * por eso merece la pena hacerlo bien y no a ojo. Ninguna herramienta pensada
 * en inglés hace esto, porque en inglés no se puede: su silabeo depende del
 * diccionario. En español depende de la ortografía, y la ortografía la tenemos
 * delante.
 */

/** Vocales fuertes (abiertas). Con tilde siguen siendo fuertes. */
const FUERTES = new Set([...'aeoáéó']);
/** Vocales débiles (cerradas) sin tilde. Con tilde rompen diptongo. */
const DEBILES = new Set([...'iuü']);
/** Débiles acentuadas: siempre hacen hiato. */
const DEBILES_TONICAS = new Set([...'íú']);

const VOCALES = new Set([...FUERTES, ...DEBILES, ...DEBILES_TONICAS]);
const CON_TILDE = new Set([...'áéíóú']);

/** Dígrafos que nunca se separan: son un solo sonido. */
const DIGRAFOS = ['ch', 'll', 'rr'];

/**
 * Grupos consonánticos inseparables.
 *
 * Van juntos a la sílaba siguiente: «a-brir», no «ab-rir». La lista es cerrada
 * y no admite excepciones — salvo la que sí las admite: «tl», que en España se
 * separa («at-las») y en México no («a-tlas»). Aquí se separa, que es la norma
 * general del español y la que enseña la RAE.
 */
const INSEPARABLES = new Set([
  'pr', 'br', 'fr', 'tr', 'dr', 'cr', 'gr',
  'pl', 'bl', 'fl', 'cl', 'gl',
]);

export type WordStress = 'AGUDA' | 'LLANA' | 'ESDRUJULA';

export interface WordScan {
  readonly syllables: readonly string[];
  /** Índice de la sílaba tónica dentro de `syllables`. */
  readonly stressIndex: number;
  readonly stress: WordStress;
}

export function isVowel(character: string): boolean {
  return VOCALES.has(character);
}

/**
 * Cuál de las vocales de una sílaba lleva el acento.
 *
 * En un diptongo no suenan las dos igual: en «vien» el acento cae en la `e`,
 * no en la `i`. Importa para la rima, que empieza en la vocal tónica — sin
 * esto, «viento» rimaría en «iento» y no encontraría a «lamento».
 *
 * Devuelve el índice dentro de la sílaba, o -1 si no hay ninguna vocal.
 */
export function stressedVowelIndex(syllable: string): number {
  const letras = [...syllable];

  // La tilde manda, como siempre.
  const conTilde = letras.findIndex(letra => CON_TILDE.has(letra));
  if (conTilde >= 0) return conTilde;

  const vocales = letras
    .map((letra, at) => ({ letra, at }))
    .filter(item => VOCALES.has(item.letra));
  if (!vocales.length) return -1;
  if (vocales.length === 1) return vocales[0]!.at;

  // Diptongo de fuerte y débil: manda la fuerte.
  const fuerte = vocales.find(item => FUERTES.has(item.letra));
  if (fuerte) return fuerte.at;

  // Dos débiles («ciu-dad», «cui-do»): manda la segunda.
  return vocales[vocales.length - 1]!.at;
}

/**
 * Si esta letra vale como vocal al **final** de palabra, para la sinalefa.
 *
 * La `y` suena /i/ ahí: «hay un» y «rey_arturo» hacen sinalefa igual que
 * cualquier vocal, y la conjunción «y» es ella misma una vocal. En cambio no
 * cuenta como vocal para el silabeo ni para el acento — «ma-mey» es aguda
 * justamente porque la `y` no cierra sílaba como vocal.
 */
export function isFinalVowelSound(character: string): boolean {
  return VOCALES.has(character) || character === 'y';
}

/** Quita la tilde pero deja la eñe y la diéresis, que no son acento. */
export function stripAccent(character: string): string {
  const mapa: Record<string, string> = { á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u' };
  return mapa[character] ?? character;
}

/**
 * Si dos vocales seguidas forman diptongo (una sílaba) o hiato (dos).
 *
 * Diptongo: fuerte + débil átona, o dos débiles distintas. Todo lo demás es
 * hiato — dos fuertes juntas nunca caben en la misma sílaba, y una débil con
 * tilde rompe el diptongo por definición («rí-o», no «rio»).
 */
export function formsDiphthong(first: string, second: string): boolean {
  if (DEBILES_TONICAS.has(first) || DEBILES_TONICAS.has(second)) return false;
  if (FUERTES.has(first) && FUERTES.has(second)) return false;
  if (DEBILES.has(first) && DEBILES.has(second)) return first !== second;
  return true;
}

/** Normaliza para trabajar: minúsculas y sin nada que no sea letra o tilde. */
export function cleanWord(word: string): string {
  return word
    .toLowerCase()
    .normalize('NFC')
    .replace(/[^a-záéíóúüñ]/gu, '');
}

/**
 * Parte una palabra en sílabas ortográficas.
 *
 * El método es el clásico: se localizan los núcleos vocálicos —agrupando los
 * diptongos— y luego se reparten las consonantes que quedan entre medias según
 * cuántas haya.
 */
export function syllabify(rawWord: string): string[] {
  const word = cleanWord(rawWord);
  if (!word) return [];

  // 1. Los núcleos: dónde empieza y acaba cada grupo de vocales que suena junto.
  const nucleos: { from: number; to: number }[] = [];
  for (let at = 0; at < word.length; at++) {
    if (!isVowel(word[at]!)) continue;
    const from = at;
    while (at + 1 < word.length && isVowel(word[at + 1]!) && formsDiphthong(word[at]!, word[at + 1]!)) {
      at++;
    }
    nucleos.push({ from, to: at });
  }
  if (!nucleos.length) return [word];

  // 2. Los cortes: uno entre cada par de núcleos consecutivos.
  const cortes: number[] = [];
  for (let at = 0; at + 1 < nucleos.length; at++) {
    cortes.push(cutBetween(word, nucleos[at]!.to, nucleos[at + 1]!.from));
  }

  const partes: string[] = [];
  let inicio = 0;
  for (const corte of cortes) {
    partes.push(word.slice(inicio, corte));
    inicio = corte;
  }
  partes.push(word.slice(inicio));
  return partes.filter(Boolean);
}

/**
 * Dónde cortar entre dos núcleos vocálicos.
 *
 * `endOfVowel` es la última vocal del núcleo anterior y `startOfNext` la
 * primera del siguiente; entre medias van 0..n consonantes.
 */
function cutBetween(word: string, endOfVowel: number, startOfNext: number): number {
  const consonantes = word.slice(endOfVowel + 1, startOfNext);
  const cuantas = consonantes.length;

  // Sin consonantes: el corte va justo entre las dos vocales (hiato).
  if (cuantas === 0) return startOfNext;

  // Una sola: pasa entera a la sílaba siguiente. «ca-sa».
  if (cuantas === 1) return startOfNext - 1;

  // Dos: juntas si son dígrafo o grupo inseparable; si no, una a cada lado.
  if (cuantas === 2) {
    return staysTogether(consonantes) ? startOfNext - 2 : startOfNext - 1;
  }

  // Tres: si las dos últimas van juntas, solo la primera cierra la sílaba
  // anterior («ex-pli-car»); si no, las dos primeras la cierran («ins-tan-te»).
  if (cuantas === 3) {
    return staysTogether(consonantes.slice(1)) ? startOfNext - 2 : startOfNext - 1;
  }

  // Cuatro o más: dos y dos. «abs-trac-to».
  return startOfNext - 2;
}

function staysTogether(pair: string): boolean {
  return DIGRAFOS.includes(pair) || INSEPARABLES.has(pair);
}

/**
 * Dónde cae el acento de una palabra, y cómo se llama por ello.
 *
 * Primero manda la tilde, que para eso está. Sin tilde valen las reglas de
 * siempre: palabra acabada en vocal, `n` o `s` es llana; cualquier otra, aguda.
 */
export function scanWord(rawWord: string): WordScan {
  const syllables = syllabify(rawWord);
  if (!syllables.length) return { syllables: [], stressIndex: -1, stress: 'LLANA' };

  const conTilde = syllables.findIndex(silaba => [...silaba].some(letra => CON_TILDE.has(letra)));
  const stressIndex = conTilde >= 0 ? conTilde : defaultStress(syllables);

  const desdeElFinal = syllables.length - 1 - stressIndex;
  const stress: WordStress = desdeElFinal === 0 ? 'AGUDA' : desdeElFinal === 1 ? 'LLANA' : 'ESDRUJULA';
  return { syllables, stressIndex, stress };
}

function defaultStress(syllables: readonly string[]): number {
  if (syllables.length === 1) return 0;
  const ultima = syllables[syllables.length - 1]!;
  const final = ultima[ultima.length - 1] ?? '';
  // Vocal, `n` o `s` → llana. Ojo con la `y` final: «ma-mey» es aguda, y por
  // eso la `y` no cuenta como vocal a estos efectos.
  const esLlana = isVowel(final) || final === 'n' || final === 's';
  return esLlana ? syllables.length - 2 : syllables.length - 1;
}

/**
 * Las palabras átonas, que no llevan acento propio en el verso.
 *
 * Importa para la rima y para saber cómo acaba un verso: «de la mar» acaba en
 * palabra tónica aguda, pero «vino a por él» acaba en un pronombre que sí lo
 * es. Artículos, preposiciones, conjunciones y posesivos átonos no cuentan
 * como cima acentual.
 */
export const ATONAS: ReadonlySet<string> = new Set([
  'el', 'la', 'los', 'las', 'lo', 'un', 'una', 'unos', 'unas',
  'de', 'a', 'ante', 'bajo', 'con', 'contra', 'desde', 'en', 'entre',
  'hacia', 'hasta', 'para', 'por', 'segun', 'según', 'sin', 'sobre', 'tras',
  'y', 'e', 'o', 'u', 'ni', 'que', 'si', 'como', 'cuando', 'donde', 'pues',
  'mi', 'tu', 'su', 'mis', 'tus', 'sus', 'nuestro', 'nuestra', 'vuestro', 'vuestra',
  'me', 'te', 'se', 'nos', 'os', 'le', 'les',
]);

export function isUnstressedWord(word: string): boolean {
  return ATONAS.has(cleanWord(word));
}
