import {uiText} from '../../shared/i18n/ui-locale';
import { countWords } from '../documents/document.models';
import { metreName, scanPoem } from '../poetry/verse-metrics';
import { WritingProfile } from './writing-engine.models';

/**
 * Qué mide cada formato.
 *
 * Scriptoria contaba palabras y minutos de lectura para todo, a 220 ppm. A una
 * novela eso le vale. A un poema le dice «142 palabras · 1 min», que no es una
 * medida menos precisa sino **otra cosa**: un poema se mide en versos y
 * sílabas. A un guion le dice palabras cuando su unidad es el minuto de
 * pantalla.
 *
 * Cada formato declara aquí su propia lectura. No sustituye a `wordCount` —esa
 * columna sigue en la base y sobre ella corren las metas y el progreso— sino
 * que decide **qué ve quien escribe**, que es donde vive la identidad.
 */

export interface FormatMeasure {
  /** La cifra grande: la unidad propia del formato. */
  readonly primary: string;
  /** Lo que da carácter: metro, esquema, minutos. Vacío si no aplica. */
  readonly detail: string;
  /** Un dato aproximado avisa de que lo es. */
  readonly estimated: boolean;
}

/**
 * Palabras por página de guion.
 *
 * La regla de la industria es «una página, un minuto de pantalla», y una
 * página con formato de guion lleva del orden de ciento noventa palabras entre
 * encabezados, acción y diálogo. Es una aproximación honesta mientras el
 * editor no maqueta bloques de guion de verdad — por eso sale marcada como
 * estimación y no como un dato.
 */
const WORDS_PER_SCREEN_MINUTE = 190;

/** Palabras por minuto de lectura silenciosa, la de siempre para prosa. */
const WORDS_PER_READING_MINUTE = 220;

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

/** La lectura que le corresponde a este formato. */
export function measureFor(
  profile: WritingProfile,
  plainText: string,
  locale = 'es-CO',
): FormatMeasure {
  if (profile === 'POETRY' || profile === 'LYRICS') return verseMeasure(plainText, profile);
  if (profile === 'SCREENPLAY') return screenMeasure(plainText, locale);
  return proseMeasure(plainText, locale);
}

function proseMeasure(plainText: string, locale: string): FormatMeasure {
  const words = countWords(plainText, locale);
  const minutes = words ? Math.max(1, Math.ceil(words / WORDS_PER_READING_MINUTE)) : 0;
  return {
    primary: uiText(words === 1 ? '{p0} palabra' : '{p0} palabras', {p0: words}),
    detail: minutes ? uiText('{p0} min de lectura', {p0: minutes}) : '',
    estimated: false,
  };
}

function screenMeasure(plainText: string, locale: string): FormatMeasure {
  const words = countWords(plainText, locale);
  const minutes = words ? Math.max(1, Math.round(words / WORDS_PER_SCREEN_MINUTE)) : 0;
  return {
    primary: minutes ? uiText('{p0} min de pantalla', {p0: minutes}) : uiText('Sin escenas'),
    detail: uiText(words === 1 ? '{p0} palabra' : '{p0} palabras', {p0: words}),
    // Hasta que el editor maquete bloques de guion, esto sale de una regla de
    // proporción y no de contar páginas. Decirlo es parte del dato.
    estimated: minutes > 0,
  };
}

/**
 * La medida de un poema o una letra.
 *
 * Se dice el metro por su nombre —«endecasílabo», no «11»— porque es como se
 * habla de esto, y se avisa de los versos que se salen solo si el poema tiene
 * una medida a la que salirse. Un poema en verso libre no tiene nada roto.
 */
function verseMeasure(plainText: string, profile: WritingProfile): FormatMeasure {
  const poem = scanPoem(plainText);
  if (!poem.verseCount) {
    return { primary: profile === 'LYRICS' ? 'Sin letra' : 'Sin versos', detail: '', estimated: false };
  }

  const partes: string[] = [];
  if (poem.dominantMetre) partes.push(metreName(poem.dominantMetre));
  // Siempre en plural: la condición ya garantiza dos o más. Tenía aquí un
  // singular que no podía darse nunca, y una rama inalcanzable solo sirve para
  // que una mutación sobreviva sin que nadie sepa por qué.
  if (poem.stanzaCount > 1) {
    partes.push(`${poem.stanzaCount} ${profile === 'LYRICS' ? 'secciones' : 'estrofas'}`);
  }
  // El esquema solo se enseña si es corto: «ABBA» dice algo, cuarenta letras
  // seguidas no las lee nadie.
  if (poem.rhymeScheme.length <= 8 && /[a-z]/i.test(poem.rhymeScheme)) {
    partes.push(poem.rhymeScheme);
  }

  return {
    primary: uiText(poem.verseCount === 1 ? '{p0} verso' : '{p0} versos', {p0: poem.verseCount}),
    detail: partes.join(' · '),
    estimated: false,
  };
}

/**
 * Si un poema mantiene la medida que él mismo se ha puesto.
 *
 * Devuelve vacío cuando no hay nada que decir, que es la mayoría de las veces:
 * en verso libre no hay medida que romper, y con dos o tres versos todavía no
 * hay costumbre. Un aviso que salta antes de tiempo se apaga y ya no vuelve.
 */
export function metreWarning(plainText: string): string {
  const poem = scanPoem(plainText);
  if (poem.verseCount < MIN_VERSES_FOR_METRE || !poem.dominantMetre) return '';

  const dentro = poem.verseCount - poem.offMetre.length;
  // Verso libre: si la medida dominante no la cumple ni la mitad, no hay
  // medida, hay variedad. Avisar ahí sería regañar por escribir sin metro.
  if (dentro * 2 <= poem.verseCount) return '';
  if (!poem.offMetre.length) return '';

  const nombre = metreName(poem.dominantMetre);
  if (poem.offMetre.length === 1) {
    const suelto = poem.offMetre[0]!;
    return `Un verso se sale del ${nombre}: «${recorta(suelto.line)}» mide ${suelto.metre}.`;
  }
  return `${poem.offMetre.length} versos se salen del ${nombre}.`;
}

/** Con menos versos no hay medida que contradecir, solo un comienzo. */
export const MIN_VERSES_FOR_METRE = 4;

function recorta(line: string, max = 42): string {
  const limpio = line.replace(/\s+/gu, ' ').trim();
  return limpio.length > max ? `${limpio.slice(0, max)}…` : limpio;
}
