import { ContinuityContext, ContinuityEntity } from './continuity.models';

/**
 * El pulso de la obra — narrative analytics over the same snapshot the
 * continuity engine reads.
 *
 * Continuity answers "is something wrong". This answers "what shape is it" —
 * who carries the book, where a thread went quiet, whether the chapters keep
 * an even stride. Nothing here is a verdict: a cast that shrinks in act three
 * is a decision, not a defect, so the vocabulary stays descriptive.
 *
 * Pure and synchronous, like `continuity.engine.ts`. The caller supplies the
 * snapshot, so the whole thing is testable without a database.
 */

/** A character's presence across the manuscript, chapter by chapter. */
export interface PresenceRow {
  readonly entityId: string;
  readonly name: string;
  readonly typeKey: string;
  /** One cell per chapter, in manuscript order. */
  readonly cells: readonly PresenceCell[];
  /** Chapters this character appears in. */
  readonly appearances: number;
  /** Chapters they narrate, of those. */
  readonly viewpoints: number;
  /** Manuscript order of the first and last appearance. */
  readonly firstOrder: number;
  readonly lastOrder: number;
}

export interface PresenceCell {
  readonly documentId: string;
  readonly order: number;
  readonly present: boolean;
  /** Narrates this chapter, not merely appears in it. */
  readonly viewpoint: boolean;
}

export interface ThreadPulse {
  readonly threadId: string;
  readonly name: string;
  readonly cells: readonly PresenceCell[];
  readonly activeChapters: number;
}

export interface ChapterPulse {
  readonly documentId: string;
  readonly title: string;
  readonly order: number;
  readonly wordCount: number;
  /** How many distinct entities appear. A rough proxy for scene density. */
  readonly castSize: number;
}

export interface WorkPulse {
  readonly chapters: readonly ChapterPulse[];
  readonly presence: readonly PresenceRow[];
  readonly threads: readonly ThreadPulse[];
  readonly totalWords: number;
  /** Median rather than mean: one 8,000-word chapter should not move it. */
  readonly medianChapterWords: number;
  /** Chapters nobody narrates. Zero is normal in third person. */
  readonly chaptersWithoutViewpoint: number;
}

const VIEWPOINT_ROLE = 'POV';

export function analyzePulse(context: ContinuityContext): WorkPulse {
  const chapters = [...context.documents].sort((a, b) => a.order - b.order);
  if (!chapters.length) {
    return {
      chapters: [], presence: [], threads: [],
      totalWords: 0, medianChapterWords: 0, chaptersWithoutViewpoint: 0,
    };
  }

  // (documentId, entityId) → roles. The snapshot already collapses the pair,
  // so a character who is both MENTIONED and POV counts once.
  const roles = new Map<string, Set<string>>();
  for (const mention of context.mentions) {
    const key = `${mention.documentId}|${mention.entityId}`;
    const set = roles.get(key) ?? new Set<string>();
    for (const role of mention.roles ?? []) set.add(role);
    roles.set(key, set);
  }

  const appears = (documentId: string, entityId: string) => roles.has(`${documentId}|${entityId}`);
  const narrates = (documentId: string, entityId: string) =>
    roles.get(`${documentId}|${entityId}`)?.has(VIEWPOINT_ROLE) ?? false;

  const presence = context.entities
    .filter(isCast)
    .map(entity => buildPresence(entity, chapters, appears, narrates))
    // Someone the manuscript never mentions has an empty row; the continuity
    // report already speaks for them and an empty stripe here says nothing.
    .filter(row => row.appearances > 0)
    .sort((a, b) => b.appearances - a.appearances || a.name.localeCompare(b.name, 'es'));

  const threads = context.threads.map(thread => {
    const members = new Set(thread.entityIds);
    const cells = chapters.map(chapter => {
      const present = [...members].some(entityId => appears(chapter.id, entityId));
      return { documentId: chapter.id, order: chapter.order, present, viewpoint: false };
    });
    return {
      threadId: thread.id,
      name: thread.name,
      cells,
      activeChapters: cells.filter(cell => cell.present).length,
    };
  });

  const chapterPulses = chapters.map(chapter => ({
    documentId: chapter.id,
    title: chapter.title,
    order: chapter.order,
    wordCount: chapter.wordCount,
    castSize: context.entities.filter(entity => appears(chapter.id, entity.id)).length,
  }));

  return {
    chapters: chapterPulses,
    presence,
    threads,
    totalWords: chapters.reduce((sum, chapter) => sum + chapter.wordCount, 0),
    medianChapterWords: median(chapters.map(chapter => chapter.wordCount)),
    chaptersWithoutViewpoint: chapters.filter(
      chapter => !context.entities.some(entity => narrates(chapter.id, entity.id)),
    ).length,
  };
}

/** People carry a book; a dagger does not get a presence stripe. */
function isCast(entity: ContinuityEntity): boolean {
  return entity.typeKey === 'CHARACTER';
}

function buildPresence(
  entity: ContinuityEntity,
  chapters: readonly { id: string; order: number }[],
  appears: (documentId: string, entityId: string) => boolean,
  narrates: (documentId: string, entityId: string) => boolean,
): PresenceRow {
  const cells = chapters.map(chapter => ({
    documentId: chapter.id,
    order: chapter.order,
    present: appears(chapter.id, entity.id),
    viewpoint: narrates(chapter.id, entity.id),
  }));
  const seen = cells.filter(cell => cell.present);
  return {
    entityId: entity.id,
    name: entity.name,
    typeKey: entity.typeKey,
    cells,
    appearances: seen.length,
    viewpoints: cells.filter(cell => cell.viewpoint).length,
    firstOrder: seen.length ? seen[0]!.order : 0,
    lastOrder: seen.length ? seen[seen.length - 1]!.order : 0,
  };
}

function median(values: readonly number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Math.round((sorted[middle - 1]! + sorted[middle]!) / 2)
    : sorted[middle]!;
}
