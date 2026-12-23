import { describe, expect, it } from 'vitest';
import { buildNarrativeContext } from './narrative-context.models';
import { compileNarrativePrompt } from './narrative-prompt.compiler';

describe('Narrative prompt cross-format source projection', () => {
  it('includes provenance and states presentation order is not world chronology', () => {
    const base = buildNarrativeContext({
      profile: 'CONTINUATION', projectId: 'p', projectTitle: 'P', documentId: 'page-1', documentTitle: 'Página 1',
      locale: 'es-CO', documentText: 'Diálogo visible', selectedText: null,
    });
    const context = {
      ...base,
      story: {
        ...base.story,
        sourceUnits: [{
          id: 'document:panel-1', projectId: 'p', sourceDocumentId: 'panel-1', sourceUnitId: null,
          documentType: 'PANEL', kind: 'PANEL' as const, parentDocumentId: 'page-1', presentationOrder: [1, 2],
          temporalReferences: [], participants: [{ entityId: 'hero', roles: ['CAST_LINK'], provenance: 'MANGA_CAST_LINK' as const }],
          declaredVoice: null, content: [{ field: 'dialogue', text: 'Detrás de ti.', provenance: 'metadata.manga.dialogue' }],
          sourceVersion: 3, sourceUpdatedAt: null, sourceLocations: ['metadata.manga.dialogue'],
        }],
        sourceUnitCoverage: { available: true, complete: true, totalDocuments: 2, projectedDocuments: 2, projectedUnits: 2, truncated: false, limitations: [] },
      },
    };
    const prompt = compileNarrativePrompt(context, '', 'Continúa.');
    expect(prompt).toContain('UNIDADES DE LA FUENTE');
    expect(prompt).toContain('no cronología');
    expect(prompt).toContain('no presencia física inferida');
    expect(prompt).toContain('metadata.manga.dialogue');
  });
});
