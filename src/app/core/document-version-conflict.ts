/** Terminal business conflict; never retry the same expected version. */
export const DOCUMENT_VERSION_CONFLICT_MESSAGE =
  'El documento cambió en otro dispositivo. Tu copia local se conserva; elige qué versión mantener.';

export function isDocumentVersionConflict(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const failure = error as { code?: unknown; message?: unknown };
  if (failure.code === 'PT409') return true;
  // Compatibility with deployments preceding the forward migration. Do not
  // classify genuine PostgreSQL serialization failures as document conflicts.
  return failure.code === '40001'
    && typeof failure.message === 'string'
    && failure.message.includes('Document version conflict');
}
