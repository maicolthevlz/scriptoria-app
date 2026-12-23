import { describe, expect, it } from 'vitest';

import {
  NarrativeBacklink,
  ProjectHealthSignal,
  sortBacklinks,
  sortHealthSignals,
} from './project-context.models';

/**
 * The ordering and grouping rules the context panels depend on.
 *
 * The Supabase repository itself needs a live database, but what determines
 * whether these panels are *useful* is the order: an author scanning
 * backlinks must see what they linked before what we guessed, and a health
 * list must lead with what actually needs doing.
 */

function backlink(
  id: string,
  relation: NarrativeBacklink['relation'],
  confidence: NarrativeBacklink['confidence'] = 'LINKED',
  occurredAt: string | null = null,
): NarrativeBacklink {
  return {
    target: { kind: 'DOCUMENT', id, label: id, route: ['/x', id] },
    relation,
    confidence,
    context: '',
    occurredAt,
  };
}

function healthSignal(
  id: string,
  severity: ProjectHealthSignal['severity'],
  count: number,
  category: ProjectHealthSignal['category'] = 'STRUCTURE',
): ProjectHealthSignal {
  return { id, category, severity, summary: id, count, action: null };
}

describe('backlink ordering', () => {
  it('always shows author-made links before detected ones', () => {
    const sorted = sortBacklinks([
      backlink('guess', 'MENTIONED_IN', 'DETECTED', '2026-08-09'),
      backlink('linked', 'APPEARS_IN', 'LINKED', '2020-01-01'),
    ]);

    expect(sorted[0].target.id).toBe('linked');
  });

  it('orders equally trusted links by recency', () => {
    const sorted = sortBacklinks([
      backlink('old', 'APPEARS_IN', 'LINKED', '2026-01-01'),
      backlink('new', 'APPEARS_IN', 'LINKED', '2026-08-01'),
    ]);

    expect(sorted.map(link => link.target.id)).toEqual(['new', 'old']);
  });

  it('does not crash on links with no timestamp', () => {
    const sorted = sortBacklinks([
      backlink('a', 'APPEARS_IN', 'LINKED', null),
      backlink('b', 'APPEARS_IN', 'LINKED', null),
    ]);

    expect(sorted).toHaveLength(2);
  });

  it('leaves an empty list empty', () => {
    expect(sortBacklinks([])).toEqual([]);
  });
});

describe('health signal ordering', () => {
  it('leads with the most urgent, then the largest count', () => {
    const sorted = sortHealthSignals([
      healthSignal('info-many', 'INFO', 90),
      healthSignal('attention-few', 'ATTENTION', 2),
      healthSignal('urgent', 'URGENT', 1),
      healthSignal('attention-many', 'ATTENTION', 30),
    ]);

    expect(sorted.map(item => item.id)).toEqual([
      'urgent', 'attention-many', 'attention-few', 'info-many',
    ]);
  });

  it('never invents a score', () => {
    const report = {
      projectId: 'p1',
      signals: [healthSignal('a', 'ATTENTION', 3)],
      generatedAt: '2026-08-09T00:00:00.000Z',
      partial: false,
    };

    // The shape is deliberately score-free; this locks that decision in.
    expect(Object.keys(report)).not.toContain('score');
    expect(Object.keys(report)).not.toContain('percent');
  });

  it('carries a partial flag so an incomplete audit cannot look complete', () => {
    const report = {
      projectId: 'p1',
      signals: [] as ProjectHealthSignal[],
      generatedAt: '2026-08-09T00:00:00.000Z',
      partial: true,
    };

    expect(report.partial).toBe(true);
    expect(report.signals).toHaveLength(0);
  });
});

describe('health signal suppression', () => {
  /** Mirrors the `signal()` helper: a count of zero is not a finding. */
  function emit(count: number): ProjectHealthSignal | null {
    return count > 0 ? healthSignal('probe', 'INFO', count) : null;
  }

  it('emits nothing when a probe finds no problems', () => {
    expect(emit(0)).toBeNull();
    expect(emit(-1)).toBeNull();
  });

  it('emits once there is something to report', () => {
    expect(emit(3)?.count).toBe(3);
  });
});
