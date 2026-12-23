import type { ContinuityContext } from '../../domains/continuity/continuity.models';

/**
 * Read port for the continuity engine.
 *
 * One method, on purpose. The whole snapshot is aggregated server-side by
 * `continuity_snapshot(uuid)` because the alternative — pulling documents and
 * joining in the browser — is what `project-context.repository.ts` already
 * forbids: a 200-chapter novel does not fit in the client, least of all once
 * per analysis.
 *
 * Bound per page rather than in `entity.providers`. An eager binding would
 * pull the engine and its models into the initial bundle for every user,
 * including the ones who never open the report.
 */
export abstract class ContinuityRepository {
  abstract getSnapshot(projectId: string): Promise<ContinuityContext>;
}
