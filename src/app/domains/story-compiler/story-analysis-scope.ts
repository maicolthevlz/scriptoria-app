import { ContinuityContext } from '../continuity/continuity.models';
import { StoryCompilerSnapshot } from './story-compiler.snapshot';
import { StoryIncrementalPlan } from './story-compiler.models';

/**
 * Conservative dependency closure used only after the planner proved that a
 * compatible previous build exists. Empty/unknown closures return `null`,
 * which deliberately means "scan the complete snapshot".
 */
export interface StoryAnalysisScope {
  readonly documentIds: ReadonlySet<string>;
  readonly entityIds: ReadonlySet<string>;
  readonly eventIds: ReadonlySet<string>;
  readonly threadIds: ReadonlySet<string>;
  readonly beatIds: ReadonlySet<string>;
}

export function buildStoryAnalysisScope(
  snapshot: StoryCompilerSnapshot,
  context: ContinuityContext,
  plan: StoryIncrementalPlan,
): StoryAnalysisScope | null {
  if (plan.mode === 'FULL' || plan.requiresFullExecution) return null;

  // Project-wide inputs cannot be bounded without risking a false negative.
  if (plan.dirtyNodes.some(node =>
    node.kind === 'ENGINE' || node.kind === 'RULE' || node.kind === 'EXCEPTION'
      || node.kind === 'CANON' || node.kind === 'POV')) return null;

  const hasStructuralDocumentChange = plan.dirtyNodes.some(node =>
    node.kind === 'DOCUMENT');
  const documentIds = new Set([
    ...plan.affectedDocumentIds,
    ...(hasStructuralDocumentChange ? plan.downstreamDocumentIds : []),
  ]);
  const entityIds = new Set(plan.affectedEntityIds);
  const eventIds = new Set<string>();
  const threadIds = new Set<string>();
  const beatIds = new Set<string>();
  const needsPlotClosure = plan.dirtyNodes.some(node =>
    node.kind === 'THREAD' || node.kind === 'STORY_BEAT' || node.kind === 'PROMISE')
    || plan.affectedRuleIds.some(ruleId =>
      ruleId.includes('CAUSAL') || ruleId.includes('SETUP')
        || ruleId.includes('PLOT_THREAD') || ruleId.includes('PROMISE'));

  for (const node of plan.dirtyNodes) {
    if (node.kind === 'EVENT') eventIds.add(stripTimelinePrefix(node.id));
    if (node.kind === 'THREAD') threadIds.add(stripPlotPrefix(node.id));
    if (node.kind === 'STORY_BEAT' || node.kind === 'PROMISE') beatIds.add(node.id);
  }

  let changed = true;
  while (changed) {
    changed = false;
    for (const event of context.events) {
      if (eventIds.has(event.id) || (event.documentId && documentIds.has(event.documentId))
        || Object.keys(event.roles).some(id => entityIds.has(id))) {
        changed = add(eventIds, event.id) || changed;
        if (event.documentId) changed = add(documentIds, event.documentId) || changed;
        for (const entityId of Object.keys(event.roles))
          changed = add(entityIds, entityId) || changed;
      }
    }
    for (const event of snapshot.timelineEvents) {
      if (eventIds.has(event.id) || (event.documentId && documentIds.has(event.documentId))) {
        changed = add(eventIds, event.id) || changed;
        if (event.documentId) changed = add(documentIds, event.documentId) || changed;
      }
    }
    for (const participation of snapshot.timelineParticipations) {
      if (eventIds.has(participation.eventId) || entityIds.has(participation.entityId)) {
        changed = add(eventIds, participation.eventId) || changed;
        changed = add(entityIds, participation.entityId) || changed;
      }
    }
    for (const state of snapshot.timelineStates) {
      if (entityIds.has(state.subjectEntityId)
        || Boolean(state.startsAtEventId && eventIds.has(state.startsAtEventId))
        || Boolean(state.endsAtEventId && eventIds.has(state.endsAtEventId))) {
        changed = add(entityIds, state.subjectEntityId) || changed;
        if (state.startsAtEventId) changed = add(eventIds, state.startsAtEventId) || changed;
        if (state.endsAtEventId) changed = add(eventIds, state.endsAtEventId) || changed;
      }
    }
    if (needsPlotClosure) {
      for (const thread of context.threads) {
        if (threadIds.has(thread.id) || thread.entityIds.some(id => entityIds.has(id))) {
          changed = add(threadIds, thread.id) || changed;
          for (const entityId of thread.entityIds)
            changed = add(entityIds, entityId) || changed;
        }
      }
      for (const beat of snapshot.plotBeats ?? []) {
        const connected = beatIds.has(beat.id) || threadIds.has(beat.storyThreadId)
          || Boolean(beat.documentId && documentIds.has(beat.documentId))
          || Boolean(beat.timelineEventId && eventIds.has(beat.timelineEventId))
          || Boolean(beat.causedByBeatId && beatIds.has(beat.causedByBeatId));
        if (!connected) continue;
        changed = add(beatIds, beat.id) || changed;
        changed = add(threadIds, beat.storyThreadId) || changed;
        if (beat.documentId) changed = add(documentIds, beat.documentId) || changed;
        if (beat.timelineEventId) changed = add(eventIds, beat.timelineEventId) || changed;
        if (beat.causedByBeatId) changed = add(beatIds, beat.causedByBeatId) || changed;
      }
    }
  }

  const hasResolvableNode = documentIds.size || entityIds.size || eventIds.size
    || threadIds.size || beatIds.size;
  return hasResolvableNode
    ? { documentIds, entityIds, eventIds, threadIds, beatIds }
    : null;
}

export function storyFindingTouchesScope(
  input: {
    readonly chapterId: string | null;
    readonly sceneId: string | null;
    readonly entities: readonly string[];
    readonly sourceLocations: readonly {
      readonly documentId: string | null;
      readonly eventId: string | null;
      readonly entityId: string | null;
    }[];
    readonly metadata: Readonly<Record<string, unknown>>;
  },
  scope: StoryAnalysisScope | null,
): boolean {
  if (!scope) return true;
  // Entity findings are owned by their subjects. A document can enter the
  // closure merely because another entity appears there; that must not resolve
  // unrelated findings from the same chapter.
  if (input.entities.length)
    return input.entities.some(id => scope.entityIds.has(id));
  if (input.chapterId && scope.documentIds.has(input.chapterId)) return true;
  if (input.sceneId && scope.documentIds.has(input.sceneId)) return true;
  if (input.sourceLocations.some(location =>
    Boolean(location.documentId && scope.documentIds.has(location.documentId))
      || Boolean(location.eventId && scope.eventIds.has(location.eventId))
      || Boolean(location.entityId && scope.entityIds.has(location.entityId)))) return true;
  return metadataTouchesScope(input.metadata, scope);
}

function metadataTouchesScope(
  value: unknown,
  scope: StoryAnalysisScope,
  depth = 0,
): boolean {
  if (depth > 4) return false;
  if (typeof value === 'string') return scope.documentIds.has(value)
    || scope.entityIds.has(value) || scope.eventIds.has(value)
    || scope.threadIds.has(value) || scope.beatIds.has(value);
  if (Array.isArray(value))
    return value.some(item => metadataTouchesScope(item, scope, depth + 1));
  if (!value || typeof value !== 'object') return false;
  return Object.values(value).some(item => metadataTouchesScope(item, scope, depth + 1));
}

function stripTimelinePrefix(value: string): string {
  return value.startsWith('timeline:') ? value.slice('timeline:'.length) : value;
}

function stripPlotPrefix(value: string): string {
  return value.startsWith('plot:') ? value.slice('plot:'.length) : value;
}

function add(values: Set<string>, value: string): boolean {
  const size = values.size;
  values.add(value);
  return values.size !== size;
}
