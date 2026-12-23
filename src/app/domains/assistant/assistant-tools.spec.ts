import { describe, expect, it } from 'vitest';

import { validateAssistantProposal } from './assistant-response-validation';
import { executeAssistantTools, toolsForAction, type AssistantToolName } from './assistant-tools';
import { buildNarrativeContext, type NarrativeContext } from './narrative-context.models';

function context(): NarrativeContext {
  const base = buildNarrativeContext({
    profile: 'REVISION',
    projectId: 'project-1',
    projectTitle: 'Proyecto',
    documentId: 'document-1',
    documentTitle: 'Capítulo',
    locale: 'es-CO',
    documentText: 'Luma entra en el archivo.',
    selectedText: null,
  });
  return {
    ...base,
    story: {
      ...base.story,
      entities: [{ id: 'luma', name: 'Luma', type: 'PERSON', aliases: ['La Musa'] }],
      findings: [{ id: 'finding-1', category: 'CANON', severity: 'ERROR', title: 'Conflicto', message: 'Regla rota', chapterId: null, entities: ['luma'] }],
      knowledge: {
        facts: [{ id: 'secret', label: 'El archivo existe', kind: 'SECRET', truthStatus: 'TRUE' }],
        assertions: [
          { characterId: 'luma', factId: 'secret', status: 'KNOWS', sourceEventId: null },
          { characterId: 'folio', factId: 'secret', status: 'DOES_NOT_KNOW', sourceEventId: null },
        ],
        aliases: [],
      },
    },
    unknowns: ['Cronología incompleta'],
  };
}

describe('assistant controlled tools', () => {
  it('uses an explicit read-only allowlist per action', () => {
    expect(toolsForAction('REVIEW')).toContain('CURRENT_FINDINGS');
    expect(toolsForAction('CONTINUE')).toContain('CANON_CONSTRAINTS');
    expect(toolsForAction('UNKNOWN')).toEqual(['ENTITY_CONTEXT']);
    expect(toolsForAction('REVIEW').some(tool => /WRITE|UPDATE|DELETE/iu.test(tool))).toBe(false);
  });

  it('deduplicates tools, caps execution and preserves the source fingerprint', () => {
    const requested: AssistantToolName[] = [
      'ENTITY_CONTEXT', 'ENTITY_CONTEXT', 'CURRENT_FINDINGS', 'CANON_CONSTRAINTS',
      'PLOT_THREADS', 'KNOWLEDGE_BOUNDARIES', 'PROJECT_MEMORY',
    ];
    const results = executeAssistantTools(context(), requested);
    expect(results).toHaveLength(6);
    expect(new Set(results.map(result => result.tool)).size).toBe(6);
    expect(results.every(result => result.sourceFingerprint === context().fingerprint)).toBe(true);
  });

  it('exposes only uncertain or missing knowledge assertions', () => {
    const [result] = executeAssistantTools(context(), ['KNOWLEDGE_BOUNDARIES']);
    const data = result?.data as { assertions: { status: string }[] };
    expect(data.assertions.map(assertion => assertion.status)).toEqual(['DOES_NOT_KNOW']);
  });
});

describe('assistant proposal validation', () => {
  it('warns about invented explicit references, active deterministic errors and incomplete context', () => {
    const validation = validateAssistantProposal('@Desconocido saluda a @Luma.', context());
    expect(validation.status).toBe('WARNING');
    expect(validation.warnings.some(warning => warning.includes('Desconocido'))).toBe(true);
    expect(validation.warnings.some(warning => warning.includes('determinista'))).toBe(true);
    expect(validation.warnings.some(warning => warning.includes('confirmada'))).toBe(true);
  });

  it('passes clean proposals when no structured risks exist', () => {
    const clean = buildNarrativeContext({
      profile: 'CONTINUATION', projectId: 'p', projectTitle: 'P', documentId: 'd', documentTitle: 'D',
      locale: 'es-CO', documentText: 'Texto', selectedText: null,
    });
    // `toMatchObject` y no `toEqual`: la validación creció con un campo
    // `claims` que describe qué se comprobó **de la respuesta**. Fijar la forma
    // exacta impedía añadirlo, y esa rigidez fue parte de por qué el validador
    // pudo quedarse años sin examinar el texto generado.
    expect(validateAssistantProposal('Una continuación breve.', clean))
      .toMatchObject({ status: 'PASS', warnings: [] });

    // Y lo esencial: «PASS» aquí NO significa verificado. Significa que esta
    // frase no contenía ninguna afirmación comprobable.
    expect(validateAssistantProposal('Una continuación breve.', clean).claims?.status)
      .toBe('NO_CHECKABLE_CLAIMS');
  });
});
