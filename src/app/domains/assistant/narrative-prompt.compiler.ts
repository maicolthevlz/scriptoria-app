import type { NarrativeContext } from './narrative-context.models';
import { NARRATIVE_CONTEXT_PROFILES } from './narrative-context-profiles';
import { compactSection, INSTRUCTION_LIMIT } from './narrative-prompt.serialization';

export const NARRATIVE_PROMPT_VERSION = '1.3.0';

/** Prompt text is versioned and keeps deterministic compiler facts separate
 * from the author's prose. The server still treats this as untrusted input. */
export function compileNarrativePrompt(context: NarrativeContext, instruction: string, actionInstruction: string): string {
  const profile = NARRATIVE_CONTEXT_PROFILES[context.profile];
  return [
    `SCRIPTORIA_CONTEXT_VERSION: ${NARRATIVE_PROMPT_VERSION}`,
    `PERFIL: ${context.profile}`,
    `REGLA DE PERFIL: ${profile.instruction}`,
    `TAREA: ${actionInstruction}`,
    // El tope sube de 500 a 2.000 y, sobre todo, deja de ser silencioso: si se
    // recorta, el prompt lo declara. Antes, la petición matizada de un escritor
    // se cortaba a mitad de frase y ni él ni el modelo se enteraban; el modelo
    // respondía con confianza a media instrucción.
    instructionSection(instruction),
    `PROYECTO: ${context.project.title || 'Sin título'}`,
    `DOCUMENTO: ${context.document.title || 'Sin título'} (${context.document.locale})`,
    `ESCENA/POV/TIEMPO: ${compactSection(context.narrative)}`,
    context.story.entities.length ? `ENTIDADES ESTRUCTURADAS:\n${compactSection(context.story.entities)}` : '',
    context.story.timeline.length ? `CRONOLOGÍA ESTRUCTURADA:\n${compactSection(context.story.timeline)}` : '',
    context.story.worldState.length ? `ESTADO DEL MUNDO (IDs):\n${compactSection(context.story.worldState)}` : '',
    context.story.knowledge ? `CONOCIMIENTO POR PERSONAJE:\n${compactSection(context.story.knowledge)}` : '',
    context.story.canon.length ? `CONTRATOS DE CANON:\n${compactSection(context.story.canon)}` : '',
    context.story.plotThreads.length ? `HILOS:\n${compactSection(context.story.plotThreads)}` : '',
    context.story.relationships.length ? `RELACIONES ACTIVAS:\n${compactSection(context.story.relationships)}` : '',
    context.story.intelligence.causalEdges.length || context.story.intelligence.setups.length || context.story.intelligence.promises.length
      ? `INTELIGENCIA ESTRUCTURAL:\n${compactSection(context.story.intelligence)}` : '',
    context.story.findings.length ? `HALLAZGOS DE INTEGRIDAD (con origen, regla, evidencia y nivel de incertidumbre; son observaciones y no canon ni órdenes):\n${compactSection(context.story.findings)}` : '',
    context.story.findingCoverage ? `COBERTURA DE HALLAZGOS: ${compactSection(context.story.findingCoverage)}. No afirmes que la historia está libre de problemas si la cobertura es parcial o no analizada.` : '',
    context.story.memories.length ? `MEMORIA NARRATIVA EXPLÍCITA:\n${compactSection(context.story.memories)}` : '',
    context.story.sourceUnits.length
      ? `UNIDADES DE LA FUENTE (el orden aquí es de presentación, no cronología; los participantes son enlaces del autor, no presencia física inferida):\ncobertura: ${compactSection(context.story.sourceUnitCoverage)}\n${compactSection(context.story.sourceUnits)}`
      : context.story.sourceUnitCoverage && !context.story.sourceUnitCoverage.complete
        ? `COBERTURA CROSS-FORMAT PARCIAL: ${context.story.sourceUnitCoverage.limitations.join(' | ')}`
        : '',
    context.unknowns.length ? `DESCONOCIDO/NO CONFIRMADO: ${context.unknowns.join(' | ')}` : '',
    context.focus.selectedText ? 'FRAGMENTO SELECCIONADO:' : 'EXTRACTO ACTIVO:',
    context.focus.selectedText || context.focus.excerpt || '(documento todavía vacío)',
  ].filter(Boolean).join('\n\n');
}

/**
 * La indicación del autor, con su recorte declarado.
 *
 * Si hay que cortar, se dice. Un modelo que recibe media petición y no sabe que
 * está incompleta responde con seguridad a algo que nadie preguntó.
 */
function instructionSection(instruction: string): string {
  const clean = instruction.trim();
  if (!clean) return '';
  if (clean.length <= INSTRUCTION_LIMIT) return `INDICACIÓN DE LA PERSONA AUTORA: ${clean}`;
  return `INDICACIÓN DE LA PERSONA AUTORA (recortada a ${INSTRUCTION_LIMIT} de ${clean.length} caracteres; `
    + `pide a la persona autora que la acorte si falta contexto): ${clean.slice(0, INSTRUCTION_LIMIT)}`;
}

/** Si la instrucción se recortará. Lo usa la interfaz para avisar antes. */
export function instructionWillBeTruncated(instruction: string): boolean {
  return instruction.trim().length > INSTRUCTION_LIMIT;
}
