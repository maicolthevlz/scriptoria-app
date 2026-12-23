import type { NarrativeContext } from './narrative-context.models';

/**
 * Inteligencia editorial determinista.
 *
 * El análisis que La Musa puede hacer **sin llamar a ningún modelo**.
 *
 * La razón no es ahorrar: es que estas preguntas tienen respuesta exacta y
 * pedírsela a un LLM la empeora. «¿Qué personajes hablan igual?» no es una
 * cuestión de criterio literario sino de medir sus diálogos y comparar; un
 * modelo daría una impresión plausible y no verificable, y además distinta cada
 * vez. «¿Cuántas promesas quedaron sin pagar?» ya está en el Story Compiler:
 * preguntárselo a un modelo sería pedirle que adivine un dato que tenemos.
 *
 * Tres consecuencias prácticas, y las tres importan:
 *
 *   · **Cuesta cero.** Con cuotas Free de cinco consultas diarias, un informe
 *     editorial que no gasta ninguna es la diferencia entre que la versión
 *     gratuita demuestre valor o no demuestre nada.
 *   · **Funciona sin conexión**, como el resto del editor.
 *   · **Es reproducible.** El mismo manuscrito da el mismo informe, así que un
 *     escritor puede medir si su revisión mejoró algo.
 *
 * Lo que NO hace: juzgar calidad literaria. Dice que tres personajes tienen
 * huellas de voz solapadas; no dice si eso está mal. Esa frontera es
 * deliberada —el estilo es del escritor— y es también lo que permite que el
 * informe sea confiable: solo afirma lo que ha contado.
 */

// ---------------------------------------------------------------------------
// Entrada
// ---------------------------------------------------------------------------

/** Un capítulo tal y como lo necesita el análisis: identidad, orden y texto. */
export interface EditorialDocument {
  readonly id: string;
  readonly title: string;
  readonly order: number;
  readonly text: string;
}

// ---------------------------------------------------------------------------
// Huella de voz
// ---------------------------------------------------------------------------

export interface VoiceFingerprint {
  readonly speaker: string;
  readonly lines: number;
  readonly words: number;
  /** Palabras por intervención. Distingue al lacónico del orador. */
  readonly averageLineWords: number;
  /** Tipos/ocurrencias. Riqueza léxica, acotada entre 0 y 1. */
  readonly lexicalDiversity: number;
  /** Proporción de intervenciones que preguntan. */
  readonly questionRatio: number;
  /** Proporción que exclama. */
  readonly exclamationRatio: number;
  /** Muletillas: palabras que este personaje repite más que la media. */
  readonly signatureWords: readonly string[];
}

export interface VoiceOverlap {
  readonly speakers: readonly [string, string];
  /** 0 = voces distintas, 1 = indistinguibles. */
  readonly similarity: number;
  readonly reason: string;
}

/** Umbral a partir del cual dos voces se consideran solapadas. */
export const VOICE_OVERLAP_THRESHOLD = 0.9;

/** Mínimo de intervenciones para que una huella signifique algo. */
const MIN_LINES_FOR_FINGERPRINT = 5;

/**
 * Extrae los diálogos atribuidos a cada personaje.
 *
 * El español marca el diálogo con raya (—), no con comillas, y la atribución
 * suele venir en el inciso: «—No vengas —dijo Elena.» Se buscan ambas formas y
 * se atribuye por proximidad al nombre de una entidad conocida.
 *
 * Limitación declarada: un diálogo sin inciso no se atribuye. Es correcto que
 * no se atribuya —adivinar el turno de palabra produciría huellas falsas— y por
 * eso el informe publica cuántas intervenciones quedaron sin dueño.
 */
export function extractDialogue(
  documents: readonly EditorialDocument[],
  speakerNames: readonly string[],
): { readonly bySpeaker: ReadonlyMap<string, string[]>; readonly unattributed: number } {
  const bySpeaker = new Map<string, string[]>();
  let unattributed = 0;
  const names = speakerNames.filter(name => name.trim().length > 1);

  for (const document of documents) {
    for (const rawLine of document.text.split(/\r?\n/u)) {
      const line = rawLine.trim();
      if (!line.startsWith('—') && !line.startsWith('–') && !line.startsWith('-')) continue;

      // El inciso: lo que sigue a la segunda raya, si la hay.
      const parts = line.split(/[—–]/u).map(part => part.trim()).filter(Boolean);
      const spoken = parts[0] ?? '';
      const attribution = parts.slice(1).join(' ');
      if (spoken.length < 2) continue;

      const speaker = names.find(name => new RegExp(`(?<![\\p{L}])${escape(name)}(?![\\p{L}])`, 'iu').test(attribution));
      if (!speaker) {
        unattributed += 1;
        continue;
      }
      const lines = bySpeaker.get(speaker) ?? [];
      lines.push(spoken);
      bySpeaker.set(speaker, lines);
    }
  }
  return { bySpeaker, unattributed };
}

/** Calcula la huella de cada personaje con suficientes intervenciones. */
export function voiceFingerprints(bySpeaker: ReadonlyMap<string, readonly string[]>): VoiceFingerprint[] {
  const globalFrequency = new Map<string, number>();
  for (const lines of bySpeaker.values()) {
    for (const word of words(lines.join(' '))) {
      globalFrequency.set(word, (globalFrequency.get(word) ?? 0) + 1);
    }
  }

  const fingerprints: VoiceFingerprint[] = [];
  for (const [speaker, lines] of bySpeaker) {
    if (lines.length < MIN_LINES_FOR_FINGERPRINT) continue;
    const allWords = words(lines.join(' '));
    if (!allWords.length) continue;
    const unique = new Set(allWords);

    const own = new Map<string, number>();
    for (const word of allWords) own.set(word, (own.get(word) ?? 0) + 1);

    // Muletilla: palabra que este personaje usa con una frecuencia muy por
    // encima de la del conjunto. Se exige un mínimo de usos para no convertir
    // una aparición aislada en rasgo de carácter.
    const signature = [...own.entries()]
      .filter(([word, count]) => count >= 3 && word.length > 2)
      .map(([word, count]) => {
        const share = count / allWords.length;
        const globalShare = (globalFrequency.get(word) ?? 0) / Math.max(1, totalWords(bySpeaker));
        return { word, lift: globalShare > 0 ? share / globalShare : 0 };
      })
      .filter(item => item.lift > 1.6)
      .sort((left, right) => right.lift - left.lift)
      .slice(0, 5)
      .map(item => item.word);

    fingerprints.push({
      speaker,
      lines: lines.length,
      words: allWords.length,
      averageLineWords: round(allWords.length / lines.length, 2),
      lexicalDiversity: round(unique.size / allWords.length, 3),
      questionRatio: round(lines.filter(line => line.includes('?')).length / lines.length, 3),
      exclamationRatio: round(lines.filter(line => line.includes('!')).length / lines.length, 3),
      signatureWords: signature,
    });
  }
  return fingerprints.sort((left, right) => right.lines - left.lines);
}

/**
 * Personajes cuyas voces se parecen demasiado.
 *
 * El defecto de diálogo más común y el más difícil de ver en la propia obra:
 * quien escribe oye a cada personaje distinto en su cabeza aunque en la página
 * digan lo mismo del mismo modo.
 *
 * Se comparan cuatro rasgos normalizados. No se afirma que sea un error: se
 * afirma que se parecen, y se muestra en qué.
 */
export function voiceOverlaps(fingerprints: readonly VoiceFingerprint[]): VoiceOverlap[] {
  const overlaps: VoiceOverlap[] = [];
  for (let left = 0; left < fingerprints.length; left += 1) {
    for (let right = left + 1; right < fingerprints.length; right += 1) {
      const a = fingerprints[left]!;
      const b = fingerprints[right]!;
      const distances = [
        relativeDistance(a.averageLineWords, b.averageLineWords),
        Math.abs(a.lexicalDiversity - b.lexicalDiversity),
        Math.abs(a.questionRatio - b.questionRatio),
        Math.abs(a.exclamationRatio - b.exclamationRatio),
      ];
      const similarity = round(1 - distances.reduce((sum, value) => sum + value, 0) / distances.length, 3);
      if (similarity < VOICE_OVERLAP_THRESHOLD) continue;
      overlaps.push({
        speakers: [a.speaker, b.speaker],
        similarity,
        reason: `Intervenciones de ${a.averageLineWords} y ${b.averageLineWords} palabras de media, `
          + `riqueza léxica ${a.lexicalDiversity} y ${b.lexicalDiversity}, `
          + `preguntas ${percent(a.questionRatio)} y ${percent(b.questionRatio)}.`,
      });
    }
  }
  return overlaps.sort((left, right) => right.similarity - left.similarity);
}

// ---------------------------------------------------------------------------
// Ritmo
// ---------------------------------------------------------------------------

export interface PacingMetric {
  readonly documentId: string;
  readonly title: string;
  readonly order: number;
  readonly words: number;
  /** Proporción del capítulo que es diálogo. */
  readonly dialogueRatio: number;
  /** Longitud media de párrafo. Alta sugiere exposición. */
  readonly averageParagraphWords: number;
  readonly paragraphs: number;
  /** Señal compuesta, no un juicio: `DENSO` pide revisión, no corrección. */
  readonly signal: 'DENSO' | 'EQUILIBRADO' | 'ÁGIL';
}

/**
 * Mide el ritmo de cada capítulo.
 *
 * Tres números y una etiqueta. La etiqueta es una **señal de revisión**, no un
 * veredicto: hay novelas excelentes escritas enteras en párrafos largos sin
 * diálogo. Lo que el informe aporta es la distribución —ver que los capítulos
 * 9 a 14 son todos `DENSO` dice algo que leerlos de uno en uno no dice—.
 */
export function pacingMetrics(documents: readonly EditorialDocument[]): PacingMetric[] {
  return [...documents]
    .sort((left, right) => left.order - right.order)
    .map(document => {
      const paragraphs = document.text.split(/\n{2,}|\r\n\r\n/u).map(part => part.trim()).filter(Boolean);
      const allWords = words(document.text);
      const dialogueWords = document.text.split(/\r?\n/u)
        .filter(line => /^\s*[—–]/u.test(line))
        .reduce((total, line) => total + words(line).length, 0);
      const dialogueRatio = allWords.length ? dialogueWords / allWords.length : 0;
      const averageParagraphWords = paragraphs.length ? allWords.length / paragraphs.length : 0;

      // Umbrales elegidos sobre prosa narrativa en español: un párrafo de más
      // de 120 palabras con menos de un 10 % de diálogo es exposición sostenida.
      const signal: PacingMetric['signal'] =
        averageParagraphWords > 120 && dialogueRatio < 0.1 ? 'DENSO'
          : dialogueRatio > 0.45 || averageParagraphWords < 45 ? 'ÁGIL'
            : 'EQUILIBRADO';

      return {
        documentId: document.id,
        title: document.title,
        order: document.order,
        words: allWords.length,
        dialogueRatio: round(dialogueRatio, 3),
        averageParagraphWords: round(averageParagraphWords, 1),
        paragraphs: paragraphs.length,
        signal,
      };
    });
}

// ---------------------------------------------------------------------------
// Deuda narrativa
// ---------------------------------------------------------------------------

export interface NarrativeDebtItem {
  readonly kind: 'PROMESA_SIN_PAGAR' | 'PREPARACIÓN_SIN_RESOLVER' | 'HILO_ABIERTO';
  readonly reference: string;
  readonly threadId: string;
  readonly detail: string;
}

export interface NarrativeDebt {
  readonly total: number;
  readonly items: readonly NarrativeDebtItem[];
  readonly byKind: Readonly<Record<NarrativeDebtItem['kind'], number>>;
}

/**
 * Lo que la historia prometió y todavía no ha pagado.
 *
 * Sale entero del Story Compiler: `setups` sin `payoffBeatId`, `promises` sin
 * `fulfilledByBeatId`, hilos que siguen abiertos. **No hay inferencia nueva**;
 * lo que aporta es presentarlo junto y contarlo.
 *
 * Quien escribe una obra larga pierde la cuenta de lo que prometió, y es
 * exactamente la clase de ayuda que un chatbot no puede dar porque requiere
 * haber compilado la obra entera.
 */
export function narrativeDebt(context: NarrativeContext): NarrativeDebt {
  const items: NarrativeDebtItem[] = [];
  const threadTitle = new Map(context.story.plotThreads.map(thread => [thread.id, thread.title]));

  for (const promise of context.story.intelligence.promises) {
    if (promise.fulfilledByBeatId) continue;
    items.push({
      kind: 'PROMESA_SIN_PAGAR',
      reference: promise.beatId,
      threadId: promise.threadId,
      detail: `Promesa en el hilo «${threadTitle.get(promise.threadId) ?? promise.threadId}» sin cumplir`
        + `${promise.deadlineEventId ? ' pese a tener plazo declarado' : ''}.`,
    });
  }

  for (const setup of context.story.intelligence.setups) {
    if (setup.payoffBeatId) continue;
    items.push({
      kind: 'PREPARACIÓN_SIN_RESOLVER',
      reference: setup.beatId,
      threadId: setup.threadId,
      detail: `Preparación en «${threadTitle.get(setup.threadId) ?? setup.threadId}» sin pago narrativo.`,
    });
  }

  const referenced = new Set(items.map(item => item.threadId));
  for (const thread of context.story.plotThreads) {
    // Un hilo abierto que ya aparece por una promesa o preparación no se cuenta
    // dos veces: la deuda es una cifra para decidir, y duplicarla la inutiliza.
    if (referenced.has(thread.id)) continue;
    if (!/OPEN|ABIERT|ACTIVE|ACTIV|IN_PROGRESS/iu.test(thread.status)) continue;
    items.push({
      kind: 'HILO_ABIERTO',
      reference: thread.id,
      threadId: thread.id,
      detail: `El hilo «${thread.title}» sigue abierto (${thread.status}).`,
    });
  }

  const byKind = {
    PROMESA_SIN_PAGAR: items.filter(item => item.kind === 'PROMESA_SIN_PAGAR').length,
    PREPARACIÓN_SIN_RESOLVER: items.filter(item => item.kind === 'PREPARACIÓN_SIN_RESOLVER').length,
    HILO_ABIERTO: items.filter(item => item.kind === 'HILO_ABIERTO').length,
  } as const;

  return { total: items.length, items, byKind };
}

// ---------------------------------------------------------------------------
// Informe
// ---------------------------------------------------------------------------

export interface EditorialReport {
  readonly generatedAt: string;
  readonly documents: number;
  readonly totalWords: number;
  readonly pacing: readonly PacingMetric[];
  readonly voices: readonly VoiceFingerprint[];
  readonly voiceOverlaps: readonly VoiceOverlap[];
  readonly unattributedDialogue: number;
  readonly debt: NarrativeDebt;
  /** Lo que este informe NO puede afirmar. Va dentro, no en una nota al pie. */
  readonly limitations: readonly string[];
}

/**
 * El informe completo. Puro, sin red y sin modelo.
 *
 * `limitations` forma parte del resultado a propósito: un informe editorial que
 * no declara su alcance invita a leerlo como exhaustivo, y un escritor que
 * reescribe capítulos buenos siguiendo un análisis incompleto está peor que
 * antes de pedirlo.
 */
export function buildEditorialReport(
  documents: readonly EditorialDocument[],
  context: NarrativeContext,
  now: Date = new Date(),
): EditorialReport {
  const speakerNames = context.story.entities
    .filter(entity => entity.type === 'CHARACTER' || entity.type === 'PERSONAJE')
    .flatMap(entity => [entity.name, ...entity.aliases]);

  const { bySpeaker, unattributed } = extractDialogue(documents, speakerNames);
  const voices = voiceFingerprints(bySpeaker);
  const pacing = pacingMetrics(documents);
  const debt = narrativeDebt(context);

  const limitations: string[] = [];
  if (unattributed > 0) {
    limitations.push(`${unattributed} intervenciones de diálogo no se pudieron atribuir a ningún personaje `
      + '(sin inciso que las identifique); no entran en las huellas de voz.');
  }
  if (!speakerNames.length) {
    limitations.push('No hay personajes en el contexto: el análisis de voz no pudo ejecutarse.');
  }
  if (voices.length < 2) {
    limitations.push(`Solo ${voices.length} personaje(s) con al menos ${MIN_LINES_FOR_FINGERPRINT} intervenciones: `
      + 'la comparación de voces necesita dos o más.');
  }
  if (!context.story.plotThreads.length && !context.story.intelligence.promises.length) {
    limitations.push('No hay hilos ni promesas declarados: la deuda narrativa es cero por ausencia de datos, '
      + 'no por estar la historia resuelta.');
  }
  limitations.push('Este informe mide estructura y distribución. No juzga la calidad literaria ni sustituye '
    + 'una lectura editorial.');

  return {
    generatedAt: now.toISOString(),
    documents: documents.length,
    totalWords: pacing.reduce((total, metric) => total + metric.words, 0),
    pacing,
    voices,
    voiceOverlaps: voiceOverlaps(voices),
    unattributedDialogue: unattributed,
    debt,
    limitations,
  };
}

// ---------------------------------------------------------------------------

function words(text: string): string[] {
  return text.toLocaleLowerCase('es').match(/[\p{L}\p{N}']+/gu) ?? [];
}

function totalWords(bySpeaker: ReadonlyMap<string, readonly string[]>): number {
  let total = 0;
  for (const lines of bySpeaker.values()) total += words(lines.join(' ')).length;
  return total;
}

function relativeDistance(left: number, right: number): number {
  const max = Math.max(left, right);
  return max > 0 ? Math.min(1, Math.abs(left - right) / max) : 0;
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Number.isFinite(value) ? Math.round(value * factor) / factor : 0;
}

function percent(value: number): string {
  return `${Math.round(value * 100)} %`;
}

function escape(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}
