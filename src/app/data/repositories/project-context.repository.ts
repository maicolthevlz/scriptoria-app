import {
  ContextualPin,
  EntityBacklinks,
  PinScope,
  ProjectDna,
  ProjectHealthReport,
  SceneMemory,
} from '../../domains/project-context/project-context.models';

/**
 * Read/write port for the Project Context Engine.
 *
 * Every method is a *server-shaped* read. The deliberate constraint is that
 * no caller may reconstruct these by scanning documents in the browser:
 * Project Health over a 200-chapter novel, or backlinks for a character who
 * appears in 90 scenes, must be aggregated where the data already lives.
 * Implementations arrive in blocks C6–C10; this contract exists now so those
 * blocks cannot each invent a different shape.
 */
export abstract class ProjectContextRepository {
  /* ── Project DNA (C6) ─────────────────────────────────────────── */

  /** Reads `projects.config.projectDna`. Returns the empty DNA when unset. */
  abstract getProjectDna(projectId: string): Promise<ProjectDna>;

  /**
   * Merges DNA into `projects.config` without clobbering sibling keys —
   * `config` also carries the creation wizard's format/scope/goal values.
   */
  abstract saveProjectDna(projectId: string, dna: ProjectDna): Promise<ProjectDna>;

  /* ── Narrative backlinks (C7) ─────────────────────────────────── */

  /**
   * Explicit relationships only in C7 (document_entity_links, entity_relations,
   * timeline_event_entities). Textual detection is additive and must arrive
   * already marked `DETECTED`.
   */
  abstract getEntityBacklinks(projectId: string, entityId: string): Promise<EntityBacklinks>;

  /* ── Scene memory (C8) ────────────────────────────────────────── */

  abstract getSceneMemory(projectId: string, documentId: string): Promise<SceneMemory | null>;

  /* ── Project health (C9) ──────────────────────────────────────── */

  /**
   * Aggregated counts, never full row reads. A failed sub-query must set
   * `partial` rather than drop the whole report — a health panel that
   * silently omits a category is worse than one that admits it is
   * incomplete.
   */
  abstract getProjectHealth(projectId: string): Promise<ProjectHealthReport>;

  /* ── Contextual pins (C10) ────────────────────────────────────── */

  abstract listPins(projectId: string, scope: PinScope, ownerId: string): Promise<ContextualPin[]>;
  abstract addPin(projectId: string, pin: Omit<ContextualPin, 'id' | 'pinnedAt'>): Promise<ContextualPin>;
  abstract removePin(projectId: string, pinId: string): Promise<void>;
}
