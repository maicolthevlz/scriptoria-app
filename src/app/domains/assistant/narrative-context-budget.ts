import { refingerprintNarrativeContext, type NarrativeContext } from './narrative-context.models';
import { selectProfileContext } from './narrative-context-profiles';

export interface ContextBudget {
  readonly maxChars: number;
  readonly maxEntities: number;
  readonly maxTimeline: number;
  readonly maxFindings: number;
}

export const DEFAULT_CONTEXT_BUDGET: ContextBudget = {
  maxChars: 28_000,
  maxEntities: 60,
  maxTimeline: 60,
  maxFindings: 20,
};

/** Enforces one deterministic budget before a request crosses the network. */
export function applyContextBudget(context: NarrativeContext, budget: ContextBudget = DEFAULT_CONTEXT_BUDGET): NarrativeContext {
  const profiled = selectProfileContext(context);
  const story = {
    ...profiled.story,
    entities: profiled.story.entities.slice(0, budget.maxEntities),
    timeline: profiled.story.timeline.slice(0, budget.maxTimeline),
    findings: profiled.story.findings.slice(0, budget.maxFindings),
    memories: profiled.story.memories.slice(0, 12),
  };
  let result: NarrativeContext = refingerprintNarrativeContext({ ...profiled, story });
  const maxChars = Math.max(2_000, budget.maxChars);
  let guard = 0;
  while (serializedLength(result) > maxChars && guard++ < 100) {
    const next = reduceLowestPriority(result);
    if (next === result) break;
    result = refingerprintNarrativeContext(next);
  }
  return result;
}

/** P3 and broad background are removed before P2/P1. Selected text is never
 * trimmed here: an impossible caller budget stays visibly over budget rather
 * than silently sacrificing the writer's explicit P0 input. */
function reduceLowestPriority(context: NarrativeContext): NarrativeContext {
  const story = context.story;
  if (story.memories.length > 2) return { ...context, story: { ...story, memories: shrink(story.memories, 2) } };
  if (story.chapters.length > 12) return { ...context, story: { ...story, chapters: shrink(story.chapters, 12) } };
  if (story.plotThreads.length > 8) return { ...context, story: { ...story, plotThreads: shrink(story.plotThreads, 8) } };
  if (story.intelligence.promises.length > 8) return { ...context, story: { ...story, intelligence: { ...story.intelligence, promises: shrink(story.intelligence.promises, 8) } } };
  if (story.intelligence.setups.length > 8) return { ...context, story: { ...story, intelligence: { ...story.intelligence, setups: shrink(story.intelligence.setups, 8) } } };
  if (story.intelligence.causalEdges.length > 10) return { ...context, story: { ...story, intelligence: { ...story.intelligence, causalEdges: shrink(story.intelligence.causalEdges, 10) } } };
  if (story.findings.length > 6) return { ...context, story: { ...story, findings: shrink(story.findings, 6) } };
  if (story.relationships.length > 10) return { ...context, story: { ...story, relationships: shrink(story.relationships, 10) } };
  if (story.timeline.length > 12) return { ...context, story: { ...story, timeline: shrink(story.timeline, 12) } };
  if (story.worldState.length > 8) return { ...context, story: { ...story, worldState: shrink(story.worldState, 8) } };
  // Canon and knowledge constraints are P0. Reject an oversized request at
  // the gateway instead of silently changing what the scene is allowed to know.
  if (story.entities.length > 8) return { ...context, story: { ...story, entities: shrink(story.entities, 8) } };
  const minimumExcerpt = context.focus.selectedText ? 0 : 2_000;
  if (context.focus.excerpt.length > minimumExcerpt) {
    const nextLength = Math.max(minimumExcerpt, Math.floor(context.focus.excerpt.length * .8));
    return { ...context, focus: { ...context.focus, excerpt: context.focus.excerpt.slice(-nextLength) } };
  }
  return context;
}

function shrink<T>(values: readonly T[], floor: number): readonly T[] {
  return values.slice(0, Math.max(floor, Math.floor(values.length * .75)));
}

function serializedLength(value: unknown): number {
  try { return JSON.stringify(value).length; } catch { return Number.POSITIVE_INFINITY; }
}

export type ContextRepresentation = 'FULL' | 'STRUCTURED' | 'SUMMARY' | 'REFERENCE' | 'OMIT';

/** DEV-only presentation consumes counts and labels, never a second prompt. */
export function inspectContext(context: NarrativeContext): readonly {
  key: string; priority: 'P0' | 'P1' | 'P2' | 'P3'; representation: ContextRepresentation; count: number;
}[] {
  return [
    { key: 'focus', priority: 'P0', representation: 'FULL', count: 1 },
    { key: 'narrative', priority: 'P0', representation: 'STRUCTURED', count: 1 },
    ...Object.entries(context.story).map(([key, value]) => {
      const count = Array.isArray(value) ? value.length : value ? Object.values(value).reduce<number>((sum, item) => sum + (Array.isArray(item) ? item.length : 0), 0) : 0;
      const priority = ['knowledge', 'canon'].includes(key) ? 'P0'
        : ['entities', 'worldState', 'findings'].includes(key) ? 'P1'
          : ['chapters', 'memories'].includes(key) ? 'P3' : 'P2';
      const representation = !count ? 'OMIT' : key === 'memories' ? 'SUMMARY' : key === 'entities' ? 'REFERENCE' : 'STRUCTURED';
      return { key, priority, representation, count } as const;
    }),
  ];
}
