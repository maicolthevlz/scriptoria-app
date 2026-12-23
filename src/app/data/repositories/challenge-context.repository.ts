/**
 * Foto del proyecto que necesita el motor de retos.
 *
 * Son conteos, no listas: el motor solo pregunta «¿hay alguno?», «¿hay dos o
 * más?». Pedir las filas enteras para luego contarlas en memoria costaría
 * ancho de banda y, con paginación de por medio, daría cifras que se quedan
 * cortas justo en los proyectos grandes.
 */
export interface ChallengeProjectSnapshot {
  /** El capítulo o escena sin terminar que se tocó más recientemente. */
  readonly openDocumentId: string | null;
  readonly openDocumentTitle: string | null;
  readonly openDocumentWordCount: number;

  readonly chaptersInDraft: number;
  /** Marcados a mano como «necesita trabajo». Nunca inferido. */
  readonly chaptersNeedingWork: number;

  readonly openFindings: number;

  readonly characterCount: number;
  readonly charactersWithoutSummary: number;
  readonly placeCount: number;
  readonly relationCount: number;
  readonly plotThreadCount: number;
}

/**
 * Lo que se usa cuando no hay proyecto abierto o la consulta falla. Todo a
 * cero, que es lo que hace que el motor caiga en su reto de primer paso en
 * lugar de inventarse un mundo que no existe.
 */
export const EMPTY_CHALLENGE_PROJECT_SNAPSHOT: ChallengeProjectSnapshot = {
  openDocumentId: null,
  openDocumentTitle: null,
  openDocumentWordCount: 0,
  chaptersInDraft: 0,
  chaptersNeedingWork: 0,
  openFindings: 0,
  characterCount: 0,
  charactersWithoutSummary: 0,
  placeCount: 0,
  relationCount: 0,
  plotThreadCount: 0,
};

export abstract class ChallengeContextRepository {
  abstract getProjectSnapshot(projectId: string): Promise<ChallengeProjectSnapshot>;
}
