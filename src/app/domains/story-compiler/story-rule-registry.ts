import { StoryRuleDefinition } from "./story-compiler.models";

const SEMVER = /^\d+\.\d+\.\d+$/u;

export class StoryRuleRegistry {
  private readonly rules = new Map<string, StoryRuleDefinition>();

  constructor(definitions: readonly StoryRuleDefinition[] = []) {
    for (const definition of definitions) this.register(definition);
  }

  register(definition: StoryRuleDefinition): void {
    if (this.rules.has(definition.id))
      throw new Error(`Duplicate Story Compiler rule: ${definition.id}`);
    if (!/^[A-Z][A-Z0-9_]+_\d{3}$/u.test(definition.id)) {
      throw new Error(`Invalid Story Compiler rule id: ${definition.id}`);
    }
    if (!SEMVER.test(definition.version))
      throw new Error(`Invalid rule version for ${definition.id}`);
    if (!definition.dependencies.length)
      throw new Error(`Rule ${definition.id} declares no dependencies`);
    if (definition.defaultConfidence < 0 || definition.defaultConfidence > 1) {
      throw new Error(`Invalid confidence for ${definition.id}`);
    }
    this.rules.set(
      definition.id,
      Object.freeze({
        ...definition,
        dependencies: [...definition.dependencies],
      }),
    );
  }

  get(id: string): StoryRuleDefinition | null {
    return this.rules.get(id) ?? null;
  }

  require(id: string): StoryRuleDefinition {
    const definition = this.get(id);
    if (!definition) throw new Error(`Unregistered Story Compiler rule: ${id}`);
    return definition;
  }

  list(): readonly StoryRuleDefinition[] {
    return [...this.rules.values()].sort((left, right) =>
      left.id.localeCompare(right.id),
    );
  }

  enabled(): readonly StoryRuleDefinition[] {
    return this.list().filter((rule) => rule.enabled);
  }

  versions(): Readonly<Record<string, string>> {
    return Object.fromEntries(
      this.list().map((rule) => [rule.id, rule.version]),
    );
  }
}

const rule = (definition: StoryRuleDefinition): StoryRuleDefinition =>
  definition;

export const STORY_COMPILER_RULES: readonly StoryRuleDefinition[] = [
  rule({
    id: "CHARACTER_EXIT_APPEARANCE_001",
    category: "CHARACTER",
    version: "1.0.0",
    description:
      "Detecta apariciones posteriores a un evento que saca al personaje de la historia.",
    defaultSeverity: "WARNING",
    defaultConfidence: 0.92,
    enabled: true,
    experimental: false,
    dependencies: ["DOCUMENTS", "ENTITIES", "MENTIONS", "EVENTS", "EXCEPTIONS"],
    source: "CONTINUITY",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "REFERENCE_ENTITY_NEVER_MENTIONED_001",
    category: "REFERENCE",
    version: "1.0.0",
    description:
      "Identifica entidades de la biblia aún ausentes del manuscrito.",
    defaultSeverity: "INFO",
    defaultConfidence: 1,
    enabled: true,
    experimental: false,
    dependencies: ["DOCUMENTS", "ENTITIES", "MENTIONS", "EXCEPTIONS"],
    source: "CONTINUITY",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "OBJECT_MENTIONED_ONCE_001",
    category: "OBJECT",
    version: "1.0.0",
    description:
      "Señala objetos introducidos en un solo capítulo y nunca retomados.",
    defaultSeverity: "RISK",
    defaultConfidence: 0.72,
    enabled: true,
    experimental: false,
    dependencies: ["DOCUMENTS", "ENTITIES", "MENTIONS", "EXCEPTIONS"],
    source: "CONTINUITY",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "PLOT_DORMANT_THREAD_001",
    category: "PLOT",
    version: "1.0.0",
    description:
      "Señala hilos narrativos sin actividad durante varios capítulos.",
    defaultSeverity: "RISK",
    defaultConfidence: 0.7,
    enabled: true,
    experimental: false,
    dependencies: ["DOCUMENTS", "MENTIONS", "THREADS", "EXCEPTIONS"],
    source: "CONTINUITY",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "CHARACTER_LONG_ABSENCE_001",
    category: "CHARACTER",
    version: "1.0.0",
    description: "Señala personajes regulares ausentes durante un tramo largo.",
    defaultSeverity: "RISK",
    defaultConfidence: 0.68,
    enabled: true,
    experimental: false,
    dependencies: ["DOCUMENTS", "ENTITIES", "MENTIONS", "EXCEPTIONS"],
    source: "CONTINUITY",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "CANON_ENTITY_FIELD_CONTRADICTION_001",
    category: "CANON",
    version: "1.0.0",
    description:
      "Compara campos enumerados explícitos con referencias del manuscrito.",
    defaultSeverity: "ERROR",
    defaultConfidence: 0.97,
    enabled: true,
    experimental: false,
    dependencies: ["DOCUMENTS", "ENTITIES", "MENTIONS", "EXCEPTIONS"],
    source: "CONTINUITY",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "TIMELINE_CHARACTER_LOCATION_001",
    category: "TIMELINE",
    version: "1.0.0",
    description: "Detecta ubicaciones incompatibles activas al mismo tiempo.",
    defaultSeverity: "ERROR",
    defaultConfidence: 0.99,
    enabled: true,
    experimental: false,
    dependencies: ["EVENTS", "TIMELINE_STATES", "EXCEPTIONS"],
    source: "TIMELINE",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "OBJECT_OWNER_CONFLICT_001",
    category: "OBJECT",
    version: "1.0.0",
    description: "Detecta propietarios incompatibles activos al mismo tiempo.",
    defaultSeverity: "ERROR",
    defaultConfidence: 0.99,
    enabled: true,
    experimental: false,
    dependencies: ["ENTITIES", "EVENTS", "TIMELINE_STATES", "EXCEPTIONS"],
    source: "TIMELINE",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "CHARACTER_POWER_ACQUISITION_001",
    category: "CHARACTER",
    version: "1.0.0",
    description:
      "Detecta el uso de un poder sin una adquisición activa previa.",
    defaultSeverity: "ERROR",
    defaultConfidence: 0.98,
    enabled: true,
    experimental: false,
    dependencies: [
      "ENTITIES",
      "EVENTS",
      "TIMELINE_STATES",
      "TIMELINE_PARTICIPATIONS",
      "EXCEPTIONS",
    ],
    source: "TIMELINE",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "CHARACTER_DEAD_APPEARANCE_001",
    category: "CHARACTER",
    version: "1.1.0",
    description:
      "Detecta una participación física posterior a un estado de muerte, respetando escenas no canónicas.",
    defaultSeverity: "WARNING",
    defaultConfidence: 0.9,
    enabled: true,
    experimental: false,
    dependencies: [
      "ENTITIES",
      "EVENTS",
      "TIMELINE_STATES",
      "TIMELINE_PARTICIPATIONS",
      "EXCEPTIONS",
    ],
    source: "TIMELINE",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "RELATIONSHIP_EXCLUSIVE_CONFLICT_001",
    category: "RELATIONSHIP",
    version: "1.0.0",
    description:
      "Detecta estados de relación declarados exclusivos que se solapan.",
    defaultSeverity: "ERROR",
    defaultConfidence: 0.99,
    enabled: true,
    experimental: false,
    dependencies: [
      "ENTITIES",
      "EVENTS",
      "TIMELINE_STATES",
      "RELATIONSHIPS",
      "EXCEPTIONS",
    ],
    source: "TIMELINE",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "KNOWLEDGE_USE_BEFORE_ACQUISITION_001",
    category: "KNOWLEDGE",
    version: "1.0.0",
    description:
      "Detecta el uso explícito de un hecho antes de que el personaje lo conozca, crea o sospeche.",
    defaultSeverity: "ERROR",
    defaultConfidence: 0.99,
    enabled: true,
    experimental: false,
    dependencies: [
      "EVENTS",
      "TIMELINE_STATES",
      "TIMELINE_PARTICIPATIONS",
      "KNOWLEDGE",
      "EXCEPTIONS",
    ],
    source: "STORY_COMPILER",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "KNOWLEDGE_STATE_CONFLICT_001",
    category: "KNOWLEDGE",
    version: "1.0.0",
    description:
      "Detecta estados solapados donde un personaje conoce y desconoce el mismo hecho.",
    defaultSeverity: "ERROR",
    defaultConfidence: 0.99,
    enabled: true,
    experimental: false,
    dependencies: ["EVENTS", "TIMELINE_STATES", "KNOWLEDGE", "EXCEPTIONS"],
    source: "STORY_COMPILER",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "KNOWLEDGE_FACT_DEFINITION_CONFLICT_001",
    category: "KNOWLEDGE",
    version: "1.0.0",
    description: "Detecta declaraciones incompatibles que reutilizan un mismo ID de hecho, sin escoger una fuente como autoridad.",
    defaultSeverity: "WARNING",
    defaultConfidence: 0.99,
    enabled: true,
    experimental: false,
    dependencies: ["EVENTS", "TIMELINE_STATES", "KNOWLEDGE", "EXCEPTIONS"],
    source: "STORY_COMPILER",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "SECRET_PREMATURE_REVEAL_001",
    category: "KNOWLEDGE",
    version: "1.0.0",
    description:
      "Detecta una revelación explícita anterior al punto previsto para el lector.",
    defaultSeverity: "WARNING",
    defaultConfidence: 0.99,
    enabled: true,
    experimental: false,
    dependencies: [
      "EVENTS",
      "TIMELINE_STATES",
      "TIMELINE_PARTICIPATIONS",
      "KNOWLEDGE",
      "SECRETS",
      "EXCEPTIONS",
    ],
    source: "STORY_COMPILER",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "ALIAS_AMBIGUOUS_COLLISION_001",
    category: "REFERENCE",
    version: "1.0.0",
    description:
      "Detecta nombres y alias explícitos compartidos por varias entidades.",
    defaultSeverity: "WARNING",
    defaultConfidence: 1,
    enabled: true,
    experimental: false,
    dependencies: ["ENTITIES", "ALIASES", "EXCEPTIONS"],
    source: "STORY_COMPILER",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "ALIAS_UNKNOWN_USE_001",
    category: "KNOWLEDGE",
    version: "1.0.0",
    description:
      "Detecta el uso explícito de una identidad o alias antes de que el personaje lo conozca.",
    defaultSeverity: "ERROR",
    defaultConfidence: 0.99,
    enabled: true,
    experimental: false,
    dependencies: [
      "ENTITIES",
      "EVENTS",
      "TIMELINE_STATES",
      "TIMELINE_PARTICIPATIONS",
      "KNOWLEDGE",
      "ALIASES",
      "EXCEPTIONS",
    ],
    source: "STORY_COMPILER",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "POV_PRIVATE_STATE_LEAK_001",
    category: "KNOWLEDGE",
    version: "1.0.0",
    description:
      "Detecta pensamientos o conocimiento privados atribuidos fuera del POV explícito.",
    defaultSeverity: "WARNING",
    defaultConfidence: 0.96,
    enabled: true,
    experimental: false,
    dependencies: [
      "DOCUMENTS",
      "MENTIONS",
      "EVENTS",
      "TIMELINE_PARTICIPATIONS",
      "POV",
      "EXCEPTIONS",
    ],
    source: "STORY_COMPILER",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "POV_MULTIPLE_VIEWPOINTS_001",
    category: "KNOWLEDGE",
    version: "1.0.0",
    description:
      "Detecta varios enlaces POV en un capítulo cuando la obra declara perspectiva limitada.",
    defaultSeverity: "WARNING",
    defaultConfidence: 1,
    enabled: true,
    experimental: false,
    dependencies: ["DOCUMENTS", "MENTIONS", "POV", "EXCEPTIONS"],
    source: "STORY_COMPILER",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "CANON_CONTRACT_VIOLATION_001",
    category: "CANON",
    version: "1.0.0",
    description:
      "Verifica una violación explícita contra la versión del contrato de canon vigente en el evento.",
    defaultSeverity: "WARNING",
    defaultConfidence: 1,
    enabled: true,
    experimental: false,
    dependencies: ["EVENTS", "CANON", "EXCEPTIONS"],
    source: "STORY_COMPILER",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "CANON_UNKNOWN_CONTRACT_001",
    category: "CANON",
    version: "1.0.0",
    description:
      "Detecta observaciones que no pueden resolverse contra un contrato de canon vigente.",
    defaultSeverity: "INFO",
    defaultConfidence: 1,
    enabled: true,
    experimental: false,
    dependencies: ["EVENTS", "CANON", "EXCEPTIONS"],
    source: "STORY_COMPILER",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "CANON_STALE_VERSION_REFERENCE_001",
    category: "CANON",
    version: "1.0.0",
    description:
      "Detecta un evento que espera una versión distinta de la versión de canon vigente.",
    defaultSeverity: "WARNING",
    defaultConfidence: 1,
    enabled: true,
    experimental: false,
    dependencies: ["EVENTS", "CANON", "EXCEPTIONS"],
    source: "STORY_COMPILER",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "CAUSAL_BROKEN_CHAIN_001",
    category: "PLOT",
    version: "1.0.0",
    description:
      "Detecta dependencias causales que apuntan a beats inexistentes.",
    defaultSeverity: "WARNING",
    defaultConfidence: 1,
    enabled: true,
    experimental: false,
    dependencies: ["THREADS", "CAUSAL", "EXCEPTIONS"],
    source: "STORY_COMPILER",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "CAUSAL_ORDER_CONFLICT_001",
    category: "PLOT",
    version: "1.0.0",
    description: "Detecta efectos estructurados que preceden a su causa.",
    defaultSeverity: "WARNING",
    defaultConfidence: 0.98,
    enabled: true,
    experimental: false,
    dependencies: ["DOCUMENTS", "EVENTS", "THREADS", "CAUSAL", "EXCEPTIONS"],
    source: "STORY_COMPILER",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "CAUSAL_CYCLE_001",
    category: "PLOT",
    version: "1.0.0",
    description: "Detecta ciclos en el grafo causal explícito.",
    defaultSeverity: "ERROR",
    defaultConfidence: 1,
    enabled: true,
    experimental: false,
    dependencies: ["THREADS", "CAUSAL", "EXCEPTIONS"],
    source: "STORY_COMPILER",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "SETUP_OPEN_TOO_LONG_001",
    category: "PLOT",
    version: "1.0.0",
    description:
      "Señala setups explícitos abiertos más allá de su umbral declarado.",
    defaultSeverity: "RISK",
    defaultConfidence: 0.9,
    enabled: true,
    experimental: false,
    dependencies: ["DOCUMENTS", "THREADS", "SETUP_PAYOFF", "EXCEPTIONS"],
    source: "STORY_COMPILER",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "SETUP_PAYOFF_REFERENCE_BROKEN_001",
    category: "PLOT",
    version: "1.0.0",
    description: "Detecta un setup cuyo payoff enlazado ya no está disponible.",
    defaultSeverity: "WARNING",
    defaultConfidence: 1,
    enabled: true,
    experimental: false,
    dependencies: ["THREADS", "SETUP_PAYOFF", "EXCEPTIONS"],
    source: "STORY_COMPILER",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "PAYOFF_WITHOUT_SETUP_001",
    category: "PLOT",
    version: "1.0.0",
    description:
      "Señala resoluciones o revelaciones sin preparación estructurada enlazada.",
    defaultSeverity: "RISK",
    defaultConfidence: 0.75,
    enabled: true,
    experimental: false,
    dependencies: ["THREADS", "SETUP_PAYOFF", "CAUSAL", "EXCEPTIONS"],
    source: "STORY_COMPILER",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "PLOT_ACTIVE_WITHOUT_BEATS_001",
    category: "PLOT",
    version: "1.0.0",
    description:
      "Señala hilos activos que todavía no contienen beats narrativos.",
    defaultSeverity: "INFO",
    defaultConfidence: 1,
    enabled: true,
    experimental: false,
    dependencies: ["THREADS", "EXCEPTIONS"],
    source: "STORY_COMPILER",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "PLOT_RESOLVED_WITHOUT_CLOSURE_001",
    category: "PLOT",
    version: "1.0.0",
    description: "Señala hilos marcados como resueltos sin un beat de cierre.",
    defaultSeverity: "RISK",
    defaultConfidence: 0.9,
    enabled: true,
    experimental: false,
    dependencies: ["THREADS", "SETUP_PAYOFF", "EXCEPTIONS"],
    source: "STORY_COMPILER",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "PLOT_THREAD_LATE_RESUMPTION_001",
    category: "PLOT",
    version: "1.0.0",
    description:
      "Señala hilos activos sin actividad o retomados tras una pausa larga.",
    defaultSeverity: "RISK",
    defaultConfidence: 0.82,
    enabled: true,
    experimental: false,
    dependencies: ["DOCUMENTS", "THREADS", "EXCEPTIONS"],
    source: "STORY_COMPILER",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "NARRATIVE_PROMISE_OVERDUE_001",
    category: "PLOT",
    version: "1.0.0",
    description:
      "Detecta promesas narrativas explícitas cuyo límite fue superado sin cumplimiento.",
    defaultSeverity: "WARNING",
    defaultConfidence: 1,
    enabled: true,
    experimental: false,
    dependencies: ["EVENTS", "THREADS", "PROMISES", "EXCEPTIONS"],
    source: "STORY_COMPILER",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "NARRATIVE_PROMISE_ORDER_001",
    category: "PLOT",
    version: "1.0.0",
    description:
      "Detecta cumplimientos colocados antes de la promesa narrativa que resuelven.",
    defaultSeverity: "WARNING",
    defaultConfidence: 0.98,
    enabled: true,
    experimental: false,
    dependencies: ["DOCUMENTS", "EVENTS", "THREADS", "PROMISES", "EXCEPTIONS"],
    source: "STORY_COMPILER",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "REVISION_ADJACENT_DUPLICATE_001",
    category: "EDITORIAL",
    version: "1.0.0",
    description: "Detecta palabras duplicadas de forma adyacente.",
    defaultSeverity: "INFO",
    defaultConfidence: 1,
    enabled: true,
    experimental: false,
    dependencies: ["DOCUMENTS", "REVISION_FINDINGS"],
    source: "REVISION",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "REVISION_MARKER_001",
    category: "EDITORIAL",
    version: "1.0.0",
    description: "Localiza marcadores explícitos dejados por el escritor.",
    defaultSeverity: "INFO",
    defaultConfidence: 1,
    enabled: true,
    experimental: false,
    dependencies: ["DOCUMENTS", "REVISION_FINDINGS"],
    source: "REVISION",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "REVISION_LONG_SENTENCE_001",
    category: "EDITORIAL",
    version: "1.0.0",
    description:
      "Señala oraciones que superan umbrales explícitos de longitud.",
    defaultSeverity: "INFO",
    defaultConfidence: 0.9,
    enabled: true,
    experimental: false,
    dependencies: ["DOCUMENTS", "REVISION_FINDINGS"],
    source: "REVISION",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "REVISION_PARAGRAPH_REPETITION_001",
    category: "EDITORIAL",
    version: "1.0.0",
    description: "Señala repetición léxica concentrada en un párrafo.",
    defaultSeverity: "INFO",
    defaultConfidence: 0.82,
    enabled: true,
    experimental: false,
    dependencies: ["DOCUMENTS", "REVISION_FINDINGS"],
    source: "REVISION",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "REVISION_MIXED_POV_001",
    category: "EDITORIAL",
    version: "1.0.0",
    description: "Señala mezcla heurística de primera y tercera persona.",
    defaultSeverity: "RISK",
    defaultConfidence: 0.58,
    enabled: true,
    experimental: true,
    dependencies: ["DOCUMENTS", "REVISION_FINDINGS"],
    source: "REVISION",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "CONTINUITY_AGE_CONFLICT_001",
    category: "CHARACTER",
    version: "1.0.0",
    description: "Compara una edad explícita con un hecho de continuidad.",
    defaultSeverity: "WARNING",
    defaultConfidence: 0.82,
    enabled: true,
    experimental: false,
    dependencies: ["DOCUMENTS", "ENTITIES", "REVISION_FINDINGS"],
    source: "REVISION",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "TIMELINE_DATE_CONFLICT_001",
    category: "TIMELINE",
    version: "1.0.0",
    description:
      "Señala una fecha explícita incompatible con el contexto suministrado.",
    defaultSeverity: "WARNING",
    defaultConfidence: 0.7,
    enabled: true,
    experimental: false,
    dependencies: ["DOCUMENTS", "EVENTS", "REVISION_FINDINGS"],
    source: "REVISION",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "REFERENCE_CHAPTER_REFERENCE_001",
    category: "REFERENCE",
    version: "1.0.0",
    description:
      "Registra referencias explícitas a otro capítulo para revisión contextual.",
    defaultSeverity: "INFO",
    defaultConfidence: 0.62,
    enabled: true,
    experimental: true,
    dependencies: ["DOCUMENTS", "REVISION_FINDINGS"],
    source: "REVISION",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "REVISION_LOCAL_UNCLASSIFIED_001",
    category: "EDITORIAL",
    version: "1.0.0",
    description:
      "Adaptador seguro para hallazgos locales antiguos sin regla identificable.",
    defaultSeverity: "INFO",
    defaultConfidence: 0.5,
    enabled: true,
    experimental: true,
    dependencies: ["DOCUMENTS", "REVISION_FINDINGS"],
    source: "REVISION",
    execution: "DETERMINISTIC",
  }),
  rule({
    id: "REVISION_EXTERNAL_ASSISTED_001",
    category: "EDITORIAL",
    version: "1.0.0",
    description: "Aísla hallazgos producidos por un analizador externo.",
    defaultSeverity: "RISK",
    defaultConfidence: 0.5,
    enabled: true,
    experimental: true,
    dependencies: ["DOCUMENTS", "REVISION_FINDINGS"],
    source: "REVISION",
    execution: "AI_ASSISTED",
  }),
];

export const DEFAULT_STORY_RULE_REGISTRY = new StoryRuleRegistry(
  STORY_COMPILER_RULES,
);
