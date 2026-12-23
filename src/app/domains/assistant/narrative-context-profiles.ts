import { refingerprintNarrativeContext, type NarrativeContext, type NarrativeContextProfile } from './narrative-context.models';

export interface ContextProfileDefinition {
  readonly profile: NarrativeContextProfile;
  readonly include: readonly (keyof NarrativeContext['story'])[];
  readonly maxFindings: number;
  readonly instruction: string;
}

export const NARRATIVE_CONTEXT_PROFILES: Readonly<Record<NarrativeContextProfile, ContextProfileDefinition>> = {
  CONTINUATION: {
    profile: 'CONTINUATION',
    include: ['entities', 'chapters', 'timeline', 'worldState', 'knowledge', 'canon', 'plotThreads', 'findings', 'memories', 'relationships', 'intelligence', 'sourceUnits'],
    maxFindings: 8,
    instruction: 'Prioriza continuidad, estado actual y consecuencias; no contradigas hechos confirmados.',
  },
  REVISION: {
    profile: 'REVISION',
    include: ['entities', 'chapters', 'timeline', 'worldState', 'knowledge', 'canon', 'plotThreads', 'findings', 'memories', 'relationships', 'intelligence', 'sourceUnits'],
    maxFindings: 30,
    instruction: 'Usa los hallazgos deterministas como evidencia y distingue hechos de incertidumbres.',
  },
  IDEATION: {
    profile: 'IDEATION',
    include: ['entities', 'chapters', 'timeline', 'knowledge', 'canon', 'plotThreads', 'memories', 'relationships', 'intelligence', 'sourceUnits'],
    maxFindings: 5,
    instruction: 'Propón opciones compatibles con el canon; puedes explorar posibilidades no confirmadas.',
  },
  SUMMARY: {
    profile: 'SUMMARY',
    include: ['entities', 'chapters', 'timeline', 'worldState', 'knowledge', 'plotThreads', 'memories', 'relationships', 'intelligence', 'sourceUnits'],
    maxFindings: 12,
    instruction: 'Resume solo hechos y decisiones presentes en el contexto.',
  },
  NAMING: {
    profile: 'NAMING',
    include: ['entities', 'canon', 'plotThreads', 'memories'],
    maxFindings: 0,
    instruction: 'Evita duplicar nombres y respeta las convenciones del mundo.',
  },
  UNBLOCK: {
    profile: 'UNBLOCK',
    include: ['entities', 'timeline', 'worldState', 'plotThreads', 'findings', 'memories', 'relationships', 'intelligence', 'sourceUnits'],
    maxFindings: 8,
    instruction: 'Ofrece un siguiente paso pequeño sin inventar una resolución obligatoria.',
  },
};

export function profileForAction(action: string): NarrativeContextProfile {
  switch (action) {
    case 'IMPROVE':
    case 'REVIEW': return 'REVISION';
    case 'DIALOGUE': return 'CONTINUATION';
    case 'IDEAS':
    case 'POETIC': return 'IDEATION';
    case 'SUMMARIZE': return 'SUMMARY';
    case 'NAMES': return 'NAMING';
    case 'UNBLOCK': return 'UNBLOCK';
    default: return 'CONTINUATION';
  }
}

export function selectProfileContext(context: NarrativeContext): NarrativeContext {
  const definition = NARRATIVE_CONTEXT_PROFILES[context.profile];
  // Proposals are free-form; access to confirmed story data is always scoped.
  const futureSensitive = true;
  const currentOrder = context.document.order;
  const story = Object.fromEntries(Object.entries(context.story).map(([key, value]) => [
    key,
    (key === 'sourceUnitCoverage' || ['knowledge', 'canon', 'worldState'].includes(key) || definition.include.includes(key as keyof NarrativeContext['story']))
      ? key === 'findings' && Array.isArray(value)
        ? value.filter(finding => !futureSensitive || (finding.chapterId !== null
          && context.story.chapters.some(chapter => chapter.id === finding.chapterId
            && currentOrder !== null && chapter.order <= currentOrder))).slice(0, definition.maxFindings)
        : key === 'memories' && Array.isArray(value) && futureSensitive
          ? value.filter(memory => memory.provenance.temporalScope === 'PRIOR_NARRATIVE_TIME'
            || memory.provenance.temporalScope === 'CURRENT_EVENT')
        : key === 'entities' && Array.isArray(value) && futureSensitive
          ? value.filter(entity => entity.mentionedInCurrentExcerpt
            || (entity.firstMentionOrder !== null && currentOrder !== null && entity.firstMentionOrder <= currentOrder))
          : key === 'chapters' && Array.isArray(value) && futureSensitive
          ? value.filter(chapter => currentOrder !== null && chapter.order <= currentOrder)
          : key === 'timeline' && Array.isArray(value) && futureSensitive
            ? value.filter(event => event.storyOrder !== null && context.narrative.storyOrder !== null
              ? event.storyOrder <= context.narrative.storyOrder
              : event.documentId === context.document.id)
            : key === 'canon' && Array.isArray(value)
              ? activeCanonContracts(value, context, futureSensitive)
              : key === 'plotThreads' && Array.isArray(value) && futureSensitive
                ? [] // Thread status/closure is project-current, not historical-at-scene.
                : key === 'intelligence' && futureSensitive
                  ? { causalEdges: [], setups: [], promises: [] }
                  : value
      : key === 'knowledge' ? null
        : key === 'intelligence' ? { causalEdges: [], setups: [], promises: [] }
          : [],
  ])) as NarrativeContext['story'];
  // Also enforce this at the profile boundary for cached/legacy projections.
  // Filtering story.entities alone leaves canonical names inside knowledge.
  if (story.knowledge) {
    const visibleEntityIds = new Set(story.entities.map(entity => entity.id));
    return refingerprintNarrativeContext({ ...context, story: { ...story,
      knowledge: { ...story.knowledge, aliases: story.knowledge.aliases.filter(identity => visibleEntityIds.has(identity.entityId)) },
    } });
  }
  return refingerprintNarrativeContext({ ...context, story });
}

function activeCanonContracts(
  value: readonly NarrativeContext['story']['canon'][number][],
  context: NarrativeContext,
  futureSensitive: boolean,
): NarrativeContext['story']['canon'] {
  const eligible = value.filter(contract => {
    if (!contract.enabled) return false;
    if (!futureSensitive) return true;
    const current = context.narrative.storyOrder;
    if (contract.activeFromEventId === null && contract.activeUntilEventId === null) return true;
    if (current === null) return false;
    if (contract.activeFromEventId && contract.activeFromOrder === null) return false;
    if (contract.activeUntilEventId && contract.activeUntilOrder === null) return false;
    return (contract.activeFromOrder === null || current >= contract.activeFromOrder)
      && (contract.activeUntilOrder === null || current < contract.activeUntilOrder);
  });
  const latest = new Map<string, NarrativeContext['story']['canon'][number]>();
  for (const contract of eligible) {
    const previous = latest.get(contract.contractKey);
    if (!previous || contract.version > previous.version) latest.set(contract.contractKey, contract);
  }
  return [...latest.values()];
}
