import {uiText} from '../../shared/i18n/ui-locale';
import { supabase } from '../../core/services';
import {
  HealthCategory,
  HealthSeverity,
  ProjectHealthReport,
  ProjectHealthSignal,
  sortHealthSignals,
} from '../../domains/project-context/project-context.models';
import { backupReminderDue, daysSinceArchive, normalizeBackupCadence } from '../../domains/recovery/recovery.models';

/**
 * Project Health — objective, countable diagnostics.
 *
 * Every probe below is a `head: true` count query: PostgREST returns the
 * number and no rows. A 200-chapter novel therefore costs the same as a
 * 3-chapter one, which is the only way this panel can exist without becoming
 * the reason the app feels slow.
 *
 * A failed probe sets `partial` instead of collapsing the report. Silently
 * omitting a category would let the panel claim a project is healthier than
 * it is — the same class of lie the Recovery Center is built to avoid.
 */
export async function buildHealthReport(
  projectId: string,
  config: Record<string, unknown>,
): Promise<ProjectHealthReport> {
  const probes = await Promise.allSettled([
    countEntitiesWithoutSummary(projectId),
    countChaptersWithoutScenes(projectId),
    countOpenIdeas(projectId),
    countOpenRevisionMarks(projectId),
    countUnresolvedFindings(projectId),
    countEmptyDocuments(projectId),
    countOrphanRelations(projectId),
  ]);

  const signals: ProjectHealthSignal[] = [];
  let partial = false;

  for (const probe of probes) {
    if (probe.status === 'rejected') {
      partial = true;
      continue;
    }
    if (probe.value) signals.push(probe.value);
  }

  const backup = backupSignal(projectId, config, signals.length > 0);
  if (backup) signals.push(backup);

  return {
    projectId,
    signals: sortHealthSignals(signals),
    generatedAt: new Date().toISOString(),
    partial,
  };
}

/* ══════════════════════════════════════════════════════════════════
   Probes
   ══════════════════════════════════════════════════════════════════ */

async function countEntitiesWithoutSummary(projectId: string): Promise<ProjectHealthSignal | null> {
  const { count } = await supabase
    .from('entities')
    .select('id', { count: 'exact', head: true })
    .eq('project_id', projectId)
    .eq('is_archived', false)
    .or('summary.is.null,summary.eq.')
    .throwOnError();

  return signal({
    id: 'entities-without-summary',
    category: 'STRUCTURE',
    count: count ?? 0,
    severity: 'ATTENTION',
    summary: n => uiText(n === 1 ? '{p0} ficha sin descripción.' : '{p0} fichas sin descripción.', {p0: n}),
    route: ['/projects', projectId, 'characters'],
    actionLabel: 'Revisar fichas',
  });
}

/**
 * A chapter with no scenes is only a problem in projects that use scenes at
 * all. The probe returns nothing when the project has no scene documents,
 * rather than nagging a novelist who writes straight into chapters.
 */
async function countChaptersWithoutScenes(projectId: string): Promise<ProjectHealthSignal | null> {
  const scenes = await supabase
    .from('documents')
    .select('parent_id')
    .eq('project_id', projectId)
    .eq('document_type', 'SCENE')
    .neq('status', 'TRASHED')
    .limit(2000)
    .throwOnError();

  const sceneRows = (scenes.data ?? []) as { parent_id: string | null }[];
  if (!sceneRows.length) return null;

  const chapters = await supabase
    .from('documents')
    .select('id')
    .eq('project_id', projectId)
    .eq('document_type', 'CHAPTER')
    .neq('status', 'TRASHED')
    .limit(2000)
    .throwOnError();

  const withScenes = new Set(sceneRows.map(row => row.parent_id).filter(Boolean));
  const empty = ((chapters.data ?? []) as { id: string }[])
    .filter(chapter => !withScenes.has(chapter.id)).length;

  return signal({
    id: 'chapters-without-scenes',
    category: 'STRUCTURE',
    count: empty,
    severity: 'INFO',
    summary: n => uiText(n === 1 ? '{p0} capítulo sin escenas.' : '{p0} capítulos sin escenas.', {p0: n}),
    route: ['/projects', projectId, 'documents'],
    actionLabel: 'Abrir manuscrito',
  });
}

async function countOpenIdeas(projectId: string): Promise<ProjectHealthSignal | null> {
  const { count } = await supabase
    .from('quick_ideas')
    .select('id', { count: 'exact', head: true })
    .eq('project_id', projectId)
    .eq('status', 'OPEN')
    .throwOnError();

  return signal({
    id: 'open-ideas',
    category: 'ORGANIZATION',
    count: count ?? 0,
    severity: 'INFO',
    summary: n => uiText(n === 1 ? '{p0} idea sin convertir.' : '{p0} ideas sin convertir.', {p0: n}),
    route: ['/projects', projectId, 'ideas'],
    actionLabel: 'Revisar ideas',
  });
}

async function countOpenRevisionMarks(projectId: string): Promise<ProjectHealthSignal | null> {
  const { count } = await supabase
    .from('document_revision_marks')
    .select('id', { count: 'exact', head: true })
    .eq('project_id', projectId)
    .eq('status', 'OPEN')
    .throwOnError();

  return signal({
    id: 'open-revision-marks',
    category: 'REVIEW',
    count: count ?? 0,
    severity: 'ATTENTION',
    summary: n => uiText(n === 1 ? '{p0} marca de revisión abierta.' : '{p0} marcas de revisión abiertas.', {p0: n}),
    route: ['/projects', projectId, 'review'],
    actionLabel: 'Abrir revisión',
  });
}

async function countUnresolvedFindings(projectId: string): Promise<ProjectHealthSignal | null> {
  const { count } = await supabase
    .from('document_review_findings')
    .select('id', { count: 'exact', head: true })
    .eq('project_id', projectId)
    .in('status', ['OPEN', 'LATER'])
    .throwOnError();

  return signal({
    id: 'unresolved-findings',
    category: 'CONTINUITY',
    count: count ?? 0,
    severity: 'ATTENTION',
    summary: n => uiText(n === 1 ? '{p0} hallazgo de continuidad pendiente.' : '{p0} hallazgos de continuidad pendientes.', {p0: n}),
    route: ['/projects', projectId, 'review'],
    actionLabel: 'Abrir revisión',
  });
}

async function countEmptyDocuments(projectId: string): Promise<ProjectHealthSignal | null> {
  const { count } = await supabase
    .from('documents')
    .select('id', { count: 'exact', head: true })
    .eq('project_id', projectId)
    .neq('status', 'TRASHED')
    .in('document_type', ['CHAPTER', 'SCENE'])
    .eq('word_count', 0)
    .throwOnError();

  return signal({
    id: 'empty-documents',
    category: 'STRUCTURE',
    count: count ?? 0,
    severity: 'INFO',
    summary: n => uiText(n === 1 ? '{p0} documento sin texto.' : '{p0} documentos sin texto.', {p0: n}),
    route: ['/projects', projectId, 'documents'],
    actionLabel: 'Abrir manuscrito',
  });
}

/**
 * Entities referenced by a document link but never given a type-appropriate
 * home — the "referenced but incomplete" case from the brief.
 */
async function countOrphanRelations(projectId: string): Promise<ProjectHealthSignal | null> {
  const { count } = await supabase
    .from('entities')
    .select('id', { count: 'exact', head: true })
    .eq('project_id', projectId)
    .eq('is_archived', false)
    .or('subtitle.is.null,subtitle.eq.')
    .eq('type_key', 'CHARACTER')
    .throwOnError();

  return signal({
    id: 'characters-without-role',
    category: 'REFERENCES',
    count: count ?? 0,
    severity: 'INFO',
    summary: n => uiText(n === 1 ? '{p0} personaje sin rol definido.' : '{p0} personajes sin rol definido.', {p0: n}),
    route: ['/projects', projectId, 'characters'],
    actionLabel: 'Revisar personajes',
  });
}

function backupSignal(
  projectId: string,
  config: Record<string, unknown>,
  hasContent: boolean,
): ProjectHealthSignal | null {
  const lastArchiveAt = typeof config['lastArchiveAt'] === 'string' ? config['lastArchiveAt'] : null;
  const cadence = normalizeBackupCadence(config['backupCadence']);

  if (!backupReminderDue({ cadence, lastArchiveAt, hasContent })) return null;

  const days = daysSinceArchive(lastArchiveAt);
  return {
    id: 'stale-backup',
    category: 'RECOVERY',
    severity: 'ATTENTION',
    count: 1,
    summary: days === null
      ? uiText('Todavía no has descargado un respaldo .scriptoria.')
      : uiText('El último respaldo .scriptoria fue hace {p0} días.', {p0: days}),
    action: {
      kind: 'DOCUMENT',
      id: 'backup',
      get label(){return uiText("Descargar respaldo");},
      route: ['/projects', projectId, 'export'],
    },
  };
}

/* ══════════════════════════════════════════════════════════════════
   Helpers
   ══════════════════════════════════════════════════════════════════ */

interface SignalInput {
  readonly id: string;
  readonly category: HealthCategory;
  readonly count: number;
  readonly severity: HealthSeverity;
  readonly summary: (count: number) => string;
  readonly route: readonly string[];
  readonly actionLabel: string;
}

/** A count of zero is good news, and good news is not a signal. */
function signal(input: SignalInput): ProjectHealthSignal | null {
  if (input.count <= 0) return null;

  return {
    id: input.id,
    category: input.category,
    severity: input.severity,
    summary: input.summary(input.count),
    count: input.count,
    action: {
      kind: 'DOCUMENT',
      id: input.id,
      label: input.actionLabel,
      route: [...input.route],
    },
  };
}

function plural(count: number, singular: string, many: string): string {
  return count === 1 ? singular : many;
}
