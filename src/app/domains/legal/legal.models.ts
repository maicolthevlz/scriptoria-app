/* ═══════════════════════════════════════════════════════════════════
   DOCUMENTOS LEGALES — versión, aceptación y por qué se guarda

   El formulario de registro pedía aceptar «los términos y la política de
   privacidad» desde el principio. Pero la política no existía, el texto no
   enlazaba a ninguna parte, y la casilla se validaba y se descartaba: no
   quedaba constancia de quién había aceptado qué.

   Eso deja dos problemas. Uno legal —no se puede demostrar el
   consentimiento— y otro práctico: al publicar una versión nueva no hay forma
   de saber a quién hay que volver a pedírselo.

   Por eso una aceptación guarda **qué documento, en qué versión y cuándo**.
   Sin la versión, el registro no dice nada útil el día que el texto cambie.
   ═══════════════════════════════════════════════════════════════════ */

export const LEGAL_DOCUMENTS = ['PRIVACY_POLICY', 'TERMS_OF_SERVICE'] as const;
export type LegalDocumentId = typeof LEGAL_DOCUMENTS[number];

/**
 * Versión vigente de cada documento.
 *
 * Se sube **sólo** cuando cambia algo que el usuario debería volver a leer.
 * Corregir una errata no es un cambio material y no debería obligar a media
 * base de usuarios a reaceptar; cambiar qué datos se tratan, sí.
 */
export const CURRENT_LEGAL_VERSIONS: Readonly<Record<LegalDocumentId, string>> = {
  PRIVACY_POLICY: '1.1',
  TERMS_OF_SERVICE: '1.1',
};

export interface LegalAcceptance {
  readonly document: LegalDocumentId;
  readonly version: string;
  readonly acceptedAt: string;
}

/**
 * Qué documentos le faltan por aceptar a esta persona.
 *
 * Compara por igualdad exacta y no por orden de versión: `'1.10'` no es mayor
 * que `'1.9'` en comparación de cadenas, y ordenar versiones bien exige un
 * comparador que aquí no aporta nada. Lo que importa es si aceptó **esta**
 * versión, no si aceptó una posterior —que no puede existir.
 */
export function pendingDocuments(
  accepted: readonly LegalAcceptance[],
  current: Readonly<Record<LegalDocumentId, string>> = CURRENT_LEGAL_VERSIONS,
): LegalDocumentId[] {
  return LEGAL_DOCUMENTS.filter(document => {
    return !accepted.some(entry => entry.document === document && entry.version === current[document]);
  });
}

export function hasAcceptedCurrent(
  accepted: readonly LegalAcceptance[],
  document: LegalDocumentId,
  current: Readonly<Record<LegalDocumentId, string>> = CURRENT_LEGAL_VERSIONS,
): boolean {
  return accepted.some(entry => entry.document === document && entry.version === current[document]);
}

/* ── Contenido renderizable ───────────────────────────────────────── */

export type LegalBlock =
  | { readonly kind: 'text'; readonly value: string }
  | { readonly kind: 'list'; readonly items: readonly string[] }
  | { readonly kind: 'table'; readonly headers: readonly string[]; readonly rows: readonly (readonly string[])[] }
  | { readonly kind: 'callout'; readonly value: string };

export interface LegalSection {
  readonly heading: string;
  readonly blocks: readonly LegalBlock[];
}

export interface LegalDocument {
  readonly id: LegalDocumentId;
  readonly title: string;
  readonly version: string;
  /** ISO date. Se muestra al usuario junto a la versión. */
  readonly effectiveDate: string;
  readonly intro: readonly string[];
  readonly sections: readonly LegalSection[];
}
