import { describe, expect, it } from 'vitest';

import { OfflineRecord } from '../offline/offline.models';
import { legacyStoryCompilerSnapshot } from './story-compiler.snapshot';
import {
  markOfflineStoryCompilerSnapshot,
  mergeOfflineStoryCompilerSnapshot,
  sanitizeStoryCompilerSnapshotForOfflineCache,
} from './story-compiler.offline';

describe('Story Compiler offline overlay', () => {
  it('adds local chapters and removes deleted entities without inventing links', () => {
    const snapshot = legacyStoryCompilerSnapshot({
      documents: [{ id: 'old', title: 'Viejo', order: 1, wordCount: 20 }],
      entities: [{ id: 'hero', name: 'Heroína', typeKey: 'CHARACTER', enumeratedFields: [] }],
      mentions: [{ documentId: 'old', entityId: 'hero' }],
      events: [], threads: [],
    });
    const records: OfflineRecord[] = [
      record({ remoteId: 'new', kind: 'CHAPTER', title: 'Nuevo', payload: { content: 'tres palabras aquí', position: 2 } }),
      record({ remoteId: 'hero', kind: 'ENTITY_SHEET', title: 'Heroína', payload: { deleted: true } }),
    ];

    const result = mergeOfflineStoryCompilerSnapshot(snapshot, records);
    expect(result.continuity.documents.map(item => item.id)).toEqual(['old', 'new']);
    expect(result.continuity.documents[1]?.wordCount).toBe(3);
    expect(result.continuity.entities).toEqual([]);
    expect(result.continuity.mentions).toEqual([]);
    expect(result.sourceWarning).toContain('2 cambios locales');
  });

  it('marks cached input explicitly instead of presenting stale coverage as live', () => {
    const snapshot = legacyStoryCompilerSnapshot({
      documents: [], entities: [], mentions: [], events: [], threads: [],
    });
    expect(markOfflineStoryCompilerSnapshot(snapshot, '2026-09-09T10:00:00Z').sourceWarning)
      .toContain('Sin conexión');
  });

  it('withholds cross-format units for documents with pending offline edits', () => {
    const snapshot = {
      ...legacyStoryCompilerSnapshot({ documents: [], entities: [], mentions: [], events: [], threads: [] }),
      narrativeUnits: [{
        id: 'structure:scene-1:panel-a', projectId: 'project', sourceDocumentId: 'scene-1', sourceUnitId: 'panel-a',
        documentType: 'SCENE', kind: 'WEBTOON_PANEL', parentDocumentId: null, presentationOrder: [1],
        temporalReferences: [], participants: [], declaredVoice: null, content: [], sourceVersion: 1,
        sourceUpdatedAt: null, sourceLocations: [],
      }],
      narrativeUnitCoverage: { available: true, complete: true, totalDocuments: 1, projectedDocuments: 1, projectedUnits: 1, truncated: false, limitations: [] },
      coverage: { continuity: true, timeline: true, revision: false, narrativeUnits: true },
    };
    const result = mergeOfflineStoryCompilerSnapshot(snapshot, [record({
      remoteId: 'scene-1', kind: 'SCENE', title: 'Scene', payload: { content: 'Unsynced' },
    })]);
    expect(result.narrativeUnits).toEqual([]);
    expect(result.coverage.narrativeUnits).toBe(false);
    expect(result.narrativeUnitCoverage?.complete).toBe(false);
  });

  it('does not duplicate manuscript excerpts or revision fragments in device cache', () => {
    const privateText = 'PRIVATE_MANUSCRIPT_SENTINEL';
    const snapshot = {
      ...legacyStoryCompilerSnapshot({
        documents: [{ id: 'chapter', title: 'Capítulo', order: 1, wordCount: 2 }],
        entities: [{ id: 'hero', name: 'Ariadna', typeKey: 'CHARACTER', enumeratedFields: [] }],
        mentions: [{ documentId: 'chapter', entityId: 'hero', excerpts: [privateText] }],
        events: [], threads: [],
      }),
      coverage: { continuity: true, timeline: true, revision: true },
      reviewedDocumentIds: ['chapter'],
    };
    const cached = sanitizeStoryCompilerSnapshotForOfflineCache(snapshot);
    expect(JSON.stringify(cached)).not.toContain(privateText);
    expect(cached.narrativeFindings).toEqual([]);
    expect(cached.reviewedDocumentIds).toEqual([]);
    expect(cached.coverage.revision).toBe(false);
  });
});

function record(
  patch: Partial<OfflineRecord> & Pick<OfflineRecord, 'kind' | 'title' | 'payload'>,
): OfflineRecord {
  return {
    localId: 'local', userId: 'user', projectId: 'project', remoteId: null,
    baseVersion: null, serverUpdatedAt: null, syncState: 'PENDING', lastError: null,
    updatedAt: '2026-09-09T10:00:00Z', ...patch,
  };
}
