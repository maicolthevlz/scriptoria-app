/**
 * Canonical temporal semantics for persisted story events.
 *
 * `sortValue` is diegetic time. Equal finite values are simultaneous. An id is
 * used only to make traversal deterministic and never changes narrative time.
 * Unknown positions are not ordered relative to known story time.
 *
 * State intervals are half-open: [start, end). The start event is active and
 * the end event is not. This lets a state end exactly where its successor starts.
 */
export interface StoryTemporalEvent {
  readonly id: string;
  readonly sortValue: number | null;
}

export type StoryTemporalRelation =
  | "BEFORE"
  | "SIMULTANEOUS"
  | "AFTER"
  | "UNKNOWN";

export type StoryIntervalMembership = "ACTIVE" | "INACTIVE" | "UNKNOWN";

export function storyTimeOf(
  event: Pick<StoryTemporalEvent, "sortValue">,
): number | null {
  return event.sortValue !== null && Number.isFinite(event.sortValue)
    ? event.sortValue
    : null;
}

export function compareStoryChronology(
  left: StoryTemporalEvent,
  right: StoryTemporalEvent,
): StoryTemporalRelation {
  const leftTime = storyTimeOf(left);
  const rightTime = storyTimeOf(right);
  if (leftTime === null || rightTime === null) return "UNKNOWN";
  if (leftTime === rightTime) return "SIMULTANEOUS";
  return leftTime < rightTime ? "BEFORE" : "AFTER";
}

/** Deterministic iteration only; ids never become temporal evidence. */
export function compareStoryEventsForTraversal(
  left: StoryTemporalEvent,
  right: StoryTemporalEvent,
): number {
  const leftTime = storyTimeOf(left);
  const rightTime = storyTimeOf(right);
  if (leftTime !== null && rightTime !== null && leftTime !== rightTime)
    return leftTime - rightTime;
  if (leftTime !== null && rightTime === null) return -1;
  if (leftTime === null && rightTime !== null) return 1;
  return left.id.localeCompare(right.id);
}

export function storyTimeIndex(
  events: readonly StoryTemporalEvent[],
): ReadonlyMap<string, number> {
  return new Map(
    events.flatMap((event) => {
      const time = storyTimeOf(event);
      return time === null ? [] : [[event.id, time] as const];
    }),
  );
}

export function intervalMembershipAtEvent(
  startsAtEventId: string | null,
  endsAtEventId: string | null,
  currentEventId: string | null,
  timeByEventId: ReadonlyMap<string, number>,
): StoryIntervalMembership {
  if (!startsAtEventId || !currentEventId) return "UNKNOWN";
  const start = timeByEventId.get(startsAtEventId);
  const current = timeByEventId.get(currentEventId);
  const end = endsAtEventId ? timeByEventId.get(endsAtEventId) : undefined;
  if (start === undefined || current === undefined) return "UNKNOWN";
  if (endsAtEventId && end === undefined) return "UNKNOWN";
  return current >= start && (end === undefined || current < end)
    ? "ACTIVE"
    : "INACTIVE";
}

export function halfOpenIntervalOverlapStart(
  left: { readonly startsAtEventId: string | null; readonly endsAtEventId: string | null },
  right: { readonly startsAtEventId: string | null; readonly endsAtEventId: string | null },
  timeByEventId: ReadonlyMap<string, number>,
): number | null {
  if (!left.startsAtEventId || !right.startsAtEventId) return null;
  const leftStart = timeByEventId.get(left.startsAtEventId);
  const rightStart = timeByEventId.get(right.startsAtEventId);
  const leftEnd = left.endsAtEventId
    ? timeByEventId.get(left.endsAtEventId)
    : Number.POSITIVE_INFINITY;
  const rightEnd = right.endsAtEventId
    ? timeByEventId.get(right.endsAtEventId)
    : Number.POSITIVE_INFINITY;
  if (
    leftStart === undefined ||
    rightStart === undefined ||
    leftEnd === undefined ||
    rightEnd === undefined
  )
    return null;
  const overlapStart = Math.max(leftStart, rightStart);
  return overlapStart < Math.min(leftEnd, rightEnd) ? overlapStart : null;
}

