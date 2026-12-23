/**
 * El gancho de continuidad: «¿qué pasa después?».
 *
 * La razón por la que alguien no vuelve mañana no suele ser que se le olvide.
 * Es que abrir el documento y encontrarse el cursor parpadeando al final de un
 * párrafo terminado cuesta más que no abrirlo. La página en blanco no está al
 * principio del libro: está al principio de cada sesión.
 *
 * Así que al cerrar se pide **una línea** —no un plan, no un esquema— y al
 * volver esa línea está arriba, delante del sitio donde continúa el texto.
 * Hemingway lo decía de otra forma: parar cuando sabes lo que viene después.
 *
 * Aquí solo están las decisiones, que son cuatro:
 *
 * - **Una línea, no una página.** Se corta a 280 caracteres. Quien quiera
 *   escribir un plan tiene el documento entero para eso.
 * - **No se pregunta siempre.** Después de tres palabras no hay sesión de la
 *   que continuar, y preguntar convierte el gesto en un formulario.
 * - **Caduca.** Una nota de hace dos meses no es un gancho, es un fantasma.
 * - **Desaparece sola cuando ya se usó.** Si lo que decía la nota ya está
 *   escrito, seguir enseñándola es pedirle al escritor que la cierre a mano.
 */

/** Una línea. Lo que cabe en un vistazo antes de empezar a escribir. */
export const NOTE_MAX_LENGTH = 280;

/** Palabras mínimas de la sesión para que preguntar tenga sentido. */
export const NOTE_MIN_SESSION_WORDS = 50;

/** A partir de aquí la nota estorba más de lo que ayuda. */
export const NOTE_EXPIRY_DAYS = 30;

/** Lo que se compara contra el texto para saber si ya se escribió. */
const MATCH_PREFIX = 40;

export interface ContinuityNote {
  readonly documentId: string;
  readonly text: string;
  /** Época en milisegundos. */
  readonly savedAt: number;
}

/**
 * Deja la nota en una línea.
 *
 * Los saltos se colapsan a propósito: quien pega tres párrafos en el campo no
 * quiere tres párrafos flotando sobre el editor mañana, quiere acordarse de
 * por dónde iba.
 */
export function normalizeNote(raw: string): string {
  return raw
    .replace(/\s+/gu, ' ')
    .trim()
    .slice(0, NOTE_MAX_LENGTH);
}

/**
 * Si toca preguntar al cerrar la sesión.
 *
 * No se pregunta cuando apenas se escribió —no hay hilo que retomar— ni
 * cuando ya hay una nota que el escritor no ha usado: repetir la pregunta
 * sobre una respuesta que sigue ahí es no escuchar.
 */
export function shouldAskForNote(input: {
  readonly words: number;
  readonly hasNote: boolean;
}): boolean {
  return !input.hasNote && input.words >= NOTE_MIN_SESSION_WORDS;
}

export function isExpired(note: ContinuityNote, now: number): boolean {
  return now - note.savedAt > NOTE_EXPIRY_DAYS * 24 * 60 * 60 * 1000;
}

/**
 * Si el texto del documento ya contiene lo que decía la nota.
 *
 * Se compara el principio y no la nota entera: nadie transcribe literalmente
 * lo que se apuntó, pero quien retoma «Camila abre la puerta del fondo» suele
 * empezar por ahí. Comparar el todo no encontraría nunca nada.
 */
export function alreadyWritten(note: ContinuityNote, documentText: string): boolean {
  const needle = fold(note.text).slice(0, MATCH_PREFIX);
  if (needle.length < 12) return false;
  return fold(documentText).includes(needle);
}

/**
 * La nota que se debe enseñar al abrir, o nada.
 *
 * Un solo sitio decide, para que la interfaz no tenga que acordarse de las
 * tres razones por las que una nota deja de valer.
 */
export function noteToShow(
  note: ContinuityNote | null,
  now: number,
  documentText: string,
): ContinuityNote | null {
  if (!note || !note.text) return null;
  if (isExpired(note, now)) return null;
  if (alreadyWritten(note, documentText)) return null;
  return note;
}

/**
 * Minúsculas, sin acentos y sin puntuación: se compara la intención, no la
 * ortografía. `̀-ͯ` es el bloque de diacríticos que deja `NFD` al
 * separar la tilde de la letra.
 */
function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/gu, ' ')
    .trim();
}
