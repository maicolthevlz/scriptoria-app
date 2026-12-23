import { LegalAcceptance, LegalDocumentId } from '../../domains/legal/legal.models';

export abstract class LegalRepository {
  abstract listAcceptances(): Promise<LegalAcceptance[]>;
  /** Idempotente: aceptar dos veces la misma versión no es un hecho nuevo. */
  abstract recordAcceptance(document: LegalDocumentId, version: string): Promise<void>;
}
