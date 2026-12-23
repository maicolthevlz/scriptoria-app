import { Injectable, inject } from '@angular/core';

import { ProjectRepository, SessionService } from '../../core/services';
import { DocumentRepository } from '../../data/repositories/document.repository';
import { EntityRepository } from '../../data/repositories/entity.repository';
import { PlotRepository } from '../../data/repositories/plot.repository';
import { QuickIdeaRepository } from '../../data/repositories/quick-idea.repository';
import { TimelineRepository } from '../../data/repositories/timeline.repository';
import { RelationRepository } from '../../data/repositories/relation.repository';
import { EMPTY_DRAFT, ProjectDraft } from '../../shared/models';
import { MODULE_TEMPLATES } from '../projects/module-template.catalog';
import { resolveEditorExperience } from '../writing-engine/editor-experience.models';
import { DocumentStatus, DocumentType, WritingStatus } from '../documents/document.models';
import { ProjectExportService } from '../export/project-export.service';
import { QuickIdeaType } from '../ideas/quick-idea.models';
import { StoryBeatType, StoryThreadStatus, StoryThreadType } from '../plot/plot.models';
import { TimelineImportance } from '../timeline/timeline.models';
import { normalizeProjectDna } from '../project-context/project-context.models';
import { BackupCadence, normalizeBackupCadence } from '../recovery/recovery.models';
import { ParsedArchive, parseCanonicalProject } from './scriptoria-archive.parser';
import {
  ArchiveReadResult,
  CanonicalProject,
  SCRIPTORIA_ARCHIVE_MIME,
  ScriptoriaArchive,
  archiveFileName,
  readArchiveEnvelope,
} from './scriptoria-archive.models';
import { buildArchive } from './scriptoria-archive.serializer';
import { OfflineStoreService } from '../offline/offline-store.service';
import { withLocalArchiveCopies } from './archive-local-copies';

/** Config keys this service owns inside `projects.config`. */
const LAST_ARCHIVE_KEY = 'lastArchiveAt';
const CADENCE_KEY = 'backupCadence';

const APP_VERSION = '0.1.0';

/** Document kinds the importer is willing to create. */
const IMPORTABLE_DOCUMENT_TYPES = new Set<DocumentType>([
  'SERIES', 'BOOK', 'PART', 'ACT', 'ARC', 'VOLUME',
  'CHAPTER', 'SEQUENCE', 'SCENE', 'PAGE', 'PANEL',
]);

const IMPORTABLE_IDEA_TYPES = new Set<QuickIdeaType>([
  'GENERAL', 'CHARACTER', 'SCENE', 'DIALOGUE', 'PLACE', 'OBJECT',
  'POWER', 'QUESTION', 'PLOT', 'VISUAL', 'REMINDER',
]);

const IMPORTABLE_WRITING_STATUS = new Set<WritingStatus>([
  'NOT_STARTED', 'DRAFT', 'INCOMPLETE', 'NEEDS_WORK', 'IN_REVIEW', 'COMPLETE',
]);

const IMPORTABLE_DOCUMENT_STATUS = new Set<DocumentStatus>([
  'IDEA', 'PLANNED', 'DRAFT', 'REVISION', 'COMPLETE', 'ARCHIVED', 'TRASHED',
]);

export interface ArchivePreview {
  readonly result: ArchiveReadResult;
  readonly parsed: ParsedArchive | null;
}

export type ImportStage =
  | 'project'
  | 'manuscript'
  | 'encyclopedia'
  | 'relationships'
  | 'timeline'
  | 'plot'
  | 'notes'
  | 'done';

export interface ImportProgress {
  readonly stage: ImportStage;
  readonly completed: number;
  readonly total: number;
}

/**
 * What actually made it in.
 *
 * A partial import must never look like a complete one: the caller receives
 * per-section counts and the failures, so the interface can say plainly
 * which parts of a backup did not restore instead of presenting a
 * half-rebuilt project as finished.
 */
export interface ImportFailure {
  readonly stage: ImportStage;
  /** Archive key of the record that failed, for support and debugging. */
  readonly key: string;
  readonly reason: string;
}

export interface ImportSectionCount {
  readonly attempted: number;
  readonly restored: number;
}

export interface ImportReport {
  readonly projectId: string;
  readonly sections: Readonly<Partial<Record<ImportStage, ImportSectionCount>>>;
  readonly failures: readonly ImportFailure[];
  readonly complete: boolean;
}

export interface BackupStatus {
  readonly cadence: BackupCadence;
  readonly lastArchiveAt: string | null;
}

/**
 * Export, inspect and import `.scriptoria` text archives.
 *
 * Import always creates a **new** project owned by the current session
 * (§2.4). Merging into an existing project would require resolving conflicts
 * between two histories, and getting that wrong means overwriting a
 * manuscript — the one failure this format exists to prevent.
 */
@Injectable({ providedIn: 'root' })
export class ScriptoriaArchiveService {
  private readonly projects = inject(ProjectRepository);
  private readonly exporter = inject(ProjectExportService);
  private readonly documents = inject(DocumentRepository);
  private readonly entities = inject(EntityRepository);
  private readonly relations = inject(RelationRepository);
  private readonly ideas = inject(QuickIdeaRepository);
  private readonly timeline = inject(TimelineRepository);
  private readonly plot = inject(PlotRepository);
  private readonly session = inject(SessionService);
  private readonly localDrafts = inject(OfflineStoreService,{optional:true});

  private assertAccount(owner:string|undefined):void{
    if(!owner||this.session.user()?.id!==owner)throw new Error('La cuenta cambió durante el respaldo o la restauración. Se detuvo la operación; conserva el archivo original.');
  }

  /* ── Export ───────────────────────────────────────────────────── */

  async buildFor(projectId: string): Promise<ScriptoriaArchive> {
    const owner=this.session.user()?.id;this.assertAccount(owner);
    const [bundle, config] = await Promise.all([
      this.exporter.loadBundle(projectId),
      this.projects.readConfig(projectId),
    ]);

    this.assertAccount(owner);
    const records=await this.localDrafts?.list(projectId)??[];this.assertAccount(owner);
    const captured=withLocalArchiveCopies(bundle,records,owner!);
    const dna = config['projectDna'] ? normalizeProjectDna(config['projectDna']) : null;
    const archive=buildArchive({ bundle:captured.bundle, dna, appVersion: APP_VERSION });
    return {...archive,manifest:{...archive.manifest,localRecoveryCopies:captured.localCopies}};
  }

  /**
   * Downloads the archive and records the moment.
   *
   * The timestamp is written *after* the download is handed to the browser:
   * claiming a backup that never reached disk is exactly the false safety
   * the Recovery Center is built to avoid.
   */
  async download(projectId: string): Promise<void> {
    const archive = await this.buildFor(projectId);
    const blob = new Blob([JSON.stringify(archive, null, 2)], {
      type: `${SCRIPTORIA_ARCHIVE_MIME};charset=utf-8`,
    });

    downloadBlob(blob, archiveFileName(archive.project.identity.title));
    await this.projects.mergeConfig(projectId, { [LAST_ARCHIVE_KEY]: new Date().toISOString() });
  }

  /* ── Backup bookkeeping ───────────────────────────────────────── */

  async backupStatus(projectId: string): Promise<BackupStatus> {
    const config = await this.projects.readConfig(projectId);
    const last = config[LAST_ARCHIVE_KEY];
    return {
      cadence: normalizeBackupCadence(config[CADENCE_KEY]),
      lastArchiveAt: typeof last === 'string' ? last : null,
    };
  }

  async setCadence(projectId: string, cadence: BackupCadence): Promise<void> {
    await this.projects.mergeConfig(projectId, { [CADENCE_KEY]: cadence });
  }

  /* ── Import ───────────────────────────────────────────────────── */

  /** Reads a file without writing anything, so the UI can preview first. */
  async preview(file: File): Promise<ArchivePreview> {
    const raw = await file.text();
    const result = readArchiveEnvelope(raw);
    return {
      result,
      parsed: result.ok ? parseCanonicalProject(result.body) : null,
    };
  }

  /**
   * Creates a project from a canonical archive.
   *
   * Not a transaction: Supabase gives us no cross-table rollback from the
   * client, so the project is created first and content is added in
   * dependency order. A partial import leaves a real, openable project the
   * author can inspect — strictly better than a silent rollback that
   * discards a recovered manuscript.
   */
  async import(
    canonical: CanonicalProject,
    onProgress?: (progress: ImportProgress) => void,
  ): Promise<ImportReport> {
    const userId = this.session.user()?.id;
    if (!userId) throw new Error('Inicia sesión para importar un respaldo.');

    const report = (progress:ImportProgress)=>{this.assertAccount(userId);onProgress?.(progress);};
    const tracker = new ImportTracker();
    report({ stage: 'project', completed: 0, total: 1 });

    const projectId = await this.projects.create(userId, draftFor(canonical));
    this.assertAccount(userId);
    tracker.section('project', 1, 1);

    // Dependency order is load-bearing: timeline events reference a place
    // entity and a document, and plot beats reference both a document and an
    // event. Running these out of order does not fail loudly — it silently
    // drops every cross-reference — so the sequence is fixed here.
    const documentIds = await this.importManuscript(projectId, canonical, report, tracker);
    const entityIds = await this.importEncyclopedia(projectId, canonical, report, tracker);
    await this.importRelationships(projectId, canonical, entityIds, report, tracker);
    const eventIds = await this.importTimeline(
      projectId, canonical, entityIds, documentIds, report, tracker,
    );
    await this.importPlot(projectId, canonical, documentIds, eventIds, report, tracker);
    await this.importNotes(projectId, canonical, report, tracker);

    if (canonical.dna) {
      await this.projects.mergeConfig(projectId, { projectDna: canonical.dna });
    }

    report({ stage: 'done', completed: 1, total: 1 });
    return tracker.build(projectId);
  }

  /**
   * Timeline events, their participants and their document link.
   *
   * Every reference resolves through the maps built moments earlier, so a
   * link that survived export survives import. A key the archive does not
   * contain resolves to null — it can never resolve to another project's
   * row, because the archive carries no database ids at all.
   */
  private async importTimeline(
    projectId: string,
    canonical: CanonicalProject,
    entityIds: ReadonlyMap<string, string>,
    documentIds: ReadonlyMap<string, string>,
    report: (progress: ImportProgress) => void,
    tracker: ImportTracker,
  ): Promise<Map<string, string>> {
    const created = new Map<string, string>();
    const total = canonical.timeline.length;

    if (!total) {
      tracker.section('timeline', 0, 0);
      return created;
    }

    for (const [index, event] of canonical.timeline.entries()) {
      try {
        const record = await this.timeline.createEvent(projectId, {
          title: event.title,
          description: event.description,
          displayDate: event.displayDate,
          // The serializer already emitted events in the author's order, so
          // the index preserves that sequence without trusting a stored value.
          sortValue: Object.prototype.hasOwnProperty.call(event,'sortValue')?event.sortValue??null:index,
          durationValue: event.durationValue??null,
          durationUnit: event.durationUnit??'',
          metadata: event.metadata?{...event.metadata}:undefined,
          importance: importableImportance(event.importance),
          locationEntityId: event.placeKey ? entityIds.get(event.placeKey) ?? null : null,
        });

        created.set(event.key, record.id);

        const links=event.participations??event.participantKeys.map(entityKey=>({entityKey,role:'PRESENT',metadata:{}}));
        for (const link of links) {
          const participantKey=link.entityKey;
          const entityId = entityIds.get(participantKey);
          if (!entityId) continue;
          try {
            await this.timeline.addParticipation(projectId, record.id, entityId, link.role,{...link.metadata});
          } catch (error) {
            tracker.fail('timeline', `${event.key}:${participantKey}`, error);
          }
        }

        // `createEvent` has no documentId parameter, so the link is applied
        // as an update rather than quietly dropped.
        const documentId = event.documentKey ? documentIds.get(event.documentKey) ?? null : null;
        if (documentId) {
          try {
            await this.timeline.updateEvent(projectId, record.id, { documentId });
          } catch (error) {
            tracker.fail('timeline', `${event.key}:document`, error);
          }
        }
      } catch (error) {
        tracker.fail('timeline', event.key, error);
      }

      report({ stage: 'timeline', completed: index + 1, total });
    }

    tracker.section('timeline', total, created.size);
    return created;
  }

  /**
   * Plot threads and their beats.
   *
   * Threads come first because every beat belongs to one. Status is applied
   * through `update` because `create` does not accept it — importing a
   * resolved thread as active would misrepresent the state of the work.
   */
  private async importPlot(
    projectId: string,
    canonical: CanonicalProject,
    documentIds: ReadonlyMap<string, string>,
    eventIds: ReadonlyMap<string, string>,
    report: (progress: ImportProgress) => void,
    tracker: ImportTracker,
  ): Promise<void> {
    const total = canonical.plot.length;

    if (!total) {
      tracker.section('plot', 0, 0);
      return;
    }

    let restored = 0;

    for (const [index, thread] of canonical.plot.entries()) {
      try {
        const record = await this.plot.create(
          projectId,
          thread.title,
          importableThreadType(thread.kind),
          thread.description,
        );

        const status = importableThreadStatus(thread.status);
        if (status !== 'ACTIVE') {
          try {
            await this.plot.update(projectId, record.id, { status });
          } catch (error) {
            tracker.fail('plot', `${thread.key}:status`, error);
          }
        }

        for (const beat of thread.beats) {
          try {
            await this.plot.createBeat(
              projectId,
              record.id,
              importableBeatType(beat.kind),
              beat.description,
              beat.documentKey ? documentIds.get(beat.documentKey) ?? null : null,
              beat.eventKey ? eventIds.get(beat.eventKey) ?? null : null,
              null,
            );
          } catch (error) {
            tracker.fail('plot', `${thread.key}:${beat.key}`, error);
          }
        }

        restored += 1;
      } catch (error) {
        tracker.fail('plot', thread.key, error);
      }

      report({ stage: 'plot', completed: index + 1, total });
    }

    tracker.section('plot', total, restored);
  }

  private async importManuscript(
    projectId: string,
    canonical: CanonicalProject,
    report: (progress: ImportProgress) => void,
    tracker: ImportTracker,
  ): Promise<Map<string, string>> {
    const created = new Map<string, string>();
    // Parents before children: a document's parent must already exist, and
    // the serializer emits the manuscript in reading order, which guarantees
    // it for any tree that came out of Scriptoria.
    const ordered = orderByDependency(canonical.manuscript);
    const total = ordered.length;

    for (const [index, document] of ordered.entries()) {
      const parentId = document.parentKey ? created.get(document.parentKey) ?? null : null;

      try {
        const record = await this.documents.create({
          projectId,
          parentId,
          documentType: importableType(document.kind),
          title: document.title,
          summary: document.synopsis,
          metadata: { ...document.metadata },
        });
        report({stage:'manuscript',completed:index,total});
        await this.documents.save({
          projectId,
          documentId: record.id,
          expectedVersion: record.version,
          title: document.title,
          summary: document.synopsis,
          contentJson: { ...document.contentJson },
          plainText: document.text,
          status: importableDocumentStatus(document.status),
          writingStatus: importableWritingStatus(document.writingStatus),
          metadata: { ...document.metadata },
        });

        created.set(document.key, record.id);
      } catch (error) {
        // One unimportable chapter must not abort the rest of the novel —
        // but it must be reported, not swallowed.
        tracker.fail('manuscript', document.key, error);
      }

      report({ stage: 'manuscript', completed: index + 1, total });
    }

    tracker.section('manuscript', total, created.size);
    return created;
  }

  private async importEncyclopedia(
    projectId: string,
    canonical: CanonicalProject,
    report: (progress: ImportProgress) => void,
    tracker: ImportTracker,
  ): Promise<Map<string, string>> {
    const created = new Map<string, string>();
    const types = new Map<string, string>();
    const total = canonical.encyclopedia.length;

    for (const [index, entity] of canonical.encyclopedia.entries()) {
      try {
        const typeKey = entity.kind.toUpperCase() || 'CHARACTER';
        let entityTypeId = types.get(typeKey);
        if (!entityTypeId) {
          entityTypeId = (await this.entities.ensureSystemType(projectId, typeKey)).id;
          types.set(typeKey, entityTypeId);
        }

        const record = await this.entities.create({
          projectId,
          entityTypeId,
          typeKey,
          name: entity.name,
          subtitle: entity.subtitle,
          summary: entity.summary,
          // Field labels are kept as-is: the archive deliberately stores the
          // human label, and re-deriving slugs would guess at a schema the
          // new project may not have.
          data: { ...entity.fields, importedFromArchive: true },
        });

        created.set(entity.key, record.id);
      } catch (error) {
        tracker.fail('encyclopedia', entity.key, error);
      }

      report({ stage: 'encyclopedia', completed: index + 1, total });
    }

    tracker.section('encyclopedia', total, created.size);
    return created;
  }

  private async importRelationships(
    projectId: string,
    canonical: CanonicalProject,
    entityIds: ReadonlyMap<string, string>,
    report: (progress: ImportProgress) => void,
    tracker: ImportTracker,
  ): Promise<void> {
    const total = canonical.relationships.length;
    let restored = 0;

    for (const [index, relation] of canonical.relationships.entries()) {
      const sourceEntityId = entityIds.get(relation.sourceKey);
      const targetEntityId = entityIds.get(relation.targetKey);

      if (sourceEntityId && targetEntityId) {
        try {
          await this.relations.create({
            projectId,
            sourceEntityId,
            targetEntityId,
            relationType: relation.kind,
            sourceLabel: relation.sourceLabel || relation.kind,
            targetLabel: relation.targetLabel || undefined,
            description: relation.description || undefined,
          });
          restored += 1;
        } catch (error) {
          tracker.fail('relationships', `${relation.sourceKey}->${relation.targetKey}`, error);
        }
      } else {
        // Both endpoints must exist; the parser already dropped relations
        // pointing outside the file, so this is an endpoint that failed to
        // import rather than a malformed record.
        tracker.fail(
          'relationships',
          `${relation.sourceKey}->${relation.targetKey}`,
          new Error('Una de las fichas enlazadas no se pudo restaurar.'),
        );
      }

      report({ stage: 'relationships', completed: index + 1, total });
    }

    tracker.section('relationships', total, restored);
  }

  private async importNotes(
    projectId: string,
    canonical: CanonicalProject,
    report: (progress: ImportProgress) => void,
    tracker: ImportTracker,
  ): Promise<void> {
    const total = canonical.notes.length;
    let restored = 0;

    for (const [index, note] of canonical.notes.entries()) {
      try {
        await this.ideas.create({
          projectId,
          title: note.title,
          content: note.text,
          ideaType: importableIdeaType(note.kind),
        });
        restored += 1;
      } catch (error) {
        tracker.fail('notes', note.key, error);
      }

      report({ stage: 'notes', completed: index + 1, total });
    }

    tracker.section('notes', total, restored);
  }
}

/* ══════════════════════════════════════════════════════════════════
   Helpers
   ══════════════════════════════════════════════════════════════════ */

function draftFor(canonical: CanonicalProject): ProjectDraft {
  const identity = canonical.identity;
  const editor = resolveEditorExperience({
    formatKey: identity.formatKey,
    projectType: identity.projectType,
    writingProfile: identity.writingProfile,
    editorExperience: identity.editorExperience,
  });
  const knownModuleKeys = (identity.moduleKeys ?? [])
    .filter(key => MODULE_TEMPLATES.some(module => module.key === key));
  return {
    ...EMPTY_DRAFT,
    creationKey: crypto.randomUUID(),
    projectType: identity.projectType,
    writingLocale: identity.writingLocale,
    formatKey: identity.formatKey ?? null,
    writingProfile: editor.writingProfile,
    editorExperience: editor.key,
    primaryGenre: identity.primaryGenre || null,
    secondaryGenres: [...identity.secondaryGenres],
    // Modules are restored from the archive when they are known system modules.
    // Manuscript folders are imported separately below, so no document content
    // is manufactured by selecting the project template here.
    templateMode: knownModuleKeys.length && identity.formatKey
      ? 'RECOMMENDED_TEMPLATE'
      : 'EMPTY_PROJECT',
    selectedOptionalModules: knownModuleKeys,
    title: identity.title,
    description: identity.description,
    tagline: identity.tagline,
  };
}

/** Roots first, then children, so every parent exists before it is referenced. */
export function orderByDependency<T extends { key: string; parentKey: string | null }>(
  documents: readonly T[],
): T[] {
  const byParent = new Map<string | null, T[]>();
  for (const document of documents) {
    const siblings = byParent.get(document.parentKey) ?? [];
    siblings.push(document);
    byParent.set(document.parentKey, siblings);
  }

  const ordered: T[] = [];
  const visited = new Set<string>();

  const visit = (parentKey: string | null): void => {
    for (const document of byParent.get(parentKey) ?? []) {
      if (visited.has(document.key)) continue;
      visited.add(document.key);
      ordered.push(document);
      visit(document.key);
    }
  };

  visit(null);

  // Anything still unvisited descends from a parent that is not in the file
  // (a cycle, or a truncated archive). Import it flat rather than lose it.
  for (const document of documents) {
    if (!visited.has(document.key)) {
      visited.add(document.key);
      ordered.push({ ...document, parentKey: null });
    }
  }

  return ordered;
}

/**
 * Archives carry the kind the source project used, which may be a taxonomy
 * this build does not know. Unrecognised kinds land as GENERAL rather than
 * failing the note — the text is what matters, the label is not.
 */
function importableIdeaType(kind: string): QuickIdeaType {
  const candidate = kind.toUpperCase() as QuickIdeaType;
  return IMPORTABLE_IDEA_TYPES.has(candidate) ? candidate : 'GENERAL';
}

/**
 * Accumulates what restored and what did not.
 *
 * Kept as a plain class rather than signals because import runs to
 * completion and reports once; a partially-observable stream would invite
 * the UI to render a half-finished import as a finished one.
 */
class ImportTracker {
  private readonly sections: Partial<Record<ImportStage, ImportSectionCount>> = {};
  private readonly failures: ImportFailure[] = [];

  section(stage: ImportStage, attempted: number, restored: number): void {
    this.sections[stage] = { attempted, restored };
  }

  fail(stage: ImportStage, key: string, error: unknown): void {
    // Capped: a systematically failing import should not build a
    // million-entry array on its way to reporting the same problem.
    if (this.failures.length >= 200) return;
    this.failures.push({
      stage,
      key,
      reason: error instanceof Error ? error.message
        : typeof error==='object'&&error!==null&&'message' in error&&typeof error.message==='string'
          ? error.message : String(error),
    });
  }

  build(projectId: string): ImportReport {
    const shortfall = Object.values(this.sections)
      .some(count => count.restored < count.attempted);

    return {
      projectId,
      sections: this.sections,
      failures: this.failures,
      // "Complete" means every attempted record landed *and* nothing failed
      // along the way — including the sub-records (participants, statuses)
      // that do not move a section's own count.
      complete: !shortfall && this.failures.length === 0,
    };
  }
}

const THREAD_TYPES = new Set<StoryThreadType>([
  'MAIN_PLOT', 'SUBPLOT', 'CHARACTER_ARC', 'MYSTERY', 'ROMANCE', 'CONFLICT', 'QUESTION',
]);

const THREAD_STATUSES = new Set<StoryThreadStatus>([
  'PLANNED', 'ACTIVE', 'RESOLVED', 'DROPPED', 'ARCHIVED',
]);

const BEAT_TYPES = new Set<StoryBeatType>([
  'SETUP', 'SEED', 'QUESTION', 'CLUE', 'CAUSE', 'TURN',
  'REVELATION', 'EFFECT', 'CONSEQUENCE', 'RESOLUTION',
]);

const IMPORTANCES = new Set<TimelineImportance>(['LOW', 'NORMAL', 'HIGH', 'CRITICAL']);

/*
 * The archive stores whatever kind the source project used, which may be a
 * vocabulary this build does not know. Unrecognised values fall back to a
 * safe default instead of failing the record: losing a beat's label is
 * recoverable, losing the beat is not.
 */
function importableThreadType(kind: string): StoryThreadType {
  const candidate = kind.toUpperCase() as StoryThreadType;
  return THREAD_TYPES.has(candidate) ? candidate : 'SUBPLOT';
}

function importableThreadStatus(status: string): StoryThreadStatus {
  const candidate = status.toUpperCase() as StoryThreadStatus;
  return THREAD_STATUSES.has(candidate) ? candidate : 'ACTIVE';
}

function importableBeatType(kind: string): StoryBeatType {
  const candidate = kind.toUpperCase() as StoryBeatType;
  return BEAT_TYPES.has(candidate) ? candidate : 'SETUP';
}

function importableImportance(value: string): TimelineImportance {
  const candidate = value.toUpperCase() as TimelineImportance;
  return IMPORTANCES.has(candidate) ? candidate : 'NORMAL';
}

function importableType(kind: string): DocumentType {
  const candidate = kind.toUpperCase() as DocumentType;
  return IMPORTABLE_DOCUMENT_TYPES.has(candidate) ? candidate : 'CHAPTER';
}

function importableWritingStatus(status: string): WritingStatus {
  const candidate = status.toUpperCase() as WritingStatus;
  return IMPORTABLE_WRITING_STATUS.has(candidate) ? candidate : 'DRAFT';
}

function importableDocumentStatus(status: string): DocumentStatus {
  const candidate = status.toUpperCase() as DocumentStatus;
  return IMPORTABLE_DOCUMENT_STATUS.has(candidate) ? candidate : 'DRAFT';
}

function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
