export interface SupabaseMutationResult<T> {
  data: T | null;
  error: unknown;
}

export class SupabaseMutationNotAppliedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SupabaseMutationNotAppliedError';
  }
}

/**
 * PostgREST returns a successful response when an UPDATE or DELETE matches zero
 * rows. That is especially easy to misread under RLS, where an inaccessible row
 * is deliberately indistinguishable from a missing row.
 *
 * Mutations that drive visible UI state must request one identifying column and
 * pass their result through this helper before reporting success.
 */
export function requireMutationRow<T>(
  result: SupabaseMutationResult<T>,
  notAppliedMessage: string,
): T {
  if (result.error) throw result.error;
  if (result.data === null) throw new SupabaseMutationNotAppliedError(notAppliedMessage);
  return result.data;
}
