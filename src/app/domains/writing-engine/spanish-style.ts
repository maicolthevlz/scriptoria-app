/**
 * El corrector de estilo español que no existe.
 *
 * Grammarly, ProWritingAid y Hemingway están pensados en inglés; su español es
 * una capa traducida por encima. Por eso no ven **dequeísmo**, que es el error
 * más extendido del idioma, ni **queísmo**, que es su reverso, ni saben que
 * «me di cuenta que» le falta una preposición.
 *
 * Todo lo de aquí se calcula con listas cerradas y ventanas de palabras: sin
 * análisis sintáctico, sin red, sin modelo. Eso limita lo que se puede decir
 * —y por eso las listas son cortas y conservadoras— pero garantiza que lo que
 * se diga sea cierto. Un corrector que se equivoca una vez ya no se usa nunca
 * más, y entonces no corrige nada.
 */

export type StyleIssueKind =
  /** «Pienso de que»: sobra la preposición. */
  | 'DEQUEISMO'
  /** «Me di cuenta que»: falta la preposición. */
  | 'QUEISMO'
  /** Tres o más «que» en la misma frase. */
  | 'QUE_CHAIN'
  /** «Vio que», «sintió que»: el filtro aleja al lector de la escena. */
  | 'FILTER_VERB'
  /** La misma palabra distintiva, dos veces demasiado cerca. */
  | 'ECHO';

export interface StyleIssue {
  readonly kind: StyleIssueKind;
  /** Posición en el texto original, para poder ir. */
  readonly at: number;
  /** Lo que se encontró, tal cual. */
  readonly found: string;
  readonly message: string;
}

/**
 * Verbos que nunca llevan «de» delante de «que».
 *
 * Lista corta a propósito. Hay verbos que admiten las dos formas cambiando de
 * sentido —«informar que» e «informar de que» son ambos correctos— y meterlos
 * aquí convertiría el aviso en ruido. Solo entra lo que es indiscutible.
 */
const SIN_DE: readonly string[] = [
  'pienso', 'piensa', 'piensan', 'pensaba', 'pensó', 'pensar',
  'creo', 'cree', 'creen', 'creía', 'creyó', 'creer',
  'opino', 'opina', 'opinaba',
  'considero', 'considera', 'consideraba',
  'digo', 'dice', 'dicen', 'decía', 'dijo', 'decir',
  'supongo', 'supone', 'suponía',
  'imagino', 'imagina', 'imaginaba',
  'sospecho', 'sospecha', 'sospechaba',
  'afirmo', 'afirma', 'afirmaba', 'afirmó',
  'aseguro', 'asegura', 'aseguraba', 'aseguró',
  'niego', 'niega', 'negaba', 'negó',
  'resulta', 'resultaba', 'resultó',
  'parece', 'parecía', 'pareció',
  'temo', 'teme', 'temía',
  'sé', 'sabe', 'saben', 'sabía', 'supo',
];

/**
 * Expresiones a las que sí les falta el «de».
 *
 * «Darse cuenta que» es, con diferencia, el queísmo más frecuente del español
 * escrito. Todas las de esta lista rigen preposición sin excepción.
 */
const CON_DE: readonly { form: string; label: string }[] = [
  { form: 'cuenta', label: 'darse cuenta de que' },
  { form: 'acuerdo', label: 'acordarse de que' },
  { form: 'acuerda', label: 'acordarse de que' },
  { form: 'acordaba', label: 'acordarse de que' },
  { form: 'alegro', label: 'alegrarse de que' },
  { form: 'alegra', label: 'alegrarse de que' },
  { form: 'olvido', label: 'olvidarse de que' },
  { form: 'olvida', label: 'olvidarse de que' },
  { form: 'seguro', label: 'estar seguro de que' },
  { form: 'segura', label: 'estar segura de que' },
  { form: 'convenció', label: 'convencerse de que' },
  { form: 'enteró', label: 'enterarse de que' },
  { form: 'entera', label: 'enterarse de que' },
  { form: 'queja', label: 'quejarse de que' },
  { form: 'quejaba', label: 'quejarse de que' },
  { form: 'arrepiente', label: 'arrepentirse de que' },
  { form: 'percató', label: 'percatarse de que' },
  { form: 'trata', label: 'tratarse de que' },
  { form: 'encarga', label: 'encargarse de que' },
  { form: 'ocupa', label: 'ocuparse de que' },
  { form: 'pesar', label: 'a pesar de que' },
];

/**
 * Verbos de filtro.
 *
 * «Vio que la puerta se abría» pone una cámara entre el lector y la puerta.
 * «La puerta se abrió» lo deja dentro. No es un error —a veces el filtro es
 * justo lo que la escena pide— pero acumularlos apaga toda la prosa, y es de
 * las cosas que uno no ve en su propio texto.
 */
const FILTROS: readonly string[] = [
  'vio que', 'veía que', 've que',
  'oyó que', 'oía que', 'oye que',
  'sintió que', 'sentía que', 'siente que',
  'notó que', 'notaba que',
  'observó que', 'observaba que',
  'percibió que', 'percibía que',
  'escuchó que', 'escuchaba que',
  'supo que', 'sabía que',
  'pensó que', 'pensaba que',
];

/** Cuántos «que» en una frase empiezan a estorbar. */
export const MAX_QUE_PER_SENTENCE = 3;

/**
 * Ventana del eco, en palabras.
 *
 * Cuarenta es aproximadamente un párrafo corto. Repetir «penumbra» dos veces
 * en ese espacio se nota al leer en voz alta; a cien palabras de distancia ya
 * no. Esto es lo único de aquí que no es una regla sino un umbral, y por eso
 * solo mira palabras largas y poco comunes.
 */
export const ECHO_WINDOW = 40;
/** Por debajo de esta longitud, una palabra repetida no canta. */
const ECHO_MIN_LENGTH = 7;

/**
 * Palabras largas que se repiten sin molestar.
 *
 * Los nombres propios se repiten por necesidad y los verbos auxiliares por
 * gramática. Señalarlos sería pedirle al escritor que evite decir «entonces».
 */
const ECHO_IGNORE: ReadonlySet<string> = new Set([
  'entonces', 'mientras', 'tampoco', 'siempre', 'después', 'delante', 'detrás',
  'aunque', 'porque', 'cuando', 'todavía', 'apenas', 'incluso', 'realmente',
  'estaba', 'estaban', 'habían', 'hubiera', 'podría', 'debería', 'tendría',
]);

const fold = (value: string) =>
  value.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/gu, '');

/** Revisa un texto y devuelve lo que de verdad se puede afirmar. */
export function reviewStyle(text: string): StyleIssue[] {
  if (!text.trim()) return [];
  return [
    ...findDequeismo(text),
    ...findQueismo(text),
    ...findQueChains(text),
    ...findFilters(text),
    ...findEchoes(text),
  ].sort((a, b) => a.at - b.at);
}

function findDequeismo(text: string): StyleIssue[] {
  const out: StyleIssue[] = [];
  const patron = /\b([\p{L}]+)\s+de\s+que\b/giu;
  for (const match of text.matchAll(patron)) {
    const verbo = fold(match[1]!);
    if (!SIN_DE.some(item => fold(item) === verbo)) continue;
    out.push({
      kind: 'DEQUEISMO',
      at: match.index!,
      found: match[0],
      message: `«${match[0].trim()}» lleva un «de» de más: se dice «${match[1]} que».`,
    });
  }
  return out;
}

function findQueismo(text: string): StyleIssue[] {
  const out: StyleIssue[] = [];
  // «que» precedido de la forma que rige preposición, sin «de» entre medias.
  const patron = /\b([\p{L}]+)\s+que\b/giu;
  for (const match of text.matchAll(patron)) {
    const previa = fold(match[1]!);
    const regida = CON_DE.find(item => fold(item.form) === previa);
    if (!regida) continue;
    out.push({
      kind: 'QUEISMO',
      at: match.index!,
      found: match[0],
      message: `A «${match[0].trim()}» le falta la preposición: se dice «${regida.label}».`,
    });
  }
  return out;
}

function findQueChains(text: string): StyleIssue[] {
  const out: StyleIssue[] = [];
  let offset = 0;
  for (const frase of text.split(/(?<=[.!?…])\s+/u)) {
    const cuantos = (frase.match(/\bque\b/giu) ?? []).length;
    if (cuantos >= MAX_QUE_PER_SENTENCE) {
      out.push({
        kind: 'QUE_CHAIN',
        at: offset,
        found: frase.slice(0, 60),
        message: `${cuantos} veces «que» en la misma frase. Suele deshacerse partiéndola en dos.`,
      });
    }
    offset += frase.length + 1;
  }
  return out;
}

function findFilters(text: string): StyleIssue[] {
  const out: StyleIssue[] = [];
  const plano = fold(text);
  for (const filtro of FILTROS) {
    const aguja = fold(filtro);
    let desde = 0;
    for (;;) {
      const at = plano.indexOf(aguja, desde);
      if (at < 0) break;
      // Solo si empieza en frontera de palabra: «previo que» no es «vio que».
      const anterior = at > 0 ? plano[at - 1]! : ' ';
      if (!/[\p{L}]/u.test(anterior)) {
        out.push({
          kind: 'FILTER_VERB',
          at,
          found: text.slice(at, at + filtro.length),
          message: `«${filtro}» pone una cámara entre el lector y la escena.`,
        });
      }
      desde = at + aguja.length;
    }
  }
  return out;
}

function findEchoes(text: string): StyleIssue[] {
  const out: StyleIssue[] = [];
  const palabras = [...text.matchAll(/\p{L}[\p{L}̀-ͯ']*/gu)];
  const visto = new Map<string, number>();

  palabras.forEach((match, index) => {
    const bruta = match[0];
    if (bruta.length < ECHO_MIN_LENGTH) return;
    const clave = fold(bruta);
    if (ECHO_IGNORE.has(clave)) return;
    // Un nombre propio se repite porque hace falta: Elena tiene que poder
    // llamarse Elena. Se reconoce por la mayúscula **en mitad de frase**, que
    // es donde un sustantivo común no la lleva.
    //
    // Mirar solo «no es la primera palabra del texto» no bastaba: una palabra
    // corriente que abre frase también va en mayúscula, y así «Penumbra…» al
    // empezar un párrafo pasaba por nombre propio y su eco quedaba mudo.
    if (isProperNoun(text, match.index!, bruta)) { visto.set(clave, index); return; }

    const anterior = visto.get(clave);
    if (anterior !== undefined && index - anterior <= ECHO_WINDOW) {
      out.push({
        kind: 'ECHO',
        at: match.index!,
        found: bruta,
        message: `«${bruta}» aparece dos veces en ${index - anterior} palabras.`,
      });
    }
    visto.set(clave, index);
  });

  return out;
}

/**
 * Si esa mayúscula es de nombre propio o solo de principio de frase.
 *
 * Se mira hacia atrás el primer carácter que no sea espacio: si es un punto,
 * una raya de diálogo o el principio del texto, la mayúscula es posicional y
 * no dice nada. En cualquier otro sitio, un sustantivo común iría en minúscula.
 */
function isProperNoun(text: string, at: number, word: string): boolean {
  if (word[0] !== word[0]!.toUpperCase() || word[0] === word[0]!.toLowerCase()) return false;

  let back = at - 1;
  while (back >= 0 && /\s/u.test(text[back]!)) back--;
  if (back < 0) return false;
  return !/[.!?…:—«"'(]/u.test(text[back]!);
}

/**
 * Un resumen en una frase, que es lo que cabe en pantalla.
 *
 * Manda el error de gramática por encima del consejo de estilo: «te falta una
 * preposición» es un hecho, y «tienes muchos filtros» es una opinión sobre tu
 * prosa. Lo primero se corrige, lo segundo se decide.
 */
export function summarizeStyle(issues: readonly StyleIssue[]): string {
  if (!issues.length) return '';

  const orden: readonly StyleIssueKind[] = ['DEQUEISMO', 'QUEISMO', 'QUE_CHAIN', 'ECHO', 'FILTER_VERB'];
  const dominante = orden.find(kind => issues.some(issue => issue.kind === kind))!;
  const delTipo = issues.filter(issue => issue.kind === dominante);

  if (delTipo.length === 1) return delTipo[0]!.message;

  if (dominante === 'FILTER_VERB') {
    return `${delTipo.length} verbos de filtro («${delTipo[0]!.found}»…) alejan al lector de la escena.`;
  }
  if (dominante === 'ECHO') {
    return `${delTipo.length} palabras se repiten muy cerca de sí mismas. La primera: ${delTipo[0]!.message}`;
  }
  return `${delTipo.length} veces: ${delTipo[0]!.message}`;
}
