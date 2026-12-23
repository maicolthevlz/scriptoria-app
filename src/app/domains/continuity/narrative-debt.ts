import {uiText} from '../../shared/i18n/ui-locale';
/**
 * Lo que la obra te está esperando.
 *
 * El resto de la retención de Scriptoria tira de la persona: la racha, la
 * meta, el escudo. Esto tira de la **obra**, y es lo único de todo el sistema
 * que sigue funcionando en el mes seis, cuando las medallas ya aburren. Nadie
 * vuelve un martes por un punto; se vuelve porque el capítulo siete se quedó a
 * medias y eso molesta.
 *
 * Tres reglas, y las tres son sobre cuándo **callar**:
 *
 * - **Nada antes de dos días.** Un capítulo que tocaste ayer no es una deuda,
 *   es trabajo en curso. Reclamarlo enseña a ignorar el panel.
 * - **Nada después de cuarenta y cinco.** Pasado eso ya no es un tirón, es un
 *   cementerio: «lleva ocho meses parado» no mueve a nadie, avergüenza.
 * - **Tres como mucho.** Una lista de doce deudas es una lista de fracasos, y
 *   quien la abre la cierra.
 *
 * Dentro de la ventana manda lo reciente, no lo viejo: aquello que estabas
 * haciendo hace tres días todavía lo tienes en la cabeza, y volver cuesta poco.
 * Lo de hace un mes hay que releerlo antes de escribir una línea.
 *
 * Y el texto es una invitación, nunca un reproche. «El capítulo 7 te espera»
 * y no «llevas tres días sin escribirlo». Lo segundo se lee una vez.
 */

/** Antes de esto no es una deuda, es trabajo de esta semana. */
export const MIN_DEBT_DAYS = 2;

/** Después de esto no es un tirón, es un cementerio. */
export const MAX_DEBT_DAYS = 45;

/** Cuántas se enseñan. Una lista larga es una lista de fracasos. */
export const MAX_DEBTS = 3;

/** Y cuántas por obra, para que una novela parada no ocupe el panel entero. */
const MAX_PER_PROJECT = 2;

export type DebtKind =
  /** Tiene palabras y se quedó a medias. */
  | 'UNFINISHED'
  /** Se creó y sigue en blanco. */
  | 'BLANK'
  /** El propio escritor lo marcó para volver. */
  | 'NEEDS_WORK';

export interface DebtDocument {
  readonly id: string;
  readonly projectId: string;
  readonly projectTitle: string;
  readonly title: string;
  readonly wordCount: number;
  readonly updatedAt: Date;
  readonly writingStatus: string | null;
}

export interface NarrativeDebt {
  readonly id: string;
  readonly kind: DebtKind;
  readonly documentId: string;
  readonly projectId: string;
  readonly projectTitle: string;
  readonly title: string;
  /** La frase que se enseña. Invitación, no reproche. */
  readonly message: string;
  readonly days: number;
}

/**
 * Las deudas de la obra, ordenadas por lo que más fácil sea retomar.
 *
 * `now` se inyecta para poder probarlo: una función que lea el reloj real solo
 * se puede probar el día que se escribió.
 */
export function narrativeDebts(input: {
  readonly documents: readonly DebtDocument[];
  readonly now: Date;
  readonly limit?: number;
}): NarrativeDebt[] {
  const limit = input.limit ?? MAX_DEBTS;
  const scored: { debt: NarrativeDebt; weight: number }[] = [];

  for (const document of input.documents) {
    const days = daysBetween(document.updatedAt, input.now);
    if (days < MIN_DEBT_DAYS || days > MAX_DEBT_DAYS) continue;

    const kind = debtKind(document);
    if (!kind) continue;

    scored.push({
      debt: {
        id: `${kind}:${document.id}`,
        kind,
        documentId: document.id,
        projectId: document.projectId,
        projectTitle: document.projectTitle,
        title: document.title,
        message: debtMessage(kind, days),
        days,
      },
      // Lo reciente pesa más —se retoma con la historia todavía en la cabeza—
      // y un borrador empezado pesa más que una página en blanco: hay impulso
      // que recuperar en vez de un principio que inventar.
      weight: kindWeight(kind) - days,
    });
  }

  scored.sort((left, right) => right.weight - left.weight);

  const perProject = new Map<string, number>();
  const out: NarrativeDebt[] = [];
  for (const { debt } of scored) {
    const used = perProject.get(debt.projectId) ?? 0;
    if (used >= MAX_PER_PROJECT) continue;
    perProject.set(debt.projectId, used + 1);
    out.push(debt);
    if (out.length >= limit) break;
  }

  return out;
}

function debtKind(document: DebtDocument): DebtKind | null {
  const status = (document.writingStatus ?? '').toUpperCase();
  // Terminado es terminado. Volver a sacarlo sería no creerle al escritor.
  if (status === 'COMPLETE') return null;
  if (status === 'NEEDS_WORK' || status === 'IN_REVIEW') return 'NEEDS_WORK';
  if (document.wordCount > 0) return 'UNFINISHED';
  return 'BLANK';
}

function kindWeight(kind: DebtKind): number {
  switch (kind) {
    case 'UNFINISHED': return 100;
    case 'NEEDS_WORK': return 70;
    case 'BLANK': return 40;
  }
}

/**
 * La frase.
 *
 * No se inventa detalle que no se tenga: se sabe cuántos días lleva y si tiene
 * palabras, no si se cortó a mitad de frase. Decir «a mitad de frase» sonaría
 * mejor y sería mentira la mitad de las veces.
 */
function debtMessage(kind: DebtKind, days: number): string {
  const when = days === 1 ? 'desde ayer' : `desde hace ${days} días`;
  switch (kind) {
    case 'UNFINISHED': return uiText("Se quedó a medias {p0}.", {p0: (when)});
    case 'NEEDS_WORK': return uiText("Lo marcaste para volver {p0}.", {p0: (when)});
    case 'BLANK': return uiText("Sigue en blanco {p0}.", {p0: (when)});
  }
}

function daysBetween(from: Date, to: Date): number {
  const start = Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate());
  const end = Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate());
  return Math.max(0, Math.round((end - start) / 86_400_000));
}
