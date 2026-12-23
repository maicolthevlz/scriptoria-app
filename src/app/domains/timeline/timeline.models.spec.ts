import { describe, expect, it } from 'vitest';
import { ContinuityState, TimelineEvent, TimelineParticipation, detectContinuityIssues } from './timeline.models';

const event = (id: string, sortValue: number, narrativeMode = 'CANONICAL'): TimelineEvent => ({
  id,
  projectId: 'p',
  title: id,
  description: null,
  displayDate: null,
  sortValue,
  durationValue: null,
  durationUnit: null,
  importance: 'NORMAL',
  locationEntityId: null,
  documentId: null,
  metadata: { narrativeMode },
  createdAt: new Date(sortValue),
  updatedAt: new Date(sortValue),
});

const state = (
  propertyKey: ContinuityState['propertyKey'],
  valueEntityId: string | null,
  startsAtEventId = 'e1',
  endsAtEventId: string | null = null,
  valueData: Record<string, unknown> | null = null,
): ContinuityState => ({
  id: `${propertyKey}:${valueEntityId ?? JSON.stringify(valueData)}:${startsAtEventId}`,
  projectId: 'p',
  subjectEntityId: 'c',
  subjectName: 'Nara',
  propertyKey,
  valueEntityId,
  valueEntityName: null,
  valueData,
  startsAtEventId,
  endsAtEventId,
  notes: null,
  createdAt: new Date(),
  updatedAt: new Date(),
});

const participation = (eventId: string, role = 'PARTICIPANT', metadata: Record<string, unknown> = {}): TimelineParticipation => ({
  eventId,
  entityId: 'c',
  entityName: 'Nara',
  entityType: 'CHARACTER',
  role,
  metadata,
});

describe('continuity detector', () => {
  it('detects overlapping locations even when they start at different events', () => {
    const events = [event('e1', 1), event('e2', 2), event('e3', 3)];
    const states = [state('LOCATION', 'a', 'e1', 'e3'), state('LOCATION', 'b', 'e2')];
    expect(detectContinuityIssues(events, states, [])[0]?.kind).toBe('DOUBLE_LOCATION');
  });

  it('does not flag adjacent non-overlapping locations', () => {
    const events = [event('e1', 1), event('e2', 2), event('e3', 3)];
    const states = [state('LOCATION', 'a', 'e1', 'e1'), state('LOCATION', 'b', 'e2', 'e3')];
    expect(detectContinuityIssues(events, states, [])).toEqual([]);
  });

  it('detects power use before acquisition', () => {
    expect(detectContinuityIssues(
      [event('e1', 1)],
      [],
      [participation('e1', 'USES_POWER', { powerEntityId: 'power' })],
    )[0]?.kind).toBe('POWER_BEFORE_ACQUISITION');
  });

  it('does not flag appearances after a resurrection', () => {
    const events = [event('death', 1), event('return', 2), event('scene', 3)];
    const states = [
      state('LIFE_STATUS', null, 'death', null, { status: 'DEAD' }),
      state('LIFE_STATUS', null, 'return', null, { status: 'ALIVE' }),
    ];
    expect(detectContinuityIssues(events, states, [participation('scene')])).toEqual([]);
  });

  it('respects an intentional post-death exception', () => {
    const events = [event('death', 1), event('scene', 2)];
    const states = [state('LIFE_STATUS', null, 'death', null, { status: 'DEAD' })];
    expect(detectContinuityIssues(events, states, [participation('scene', 'PARTICIPANT', { postDeathException: true })])).toEqual([]);
  });

  it('does not treat a dream as a physical post-death appearance', () => {
    const events = [event('death', 1), event('dream', 2, 'DREAM')];
    const states = [state('LIFE_STATUS', null, 'death', null, { status: 'DEAD' })];
    expect(detectContinuityIssues(events, states, [participation('dream')])).toEqual([]);
  });

  it('does not treat a knowledge-only annotation as a physical post-death appearance', () => {
    const events = [event('death', 1), event('memory', 2)];
    const states = [state('LIFE_STATUS', null, 'death', null, { status: 'DEAD' })];
    expect(detectContinuityIssues(
      events,
      states,
      [participation('memory', 'PRIVATE_THOUGHT')],
    )).toEqual([]);
  });

  it('only conflicts relationships explicitly declared exclusive', () => {
    const events = [event('e1', 1), event('e2', 2)];
    const open = state('RELATIONSHIP', 'a', 'e1', null, { relationshipKey: 'pareja', exclusive: false });
    const exclusiveA = { ...open, id: 'rel-a', valueEntityId: 'a', valueData: { relationshipKey: 'pareja', exclusive: true } };
    const exclusiveB = { ...open, id: 'rel-b', valueEntityId: 'b', startsAtEventId: 'e2', valueData: { relationshipKey: 'pareja', exclusive: true } };
    expect(detectContinuityIssues(events, [open, exclusiveB], [])).toEqual([]);
    expect(detectContinuityIssues(events, [exclusiveA, exclusiveB], [])[0]?.kind).toBe('RELATIONSHIP_CONFLICT');
  });
});
