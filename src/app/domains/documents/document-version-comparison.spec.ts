import { describe, expect, it } from 'vitest';
import {
  canRestoreDocumentVersion,
  compareDocumentVersions,
  historyKindLabel,
  versionRestoreInput,
} from './document-version-comparison';
import { DocumentVersion, NarrativeDocument } from './document.models';

function version(overrides: Partial<DocumentVersion> = {}): DocumentVersion {
  return {
    id: 'version-1', projectId: 'project-1', documentId: 'document-1', version: 1,
    title: 'Capítulo', summary: 'Resumen', contentJson: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'texto' }] }] },
    plainText: 'texto', status: 'DRAFT', writingStatus: 'DRAFT', metadata: {}, wordCount: 1,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  };
}

function currentDocument(overrides: Partial<NarrativeDocument> = {}): NarrativeDocument {
  return {
    id: 'document-1', projectId: 'project-1', parentId: null, documentType: 'CHAPTER',
    title: 'Actual', summary: null, contentJson: { type: 'doc', content: [] }, plainText: 'actual',
    status: 'DRAFT', writingStatus: 'DRAFT', position: 0, wordCount: 1,
    estimatedReadingMinutes: 1, metadata: { keep: true }, version: 8,
    createdAt: new Date('2026-01-01T00:00:00Z'), updatedAt: new Date('2026-01-02T00:00:00Z'),
    ...overrides,
  };
}

describe('document version comparison', () => {
  it('compares identical persisted snapshots without inventing changes', () => {
    const left = version();
    const before = structuredClone(left);
    const result = compareDocumentVersions(left, version({ id: 'version-2', version: 2 }));
    expect(result.addedParagraphs).toBe(0);
    expect(result.removedParagraphs).toBe(0);
    expect(result.richContentState).toBe('MATCH');
    expect(left).toEqual(before);
  });

  it('reports added paragraphs from the right-hand snapshot', () => {
    const result = compareDocumentVersions(version(), version({ id: 'version-2', plainText: 'texto\n\nNuevo párrafo' }));
    expect(result.addedParagraphs).toBe(1);
    expect(result.removedParagraphs).toBe(0);
  });

  it('reports removed paragraphs from the left-hand snapshot', () => {
    const result = compareDocumentVersions(version({ plainText: 'texto\n\nSe elimina' }), version({ id: 'version-2' }));
    expect(result.removedParagraphs).toBe(1);
    expect(result.addedParagraphs).toBe(0);
  });

  it('classifies an aligned paragraph edit as a replacement pair', () => {
    const result = compareDocumentVersions(version({ plainText: 'antes' }), version({ id: 'version-2', plainText: 'después' }));
    expect(result.removedParagraphs).toBe(1);
    expect(result.addedParagraphs).toBe(1);
    expect(result.replacedParagraphPairs).toBe(1);
  });

  it('reports title, summary, status and relevant metadata paths', () => {
    const result = compareDocumentVersions(version(), version({
      id: 'version-2', title: 'Otro capítulo', summary: 'Nuevo resumen', status: 'COMPLETE',
      metadata: { pov: 'Elena', tags: ['misterio'] },
    }));
    expect(result.titleChanged).toBe(true);
    expect(result.summaryChanged).toBe(true);
    expect(result.statusChanged).toBe(true);
    expect(result.metadataChanges.map(change => change.path)).toContain('/pov (añadido)');
  });

  it('compares rich formatting marks separately from prose text', () => {
    const left = version({ contentJson: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'hola', marks: [{ type: 'bold' }] }] }] } });
    const right = version({ id: 'version-2', contentJson: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'hola', marks: [{ type: 'italic' }] }] }] } });
    const result = compareDocumentVersions(left, right);
    expect(result.richContentState).toBe('DIFFERENT');
    const markChange = result.richContentChanges.find(change => change.path.includes('/marks/0/type'));
    expect(markChange).toMatchObject({ before: '"bold"', after: '"italic"' });
  });

  it('finds specialized editor structure differences from metadata', () => {
    const left = version({ metadata: { editorState: { sequenceItems: [{ kind: 'PANEL', timing: '3s' }] } } });
    const right = version({ id: 'version-2', metadata: { editorState: { sequenceItems: [{ kind: 'PANEL', timing: '5s' }] } } });
    const result = compareDocumentVersions(left, right);
    expect(result.metadataChanges.map(change => change.path)).toContain('/editorState/sequenceItems/0/timing');
  });

  it('identifies missing rich JSON as unavailable rather than comparing plain text as complete', () => {
    const result = compareDocumentVersions(version({ contentJson: {} }), version({ id: 'version-2', contentJson: null as never }));
    expect(result.richContentState).toBe('UNAVAILABLE');
  });

  it('does not run or render a paragraph diff past the existing 600 paragraph limit', () => {
    const longText = Array.from({ length: 601 }, (_, index) => `Párrafo ${index}`).join('\n\n');
    const result = compareDocumentVersions(version({ plainText: longText }), version({ id: 'version-2', plainText: longText }));
    expect(result.textState).toBe('TOO_LARGE');
    expect(result.textParts).toEqual([]);
    expect(result.leftParagraphs).toBe(601);
    expect(longText).toContain('Párrafo 600');
  });

  it('compares long documents under the paragraph ceiling without truncating text', () => {
    const text = `${'línea larga '.repeat(12000)}fin`;
    const result = compareDocumentVersions(version({ plainText: text }), version({ id: 'version-2', plainText: text }));
    expect(result.textState).toBe('READY');
    expect(result.textParts[0]?.text).toBe(text);
  });

  it('keeps version branches distinct from full persisted snapshots and recovery copies', () => {
    expect(historyKindLabel('VERSION')).toContain('snapshot del documento');
    expect(historyKindLabel('BRANCH')).toContain('no incluye metadata');
    expect(historyKindLabel('RECOVERY')).toContain('recuperación');
  });

  it('builds a non-destructive restore save with the current revision as optimistic base', () => {
    const snapshot = version({ title: 'Título anterior', version: 3, metadata: { editorState: { pov: 'Ana' } } });
    const current = currentDocument();
    const before = structuredClone(current);
    const payload = versionRestoreInput(snapshot, current, 'es-CO');
    expect(payload.expectedVersion).toBe(8);
    expect(payload.documentId).toBe(current.id);
    expect(payload.contentJson).toBe(snapshot.contentJson);
    expect(payload.metadata).toBe(snapshot.metadata);
    expect(current).toEqual(before);
  });

  it('allows a restore only for a confirmed online save of a historical snapshot from this document', () => {
    const valid = { online: true, editorSaved: true, saving: false, sameDocument: true, historicalVersion: true };
    expect(canRestoreDocumentVersion(valid)).toBe(true);
    expect(canRestoreDocumentVersion({ ...valid, historicalVersion: false })).toBe(false);
    expect(canRestoreDocumentVersion({ ...valid, sameDocument: false })).toBe(false);
  });

  it('blocks restoration when local changes are pending, an RPC is saving, or the app is offline', () => {
    const valid = { online: true, editorSaved: true, saving: false, sameDocument: true, historicalVersion: true };
    expect(canRestoreDocumentVersion({ ...valid, editorSaved: false })).toBe(false);
    expect(canRestoreDocumentVersion({ ...valid, saving: true })).toBe(false);
    expect(canRestoreDocumentVersion({ ...valid, online: false })).toBe(false);
  });

  it('becomes eligible after reconnection only when the saved revision is still current', () => {
    const afterReconnect = { online: true, editorSaved: true, saving: false, sameDocument: true, historicalVersion: true };
    expect(canRestoreDocumentVersion(afterReconnect)).toBe(true);
    // Optimistic expectedVersion from the current document lets the server reject
    // an intervening remote edit instead of overwriting it.
    expect(versionRestoreInput(version({ version: 2 }), currentDocument({ version: 9 })).expectedVersion).toBe(9);
  });

  it('can compare snapshots again after they are reloaded from persistent records', () => {
    const reloadedA = structuredClone(version({ version: 4 }));
    const reloadedB = structuredClone(version({ id: 'version-5', version: 5, plainText: 'texto\n\nReloaded' }));
    expect(compareDocumentVersions(reloadedA, reloadedB).addedParagraphs).toBe(1);
  });
});
