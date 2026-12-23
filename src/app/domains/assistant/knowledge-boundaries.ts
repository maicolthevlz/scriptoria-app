import type { StoryKnowledgeGraph } from '../story-compiler/story-knowledge';
import { intervalMembershipAtEvent, storyTimeIndex } from '../timeline/temporal-semantics';
import type { NarrativeKnowledgeContext } from './narrative-context.models';

/** Adapts the compiler graph without altering it. Unknown dates never imply knowledge. */
export function scopeKnowledgeForScene(graph: StoryKnowledgeGraph,
  events: readonly { id: string; sortValue: number | null }[], currentEventId: string | null,
  povEntityId: string | null = null,
): NarrativeKnowledgeContext {
  const positions = storyTimeIndex(events);
  const current = currentEventId ? positions.get(currentEventId) : undefined;
  const conflictingFacts = new Set(graph.facts.filter(fact => fact.reconciliation?.status === 'CONFLICTING').map(fact => fact.id));
  const reached = (id: string | null) => !id || (current !== undefined && positions.has(id) && positions.get(id)! <= current);
  // WORLD_TRUTH is not POV_KNOWLEDGE. Resolve the viewpoint before bounding
  // the projection; unrelated characters must neither grant access nor crowd
  // the actual viewpoint out of the first 120 rows.
  const scoped = graph.assertions.filter(assertion => povEntityId !== null && assertion.characterId === povEntityId).map(assertion => ({
    characterId: assertion.characterId, factId: assertion.factId,
    status: intervalMembershipAtEvent(
      assertion.startsAtEventId,
      assertion.endsAtEventId,
      currentEventId,
      positions,
    ) === 'ACTIVE' && reached(assertion.sourceEventId)
      ? assertion.status : 'UNKNOWN',
    sourceEventId: assertion.sourceEventId,
  }));
  const statuses = new Map<string, Set<string>>();
  for (const assertion of scoped) {
    if (assertion.status === 'UNKNOWN') continue;
    const values = statuses.get(assertion.factId) ?? new Set<string>();
    values.add(assertion.status);
    statuses.set(assertion.factId, values);
  }
  // Decide conflicts using ALL scoped rows, even if a negative assertion is
  // beyond the output cap. Never pick an arbitrary positive statement.
  const assertions = scoped.slice(0, 120).map(assertion => ({ ...assertion,
    status: assertion.status !== 'UNKNOWN' && (conflictingFacts.has(assertion.factId)
      || (statuses.get(assertion.factId)?.has('DOES_NOT_KNOW') && (statuses.get(assertion.factId)?.size ?? 0) > 1))
      ? 'CONFLICTING' : assertion.status,
  }));
  const visible = new Map<string, string>();
  for (const assertion of assertions) {
    if (!['UNKNOWN', 'DOES_NOT_KNOW', 'CONFLICTING'].includes(assertion.status) && visible.get(assertion.factId) !== 'KNOWS') visible.set(assertion.factId, assertion.status);
  }
  const withheld = new Set(graph.facts.filter(fact =>
    (fact.secret && (!fact.readerRevealEventId || !reached(fact.readerRevealEventId)))
    || conflictingFacts.has(fact.id) || !visible.has(fact.id),
  ).map(fact => fact.id));
  const aliasKey = (value: string) => value.normalize('NFC').toLocaleLowerCase();
  const hiddenAliases = new Set(graph.facts.filter(fact => withheld.has(fact.id)).flatMap(fact =>
    (fact.reconciliation?.aliasVariants ?? (fact.alias ? [fact.alias] : [])).map(aliasKey)));
  return {
    facts: graph.facts.slice(0, 80).map(fact => ({ id: fact.id,
      label: withheld.has(fact.id) ? 'UNKNOWN: contenido no disponible en esta escena' : fact.label,
      kind: fact.kind, truthStatus: withheld.has(fact.id) || visible.get(fact.id) !== 'KNOWS' ? 'UNKNOWN' : fact.truthStatus })),
    assertions,
    aliases: graph.aliases.slice(0, 80).map(identity => ({ ...identity,
      aliases: identity.aliases.filter(alias => !hiddenAliases.has(aliasKey(alias))).slice(0, 8) })),
  };
}
