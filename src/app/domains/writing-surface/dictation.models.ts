/**
 * De voz a manuscrito que ya conoce a su reparto.
 *
 * Nadie escribe una novela tecleando en un teléfono; mucha gente la dicta
 * caminando. Lo que lo hace útil es que decir «Elena» produzca la referencia
 * de verdad — la misma arista que leen el grafo, la continuidad y el pulso.
 *
 * El reconocimiento de nombres vive en `entity-mentions.ts`: nunca fue del
 * dictado, y las menciones sin enlazar usan exactamente el mismo emparejador.
 */
import { MentionCandidate, findEntityMentions } from './entity-mentions';

export type { MentionCandidate as DictationCandidate };
export { foldName, foldWithIndex } from './entity-mentions';

/**
 * Encuentra los nombres del reparto en lo dictado.
 *
 * Alias incluidos: quien dicta dice «el comandante», no el nombre completo.
 */
export function findDictatedEntities(
  transcript: string,
  catalogue: readonly MentionCandidate[],
) {
  return findEntityMentions(transcript, catalogue);
}

export interface DictationSegment {
  readonly text: string;
  /** Set when this segment is a recognised name rather than plain prose. */
  readonly entityId?: string;
}

/**
 * Splits a transcript into prose and references, ready for the editor to
 * insert as text nodes and `entityReference` nodes.
 *
 * The reference carries the **catalogue** spelling, not what was heard: the
 * writer's sheet says "Comandante Roiz" and that is what belongs in the
 * manuscript, however the recogniser transcribed it.
 */
export function segmentDictation(
  transcript: string,
  catalogue: readonly MentionCandidate[],
): DictationSegment[] {
  const matches = findEntityMentions(transcript, catalogue);
  if (!matches.length) return transcript ? [{ text: transcript }] : [];

  const segments: DictationSegment[] = [];
  let cursor = 0;
  for (const match of matches) {
    if (match.start > cursor) segments.push({ text: transcript.slice(cursor, match.start) });
    segments.push({ text: match.name, entityId: match.entityId });
    cursor = match.end;
  }
  if (cursor < transcript.length) segments.push({ text: transcript.slice(cursor) });
  return segments;
}
