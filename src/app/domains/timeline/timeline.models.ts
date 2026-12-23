import {
  isNonPhysicalNarrativeMode,
  normalizeNarrativeMode,
  StoryNarrativeMode,
} from '../continuity/continuity.models';
import {
  compareStoryEventsForTraversal,
  halfOpenIntervalOverlapStart,
  intervalMembershipAtEvent,
  storyTimeIndex,
  storyTimeOf,
} from './temporal-semantics';

export type TimelineImportance = 'LOW' | 'NORMAL' | 'HIGH' | 'CRITICAL';

export interface TimelineEvent {
  id: string;
  projectId: string;
  title: string;
  description: string | null;
  displayDate: string | null;
  sortValue: number | null;
  durationValue: number | null;
  durationUnit: string | null;
  importance: TimelineImportance;
  locationEntityId: string | null;
  documentId: string | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

export function timelineNarrativeMode(event: Pick<TimelineEvent, 'metadata'>): StoryNarrativeMode {
  return normalizeNarrativeMode(event.metadata['narrativeMode'] ?? event.metadata['sceneType']);
}

export type TimelineParticipationRole =
  | 'PARTICIPANT'
  | 'WITNESS'
  | 'RESPONSIBLE'
  | 'USES_POWER'
  | 'USES_KNOWLEDGE'
  | 'REVEALS_SECRET'
  | 'USES_ALIAS'
  | 'PRIVATE_THOUGHT';

export interface TimelineParticipation {
  eventId: string;
  entityId: string;
  entityName: string;
  entityType: string;
  role: string;
  metadata: Record<string, unknown>;
}

export type ContinuityProperty =
  | 'LOCATION'
  | 'OWNER'
  | 'LIFE_STATUS'
  | 'TRANSFORMATION'
  | 'POWER_ACQUIRED'
  | 'KNOWLEDGE'
  | 'RELATIONSHIP';

export interface ContinuityState {
  id: string;
  projectId: string;
  subjectEntityId: string;
  subjectName: string;
  propertyKey: ContinuityProperty;
  valueEntityId: string | null;
  valueEntityName: string | null;
  valueData: Record<string, unknown> | null;
  startsAtEventId: string | null;
  endsAtEventId: string | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ContinuityIssue {
  id: string;
  kind: 'DOUBLE_LOCATION' | 'DOUBLE_OWNER' | 'POWER_BEFORE_ACQUISITION' | 'AFTER_DEATH' | 'RELATIONSHIP_CONFLICT';
  title: string;
  description: string;
  eventId: string | null;
  entityId: string;
  severity: 'WARNING' | 'ERROR';
}

export interface TimelineAnalysisScope {
  readonly entityIds: ReadonlySet<string>;
  readonly eventIds: ReadonlySet<string>;
}

export type ContinuityIssueKind = ContinuityIssue['kind'];

function stateValue(state: ContinuityState): string {
  return state.valueEntityId ?? JSON.stringify(state.valueData ?? {});
}

/**
 * Performs deterministic local checks over persisted chronology data. The result
 * is advisory: authors can explicitly mark intentional post-death appearances.
 */
export function detectContinuityIssues(
  events: readonly TimelineEvent[],
  states: readonly ContinuityState[],
  participations: readonly TimelineParticipation[],
  selectedKinds?: ReadonlySet<ContinuityIssueKind>,
  scope?: TimelineAnalysisScope | null,
): ContinuityIssue[] {
  const issues: ContinuityIssue[] = [];
  const ordered = [...events].sort(compareStoryEventsForTraversal);
  const eventById = new Map(ordered.map((event) => [event.id, event]));
  const timeByEventId = storyTimeIndex(events);
  const eventAtTime = new Map<number, TimelineEvent>();
  for (const event of ordered) {
    const time = storyTimeOf(event);
    if (time !== null && !eventAtTime.has(time)) eventAtTime.set(time, event);
  }
  const relevantStates = scope
    ? states.filter(state => scope.entityIds.has(state.subjectEntityId)
      || Boolean(state.startsAtEventId && scope.eventIds.has(state.startsAtEventId))
      || Boolean(state.endsAtEventId && scope.eventIds.has(state.endsAtEventId)))
    : states;
  const relevantParticipations = scope
    ? participations.filter(item => scope.entityIds.has(item.entityId)
      || scope.eventIds.has(item.eventId))
    : participations;
  const statesBySubjectProperty = new Map<string, ContinuityState[]>();
  for (const state of relevantStates) {
    const key = `${state.subjectEntityId}:${state.propertyKey}`;
    const values = statesBySubjectProperty.get(key) ?? [];
    values.push(state);
    statesBySubjectProperty.set(key, values);
  }
  const runs = (kind: ContinuityIssueKind): boolean => !selectedKinds || selectedKinds.has(kind);

  const findOverlaps = (
    property: ContinuityProperty,
    kind: ContinuityIssue['kind'],
    noun: string,
  ): void => {
    const grouped = new Map<string, ContinuityState[]>();
    for (const state of relevantStates.filter(item => item.propertyKey === property)) {
      grouped.set(state.subjectEntityId, [...(grouped.get(state.subjectEntityId) ?? []), state]);
    }
    for (const group of grouped.values()) {
      group.sort((left, right) => left.id.localeCompare(right.id));
      for (let leftIndex = 0; leftIndex < group.length; leftIndex += 1) {
        for (let rightIndex = leftIndex + 1; rightIndex < group.length; rightIndex += 1) {
          const left = group[leftIndex];
          const right = group[rightIndex];
          const overlapStart = halfOpenIntervalOverlapStart(left, right, timeByEventId);
          if (overlapStart === null || stateValue(left) === stateValue(right)) continue;
          const overlapEvent = eventAtTime.get(overlapStart) ?? null;
          issues.push({
            id: `${kind}:${left.subjectEntityId}:${left.id}:${right.id}`,
            kind,
            title: `${left.subjectName}: ${noun} simultáneos`,
            description: `Dos valores incompatibles están activos${overlapEvent ? ` desde “${overlapEvent.title}”` : ''}.`,
            eventId: overlapEvent?.id ?? left.startsAtEventId,
            entityId: left.subjectEntityId,
            severity: 'ERROR',
          });
        }
      }
    }
  };

  if (runs('DOUBLE_LOCATION')) findOverlaps('LOCATION', 'DOUBLE_LOCATION', 'ubicaciones');
  if (runs('DOUBLE_OWNER')) findOverlaps('OWNER', 'DOUBLE_OWNER', 'propietarios');

  if (runs('RELATIONSHIP_CONFLICT')) {
    const relationships = relevantStates.filter(state =>
      state.propertyKey === 'RELATIONSHIP' && state.valueData?.['exclusive'] === true);
    const byRelationship = new Map<string, ContinuityState[]>();
    for (const state of relationships) {
      const key = `${state.subjectEntityId}:${String(state.valueData?.['relationshipKey'] ?? 'relationship')}`;
      byRelationship.set(key, [...(byRelationship.get(key) ?? []), state]);
    }
    for (const group of byRelationship.values()) {
      group.sort((left, right) => left.id.localeCompare(right.id));
      for (let leftIndex = 0; leftIndex < group.length; leftIndex += 1) {
        for (let rightIndex = leftIndex + 1; rightIndex < group.length; rightIndex += 1) {
          const left = group[leftIndex]!;
          const right = group[rightIndex]!;
          const overlapStart = halfOpenIntervalOverlapStart(left, right, timeByEventId);
          if (overlapStart === null || stateValue(left) === stateValue(right)) continue;
          const overlapEvent = eventAtTime.get(overlapStart) ?? null;
          issues.push({
            id: `RELATIONSHIP:${left.subjectEntityId}:${left.id}:${right.id}`,
            kind: 'RELATIONSHIP_CONFLICT',
            title: `${left.subjectName}: relación exclusiva incompatible`,
            description: `Dos estados exclusivos de ${String(left.valueData?.['label'] ?? 'relación')} se solapan.`,
            eventId: overlapEvent?.id ?? left.startsAtEventId,
            entityId: left.subjectEntityId,
            severity: 'ERROR',
          });
        }
      }
    }
  }

  for (const participation of runs('POWER_BEFORE_ACQUISITION')
    ? relevantParticipations.filter(item => item.role === 'USES_POWER')
    : []) {
    const powerId = typeof participation.metadata['powerEntityId'] === 'string'
      ? participation.metadata['powerEntityId']
      : null;
    if (!powerId || !timeByEventId.has(participation.eventId)) continue;
    const acquired = (statesBySubjectProperty.get(
      `${participation.entityId}:POWER_ACQUIRED`,
    ) ?? [])
      .filter(state => state.valueEntityId === powerId)
      .some(state => {
        return intervalMembershipAtEvent(
          state.startsAtEventId,
          state.endsAtEventId,
          participation.eventId,
          timeByEventId,
        ) === 'ACTIVE';
      });
    if (!acquired) {
      issues.push({
        id: `POWER:${participation.eventId}:${participation.entityId}:${powerId}`,
        kind: 'POWER_BEFORE_ACQUISITION',
        title: `${participation.entityName} usa un poder antes de obtenerlo`,
        description: 'No existe una adquisición anterior o simultánea activa.',
        eventId: participation.eventId,
        entityId: participation.entityId,
        severity: 'ERROR',
      });
    }
  }

  const physicalRoles = new Set(['PARTICIPANT', 'WITNESS', 'RESPONSIBLE', 'USES_POWER']);
  for (const participation of runs('AFTER_DEATH')
    ? relevantParticipations.filter(item => physicalRoles.has(item.role))
    : []) {
    if (participation.metadata['postDeathException'] === true) continue;
    const appearance = eventById.get(participation.eventId);
    if (appearance && isNonPhysicalNarrativeMode(timelineNarrativeMode(appearance))) continue;
    const appearanceTime = timeByEventId.get(participation.eventId);
    if (appearanceTime === undefined) continue;
    const latestLifeState = (statesBySubjectProperty.get(
      `${participation.entityId}:LIFE_STATUS`,
    ) ?? [])
      .map(state => ({
        state,
        start: state.startsAtEventId ? timeByEventId.get(state.startsAtEventId) : undefined,
        active: intervalMembershipAtEvent(
          state.startsAtEventId,
          state.endsAtEventId,
          participation.eventId,
          timeByEventId,
        ),
      }))
      .filter(item => item.active === 'ACTIVE' && item.start !== undefined && item.start < appearanceTime)
      .sort((left, right) => (right.start ?? 0) - (left.start ?? 0) || left.state.id.localeCompare(right.state.id))[0]?.state;
    if (latestLifeState?.valueData?.['status'] !== 'DEAD' || latestLifeState.valueData['exception'] === true) continue;
    issues.push({
      id: `DEATH:${participation.eventId}:${participation.entityId}:${participation.role}`,
      kind: 'AFTER_DEATH',
      title: `${participation.entityName} aparece después de morir`,
      description: 'Marca una excepción en la participación si la aparición es intencional.',
      eventId: participation.eventId,
      entityId: participation.entityId,
      severity: 'WARNING',
    });
  }

  return issues.sort((left, right) =>
    left.kind.localeCompare(right.kind) || left.id.localeCompare(right.id));
}
