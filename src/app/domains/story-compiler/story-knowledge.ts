import { ContinuityState, TimelineEvent, TimelineParticipation } from '../timeline/timeline.models';
import {
  halfOpenIntervalOverlapStart,
  intervalMembershipAtEvent,
  storyTimeIndex,
} from '../timeline/temporal-semantics';
import { NarrativePov } from '../project-context/project-context.models';
import { StoryCompilerSnapshot } from './story-compiler.snapshot';
import {
  StoryEvidence,
  StoryFindingDraft,
  StorySourceLocation,
} from './story-compiler.models';
import { stableHash } from './story-fingerprint';
import { StoryRuleRegistry } from './story-rule-registry';
import { StoryAnalysisScope } from './story-analysis-scope';

export type StoryEpistemicStatus =
  | 'KNOWS'
  | 'BELIEVES'
  | 'SUSPECTS'
  | 'WAS_TOLD'
  | 'WITNESSED'
  | 'ASSUMES'
  | 'LIES_ABOUT'
  | 'DOES_NOT_KNOW';

export type StoryTruthStatus = 'TRUE' | 'FALSE' | 'UNKNOWN';
export type StoryFactKind = 'FACT' | 'SECRET' | 'ALIAS';
export type StoryKnowledgeUseKind = 'USES_KNOWLEDGE' | 'REVEALS_SECRET' | 'USES_ALIAS' | 'PRIVATE_THOUGHT';
export type StoryFactDefinitionConflict = 'LABEL' | 'TRUTH' | 'READER_REVEAL' | 'ALIAS';

export interface StoryKnowledgeFact {
  readonly id: string;
  readonly label: string;
  readonly kind: StoryFactKind;
  readonly truthStatus: StoryTruthStatus;
  readonly secret: boolean;
  readonly readerRevealEventId: string | null;
  readonly aliasEntityId: string | null;
  readonly alias: string | null;
  /** Derived declarations, not persisted authority or another fact repository. */
  readonly reconciliation?: {
    readonly status: 'CONSISTENT' | 'CONFLICTING';
    readonly conflicts: readonly StoryFactDefinitionConflict[];
    readonly sourceStateIds: readonly string[];
    readonly aliasVariants: readonly string[];
  };
}

export interface StoryKnowledgeAssertion {
  readonly id: string;
  readonly characterId: string;
  readonly factId: string;
  readonly status: StoryEpistemicStatus;
  readonly startsAtEventId: string | null;
  readonly endsAtEventId: string | null;
  readonly sourceEventId: string | null;
  readonly sourceEntityId: string | null;
  readonly confidence: number;
}

export interface StoryKnowledgeUsage {
  readonly id: string;
  readonly eventId: string;
  readonly documentId: string | null;
  readonly characterId: string;
  readonly factId: string | null;
  readonly kind: StoryKnowledgeUseKind;
  readonly perspectiveAssertion: boolean;
}

export interface StoryDocumentPerspective {
  readonly documentId: string;
  readonly entityIds: readonly string[];
}

export interface StoryAliasIdentity {
  readonly entityId: string;
  readonly canonicalName: string;
  readonly aliases: readonly string[];
}

export interface StoryKnowledgeGraph {
  readonly facts: readonly StoryKnowledgeFact[];
  readonly assertions: readonly StoryKnowledgeAssertion[];
  readonly usages: readonly StoryKnowledgeUsage[];
  readonly aliases: readonly StoryAliasIdentity[];
  readonly perspectives: readonly StoryDocumentPerspective[];
  readonly projectPov: NarrativePov;
}

export interface AdvancedContinuityAnalysis {
  readonly graph: StoryKnowledgeGraph;
  readonly findings: readonly StoryFindingDraft[];
}

export const ADVANCED_CONTINUITY_RULE_IDS = {
  knowledgeLeak: 'KNOWLEDGE_USE_BEFORE_ACQUISITION_001',
  knowledgeConflict: 'KNOWLEDGE_STATE_CONFLICT_001',
  factDefinitionConflict: 'KNOWLEDGE_FACT_DEFINITION_CONFLICT_001',
  prematureReveal: 'SECRET_PREMATURE_REVEAL_001',
  aliasCollision: 'ALIAS_AMBIGUOUS_COLLISION_001',
  aliasLeak: 'ALIAS_UNKNOWN_USE_001',
  povPrivateState: 'POV_PRIVATE_STATE_LEAK_001',
  povMultiple: 'POV_MULTIPLE_VIEWPOINTS_001',
} as const;

const EPISTEMIC_STATUSES = new Set<StoryEpistemicStatus>([
  'KNOWS', 'BELIEVES', 'SUSPECTS', 'WAS_TOLD', 'WITNESSED', 'ASSUMES', 'LIES_ABOUT', 'DOES_NOT_KNOW',
]);
const FACT_KINDS = new Set<StoryFactKind>(['FACT', 'SECRET', 'ALIAS']);
const TRUTH_STATUSES = new Set<StoryTruthStatus>(['TRUE', 'FALSE', 'UNKNOWN']);
const KNOWLEDGE_ROLES = new Set<StoryKnowledgeUseKind>([
  'USES_KNOWLEDGE', 'REVEALS_SECRET', 'USES_ALIAS', 'PRIVATE_THOUGHT',
]);

/** Stable local key for legacy knowledge rows that only contain a fact label. */
export function storyKnowledgeFactId(label: string): string {
  return `fact_${stableHash(normalizeIdentity(label))}`;
}

export function buildStoryKnowledgeGraph(snapshot: StoryCompilerSnapshot): StoryKnowledgeGraph {
  const declarations = new Map<string, { fact: StoryKnowledgeFact; stateId: string }[]>();
  const assertions: StoryKnowledgeAssertion[] = [];
  for (const state of snapshot.timelineStates.filter(item => item.propertyKey === 'KNOWLEDGE')) {
    const fact = factFromState(state);
    if (!fact) continue;
    const group = declarations.get(fact.id) ?? [];
    group.push({ fact, stateId: state.id });
    declarations.set(fact.id, group);
    assertions.push(assertionFromState(state, fact.id));
  }

  const events = new Map(snapshot.timelineEvents.map(event => [event.id, event]));
  const usages = snapshot.timelineParticipations.flatMap(participation => {
    const kind = knowledgeUseKind(participation.role);
    if (!kind) return [];
    const factId = string(participation.metadata['knowledgeFactId']) || null;
    const event = events.get(participation.eventId);
    return [{
      id: `${participation.eventId}:${participation.entityId}:${participation.role}:${factId ?? 'none'}`,
      eventId: participation.eventId,
      documentId: event?.documentId ?? null,
      characterId: participation.entityId,
      factId,
      kind,
      perspectiveAssertion: participation.metadata['perspectiveAssertion'] === true || kind === 'PRIVATE_THOUGHT',
    } satisfies StoryKnowledgeUsage];
  });

  const aliases = snapshot.continuity.entities.map(entity => ({
    entityId: entity.id,
    canonicalName: entity.name,
    aliases: [...new Set((entity.aliases ?? []).map(alias => alias.trim()).filter(Boolean))],
  }));
  const perspectivesByDocument = new Map<string, Set<string>>();
  for (const mention of snapshot.continuity.mentions) {
    if (!(mention.roles ?? []).some(role => normalizeIdentity(role) === 'pov')) continue;
    const values = perspectivesByDocument.get(mention.documentId) ?? new Set<string>();
    values.add(mention.entityId);
    perspectivesByDocument.set(mention.documentId, values);
  }

  return {
    facts: [...declarations.values()].map(reconcileFactDefinitions).sort((left, right) => left.id.localeCompare(right.id)),
    assertions: assertions.sort((left, right) => left.id.localeCompare(right.id)),
    usages: usages.sort((left, right) => left.id.localeCompare(right.id)),
    aliases,
    perspectives: [...perspectivesByDocument].map(([documentId, entityIds]) => ({
      documentId,
      entityIds: [...entityIds].sort(),
    })).sort((left, right) => left.documentId.localeCompare(right.documentId)),
    projectPov: snapshot.projectDna?.pov ?? 'UNSET',
  };
}

export function analyzeAdvancedContinuity(
  snapshot: StoryCompilerSnapshot,
  registry: StoryRuleRegistry,
  selectedRuleIds?: ReadonlySet<string>,
  scope?: StoryAnalysisScope | null,
): AdvancedContinuityAnalysis {
  if (selectedRuleIds && !Object.values(ADVANCED_CONTINUITY_RULE_IDS)
    .some(ruleId => selectedRuleIds.has(ruleId))) {
    return {
      graph: {
        facts: [], assertions: [], usages: [], aliases: [], perspectives: [],
        projectPov: snapshot.projectDna?.pov ?? 'UNSET',
      },
      findings: [],
    };
  }
  const graph = buildStoryKnowledgeGraph(snapshot);
  const findings: StoryFindingDraft[] = [];
  const eventOrder = storyTimeIndex(snapshot.timelineEvents);
  const eventById = new Map(snapshot.timelineEvents.map(event => [event.id, event]));
  const factById = new Map(graph.facts.map(fact => [fact.id, fact]));
  const assertionsBySubjectFact = groupAssertions(graph.assertions);
  const perspectiveByDocument = new Map(graph.perspectives.map(item => [item.documentId, item.entityIds]));
  const runs = (ruleId: string): boolean => !selectedRuleIds || selectedRuleIds.has(ruleId);

  // A fact ID is shared across characters. This linear integrity check uses
  // the complete graph even in incremental runs, rather than selecting an
  // arbitrary character's definition. Other rule execution stays scoped.
  if (runs(ADVANCED_CONTINUITY_RULE_IDS.factDefinitionConflict)) {
    const statesById = new Map(snapshot.timelineStates.map(state => [state.id, state]));
    for (const fact of graph.facts) {
      if (fact.reconciliation?.status !== 'CONFLICTING') continue;
      const sources = fact.reconciliation.sourceStateIds.flatMap(id => {
        const state = statesById.get(id);
        return state ? [state] : [];
      });
      const finding = draft(registry, ADVANCED_CONTINUITY_RULE_IDS.factDefinitionConflict, {
        type: 'KNOWLEDGE_FACT_DEFINITION_CONFLICT',
        title: 'Declaraciones incompatibles de un mismo hecho',
        message: 'Varias declaraciones comparten un ID pero discrepan en su definición. No se elige una como autoridad; revisa las fuentes antes de resolverlo.',
        documentId: null, eventId: null,
        entities: [...new Set(sources.map(state => state.subjectEntityId))].sort(), factId: fact.id,
      });
      const evidence = sources.map(state => evidenceItem('FACT', 'Declaración estructurada del hecho', location({
        entityId: state.subjectEntityId, eventId: state.startsAtEventId,
        documentId: state.startsAtEventId ? eventById.get(state.startsAtEventId)?.documentId ?? null : null,
      }), { factId: fact.id, continuityStateId: state.id, conflictingFields: fact.reconciliation!.conflicts }));
      findings.push({ ...finding, evidence, sourceLocations: evidence.map(item => item.location),
        metadata: { ...finding.metadata, sourceStateIds: fact.reconciliation.sourceStateIds, conflictingFields: fact.reconciliation.conflicts },
      });
    }
  }

  if (runs(ADVANCED_CONTINUITY_RULE_IDS.knowledgeLeak) || runs(ADVANCED_CONTINUITY_RULE_IDS.aliasLeak)) {
    for (const usage of graph.usages.filter(item => item.factId
      && item.kind !== 'PRIVATE_THOUGHT' && usageInScope(item, scope))) {
      if (!eventOrder.has(usage.eventId) || !usage.factId) continue;
      const active = (assertionsBySubjectFact.get(`${usage.characterId}:${usage.factId}`) ?? [])
        .filter(assertion => activeAt(assertion, usage.eventId, eventOrder));
      if (active.some(assertion => assertion.status !== 'DOES_NOT_KNOW')) continue;
      const fact = factById.get(usage.factId);
      const aliasRule = usage.kind === 'USES_ALIAS' || fact?.kind === 'ALIAS';
      const ruleId = aliasRule
        ? ADVANCED_CONTINUITY_RULE_IDS.aliasLeak
        : ADVANCED_CONTINUITY_RULE_IDS.knowledgeLeak;
      if (!runs(ruleId)) continue;
      findings.push(draft(registry, ruleId, {
        type: aliasRule ? 'ALIAS_USED_BEFORE_KNOWN' : 'KNOWLEDGE_USED_BEFORE_ACQUISITION',
        title: aliasRule ? 'Alias usado antes de conocerse' : 'Información usada antes de adquirirse',
        message: active.some(assertion => assertion.status === 'DOES_NOT_KNOW')
          ? 'El estado estructurado indica que el personaje todavía no conoce esta información.'
          : 'No existe una adquisición, testimonio o creencia anterior activa para esta información.',
        documentId: usage.documentId,
        eventId: usage.eventId,
        entities: [usage.characterId, fact?.aliasEntityId].filter(present),
        factId: usage.factId,
      }));
    }
  }

  if (runs(ADVANCED_CONTINUITY_RULE_IDS.knowledgeConflict)) {
    for (const assertions of assertionsBySubjectFact.values()) {
      if (scope && !assertions.some(item => scope.entityIds.has(item.characterId)
        || Boolean(item.startsAtEventId && scope.eventIds.has(item.startsAtEventId))
        || Boolean(item.endsAtEventId && scope.eventIds.has(item.endsAtEventId)))) continue;
      for (let leftIndex = 0; leftIndex < assertions.length; leftIndex += 1) {
        for (let rightIndex = leftIndex + 1; rightIndex < assertions.length; rightIndex += 1) {
          const left = assertions[leftIndex]!;
          const right = assertions[rightIndex]!;
          if ((left.status === 'DOES_NOT_KNOW') === (right.status === 'DOES_NOT_KNOW')) continue;
          const overlap = overlapStart(left, right, eventOrder);
          if (!overlap) continue;
          const fact = factById.get(left.factId);
          findings.push(draft(registry, ADVANCED_CONTINUITY_RULE_IDS.knowledgeConflict, {
            type: 'KNOWLEDGE_STATE_CONFLICT',
            title: 'Estados de conocimiento incompatibles',
            message: 'El personaje figura simultáneamente como conocedor y desconocedor del mismo hecho.',
            documentId: eventById.get(overlap.eventId)?.documentId ?? null,
            eventId: overlap.eventId,
            entities: [left.characterId],
            factId: fact?.id ?? left.factId,
          }));
        }
      }
    }
  }

  if (runs(ADVANCED_CONTINUITY_RULE_IDS.prematureReveal)) {
    for (const usage of graph.usages.filter(item => item.kind === 'REVEALS_SECRET'
      && item.factId && usageInScope(item, scope))) {
      const fact = factById.get(usage.factId!);
      if (!fact?.secret || !fact.readerRevealEventId) continue;
      const actual = eventOrder.get(usage.eventId);
      const planned = eventOrder.get(fact.readerRevealEventId);
      if (actual === undefined || planned === undefined || actual >= planned) continue;
      findings.push(draft(registry, ADVANCED_CONTINUITY_RULE_IDS.prematureReveal, {
        type: 'SECRET_PREMATURE_REVEAL',
        title: 'Secreto revelado antes del punto previsto',
        message: 'La revelación ocurre antes del evento que el escritor marcó como revelación para el lector.',
        documentId: usage.documentId,
        eventId: usage.eventId,
        entities: [usage.characterId],
        factId: fact.id,
        extraEvidenceEventId: fact.readerRevealEventId,
      }));
    }
  }

  if (runs(ADVANCED_CONTINUITY_RULE_IDS.aliasCollision)) {
    const ownersByName = new Map<string, Set<string>>();
    for (const identity of graph.aliases) {
      for (const label of [identity.canonicalName, ...identity.aliases]) {
        const key = normalizeIdentity(label);
        if (!key) continue;
        const owners = ownersByName.get(key) ?? new Set<string>();
        owners.add(identity.entityId);
        ownersByName.set(key, owners);
      }
    }
    for (const [alias, owners] of ownersByName) {
      if (owners.size < 2) continue;
      if (scope && ![...owners].some(entityId => scope.entityIds.has(entityId))) continue;
      findings.push(draft(registry, ADVANCED_CONTINUITY_RULE_IDS.aliasCollision, {
        type: 'ALIAS_COLLISION',
        title: 'Nombre o alias ambiguo',
        message: 'La misma forma de nombre pertenece a varias entidades y puede volver ambiguas las referencias.',
        documentId: null,
        eventId: null,
        entities: [...owners].sort(),
        factId: `alias:${stableHash(alias)}`,
      }));
    }
  }

  if (runs(ADVANCED_CONTINUITY_RULE_IDS.povMultiple)
    && (graph.projectPov === 'FIRST' || graph.projectPov === 'THIRD_LIMITED')) {
    for (const perspective of graph.perspectives.filter(item => item.entityIds.length > 1
      && (!scope || scope.documentIds.has(item.documentId)
        || item.entityIds.some(id => scope.entityIds.has(id))))) {
      findings.push(draft(registry, ADVANCED_CONTINUITY_RULE_IDS.povMultiple, {
        type: 'MULTIPLE_POV_IN_LIMITED_DOCUMENT',
        title: 'Varios puntos de vista en un capítulo limitado',
        message: 'El proyecto declara un punto de vista limitado, pero este capítulo enlaza más de un personaje con rol POV.',
        documentId: perspective.documentId,
        eventId: null,
        entities: perspective.entityIds,
        factId: null,
      }));
    }
  }

  if (runs(ADVANCED_CONTINUITY_RULE_IDS.povPrivateState) && graph.projectPov !== 'THIRD_OMNISCIENT') {
    for (const usage of graph.usages.filter(item => item.perspectiveAssertion
      && usageInScope(item, scope))) {
      const event = eventById.get(usage.eventId);
      const explicit = string(event?.metadata['povEntityId']);
      const allowed = explicit
        ? [explicit]
        : usage.documentId && (perspectiveByDocument.get(usage.documentId)?.length ?? 0) > 0
          ? perspectiveByDocument.get(usage.documentId) ?? []
          : snapshot.projectDna?.povEntityId ? [snapshot.projectDna.povEntityId] : [];
      if (!allowed.length || allowed.includes(usage.characterId)) continue;
      findings.push(draft(registry, ADVANCED_CONTINUITY_RULE_IDS.povPrivateState, {
        type: 'POV_PRIVATE_STATE_LEAK',
        title: 'Estado privado fuera del punto de vista',
        message: 'El evento presenta pensamiento o conocimiento privado de un personaje distinto al POV estructurado.',
        documentId: usage.documentId,
        eventId: usage.eventId,
        entities: [usage.characterId, ...allowed],
        factId: usage.factId,
      }));
    }
  }

  return { graph, findings };
}

function usageInScope(
  usage: StoryKnowledgeUsage,
  scope?: StoryAnalysisScope | null,
): boolean {
  return !scope || scope.entityIds.has(usage.characterId)
    || scope.eventIds.has(usage.eventId)
    || Boolean(usage.documentId && scope.documentIds.has(usage.documentId));
}

function factFromState(state: ContinuityState): StoryKnowledgeFact | null {
  const data = state.valueData ?? {};
  const label = string(data['fact']).trim();
  if (!label) return null;
  const kind = enumValue(data['kind'], FACT_KINDS, data['isSecret'] === true ? 'SECRET' : 'FACT');
  return {
    id: string(data['factId']) || storyKnowledgeFactId(label),
    // Compare complete declarations before bounding their display label.
    label,
    kind,
    truthStatus: enumValue(data['truthStatus'], TRUTH_STATUSES, 'UNKNOWN'),
    secret: data['isSecret'] === true || kind === 'SECRET',
    readerRevealEventId: string(data['readerRevealEventId']) || null,
    aliasEntityId: string(data['aliasEntityId']) || null,
    alias: string(data['alias']).trim() || null,
  };
}

function reconcileFactDefinitions(declarations: readonly { fact: StoryKnowledgeFact; stateId: string }[]): StoryKnowledgeFact {
  const facts = declarations.map(item => item.fact);
  const labels = [...new Set(facts.map(fact => fact.label.normalize('NFC').replace(/\s+/gu, ' ').trim()))].sort();
  const labelKeys = new Set(labels.map(label => label.toLowerCase()));
  const truths = new Set(facts.map(fact => fact.truthStatus).filter(value => value !== 'UNKNOWN'));
  const reveals = new Set(facts.map(fact => fact.readerRevealEventId).filter(present));
  const aliasOwners = new Set(facts.map(fact => fact.aliasEntityId).filter(present));
  const aliasVariants = [...new Set(facts.map(fact => fact.alias?.normalize('NFC')).filter(present))].sort();
  const aliasKeys = new Set(aliasVariants.map(alias => alias.toLowerCase()));
  const conflicts: StoryFactDefinitionConflict[] = [];
  if (labelKeys.size > 1) conflicts.push('LABEL');
  if (truths.size > 1) conflicts.push('TRUTH');
  if (reveals.size > 1) conflicts.push('READER_REVEAL');
  if (aliasOwners.size > 1 || aliasKeys.size > 1) conflicts.push('ALIAS');
  const secret = facts.some(fact => fact.secret);
  const missingSecretReveal = facts.some(fact => fact.secret && !fact.readerRevealEventId);
  return {
    id: facts[0]!.id,
    label: labelKeys.size > 1 ? 'Definiciones incompatibles de un hecho' : labels[0]!.slice(0, 240),
    kind: facts.some(fact => fact.kind === 'ALIAS') ? 'ALIAS' : secret ? 'SECRET' : 'FACT',
    truthStatus: conflicts.length ? 'UNKNOWN' : [...truths][0] ?? 'UNKNOWN',
    secret,
    readerRevealEventId: reveals.size === 1 && !missingSecretReveal ? [...reveals][0]! : null,
    aliasEntityId: aliasOwners.size === 1 && !conflicts.includes('ALIAS') ? [...aliasOwners][0]! : null,
    alias: aliasKeys.size === 1 && !conflicts.includes('ALIAS') ? aliasVariants[0]! : null,
    reconciliation: { status: conflicts.length ? 'CONFLICTING' : 'CONSISTENT', conflicts,
      sourceStateIds: [...new Set(declarations.map(item => item.stateId))].sort(), aliasVariants },
  };
}

function assertionFromState(state: ContinuityState, factId: string): StoryKnowledgeAssertion {
  const data = state.valueData ?? {};
  return {
    id: state.id,
    characterId: state.subjectEntityId,
    factId,
    status: enumValue(data['epistemicStatus'], EPISTEMIC_STATUSES, 'KNOWS'),
    startsAtEventId: state.startsAtEventId,
    endsAtEventId: state.endsAtEventId,
    sourceEventId: string(data['sourceEventId']) || state.startsAtEventId,
    sourceEntityId: string(data['sourceEntityId']) || null,
    confidence: clamp(number(data['confidence']) ?? 1),
  };
}

function knowledgeUseKind(value: string): StoryKnowledgeUseKind | null {
  const normalized = value.trim().toUpperCase() as StoryKnowledgeUseKind;
  return KNOWLEDGE_ROLES.has(normalized) ? normalized : null;
}

function activeAt(
  assertion: StoryKnowledgeAssertion,
  eventId: string,
  events: ReadonlyMap<string, number>,
): boolean {
  if (
    intervalMembershipAtEvent(
      assertion.startsAtEventId,
      assertion.endsAtEventId,
      eventId,
      events,
    ) !== 'ACTIVE'
  )
    return false;
  if (!assertion.sourceEventId) return true;
  const source = events.get(assertion.sourceEventId);
  const current = events.get(eventId);
  return source !== undefined && current !== undefined && source <= current;
}

function groupAssertions(assertions: readonly StoryKnowledgeAssertion[]): Map<string, StoryKnowledgeAssertion[]> {
  const groups = new Map<string, StoryKnowledgeAssertion[]>();
  for (const assertion of assertions) {
    const key = `${assertion.characterId}:${assertion.factId}`;
    groups.set(key, [...(groups.get(key) ?? []), assertion]);
  }
  return groups;
}

function overlapStart(
  left: StoryKnowledgeAssertion,
  right: StoryKnowledgeAssertion,
  events: ReadonlyMap<string, number>,
): { eventId: string } | null {
  const overlap = halfOpenIntervalOverlapStart(left, right, events);
  if (overlap === null) return null;
  const eventId = [left.startsAtEventId, right.startsAtEventId]
    .filter((id): id is string => Boolean(id) && events.get(id!) === overlap)
    .sort()[0];
  return eventId ? { eventId } : null;
}

function draft(
  registry: StoryRuleRegistry,
  ruleId: string,
  input: {
    type: string;
    title: string;
    message: string;
    documentId: string | null;
    eventId: string | null;
    entities: readonly string[];
    factId: string | null;
    extraEvidenceEventId?: string;
  },
): StoryFindingDraft {
  const definition = registry.require(ruleId);
  const primary = location({
    documentId: input.documentId,
    eventId: input.eventId,
    entityId: input.entities[0] ?? null,
  });
  const evidence: StoryEvidence[] = [evidenceItem(
    input.factId ? 'FACT' : input.eventId ? 'EVENT' : 'ENTITY',
    input.factId ? 'Hecho estructurado implicado' : input.eventId ? 'Evento estructurado implicado' : 'Entidades implicadas',
    primary,
    { factId: input.factId, entityIds: input.entities },
  )];
  if (input.extraEvidenceEventId) {
    evidence.push(evidenceItem(
      'EVENT',
      'Punto de revelación previsto',
      location({ eventId: input.extraEvidenceEventId }),
      { role: 'readerRevealEvent' },
    ));
  }
  return {
    ruleId,
    category: definition.category,
    type: input.type,
    severity: definition.defaultSeverity,
    confidence: definition.defaultConfidence,
    title: input.title,
    message: input.message,
    chapterId: input.documentId,
    sceneId: null,
    entities: [...new Set(input.entities)],
    evidence,
    sourceLocations: evidence.map(item => item.location),
    metadata: { sourceSystem: 'STORY_COMPILER', factId: input.factId },
  };
}

function evidenceItem(
  kind: StoryEvidence['kind'],
  label: string,
  source: StorySourceLocation,
  metadata: Readonly<Record<string, unknown>>,
): StoryEvidence {
  return {
    id: `evidence_${stableHash({ kind, source, metadata })}`,
    kind,
    label,
    location: source,
    excerptHash: null,
    metadata,
  };
}

function location(input: Partial<StorySourceLocation>): StorySourceLocation {
  return {
    documentId: input.documentId ?? null,
    sceneId: input.sceneId ?? null,
    eventId: input.eventId ?? null,
    entityId: input.entityId ?? null,
    from: input.from ?? null,
    to: input.to ?? null,
  };
}

function normalizeIdentity(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/gu, '').trim().toLowerCase().replace(/\s+/gu, ' ');
}
function string(value: unknown): string { return typeof value === 'string' ? value : ''; }
function number(value: unknown): number | null { return typeof value === 'number' && Number.isFinite(value) ? value : null; }
function clamp(value: number): number { return Math.max(0, Math.min(1, value)); }
function enumValue<T extends string>(value: unknown, allowed: ReadonlySet<T>, fallback: T): T {
  return typeof value === 'string' && allowed.has(value as T) ? value as T : fallback;
}
function present<T>(value: T | null | undefined): value is T { return value !== null && value !== undefined; }
