import type { NarrativeContext } from './narrative-context.models';

export type AssistantToolName =
  | 'ENTITY_CONTEXT'
  | 'CURRENT_FINDINGS'
  | 'CANON_CONSTRAINTS'
  | 'PLOT_THREADS'
  | 'KNOWLEDGE_BOUNDARIES'
  | 'PROJECT_MEMORY'
  | 'RELATIONSHIP_STATE'
  | 'STORY_INTELLIGENCE';

export interface AssistantToolResult {
  readonly tool: AssistantToolName;
  readonly ok: true;
  readonly data: unknown;
  readonly sourceFingerprint: string;
}

const ACTION_TOOLS: Readonly<Record<string, readonly AssistantToolName[]>> = {
  CONTINUE: ['ENTITY_CONTEXT', 'CANON_CONSTRAINTS', 'PLOT_THREADS', 'KNOWLEDGE_BOUNDARIES', 'RELATIONSHIP_STATE', 'STORY_INTELLIGENCE'],
  REVIEW: ['CURRENT_FINDINGS', 'CANON_CONSTRAINTS', 'KNOWLEDGE_BOUNDARIES', 'ENTITY_CONTEXT', 'RELATIONSHIP_STATE', 'STORY_INTELLIGENCE'],
  DIALOGUE: ['ENTITY_CONTEXT', 'KNOWLEDGE_BOUNDARIES', 'RELATIONSHIP_STATE', 'PROJECT_MEMORY'],
  IDEAS: ['CANON_CONSTRAINTS', 'PLOT_THREADS', 'STORY_INTELLIGENCE', 'PROJECT_MEMORY'],
  SUMMARIZE: ['ENTITY_CONTEXT', 'PLOT_THREADS'],
  NAMES: ['ENTITY_CONTEXT', 'PROJECT_MEMORY'],
  UNBLOCK: ['PLOT_THREADS', 'CURRENT_FINDINGS', 'PROJECT_MEMORY'],
  IMPROVE: ['ENTITY_CONTEXT', 'PROJECT_MEMORY'],
  POETIC: ['PROJECT_MEMORY'],
};

export function toolsForAction(action: string): readonly AssistantToolName[] {
  return ACTION_TOOLS[action] ?? ['ENTITY_CONTEXT'];
}

/** Executes only bounded, read-only projections. There is intentionally no
 * generic function dispatch and no mutation tool. */
export function executeAssistantTools(context: NarrativeContext, requested: readonly AssistantToolName[]): AssistantToolResult[] {
  return [...new Set(requested)].slice(0, 6).map(tool => ({
    tool,
    ok: true as const,
    data: toolData(context, tool),
    sourceFingerprint: context.fingerprint,
  }));
}

function toolData(context: NarrativeContext, tool: AssistantToolName): unknown {
  switch (tool) {
    case 'ENTITY_CONTEXT': return context.story.entities.slice(0, 40);
    case 'CURRENT_FINDINGS': return context.story.findings.slice(0, 20);
    case 'CANON_CONSTRAINTS': return context.story.canon.slice(0, 20);
    case 'PLOT_THREADS': return context.story.plotThreads.slice(0, 20);
    case 'PROJECT_MEMORY': return context.story.memories.slice(0, 12);
    case 'RELATIONSHIP_STATE': return context.story.relationships.slice(0, 30);
    case 'STORY_INTELLIGENCE': return context.story.intelligence;
    case 'KNOWLEDGE_BOUNDARIES':
      return context.story.knowledge ? {
        facts: context.story.knowledge.facts.slice(0, 40),
        assertions: context.story.knowledge.assertions
          .filter(assertion => assertion.status === 'DOES_NOT_KNOW' || assertion.status === 'BELIEVES' || assertion.status === 'SUSPECTS')
          .slice(0, 50),
      } : null;
  }
}
