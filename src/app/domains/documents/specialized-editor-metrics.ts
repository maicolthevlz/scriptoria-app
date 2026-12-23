import type { EditorExperienceKey } from '../writing-engine/editor-experience.models';

/**
 * Las cuentas que cada formato hace de forma distinta.
 *
 * Un novelista cuenta palabras. Un guionista cuenta **minutos de pantalla**, y
 * lo hace con una regla del oficio que tiene décadas: una página de guion
 * formateado es aproximadamente un minuto de metraje. Un autor de manga cuenta
 * páginas. Un podcaster cuenta duración.
 *
 * Decirles a todos «1.240 palabras» es correcto y es inútil: la cifra no
 * responde a la pregunta que cada uno se hace al mirar la pantalla. Esto la
 * traduce.
 *
 * Todo son funciones puras y deterministas: sin red, sin modelo y sin estado.
 * Un escritor sin conexión ve exactamente los mismos números.
 */

/**
 * Palabras por minuto de narración leída en voz alta.
 *
 * 150 es el valor habitual para audiolibro y pódcast narrativo en español;
 * la locución publicitaria corre más y la poesía mucho menos, pero como base
 * para orientar una escaleta es honesta. Es una **estimación declarada**, no
 * una medición del audio real: cuando hay audio adjunto, manda el audio.
 */
export const NARRATION_WORDS_PER_MINUTE = 150;

/**
 * Palabras por página de guion formateado.
 *
 * La regla «una página, un minuto» es del oficio y asume formato estándar
 * (Courier 12, márgenes de guion). En palabras equivale a unas 190 por página,
 * bastante menos que una página de prosa, porque el guion gasta mucho espacio
 * vertical en encabezados y nombres de personaje.
 */
export const SCREENPLAY_WORDS_PER_PAGE = 190;

/** Palabras por página de prosa maquetada. */
export const PROSE_WORDS_PER_PAGE = 250;

/** Palabras por página de manga o cómic: casi todo es imagen. */
export const PANEL_WORDS_PER_PAGE = 60;

function words(text: string): number {
  return (text.match(/[\p{L}\p{N}'’-]+/gu) ?? []).length;
}

/** `MM:SS`, o `H:MM:SS` cuando pasa de la hora. */
export function formatTimecode(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const hours = Math.floor(safe / 3_600);
  const minutes = Math.floor((safe % 3_600) / 60);
  const seconds = safe % 60;
  const pad = (value: number) => String(value).padStart(2, '0');
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
}

/** Segundos que tarda en leerse un texto en voz alta. */
export function narrationSeconds(text: string): number {
  return (words(text) / NARRATION_WORDS_PER_MINUTE) * 60;
}

/**
 * El momento en que empezaría el cue número `index`, si se leyera entero.
 *
 * **No se usa para sembrar el `timing` de un cue**, y conviene explicar por
 * qué, porque parece la aplicación obvia. El editor deja en blanco los tiempos
 * de los cues posteriores al primero, defendido por la prueba «does not invent
 * timestamps for new audio cues after the first start cue». Un `04:32`
 * estimado se lee igual que uno medido sobre el audio real, y quien monta el
 * episodio no puede distinguirlos: un hueco vacío pide que lo rellenen, un
 * número inventado pide que lo crean.
 *
 * Queda disponible para cifras **agregadas y rotuladas como estimación**, que
 * es donde una aproximación informa sin suplantar a una medida.
 */
export function estimateAudioTimecode(texts: readonly string[], index: number): string {
  if (index <= 0) return formatTimecode(0);
  const elapsed = texts.slice(0, index).reduce((total, text) => total + narrationSeconds(text), 0);
  return formatTimecode(elapsed);
}

/** Duración estimada de una escaleta completa. */
export function estimateTotalDuration(texts: readonly string[]): string {
  return formatTimecode(texts.reduce((total, text) => total + narrationSeconds(text), 0));
}

/** Páginas según el formato. Un cómic no se pagina como una novela. */
export function pagesFor(key: EditorExperienceKey, wordCount: number): number {
  const perPage = key === 'SCREENPLAY' || key === 'STAGE_PLAY'
    ? SCREENPLAY_WORDS_PER_PAGE
    : key === 'MANGA' || key === 'COMIC'
      ? PANEL_WORDS_PER_PAGE
      : PROSE_WORDS_PER_PAGE;
  return Math.max(1, Math.ceil(Math.max(0, wordCount) / perPage));
}

/** Minutos de pantalla. Una página de guion, un minuto. */
export function screenMinutes(wordCount: number): number {
  return pagesFor('SCREENPLAY', wordCount);
}

export interface PrimaryMetricInput {
  readonly key: EditorExperienceKey;
  readonly writingProfile?: string;
  readonly wordCount: number;
  readonly verseCount: number;
  readonly panelCount: number;
  /** Textos de los cues, para estimar la duración de una escaleta. */
  readonly cueTexts?: readonly string[];
}

/**
 * La cifra que cada formato quiere ver.
 *
 * Devuelve texto ya formateado porque la unidad forma parte del dato: «12
 * páginas» y «12 minutos» son cosas distintas y mostrarlas como «12» a secas
 * obligaría a la interfaz a saber de formatos, que es justo lo que este
 * módulo evita.
 */
export function primaryMetric(input: PrimaryMetricInput): string {
  const { key, writingProfile, wordCount, verseCount, panelCount } = input;

  if (writingProfile === 'POETRY' || writingProfile === 'LYRICS') {
    return `${verseCount} ${verseCount === 1 ? 'verso' : 'versos'}`;
  }
  if (key === 'WEBTOON') {
    return `${panelCount} ${panelCount === 1 ? 'panel' : 'paneles'}`;
  }
  if (key === 'AUDIO_FICTION') {
    const cues = input.cueTexts ?? [];
    // Sin escaleta todavía, la duración se estima del manuscrito entero: cero
    // minutos en una página escrita sería una cifra falsa.
    const duration = cues.length
      ? estimateTotalDuration(cues)
      : formatTimecode((wordCount / NARRATION_WORDS_PER_MINUTE) * 60);
    return `${duration} estimados`;
  }
  if (key === 'SCREENPLAY' || key === 'STAGE_PLAY') {
    const minutes = screenMinutes(wordCount);
    return `${minutes} ${minutes === 1 ? 'minuto' : 'minutos'} de pantalla`;
  }
  if (key === 'MANGA' || key === 'COMIC') {
    const pages = pagesFor(key, wordCount);
    return `${pages} ${pages === 1 ? 'página' : 'páginas'}`;
  }
  return `${wordCount} ${wordCount === 1 ? 'palabra' : 'palabras'}`;
}

/**
 * La inserción de un diálogo, con los personajes que existen de verdad.
 *
 * Antes se insertaba siempre el literal `PERSONAJE`, y ese marcador tiene una
 * costumbre peligrosa: sobrevive a la revisión y acaba publicado. Si la obra
 * tiene fichas de personaje, el editor ya las conoce —el componente recibe
 * `characterNames` y no las estaba usando para esto— así que puede poner un
 * nombre real.
 *
 * El guion y el teatro lo escriben en mayúsculas porque es la convención del
 * oficio, no un capricho tipográfico: en un rodaje, el nombre en versales es
 * lo que permite localizar los parlamentos de un actor de un vistazo.
 */
export function dialogueInsertion(
  key: EditorExperienceKey,
  characterNames: readonly string[],
): string {
  const uppercase = key === 'SCREENPLAY' || key === 'STAGE_PLAY';
  const first = characterNames.map(name => name.trim()).find(Boolean);
  const speaker = first
    ? (uppercase ? first.toLocaleUpperCase('es') : first)
    : 'PERSONAJE';
  return `\n${speaker}\n\n`;
}
