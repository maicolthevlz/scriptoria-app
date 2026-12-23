import {
  ContinuityContext,
  ContinuityEntity,
  ContinuityFinding,
  ContinuityFindingKind,
  ContinuityOptions,
  DEFAULT_CONTINUITY_OPTIONS,
  normalizeRole,
} from './continuity.models';

export interface ContinuityAnalysisScope {
  readonly documentIds: ReadonlySet<string>;
  readonly entityIds: ReadonlySet<string>;
  readonly eventIds: ReadonlySet<string>;
  readonly threadIds: ReadonlySet<string>;
}

/**
 * Continuity checking over the narrative graph.
 *
 * Every rule answers one question the writer cannot answer by rereading, and
 * only reports when the manuscript is probably wrong. The governing bias is
 * that a false alarm costs far more than a missed one: a checker that cries
 * wolf is a checker the writer switches off, and then it catches nothing at
 * all. So each rule carries a reason to believe, not a suspicion:
 *
 *   · a walk-on is never treated as a regular who vanished;
 *   · a thread nobody has touched is a NOTICE, never an ALERT — dormancy is
 *     a legitimate technique;
 *   · prose is only contradicted where the field enumerates its own values,
 *     because that is the only place the vocabulary is known rather than
 *     guessed.
 *
 * Pure and synchronous, like the challenge engine: no clock, no network, no
 * injection. The caller supplies the snapshot, so tests are deterministic.
 */

export function analyzeContinuity(
  context: ContinuityContext,
  options: ContinuityOptions = DEFAULT_CONTINUITY_OPTIONS,
  selectedKinds?: ReadonlySet<ContinuityFindingKind>,
  scope?: ContinuityAnalysisScope | null,
): ContinuityFinding[] {
  const ordered = [...context.documents].sort((a, b) => a.order - b.order);
  // A manuscript with nothing in it has no continuity to break, and every gap
  // rule below would read the emptiness as an absence.
  if (!ordered.length) return [];

  const runs = (kind: ContinuityFindingKind): boolean => !selectedKinds || selectedKinds.has(kind);
  const findings = [
    ...(runs('APPEARANCE_AFTER_EXIT') ? appearancesAfterExit(context, ordered, options, scope) : []),
    ...(runs('NEVER_MENTIONED') || runs('MENTIONED_ONCE') ? silentEntities(context, scope) : []),
    ...(runs('DORMANT_THREAD') ? dormantThreads(context, ordered, options, scope) : []),
    ...(runs('LONG_ABSENCE') ? longAbsences(context, ordered, options, scope) : []),
    ...(runs('FIELD_CONTRADICTION') ? fieldContradictions(context, scope) : []),
  ].filter(finding => runs(finding.kind));

  return findings.sort(bySeverityThenTitle);
}

/* ── Appearing after being written out ──────────────────────────────
   The one rule that earns ALERT: the timeline says they are gone and the
   manuscript has them on stage afterwards. */

function appearancesAfterExit(
  context: ContinuityContext,
  ordered: readonly { id: string; title: string; order: number }[],
  options: ContinuityOptions,
  scope?: ContinuityAnalysisScope | null,
): ContinuityFinding[] {
  const orderOf = new Map(ordered.map(doc => [doc.id, doc.order]));
  const exitRoles = new Set(options.exitRoles.map(normalizeRole));
  const findings: ContinuityFinding[] = [];

  for (const event of context.events) {
    if (scope && !scope.eventIds.has(event.id)
      && !(event.documentId && scope.documentIds.has(event.documentId))
      && !Object.keys(event.roles).some(id => scope.entityIds.has(id))) continue;
    // An event nobody anchored to a chapter cannot be placed against the
    // manuscript, and guessing its position would invent the finding.
    const exitOrder = event.documentId != null ? orderOf.get(event.documentId) : undefined;
    if (exitOrder === undefined) continue;

    for (const [entityId, role] of Object.entries(event.roles)) {
      if (!exitRoles.has(normalizeRole(role))) continue;
      const entity = findEntity(context, entityId);
      if (!entity) continue;

      for (const mention of context.mentions) {
        if (mention.entityId !== entityId) continue;
        const at = orderOf.get(mention.documentId);
        if (at === undefined || at <= exitOrder) continue;
        const document = ordered.find(doc => doc.id === mention.documentId)!;

        findings.push({
          id: `after-exit:${entityId}:${event.id}:${document.id}`,
          kind: 'APPEARANCE_AFTER_EXIT',
          severity: 'ALERT',
          title: `${entity.name} aparece después de «${event.title}»`,
          detail: `«${event.title}» lo saca de la historia, pero ${entity.name} vuelve a aparecer en «${document.title}».`,
          entityId,
          documentId: document.id,
          threadId: null,
        });
      }
    }
  }
  return findings;
}

/* ── Never mentioned, or mentioned exactly once ─────────────────────── */

function silentEntities(
  context: ContinuityContext,
  scope?: ContinuityAnalysisScope | null,
): ContinuityFinding[] {
  const byEntity = new Map<string, Set<string>>();
  for (const mention of context.mentions) {
    const documents = byEntity.get(mention.entityId) ?? new Set<string>();
    documents.add(mention.documentId);
    byEntity.set(mention.entityId, documents);
  }

  const findings: ContinuityFinding[] = [];
  for (const entity of context.entities) {
    if (scope && !scope.entityIds.has(entity.id)) continue;
    const documents = byEntity.get(entity.id);

    if (!documents?.size) {
      findings.push({
        id: `never:${entity.id}`,
        kind: 'NEVER_MENTIONED',
        severity: 'NOTICE',
        title: `${entity.name} no aparece en el manuscrito`,
        detail: `Está en tu biblia pero ningún capítulo lo menciona todavía.`,
        entityId: entity.id,
        documentId: null,
        threadId: null,
      });
      continue;
    }

    // The unfired gun. Only for things — a person can legitimately appear
    // once, an object introduced with weight and dropped usually cannot.
    if (documents.size === 1 && isProp(entity)) {
      findings.push({
        id: `once:${entity.id}`,
        kind: 'MENTIONED_ONCE',
        severity: 'NOTICE',
        title: `${entity.name} se menciona una sola vez`,
        detail: `Aparece en un capítulo y no vuelve. Si importa, quizá le falte recogida; si no, quizá sobre.`,
        entityId: entity.id,
        documentId: [...documents][0],
        threadId: null,
      });
    }
  }
  return findings;
}

/* ── Threads left to go cold ────────────────────────────────────────── */

function dormantThreads(
  context: ContinuityContext,
  ordered: readonly { id: string; title: string; order: number }[],
  options: ContinuityOptions,
  scope?: ContinuityAnalysisScope | null,
): ContinuityFinding[] {
  const orderOf = new Map(ordered.map(doc => [doc.id, doc.order]));
  const findings: ContinuityFinding[] = [];

  for (const thread of context.threads) {
    if (scope && !scope.threadIds.has(thread.id)) continue;
    if (!thread.entityIds.length) continue;
    const members = new Set(thread.entityIds);

    let latest: number | null = null;
    for (const mention of context.mentions) {
      if (!members.has(mention.entityId)) continue;
      const at = orderOf.get(mention.documentId);
      if (at !== undefined && (latest === null || at > latest)) latest = at;
    }
    // A thread that never surfaced is a plan, not a lapse. `silentEntities`
    // already speaks for its members.
    if (latest === null) continue;

    const gap = countDocumentsAfter(ordered, latest);
    if (gap < options.dormantThreadGap) continue;

    findings.push({
      id: `dormant:${thread.id}`,
      kind: 'DORMANT_THREAD',
      severity: 'NOTICE',
      title: `«${thread.name}» lleva ${gap} capítulos sin tocarse`,
      detail: `Ninguno de sus personajes ha aparecido desde entonces. Dejar dormir una trama es legítimo; olvidarla no.`,
      entityId: null,
      documentId: null,
      threadId: thread.id,
    });
  }
  return findings;
}

/* ── Regulars who quietly disappear ─────────────────────────────────── */

function longAbsences(
  context: ContinuityContext,
  ordered: readonly { id: string; title: string; order: number }[],
  options: ContinuityOptions,
  scope?: ContinuityAnalysisScope | null,
): ContinuityFinding[] {
  const orderOf = new Map(ordered.map(doc => [doc.id, doc.order]));
  const findings: ContinuityFinding[] = [];

  for (const entity of context.entities) {
    if (scope && !scope.entityIds.has(entity.id)) continue;
    if (isProp(entity)) continue;

    const positions = [...new Set(
      context.mentions
        .filter(mention => mention.entityId === entity.id)
        .map(mention => orderOf.get(mention.documentId))
        .filter((at): at is number => at !== undefined),
    )].sort((a, b) => a - b);

    // A walk-on is not a regular, and flagging one would be the noise that
    // gets the whole feature turned off.
    if (positions.length < options.regularAppearances) continue;

    const gap = countDocumentsAfter(ordered, positions[positions.length - 1]!);
    if (gap < options.absenceGap) continue;

    findings.push({
      id: `absent:${entity.id}`,
      kind: 'LONG_ABSENCE',
      severity: 'NOTICE',
      title: `${entity.name} desaparece durante ${gap} capítulos`,
      detail: `Aparece en ${positions.length} capítulos y luego se esfuma hasta el final. Puede ser deliberado, pero suele ser un olvido.`,
      entityId: entity.id,
      documentId: null,
      threadId: null,
    });
  }
  return findings;
}

/* ── The sheet says one thing, the prose another ────────────────────── */

function fieldContradictions(
  context: ContinuityContext,
  scope?: ContinuityAnalysisScope | null,
): ContinuityFinding[] {
  const findings: ContinuityFinding[] = [];

  for (const mention of context.mentions) {
    if (scope && !scope.documentIds.has(mention.documentId)
      && !scope.entityIds.has(mention.entityId)) continue;
    if (!mention.excerpts?.length) continue;
    const entity = findEntity(context, mention.entityId);
    if (!entity) continue;

    for (const field of entity.enumeratedFields) {
      const declared = normalizeRole(field.value);
      if (!declared) continue;
      // Everything the field could have said instead. Only these count: with
      // free text there is no vocabulary, and a guess would be a false alarm.
      const alternatives = field.vocabulary
        .map(normalizeRole)
        .filter(value => value && value !== declared);
      if (!alternatives.length) continue;

      for (const excerpt of mention.excerpts) {
        const text = normalizeRole(excerpt);
        // The label has to be in the sentence too. Without it, "azul" could be
        // the sky rather than the eyes.
        if (!text.includes(normalizeRole(field.label))) continue;
        if (text.includes(declared)) continue;

        const contradiction = alternatives.find(value => containsWord(text, value));
        if (!contradiction) continue;

        findings.push({
          id: `field:${entity.id}:${field.fieldKey}:${mention.documentId}`,
          kind: 'FIELD_CONTRADICTION',
          severity: 'ALERT',
          title: `${entity.name}: ${field.label} no coincide`,
          detail: `Su ficha dice «${field.value}», pero el texto dice «${contradiction}».`,
          entityId: entity.id,
          documentId: mention.documentId,
          threadId: null,
        });
        break;
      }
    }
  }
  return findings;
}

/* ── Helpers ────────────────────────────────────────────────────────── */

function findEntity(context: ContinuityContext, id: string): ContinuityEntity | null {
  return context.entities.find(entity => entity.id === id) ?? null;
}

/** Things, not people. Only these get the unfired-gun treatment. */
function isProp(entity: ContinuityEntity): boolean {
  return entity.typeKey === 'OBJECT' || entity.typeKey === 'ITEM';
}

/** How many chapters sit after this position. */
function countDocumentsAfter(
  ordered: readonly { order: number }[],
  position: number,
): number {
  return ordered.filter(doc => doc.order > position).length;
}

/** Whole-word match, so «rojo» does not fire on «rojizo». */
function containsWord(haystack: string, needle: string): boolean {
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  return new RegExp(`(?:^|[^\\p{L}])${escaped}(?:[^\\p{L}]|$)`, 'u').test(haystack);
}

const SEVERITY_ORDER: Record<ContinuityFinding['severity'], number> = { ALERT: 0, NOTICE: 1 };

function bySeverityThenTitle(a: ContinuityFinding, b: ContinuityFinding): number {
  const bySeverity = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
  return bySeverity !== 0 ? bySeverity : a.title.localeCompare(b.title, 'es');
}
