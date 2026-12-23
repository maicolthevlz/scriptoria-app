import { describe, expect, it, vi } from 'vitest';
import { SupabaseStoryCompilerRepository } from './supabase-story-compiler.repository';
import { compileStoryFoundation } from '../../domains/story-compiler/story-compiler.engine';
import { compareStoryBuilds } from '../../domains/story-compiler/story-change-intelligence';

const mock = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock('../../core/services', () => ({ supabase: mock }));

describe('compiler history payload', () => {
  it('omits only the planner index over the wire and preserves comparison and author counts', async () => {
    const context = {
      documents: Array.from({ length: 2000 }, (_, i) => ({ id: `d${i}`, title: `Chapter ${i}`, order: i, wordCount: 100 })),
      entities: [], mentions: [], events: [], threads: [],
    };
    const build = compileStoryFoundation({ projectId: 'p', context, now: '2026-10-07T00:00:00Z' });
    const raw = { id: 'run', project_id: 'p', request_revision: 1, created_at: build.manifest.builtAt,
      manifest_json: build.manifest, summary_json: { ...build.summary, accepted: 3, ignored: 2, suppressed: 1 }, metrics_json: build.metrics };
    let columns = '';
    let projected: Record<string, unknown> = {};
    const query = {
      select: (value: string) => { columns = value; return query; },
      eq: () => query, order: () => query,
      limit: async () => {
        projected = {};
        for (const field of columns.split(',')) {
          const [alias, expression] = field.trim().split(':');
          projected[alias] = expression?.startsWith('manifest_json->')
            ? build.manifest[expression.slice('manifest_json->'.length) as keyof typeof build.manifest]
            : raw[alias as keyof typeof raw];
        }
        return { data: [projected], error: null };
      },
    };
    mock.from.mockReturnValue(query);
    const [history] = await new SupabaseStoryCompilerRepository().listRecentBuilds('p', 5);
    expect(history).toBeDefined();
    expect(columns.split(',').map(value => value.trim())).not.toContain('manifest_json');
    expect(history.manifest.dependencyIndex).toBeUndefined();
    expect(history.manifest.nodeFingerprints).toEqual(build.manifest.nodeFingerprints);
    expect(history.summary).toMatchObject({ accepted: 3, ignored: 2, suppressed: 1 });
    const original = { ...history, manifest: build.manifest };
    expect(compareStoryBuilds(build, history)).toEqual(compareStoryBuilds(build, original));
    const before = Buffer.byteLength(JSON.stringify(Array(5).fill(raw)));
    const after = Buffer.byteLength(JSON.stringify(Array(5).fill(projected)));
    expect(after).toBeLessThan(before);
    console.info('compiler history bytes (2000 document fixture, 5 runs)', { before, after, saved: before - after });
  });
});
