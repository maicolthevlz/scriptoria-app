import type { NarrativeContext } from './narrative-context.models';
import { verifyAssistantClaims, type ClaimVerification } from './assistant-claim-validation';

export interface AssistantResponseValidation {
  readonly status: 'PASS' | 'WARNING';
  readonly warnings: readonly string[];
  /**
   * Qué se comprobó **de la respuesta**, no del contexto.
   *
   * Opcional por compatibilidad con validaciones serializadas antiguas. La
   * interfaz debe preferir este campo a `status`: `PASS` solo significa «no se
   * detectaron riesgos explícitos», y cuando `claims.status` vale
   * `NO_CHECKABLE_CLAIMS` significa literalmente que no había nada que
   * verificar. Son cosas distintas y presentarlas igual fue el defecto que
   * esta separación corrige.
   */
  readonly claims?: ClaimVerification;
}

/** Conservative post-validation. It reports only explicit, explainable risks;
 * it never rewrites or rejects an author's text automatically. */
export function validateAssistantProposal(content: string, context: NarrativeContext | null | undefined): AssistantResponseValidation {
  if (!context) return { status: 'PASS', warnings: [] };
  const warnings: string[] = [];
  const known = new Set(context.story.entities.flatMap(entity => [entity.name, ...entity.aliases]).map(value => value.toLocaleLowerCase('es')));
  const explicitReferences = [...content.matchAll(/@([\p{L}\p{N}_-]+(?:\s+[\p{L}\p{N}_-]+){0,3})/gu)].map(match => match[1]!.trim());
  const unknownReferences = [...new Set(explicitReferences.filter(name => !known.has(name.toLocaleLowerCase('es'))))];
  if (unknownReferences.length) warnings.push(`Referencias @ no reconocidas: ${unknownReferences.slice(0, 4).join(', ')}.`);

  const critical = context.story.findings.filter(finding => finding.severity === 'ERROR').slice(0, 3);
  if (critical.length) warnings.push(`Hay ${critical.length} conflicto(s) determinista(s) activo(s) que conviene revisar antes de aplicar la propuesta.`);
  // Compiler unavailability is already an explicit context/UI state. It does
  // not by itself make a proposal risky; only substantive narrative gaps do.
  const narrativeUnknowns = context.unknowns.filter(reason =>
    !/Story Compiler/iu.test(reason)
      // An unknown editor anchor is useful provenance for the model, but is
      // not itself evidence that a clean proposal invented narrative facts.
      && !/unidad actual no tiene un evento temporal inequ[ií]voco/iu.test(reason));
  if (narrativeUnknowns.length) warnings.push('Parte de la cronología o del conocimiento no está confirmada; revisa los detalles inventados.');

  // Lo anterior describe el contexto de ENTRADA. Esto examina la respuesta.
  const claims = verifyAssistantClaims(content, context);
  warnings.push(...claims.warnings);

  return { status: warnings.length ? 'WARNING' : 'PASS', warnings, claims };
}
