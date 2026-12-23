import { ContinuityState, TimelineEvent } from '../timeline/timeline.models';
import {
  compareStoryEventsForTraversal,
  storyTimeIndex,
  storyTimeOf,
} from '../timeline/temporal-semantics';
import { stableHash } from './story-fingerprint';

export interface StoryWorldStateCheckpoint {
  readonly eventId: string;
  readonly order: number;
  readonly fingerprint: string;
  /** subject id -> property -> all active state ids, sorted deterministically */
  readonly activeStateIds: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>>;
}

export interface IncrementalWorldStateResult {
  readonly mode: 'INCREMENTAL' | 'FULL_FALLBACK';
  readonly checkpoints: readonly StoryWorldStateCheckpoint[];
  readonly reusedCheckpoints: number;
}

/**
 * Builds compact deterministic checkpoints. They contain state identities, not
 * prose, and make later cross-scene rules independent from database reads.
 */
export function buildStoryWorldStateCheckpoints(
  events: readonly TimelineEvent[],
  states: readonly ContinuityState[],
): StoryWorldStateCheckpoint[] {
  const ordered = [...events].sort(compareStoryEventsForTraversal);
  const timeByEventId = storyTimeIndex(events);
  const ranks = new Map<number, number>();
  for (const time of [...new Set(timeByEventId.values())].sort((left, right) => left - right))
    ranks.set(time, ranks.size);
  const startsAt = new Map<number, ContinuityState[]>();
  const endsAt = new Map<number, ContinuityState[]>();
  for (const state of [...states].sort((left, right) => left.id.localeCompare(right.id))) {
    if (!state.startsAtEventId) continue;
    const start = timeByEventId.get(state.startsAtEventId);
    const end = state.endsAtEventId
      ? timeByEventId.get(state.endsAtEventId)
      : undefined;
    // Unknown boundaries deliberately stay UNKNOWN, exactly as
    // intervalMembershipAtEvent did. Empty/backwards intervals are never active.
    if (start === undefined || (state.endsAtEventId && end === undefined)) continue;
    if (end !== undefined && end <= start) continue;
    append(startsAt, start, state);
    if (end !== undefined) append(endsAt, end, state);
  }

  const active = new Map<string, Map<string, Set<string>>>();
  let unknownOrder = ranks.size;
  let appliedTime: number | null = null;

  return ordered.map((event) => {
    const time = storyTimeOf(event);
    if (time !== null && time !== appliedTime) {
      // [start, end): a state ending at t is absent at t, while one starting at
      // t is visible to every event simultaneous at t.
      for (const state of endsAt.get(time) ?? []) removeActive(active, state);
      for (const state of startsAt.get(time) ?? []) addActive(active, state);
      appliedTime = time;
    }
    const materialized = time === null ? {} : materializeActive(active);
    const order = time === null ? unknownOrder++ : ranks.get(time)!;
    return {
      eventId: event.id,
      order,
      activeStateIds: materialized,
      fingerprint: stableHash({ eventId: event.id, active: materialized }),
    };
  });
}

/**
 * Reuses the unaffected prefix of an already materialized timeline. The
 * caller must provide the complete set of changed state ids; event ordering
 * changes deliberately fall back to the canonical full sweep.
 */
export function buildStoryWorldStateCheckpointsIncremental(
  events: readonly TimelineEvent[],
  states: readonly ContinuityState[],
  previousEvents: readonly TimelineEvent[],
  previousStates: readonly ContinuityState[],
  previousCheckpoints: readonly StoryWorldStateCheckpoint[],
  dirtyStateIds: readonly string[],
): IncrementalWorldStateResult {
  const ordered = [...events].sort(compareStoryEventsForTraversal);
  const previousOrdered = [...previousEvents].sort(compareStoryEventsForTraversal);
  const sameTimeline = ordered.length === previousOrdered.length
    && ordered.every((event, index) => event.id === previousOrdered[index]?.id
      && storyTimeOf(event) === storyTimeOf(previousOrdered[index]!))
    && previousCheckpoints.length === ordered.length
    && previousCheckpoints.every((checkpoint, index) =>
      checkpoint.eventId === ordered[index]?.id);
  if (!sameTimeline) return fullCheckpointFallback(events, states);
  if (!dirtyStateIds.length) {
    return {
      mode: 'INCREMENTAL',
      checkpoints: previousCheckpoints,
      reusedCheckpoints: previousCheckpoints.length,
    };
  }

  const dirty = new Set(dirtyStateIds);
  const currentById = new Map(states.map(state => [state.id, state]));
  const previousById = new Map(previousStates.map(state => [state.id, state]));
  const currentTimes = storyTimeIndex(events);
  const previousTimes = storyTimeIndex(previousEvents);
  const boundaryCandidates: number[] = [];
  for (const stateId of dirty) {
    const current = currentById.get(stateId);
    const previous = previousById.get(stateId);
    if (!current && !previous) return fullCheckpointFallback(events, states);
    for (const [state, times] of [[current, currentTimes], [previous, previousTimes]] as const) {
      if (!state?.startsAtEventId) continue;
      const start = times.get(state.startsAtEventId);
      const end = state.endsAtEventId ? times.get(state.endsAtEventId) : undefined;
      if (start === undefined || (state.endsAtEventId && end === undefined))
        return fullCheckpointFallback(events, states);
      boundaryCandidates.push(start);
      if (end !== undefined) boundaryCandidates.push(end);
    }
  }
  const earliest = Math.min(...boundaryCandidates);
  if (!Number.isFinite(earliest)) return fullCheckpointFallback(events, states);
  const prefixCount = ordered.findIndex(event => {
    const time = storyTimeOf(event);
    return time === null || time >= earliest;
  });
  const reusableCount = prefixCount < 0 ? ordered.length : prefixCount;
  if (reusableCount === ordered.length) {
    return {
      mode: 'INCREMENTAL',
      checkpoints: previousCheckpoints,
      reusedCheckpoints: reusableCount,
    };
  }

  const ranks = new Map<number, number>();
  for (const time of [...new Set(currentTimes.values())].sort((left, right) => left - right))
    ranks.set(time, ranks.size);
  const startsAt = new Map<number, ContinuityState[]>();
  const endsAt = new Map<number, ContinuityState[]>();
  const active = new Map<string, Map<string, Set<string>>>();
  for (const state of [...states].sort((left, right) => left.id.localeCompare(right.id))) {
    if (!state.startsAtEventId) continue;
    const start = currentTimes.get(state.startsAtEventId);
    const end = state.endsAtEventId ? currentTimes.get(state.endsAtEventId) : undefined;
    if (start === undefined || (state.endsAtEventId && end === undefined)) continue;
    if (end !== undefined && end <= start) continue;
    if (start < earliest && (end === undefined || end > earliest)) addActive(active, state);
    if (start >= earliest) append(startsAt, start, state);
    if (end !== undefined && end >= earliest) append(endsAt, end, state);
  }

  const suffix: StoryWorldStateCheckpoint[] = [];
  let unknownOrder = ranks.size;
  let appliedTime: number | null = null;
  for (const event of ordered.slice(reusableCount)) {
    const time = storyTimeOf(event);
    if (time !== null && time !== appliedTime) {
      for (const state of endsAt.get(time) ?? []) removeActive(active, state);
      for (const state of startsAt.get(time) ?? []) addActive(active, state);
      appliedTime = time;
    }
    const materialized = time === null ? {} : materializeActive(active);
    suffix.push({
      eventId: event.id,
      order: time === null ? unknownOrder++ : ranks.get(time)!,
      activeStateIds: materialized,
      fingerprint: stableHash({ eventId: event.id, active: materialized }),
    });
  }
  return {
    mode: 'INCREMENTAL',
    checkpoints: [...previousCheckpoints.slice(0, reusableCount), ...suffix],
    reusedCheckpoints: reusableCount,
  };
}

function fullCheckpointFallback(
  events: readonly TimelineEvent[],
  states: readonly ContinuityState[],
): IncrementalWorldStateResult {
  return {
    mode: 'FULL_FALLBACK',
    checkpoints: buildStoryWorldStateCheckpoints(events, states),
    reusedCheckpoints: 0,
  };
}

function append(
  index: Map<number, ContinuityState[]>,
  time: number,
  state: ContinuityState,
): void {
  const values = index.get(time) ?? [];
  values.push(state);
  index.set(time, values);
}

function addActive(
  active: Map<string, Map<string, Set<string>>>,
  state: ContinuityState,
): void {
  const subject = active.get(state.subjectEntityId) ?? new Map<string, Set<string>>();
  const property = subject.get(state.propertyKey) ?? new Set<string>();
  property.add(state.id);
  subject.set(state.propertyKey, property);
  active.set(state.subjectEntityId, subject);
}

function removeActive(
  active: Map<string, Map<string, Set<string>>>,
  state: ContinuityState,
): void {
  const subject = active.get(state.subjectEntityId);
  const property = subject?.get(state.propertyKey);
  if (!subject || !property) return;
  property.delete(state.id);
  if (!property.size) subject.delete(state.propertyKey);
  if (!subject.size) active.delete(state.subjectEntityId);
}

function materializeActive(
  active: ReadonlyMap<string, ReadonlyMap<string, ReadonlySet<string>>>,
): Record<string, Record<string, string[]>> {
  const result: Record<string, Record<string, string[]>> = {};
  for (const subjectId of [...active.keys()].sort()) {
    const properties = active.get(subjectId)!;
    const subject: Record<string, string[]> = {};
    for (const propertyKey of [...properties.keys()].sort())
      subject[propertyKey] = [...properties.get(propertyKey)!].sort();
    result[subjectId] = subject;
  }
  return result;
}
