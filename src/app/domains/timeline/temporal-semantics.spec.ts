import { describe, expect, it } from 'vitest';

import {
  compareStoryChronology,
  compareStoryEventsForTraversal,
  halfOpenIntervalOverlapStart,
  intervalMembershipAtEvent,
  storyTimeIndex,
} from './temporal-semantics';

const events = [
  { id: 'before', sortValue: 0 },
  { id: 'start', sortValue: 1 },
  { id: 'between', sortValue: 2 },
  { id: 'end', sortValue: 3 },
  { id: 'after', sortValue: 4 },
];

describe('canonical story temporal semantics', () => {
  it('uses a half-open [start, end) interval at every exact boundary', () => {
    const index = storyTimeIndex(events);
    expect(intervalMembershipAtEvent('start', 'end', 'before', index)).toBe('INACTIVE');
    expect(intervalMembershipAtEvent('start', 'end', 'start', index)).toBe('ACTIVE');
    expect(intervalMembershipAtEvent('start', 'end', 'between', index)).toBe('ACTIVE');
    expect(intervalMembershipAtEvent('start', 'end', 'end', index)).toBe('INACTIVE');
    expect(intervalMembershipAtEvent('start', 'end', 'after', index)).toBe('INACTIVE');
    expect(intervalMembershipAtEvent('start', 'missing', 'between', index)).toBe('UNKNOWN');
  });

  it('treats equal story time as simultaneous regardless of input or creation order', () => {
    const left = { id: 'z-event', sortValue: 7 };
    const right = { id: 'a-event', sortValue: 7 };
    expect(compareStoryChronology(left, right)).toBe('SIMULTANEOUS');
    expect([left, right].sort(compareStoryEventsForTraversal).map(item => item.id))
      .toEqual(['a-event', 'z-event']);
  });

  it('does not manufacture chronology for unknown positions', () => {
    expect(compareStoryChronology(
      { id: 'unknown', sortValue: null },
      { id: 'known', sortValue: 1 },
    )).toBe('UNKNOWN');
  });

  it('does not overlap adjacent intervals that meet at the same event', () => {
    const index = storyTimeIndex(events);
    expect(halfOpenIntervalOverlapStart(
      { startsAtEventId: 'start', endsAtEventId: 'end' },
      { startsAtEventId: 'end', endsAtEventId: null },
      index,
    )).toBeNull();
  });
});

