import {
  NarrativeReviewContext,
  NarrativeReviewFindingDraft,
  NarrativeReviewFindingType,
  NarrativeReviewRequest,
  NarrativeReviewResponse,
  NarrativeReviewSelection,
  NarrativeReviewSeverity,
  NarrativeReviewSource,
} from './narrative-review.models';

const STOP_WORDS = new Set([
  'de', 'la', 'el', 'y', 'a', 'en', 'un', 'una', 'que', 'por', 'con', 'para', 'como',
  'del', 'lo', 'las', 'los', 'se', 'su', 'sus', 'al', 'es', 'no', 'más', 'mas', 'ya',
  'o', 'u', 'si', 'sin', 'sobre', 'entre', 'le', 'me', 'te', 'mi', 'mis', 'tu', 'tus',
  'hay', 'hace', 'ser', 'era', 'son', 'fue', 'era', 'esta', 'este', 'esta', 'estos',
  'esas', 'esos', 'todo', 'toda', 'todas', 'todos', 'pero', 'porque', 'cuando', 'donde',
  'qué', 'que', 'quien', 'quién', 'cuanto', 'cuánto', 'muy', 'algo', 'cosa', 'hacer',
]);

const SENTENCE_SPLIT = /(?<=[.!?…¿¡])\s+/u;
const WORD_PATTERN = /\p{L}[\p{L}\p{M}\p{N}'’-]*/gu;
const DUPLICATE_WORD_PATTERN = /\b([\p{L}][\p{L}\p{M}\p{N}'’\-]*)\b(?:\s+\1\b)+/giu;
const DATE_PATTERN = /\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b|\b\d{4}\b/gu;
const REVIEW_MARKER_PATTERN = /\[\[(?:review|revisar|rev)(?::([^\]]+))?\]\]/giu;
const FIRST_PERSON_PATTERN = /\b(yo|me|mí|mi|conmigo|nosotros|nosotras|nuestro|nuestra|nuestros|nuestras)\b/giu;
const THIRD_PERSON_PATTERN = /\b(el|ella|ellos|ellas|se|su|sus|le|les|lo|la|los|las)\b/giu;

export function analyzeNarrativeLocally(request: NarrativeReviewRequest): NarrativeReviewResponse {
  const findings: NarrativeReviewFindingDraft[] = [];
  const text = normalizeText(request.plainText);
  const paragraphs = splitParagraphs(text);
  const sentences = splitSentences(text);
  const context = normalizeContext(request);

  findings.push(...findDuplicateWordFindings(text));
  findings.push(...findReviewMarkerFindings(text));
  findings.push(...findLongSentenceFindings(text, sentences));
  findings.push(...findParagraphRepetitionFindings(paragraphs));
  findings.push(...findPovFindings(paragraphs, context));
  findings.push(...findContinuityFindings(text, paragraphs, context));

  const uniqueFindings = dedupeFindings(findings)
    .sort((left, right) =>
      severityWeight(right.severity) - severityWeight(left.severity)
      || left.findingType.localeCompare(right.findingType)
      || left.title.localeCompare(right.title, 'es'),
    )
    .slice(0, 18);

  return {
    source: 'LOCAL',
    analyzedAt: new Date().toISOString(),
    findings: uniqueFindings,
  };
}

function findDuplicateWordFindings(text: string): NarrativeReviewFindingDraft[] {
  const findings: NarrativeReviewFindingDraft[] = [];
  for (const match of text.matchAll(DUPLICATE_WORD_PATTERN)) {
    const duplicate = match[0];
    const word = match[1];
    const index = match.index ?? 0;
    const selection = selectionFromRange(text, index, index + duplicate.length);
    findings.push(createFinding({
      findingType: 'REPETITION',
      severity: 'LOW',
      title: 'Palabra repetida',
      explanation: 'La misma palabra aparece dos veces seguidas. La lectura gana fluidez si eliminas una repetición.',
      fragment: duplicate,
      beforeText: duplicate,
      afterText: word,
      selection,
      analysis: {
        canApply: true,
        issue: 'adjacent_duplicate_word',
        word,
      },
    }, index, index + duplicate.length));
  }
  return findings;
}

function findReviewMarkerFindings(text: string): NarrativeReviewFindingDraft[] {
  const findings: NarrativeReviewFindingDraft[] = [];
  for (const match of text.matchAll(REVIEW_MARKER_PATTERN)) {
    const marker = match[0];
    const note = (match[1] ?? '').trim();
    const index = match.index ?? 0;
    const selection = selectionFromRange(text, index, index + marker.length);
    findings.push(createFinding({
      findingType: 'MARKED_FRAGMENT',
      severity: 'LOW',
      title: 'Fragmento marcado para revisión',
      explanation: note
        ? `Marcador detectado: ${note}.`
        : 'Marcador detectado para revisar después.',
      fragment: excerptAround(text, index, index + marker.length),
      beforeText: marker,
      afterText: '',
      selection,
      analysis: {
        canApply: true,
        issue: 'review_marker',
        note: note || null,
      },
    }, index, index + marker.length));
  }
  return findings;
}

function findLongSentenceFindings(fullText: string, sentences: readonly string[]): NarrativeReviewFindingDraft[] {
  const findings: NarrativeReviewFindingDraft[] = [];
  let searchFrom = 0;
  for (const sentence of sentences) {
    const plain = sentence.trim();
    if (!plain) continue;
    const words = tokenizeWords(plain);
    if (words.length < 28 && plain.length < 180) continue;
    const normalized = normalizeSpacing(plain);
    const suggestion = splitLongSentence(normalized);
    const canApply = suggestion !== normalized;
    const range = sentenceRange(fullText, normalized, searchFrom);
    if (range.start > 0) searchFrom = range.start + 1;
    findings.push(createFinding({
      findingType: 'CLARITY',
      severity: words.length >= 40 || normalized.length >= 280 ? 'HIGH' : 'MEDIUM',
      title: 'Oración demasiado larga',
      explanation: 'Una frase muy extensa suele perder ritmo y claridad. Dividirla ayuda a respirar y a leer mejor.',
      fragment: excerpt(normalized, 220),
      beforeText: normalized,
      afterText: suggestion,
      selection: selectionFromRange(normalized, 0, normalized.length),
      analysis: {
        canApply,
        issue: 'long_sentence',
        wordCount: words.length,
      },
    }, range.start, range.end));
  }
  return findings;
}

function sentenceRange(fullText: string, sentence: string, afterIndex: number): { start: number; end: number } {
  const index = fullText.indexOf(sentence, afterIndex);
  if (index >= 0) return { start: index, end: index + sentence.length };
  const searchFrom = Math.max(0, afterIndex - 200);
  const fallback = fullText.indexOf(sentence, searchFrom);
  if (fallback >= 0) return { start: fallback, end: fallback + sentence.length };
  return { start: afterIndex, end: afterIndex + sentence.length };
}

function findParagraphRepetitionFindings(paragraphs: readonly ParagraphSlice[]): NarrativeReviewFindingDraft[] {
  const findings: NarrativeReviewFindingDraft[] = [];
  for (const paragraph of paragraphs) {
    const words = tokenizeWords(paragraph.text.toLowerCase());
    const counts = new Map<string, number>();
    for (const word of words) {
      if (STOP_WORDS.has(word)) continue;
      counts.set(word, (counts.get(word) ?? 0) + 1);
    }
    const repeated = [...counts.entries()]
      .filter(([, count]) => count >= 4)
      .sort((left, right) => right[1] - left[1])[0];
    if (!repeated) continue;
    findings.push(createFinding({
      findingType: 'STYLE',
      severity: repeated[1] >= 6 ? 'HIGH' : 'MEDIUM',
      title: `Repetición de "${repeated[0]}"`,
      explanation: 'La misma palabra se repite varias veces en un mismo párrafo. Variar el léxico mejora el ritmo y evita eco innecesario.',
      fragment: excerpt(paragraph.text, 240),
      beforeText: paragraph.text,
      afterText: paragraph.text,
      selection: null,
      analysis: {
        canApply: false,
        issue: 'paragraph_repetition',
        repeatedWord: repeated[0],
        repetitions: repeated[1],
      },
    }, paragraph.start, paragraph.end));
  }
  return findings;
}

function findPovFindings(paragraphs: readonly ParagraphSlice[], context: NarrativeReviewContext): NarrativeReviewFindingDraft[] {
  const findings: NarrativeReviewFindingDraft[] = [];
  const pov = readString(context.metadata, ['writer', 'pov']) ?? readString(context.metadata, ['pov']);
  for (const paragraph of paragraphs) {
    const firstPerson = countMatches(paragraph.text, FIRST_PERSON_PATTERN);
    const thirdPerson = countMatches(paragraph.text, THIRD_PERSON_PATTERN);
    if (firstPerson < 2 || thirdPerson < 6) continue;
    findings.push(createFinding({
      findingType: 'POV',
      severity: pov ? 'HIGH' : 'MEDIUM',
      title: pov ? `Posible desvío del POV ${pov}` : 'Mezcla de punto de vista',
      explanation: 'El párrafo alterna con fuerza entre voz en primera y tercera persona. Conviene unificar el punto de vista para no sacar al lector de la escena.',
      fragment: excerpt(paragraph.text, 240),
      beforeText: paragraph.text,
      afterText: paragraph.text,
      selection: null,
      analysis: {
        canApply: false,
        issue: 'mixed_pov',
        firstPersonHits: firstPerson,
        thirdPersonHits: thirdPerson,
        declaredPov: pov ?? null,
      },
    }, paragraph.start, paragraph.end));
    break;
  }
  return findings;
}

function findContinuityFindings(text: string, paragraphs: readonly ParagraphSlice[], context: NarrativeReviewContext): NarrativeReviewFindingDraft[] {
  const findings: NarrativeReviewFindingDraft[] = [];
  const factPairs = context.continuityFacts
    .flatMap(fact => parseContinuityFact(fact))
    .slice(0, 24);

  for (const fact of factPairs) {
    if (fact.kind === 'age') {
      const mismatch = searchAgeMismatch(text, fact.name, fact.value);
      if (mismatch) {
        findings.push(createFinding({
          findingType: 'CONTINUITY',
          severity: 'HIGH',
          title: `Edad inconsistente: ${fact.name}`,
          explanation: `La continuidad previa indica que ${fact.name} tiene ${fact.value} años, pero este pasaje sugiere otra edad.`,
          fragment: mismatch.fragment,
          beforeText: mismatch.fragment,
          afterText: mismatch.fragment,
          selection: null,
          analysis: {
            canApply: false,
            issue: 'age_conflict',
            expectedAge: fact.value,
            fact: fact.original,
          },
        }, mismatch.start, mismatch.end));
      }
    }

    if (fact.kind === 'date') {
      const mismatch = searchDateMismatch(paragraphs, fact.value);
      if (mismatch) {
        findings.push(createFinding({
          findingType: 'DATE',
          severity: 'MEDIUM',
          title: 'Posible conflicto de fechas',
          explanation: `Encontramos una fecha que podría entrar en conflicto con la continuidad previa: ${fact.original}.`,
          fragment: mismatch.fragment,
          beforeText: mismatch.fragment,
          afterText: mismatch.fragment,
          selection: null,
          analysis: {
            canApply: false,
            issue: 'date_conflict',
            expectedDate: fact.value,
            fact: fact.original,
          },
        }, mismatch.start, mismatch.end));
      }
    }
  }

  for (const name of context.characterNames.slice(0, 12)) {
    const normalized = normalizeEntityName(name);
    if (!normalized) continue;
    const occurrences = countWholeWordOccurrences(text, normalized);
    if (occurrences === 0) {
      continue;
    }
  }

  if (context.reviewMarkers.length === 0 && context.chapterTitles.length > 0) {
    const chapterMention = context.chapterTitles.find(title => containsPhrase(text, title));
    if (chapterMention) {
      findings.push(createFinding({
        findingType: 'CONTINUITY',
        severity: 'LOW',
        title: 'Continuidad entre capítulos',
        explanation: 'El texto hace referencia a otro capítulo del proyecto. Revisa que el enlace temporal o causal siga siendo coherente.',
        fragment: excerptAroundPhrase(text, chapterMention),
        beforeText: chapterMention,
        afterText: chapterMention,
        selection: null,
        analysis: {
          canApply: false,
          issue: 'chapter_reference',
          chapterTitle: chapterMention,
        },
      }, Math.max(0, text.indexOf(chapterMention)), Math.max(0, text.indexOf(chapterMention) + chapterMention.length)));
    }
  }

  return findings;
}

function parseContinuityFact(value: string): Array<
  | { kind: 'age'; name: string; value: number; original: string }
  | { kind: 'date'; value: string; original: string }
> {
  const cleaned = value.trim();
  if (!cleaned) return [];
  const results: Array<
    | { kind: 'age'; name: string; value: number; original: string }
    | { kind: 'date'; value: string; original: string }
  > = [];

  const ageMatch = cleaned.match(
    /^(?<name>[A-ZÁÉÍÓÚÑ][\p{L}\p{M}\p{N}'’\-]+(?:\s+[A-ZÁÉÍÓÚÑ][\p{L}\p{M}\p{N}'’\-]+)*)[^\d]{0,40}(?:tiene|cumple|cumplió|es de)\s+(?<age>\d{1,3})\s*años?/iu,
  );
  if (ageMatch?.groups?.['name'] && ageMatch.groups['age']) {
    results.push({
      kind: 'age',
      name: ageMatch.groups['name'].trim(),
      value: Number(ageMatch.groups['age']),
      original: cleaned,
    });
  }

  const dateMatch = cleaned.match(/\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/u) ?? cleaned.match(/\b\d{4}\b/u);
  if (dateMatch?.[0]) {
    results.push({
      kind: 'date',
      value: dateMatch[0],
      original: cleaned,
    });
  }

  return results;
}

function searchAgeMismatch(text: string, name: string, expectedAge: number): { fragment: string; start: number; end: number } | null {
  const pattern = new RegExp(
    `${escapeRegExp(name)}[^\\n]{0,80}?(?:tiene|cumple|cumplió|es de)\\s+(\\d{1,3})\\s*años?`,
    'giu',
  );
  for (const match of text.matchAll(pattern)) {
    const age = Number(match[1]);
    if (Number.isFinite(age) && age !== expectedAge) {
      const start = match.index ?? 0;
      const end = start + match[0].length;
      return {
        fragment: excerptAround(text, start, end),
        start,
        end,
      };
    }
  }
  return null;
}

function searchDateMismatch(paragraphs: readonly ParagraphSlice[], expectedDate: string): { fragment: string; start: number; end: number } | null {
  const normalizedExpected = normalizeDateToken(expectedDate);
  if (!normalizedExpected) return null;

  for (const paragraph of paragraphs) {
    for (const match of paragraph.text.matchAll(DATE_PATTERN)) {
      const candidate = match[0];
      if (normalizeDateToken(candidate) === normalizedExpected) continue;

      const relativeStart = match.index ?? 0;
      const start = paragraph.start + relativeStart;
      const end = start + candidate.length;
      return {
        fragment: excerptAround(paragraph.text, relativeStart, relativeStart + candidate.length),
        start,
        end,
      };
    }
  }

  return null;
}

function countWholeWordOccurrences(text: string, word: string): number {
  const pattern = new RegExp(`\\b${escapeRegExp(word)}\\b`, 'giu');
  return [...text.matchAll(pattern)].length;
}

function excerptAroundPhrase(text: string, phrase: string): string {
  const index = text.toLowerCase().indexOf(phrase.toLowerCase());
  if (index < 0) return excerpt(text, 240);
  return excerptAround(text, index, index + phrase.length);
}

function splitParagraphs(text: string): ParagraphSlice[] {
  const paragraphs: ParagraphSlice[] = [];
  let offset = 0;
  for (const chunk of text.split(/\n{2,}/u)) {
    const start = text.indexOf(chunk, offset);
    const end = start + chunk.length;
    const normalized = normalizeSpacing(chunk);
    if (normalized) {
      paragraphs.push({ text: normalized, start, end });
    }
    offset = end;
  }
  return paragraphs;
}

function splitSentences(text: string): string[] {
  return text
    .split(SENTENCE_SPLIT)
    .map(sentence => normalizeSpacing(sentence))
    .filter(Boolean);
}

function normalizeText(value: string): string {
  return value.replace(/\r\n?/gu, '\n').trim();
}

function normalizeSpacing(value: string): string {
  return value.replace(/\s+/gu, ' ').trim();
}

function tokenizeWords(value: string): string[] {
  return value.match(WORD_PATTERN)?.map(word => word.toLowerCase()) ?? [];
}

function countMatches(text: string, pattern: RegExp): number {
  return [...text.matchAll(new RegExp(pattern.source, pattern.flags))].length;
}

function splitLongSentence(sentence: string): string {
  const trimmed = sentence.trim();
  if (!trimmed) return trimmed;
  if (tokenizeWords(trimmed).length < 28 && trimmed.length < 180) return trimmed;

  const firstComma = trimmed.search(/[;,—:]/u);
  if (firstComma > 20 && firstComma < trimmed.length - 40) {
    const first = normalizeSpacing(trimmed.slice(0, firstComma + 1));
    const second = capitalizeSentence(normalizeSpacing(trimmed.slice(firstComma + 1)));
    return `${ensureSentenceEnd(first)} ${second}`;
  }

  const words = trimmed.split(' ');
  if (words.length < 2) return ensureSentenceEnd(trimmed);
  const midpoint = Math.floor(words.length / 2);
  const first = words.slice(0, midpoint).join(' ');
  const second = words.slice(midpoint).join(' ');
  return `${ensureSentenceEnd(first)} ${capitalizeSentence(second)}`;
}

function ensureSentenceEnd(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return trimmed;
  return /[.!?…]$/u.test(trimmed) ? trimmed : `${trimmed}.`;
}

function capitalizeSentence(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return trimmed;
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

function excerpt(value: string, maxLength = 160): string {
  const normalized = normalizeSpacing(value);
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, maxLength - 1).trimEnd()}…`;
}

function excerptAround(text: string, start: number, end: number, radius = 60): string {
  const from = Math.max(0, start - radius);
  const to = Math.min(text.length, end + radius);
  return excerpt(text.slice(from, to), 240);
}

function selectionFromRange(text: string, from: number, to: number): NarrativeReviewSelection | null {
  if (from < 0 || to <= from || from > text.length) return null;
  const fragment = text.slice(from, to).trim();
  if (!fragment) return null;
  return {
    from,
    to,
    quotedText: fragment.slice(0, 1000),
  };
}

function createFinding(
  draft: Omit<NarrativeReviewFindingDraft, 'analysis' | 'source' | 'findingKey' | 'suggestion'> & { analysis: Record<string, unknown>; suggestion?: string },
  start: number,
  end: number,
): NarrativeReviewFindingDraft {
  return {
    ...draft,
    source: 'LOCAL',
    suggestion: draft.suggestion ?? '',
    findingKey: buildFindingKey(draft.findingType, start, end, draft.beforeText, draft.afterText),
    analysis: {
      ...draft.analysis,
      start,
      end,
      canApply: Boolean(draft.analysis['canApply']),
    },
  };
}

function buildFindingKey(
  type: NarrativeReviewFindingType,
  start: number,
  end: number,
  beforeText: string,
  afterText: string,
): string {
  return [type, start, end, hashString(beforeText), hashString(afterText)].join(':');
}

function dedupeFindings(findings: readonly NarrativeReviewFindingDraft[]): NarrativeReviewFindingDraft[] {
  const seen = new Set<string>();
  const result: NarrativeReviewFindingDraft[] = [];
  for (const finding of findings) {
    if (seen.has(finding.findingKey)) continue;
    seen.add(finding.findingKey);
    result.push(finding);
  }
  return result;
}

function severityWeight(value: NarrativeReviewSeverity): number {
  return value === 'HIGH' ? 3 : value === 'MEDIUM' ? 2 : 1;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

function hashString(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function normalizeEntityName(value: string): string {
  return normalizeSpacing(value).replace(/[^\p{L}\p{N}'’\- ]/gu, '').trim();
}

function normalizeDateToken(value: string): string {
  return value.replace(/[^\d]/gu, '');
}

function containsPhrase(text: string, phrase: string): boolean {
  return text.toLowerCase().includes(phrase.toLowerCase());
}

function readString(source: Record<string, unknown>, path: readonly string[]): string | null {
  let current: unknown = source;
  for (const key of path) {
    if (!current || typeof current !== 'object') return null;
    current = (current as Record<string, unknown>)[key];
  }
  return typeof current === 'string' ? current : null;
}

function normalizeContext(request: NarrativeReviewRequest): NarrativeReviewContext {
  return {
    ...request,
    projectTitle: normalizeSpacing(request.projectTitle),
    documentTitle: normalizeSpacing(request.documentTitle),
    plainText: normalizeText(request.plainText),
    chapterTitles: request.chapterTitles.map(title => normalizeSpacing(title)).filter(Boolean),
    characterNames: request.characterNames.map(name => normalizeSpacing(name)).filter(Boolean),
    locationNames: request.locationNames.map(name => normalizeSpacing(name)).filter(Boolean),
    objectNames: request.objectNames.map(name => normalizeSpacing(name)).filter(Boolean),
    continuityFacts: request.continuityFacts.map(fact => normalizeSpacing(fact)).filter(Boolean),
    reviewMarkers: request.reviewMarkers.map(marker => normalizeSpacing(marker)).filter(Boolean),
    previousSummary: request.previousSummary ? normalizeSpacing(request.previousSummary) : null,
  };
}

interface ParagraphSlice {
  readonly text: string;
  readonly start: number;
  readonly end: number;
}
