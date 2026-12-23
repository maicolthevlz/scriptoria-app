import { describe, expect, it } from 'vitest';
import { ProjectActivity } from '../../domains/projects/project-insights.models';
import { normalizeActivityPagination, paginateActivity } from './project-insights.repository';

const activity = (id: string, occurredAt: string): ProjectActivity => ({
  id,
  projectId: 'project-id',
  action: 'UPDATED',
  source: 'ENTITY',
  sourceType: 'CHARACTER',
  title: id,
  description: 'Personaje editado',
  occurredAt: new Date(occurredAt),
  moduleKey: 'CHARACTERS',
  link: { route: ['/projects', 'project-id', 'characters', id] },
});

describe('project activity pagination', () => {
  it('normalizes invalid values and caps the page size', () => {
    expect(normalizeActivityPagination(-5, 100)).toEqual({ page: 0, pageSize: 50, from: 0, scanEnd: 50 });
    expect(normalizeActivityPagination(2, 10)).toEqual({ page: 2, pageSize: 10, from: 20, scanEnd: 30 });
  });

  it('merges persisted activity streams in deterministic descending order', () => {
    const pagination = normalizeActivityPagination(0, 2);
    const result = paginateActivity([
      [activity('ENTITY:b', '2026-07-19T10:00:00Z')],
      [activity('MEDIA:a', '2026-07-19T11:00:00Z'), activity('DOCUMENT:c', '2026-07-19T09:00:00Z')],
    ], pagination);
    expect(result.items.map(item => item.id)).toEqual(['MEDIA:a', 'ENTITY:b']);
    expect(result.hasMore).toBe(true);
  });
});
