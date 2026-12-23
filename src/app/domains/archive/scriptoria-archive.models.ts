import {uiText} from '../../shared/i18n/ui-locale';
import type { EditorExperienceKey } from '../writing-engine/editor-experience.models';
import type { WritingProfile } from '../writing-engine/writing-engine.models';
import { FormatKey, ProjectType } from '../../shared/models';
import { WritingLocale } from '../../shared/i18n/scriptoria-i18n.models';
import { ProjectDna } from '../project-context/project-context.models';

/**
 * SCRIPTORIA TEXT ARCHIVE — `.scriptoria`
 *
 * A portable, **exclusively textual** record of a work.
 *
 * Why this is not `ProjectExportBundle`: that bundle is a faithful dump of
 * PostgreSQL rows (snake_case, UUIDs, storage paths, `version: 3`). It is an
 * excellent debugging/restore artefact and it stays. But it is welded to the
 * current schema — the day a column is renamed, every archive ever written
 * becomes harder to read. `.scriptoria` serialises a *canonical* model that
 * describes the work conceptually, so infrastructure can change underneath
 * it without stranding the author's manuscript (§2.3).
 *
 * What it deliberately excludes (§2, §2.1):
 *  - every binary: covers, portraits, audio, PDFs, thumbnails
 *  - every credential and authority claim: tokens, roles, entitlements,
 *    Supporter status, ownership. Import always re-derives ownership from
 *    the authenticated user (§2.4).
 */

export const SCRIPTORIA_ARCHIVE_FORMAT = 'scriptoria' as const;
export const SCRIPTORIA_ARCHIVE_VERSION = 2;
export const MAX_ARCHIVE_DOCUMENT_TEXT_CHARS = 5_000_000;
export const MAX_ARCHIVE_DOCUMENT_JSON_BYTES = 20 * 1024 * 1024;
/**
 * La extensión con la que sale el respaldo: `.scriptoria.json`.
 *
 * Lleva `.json` al final **a propósito**. Un respaldo es texto JSON y nada
 * más, pero Chrome, Edge y Windows deciden si un archivo da miedo mirando su
 * extensión, y una que no han visto nunca —`.scriptoria` a secas— salta como
 * «no se descarga habitualmente, puede ser peligroso». Al escritor que acaba
 * de guardar su novela entera le aparecía una advertencia de virus, y la
 * mitad de la gente cancela ahí.
 *
 * Con `.json` el sistema reconoce un formato de texto conocido y no avisa
 * nada; `.scriptoria` sigue delante para que se sepa de un vistazo qué es y
 * de qué app viene. Los respaldos antiguos se siguen abriendo: la importación
 * mira el contenido, no el nombre.
 */
export const SCRIPTORIA_ARCHIVE_EXTENSION = '.scriptoria.json';
/** Como salían los respaldos antes. Se sigue aceptando al importar. */
export const SCRIPTORIA_ARCHIVE_LEGACY_EXTENSION = '.scriptoria';
export const SCRIPTORIA_ARCHIVE_MIME = 'application/json';
export const TEXT_ARCHIVE_COVERAGE_NOTE = 'Respaldo textual parcial: no incluye binarios R2/audio, historial de revisiones, resultados o decisiones del Compiler ni preferencias de cuenta. Al importar se crean IDs nuevos y se remapean las relaciones compatibles.';
/** Lo que ofrece el diálogo del sistema al buscar un respaldo. */
export const SCRIPTORIA_ARCHIVE_ACCEPT = '.scriptoria,.json,application/json';

/* ══════════════════════════════════════════════════════════════════
   Manifest
   ══════════════════════════════════════════════════════════════════ */

export interface ScriptoriaArchiveManifest {
  readonly format: typeof SCRIPTORIA_ARCHIVE_FORMAT;
  readonly formatVersion: number;
  readonly createdAt: string;
  readonly appVersion: string;
  readonly projectType: ProjectType;
  readonly writingLocale: WritingLocale;
  /** Additive v2 information; old archives remain readable without it. */
  readonly localRecoveryCopies?: number;
}

/* ══════════════════════════════════════════════════════════════════
   Canonical textual model
   ══════════════════════════════════════════════════════════════════ */

/**
 * Archive-local identifier.
 *
 * Never a database UUID. Cross-references inside an archive resolve through
 * these keys, which means a malicious or hand-edited file cannot point at a
 * row in someone else's project — there is nothing in the file that names
 * one.
 */
export type ArchiveKey = string;

export interface CanonicalIdentity {
  readonly title: string;
  readonly tagline: string;
  readonly description: string;
  readonly projectType: ProjectType;
  readonly primaryGenre: string;
  readonly secondaryGenres: readonly string[];
  readonly writingLocale: WritingLocale;
  /** Optional so pre-editor-selection archives remain importable. */
  readonly formatKey?: FormatKey | null;
  readonly editorExperience?: EditorExperienceKey | null;
  readonly writingProfile?: WritingProfile | null;
  /** System module keys selected by the source project, when available. */
  readonly moduleKeys?: readonly string[];
}

export interface CanonicalDocument {
  readonly key: ArchiveKey;
  readonly parentKey: ArchiveKey | null;
  /** CHAPTER, SCENE, ACT, PAGE… kept as a string so new kinds survive. */
  readonly kind: string;
  readonly title: string;
  readonly synopsis: string;
  /** The irreplaceable part: what the author actually wrote. */
  readonly text: string;
  /** Rich editor state, including specialized-editor structures. */
  readonly contentJson: Readonly<Record<string, unknown>>;
  /** Narrative/editor metadata belonging to this document. */
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly status: string;
  readonly writingStatus: string;
  readonly order: number;
  readonly wordCount: number;
  readonly estimatedReadingMinutes: number;
}

export interface CanonicalEntity {
  readonly key: ArchiveKey;
  /** CHARACTER, PLACE, OBJECT, or a project-defined type key. */
  readonly kind: string;
  readonly name: string;
  readonly subtitle: string;
  readonly summary: string;
  /** Flattened label→text field values. Never raw JSONB with binary refs. */
  readonly fields: Readonly<Record<string, string>>;
  readonly isFavorite: boolean;
}

export interface CanonicalRelationship {
  readonly sourceKey: ArchiveKey;
  readonly targetKey: ArchiveKey;
  readonly kind: string;
  readonly sourceLabel: string;
  readonly targetLabel: string;
  readonly description: string;
}

export interface CanonicalTimelineEvent {
  readonly key: ArchiveKey;
  readonly title: string;
  readonly description: string;
  /** In-world date as the author wrote it, not a Gregorian timestamp. */
  readonly displayDate: string;
  readonly importance: string;
  readonly placeKey: ArchiveKey | null;
  readonly participantKeys: readonly ArchiveKey[];
  readonly documentKey: ArchiveKey | null;
  readonly sortValue?: number | null;
  readonly durationValue?: number | null;
  readonly durationUnit?: string;
  readonly metadata?: Readonly<Record<string,unknown>>;
  /** Optional richer v2 links; legacy participantKeys remain readable. */
  readonly participations?: readonly {readonly entityKey:ArchiveKey;readonly role:string;readonly metadata:Readonly<Record<string,unknown>>}[];
}

export interface CanonicalPlotBeat {
  readonly key: ArchiveKey;
  readonly kind: string;
  readonly description: string;
  readonly order: number;
  readonly documentKey: ArchiveKey | null;
  /**
   * The timeline event this beat lands on, when the author linked one.
   *
   * Added after v1 shipped and read defensively: archives written before it
   * existed simply have no value here, which parses as `null`. That is why
   * it did not need a format version bump — absence is a valid state, not a
   * missing required field.
   */
  readonly eventKey: ArchiveKey | null;
}

export interface CanonicalPlotThread {
  readonly key: ArchiveKey;
  readonly title: string;
  readonly kind: string;
  readonly description: string;
  readonly status: string;
  readonly beats: readonly CanonicalPlotBeat[];
}

export interface CanonicalNote {
  readonly key: ArchiveKey;
  readonly title: string;
  readonly text: string;
  readonly kind: string;
}

export interface CanonicalProject {
  readonly identity: CanonicalIdentity;
  readonly dna: ProjectDna | null;
  readonly manuscript: readonly CanonicalDocument[];
  readonly encyclopedia: readonly CanonicalEntity[];
  readonly relationships: readonly CanonicalRelationship[];
  readonly timeline: readonly CanonicalTimelineEvent[];
  readonly plot: readonly CanonicalPlotThread[];
  readonly notes: readonly CanonicalNote[];
}

export interface ScriptoriaArchive {
  readonly manifest: ScriptoriaArchiveManifest;
  readonly project: CanonicalProject;
}

/* ══════════════════════════════════════════════════════════════════
   Sanitization
   ══════════════════════════════════════════════════════════════════ */

/**
 * Keys that must never survive a round trip in either direction.
 *
 * On export they would leak credentials into a file the author may email to
 * themselves. On import they would let a crafted file claim authority it was
 * never granted. Matching is case-insensitive and structural, not by path,
 * because a nested `data` blob can carry anything.
 */
const CREDENTIAL_KEY_PATTERNS: readonly RegExp[] = [
  /^(?:access|refresh|auth|bearer|jwt)_?token$/i,
  /password/i,
  /^(?:api|client|service|service_role|r2)_?secret(?:_?key)?$/i,
  /^secret_?key$/i,
  /^authorization$/i,
  /^apikey$/i,
  /^api_key$/i,
  /storage_?path/i,
  /signed_?url/i,
];

const AUTHORITY_KEY_PATTERNS: readonly RegExp[] = [
  /entitlement/i,
  /subscription/i,
  /supporter/i,
  /^role$/i,
  /^roles$/i,
  /^user_?id$/i,
  /^owner_?id$/i,
];

export function isForbiddenArchiveKey(key: string): boolean {
  return isCredentialArchiveKey(key) || isAuthorityArchiveKey(key);
}

/** Depth cap: a deeply nested archive is a denial-of-service, not a project. */
const MAX_SANITIZE_DEPTH = 64;

/**
 * Recursively strips forbidden keys from arbitrary parsed JSON.
 *
 * Applied to *incoming* archives before validation. Rejecting the whole file
 * because one stray key exists would punish authors for our own past export
 * bugs; stripping is both safer and kinder.
 */
export function sanitizeArchiveValue(value: unknown, depth = 0): unknown {
  if (depth > MAX_SANITIZE_DEPTH) {
    throw new ArchiveIntegrityError('El respaldo excede la profundidad JSON permitida.');
  }
  if (Array.isArray(value)) return value.map(item => sanitizeArchiveValue(item, depth + 1));
  if (!isRecord(value)) return value;

  const output: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    // Credentials and private storage locations are forbidden everywhere.
    // Authority claims only matter in the archive envelope/project identity;
    // a narrative metadata field called `role` must survive the backup.
    if (isCredentialArchiveKey(key) || (depth <= 2 && isAuthorityArchiveKey(key))) continue;
    output[key] = sanitizeArchiveValue(item, depth + 1);
  }
  return output;
}

function isCredentialArchiveKey(key: string): boolean {
  return CREDENTIAL_KEY_PATTERNS.some(pattern => pattern.test(key));
}

function isAuthorityArchiveKey(key: string): boolean {
  return AUTHORITY_KEY_PATTERNS.some(pattern => pattern.test(key));
}

/* ══════════════════════════════════════════════════════════════════
   Migration chain
   ══════════════════════════════════════════════════════════════════ */

export interface ArchiveMigration {
  readonly from: number;
  readonly to: number;
  /** Receives a sanitized, still-untrusted archive body. */
  migrate(archive: Record<string, unknown>): Record<string, unknown>;
}

/** v1 plain-text archives migrate into the richer recovery contract in v2. */
export const ARCHIVE_MIGRATIONS: readonly ArchiveMigration[] = [{
  from: 1,
  to: 2,
  migrate: archive => migrateV1ToV2(archive),
}];

export function migrateArchiveBody(
  body: Record<string, unknown>,
  fromVersion: number,
  migrations: readonly ArchiveMigration[] = ARCHIVE_MIGRATIONS,
): Record<string, unknown> {
  let current = body;
  let version = fromVersion;

  while (version < SCRIPTORIA_ARCHIVE_VERSION) {
    const step = migrations.find(migration => migration.from === version);
    if (!step) {
      throw new Error(`No hay ruta de migración desde la versión ${version}.`);
    }
    current = step.migrate(current);
    version = step.to;
  }

  return current;
}

/* ══════════════════════════════════════════════════════════════════
   Validation
   ══════════════════════════════════════════════════════════════════ */

function migrateV1ToV2(archive: Record<string, unknown>): Record<string, unknown> {
  const project = isRecord(archive['project']) ? archive['project'] : {};
  const manuscript = Array.isArray(project['manuscript']) ? project['manuscript'] : [];
  const manifest = isRecord(archive['manifest']) ? archive['manifest'] : {};

  return {
    ...archive,
    manifest: { ...manifest, formatVersion: 2 },
    project: {
      ...project,
      manuscript: manuscript.map(raw => {
        if (!isRecord(raw)) return raw;
        const text = typeof raw['text'] === 'string' ? raw['text'] : '';
        const words = typeof raw['wordCount'] === 'number' && Number.isFinite(raw['wordCount'])
          ? raw['wordCount']
          : text.trim().split(/\s+/u).filter(Boolean).length;
        return {
          ...raw,
          contentJson: isRecord(raw['contentJson']) ? raw['contentJson'] : legacyDocumentJson(text),
          metadata: isRecord(raw['metadata']) ? raw['metadata'] : {},
          estimatedReadingMinutes: typeof raw['estimatedReadingMinutes'] === 'number'
            && Number.isFinite(raw['estimatedReadingMinutes'])
            ? raw['estimatedReadingMinutes']
            : words === 0 ? 0 : Math.max(1, Math.ceil(words / 225)),
        };
      }),
    },
  };
}

function legacyDocumentJson(text: string): Record<string, unknown> {
  return text
    ? { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] }
    : { type: 'doc', content: [{ type: 'paragraph' }] };
}

export class ArchiveIntegrityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ArchiveIntegrityError';
  }
}

/** Rejects oversized backup data instead of silently slicing it. */
export function assertArchiveIntegrity(value: unknown): void {
  if (!isRecord(value)) return;
  const project = value['project'];
  if (!isRecord(project)) return;

  assertCollectionLimit(project, 'manuscript', 5_000);
  assertCollectionLimit(project, 'encyclopedia', 5_000);
  assertCollectionLimit(project, 'relationships', 20_000);
  assertCollectionLimit(project, 'timeline', 5_000);
  assertCollectionLimit(project, 'plot', 1_000);
  assertCollectionLimit(project, 'notes', 5_000);

  const manuscript = Array.isArray(project['manuscript']) ? project['manuscript'] : [];
  for (const raw of manuscript) {
    if (!isRecord(raw)) continue;
    const text = raw['text'];
    if (typeof text === 'string' && text.length > MAX_ARCHIVE_DOCUMENT_TEXT_CHARS) {
      throw new ArchiveIntegrityError('Un documento excede el límite de texto del respaldo.');
    }
    assertJsonSize(raw['contentJson'], 'contenido enriquecido');
    assertJsonSize(raw['metadata'], 'metadatos');
  }

  const plot = Array.isArray(project['plot']) ? project['plot'] : [];
  for (const raw of plot) {
    if (isRecord(raw)) assertCollectionLimit(raw, 'beats', 200);
  }
}

function assertCollectionLimit(source: Record<string, unknown>, key: string, limit: number): void {
  const value = source[key];
  if (Array.isArray(value) && value.length > limit) {
    throw new ArchiveIntegrityError(`La colección ${key} excede el límite del respaldo.`);
  }
}

function assertJsonSize(value: unknown, label: string): void {
  if (value === undefined) return;
  let serialized: string;
  try {
    serialized = JSON.stringify(value);
  } catch {
    throw new ArchiveIntegrityError(`Los ${label} no son JSON válido.`);
  }
  if (new TextEncoder().encode(serialized).byteLength > MAX_ARCHIVE_DOCUMENT_JSON_BYTES) {
    throw new ArchiveIntegrityError(`Los ${label} exceden el límite del respaldo.`);
  }
}

export type ArchiveRejectionReason =
  | 'NOT_JSON'
  | 'NOT_AN_ARCHIVE'
  | 'UNSUPPORTED_VERSION'
  | 'MISSING_PROJECT'
  | 'NO_MIGRATION_PATH'
  | 'ARCHIVE_LIMIT_EXCEEDED';

export interface ArchiveReadFailure {
  readonly ok: false;
  readonly reason: ArchiveRejectionReason;
  readonly message: string;
}

export interface ArchiveReadSuccess {
  readonly ok: true;
  readonly manifest: ScriptoriaArchiveManifest;
  readonly body: Record<string, unknown>;
  /** True when the file was written by an older version and was migrated. */
  readonly migrated: boolean;
}

export type ArchiveReadResult = ArchiveReadSuccess | ArchiveReadFailure;

export const ARCHIVE_REJECTION_MESSAGES: Readonly<Record<ArchiveRejectionReason, string>> = {
  get NOT_JSON(){return uiText("El archivo no se pudo leer. ¿Seguro que es un .scriptoria?");},
  get NOT_AN_ARCHIVE(){return uiText("Ese archivo no es un respaldo de Scriptoria.");},
  get UNSUPPORTED_VERSION(){return uiText("Ese respaldo se creó con una versión más reciente de Scriptoria.");},
  get MISSING_PROJECT(){return uiText("El respaldo no contiene ningún proyecto que restaurar.");},
  get NO_MIGRATION_PATH(){return uiText("No pudimos actualizar ese respaldo al formato actual.");},
  get ARCHIVE_LIMIT_EXCEEDED(){return uiText("El respaldo excede los límites seguros y no se importó nada.");},
};

/**
 * Reads an untrusted archive: parse → sanitize → identify → migrate.
 *
 * Returns a typed rejection rather than throwing, so the import screen can
 * explain *why* a file was refused. Deliberately stops before building a
 * `CanonicalProject`: the C3 importer owns field-level validation and the
 * preview step, and gets a clean, versioned body to work from.
 */
export function readArchiveEnvelope(raw: unknown): ArchiveReadResult {
  let parsed: unknown = raw;

  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return failure('NOT_JSON');
    }
  }

  let sanitized: unknown;
  try {
    sanitized = sanitizeArchiveValue(parsed);
    assertArchiveIntegrity(sanitized);
  } catch (error) {
    if (error instanceof ArchiveIntegrityError) return failure('ARCHIVE_LIMIT_EXCEEDED');
    return failure('NOT_AN_ARCHIVE');
  }
  if (!isRecord(sanitized)) return failure('NOT_AN_ARCHIVE');

  const manifestValue = sanitized['manifest'];
  if (!isRecord(manifestValue) || manifestValue['format'] !== SCRIPTORIA_ARCHIVE_FORMAT) {
    return failure('NOT_AN_ARCHIVE');
  }

  const formatVersion = Number(manifestValue['formatVersion']);
  if (!Number.isInteger(formatVersion) || formatVersion < 1) return failure('NOT_AN_ARCHIVE');

  // Forward compatibility is not something we can fake: a v2 archive may
  // carry fields this build has no idea how to keep, and silently dropping
  // them would lose the author's work on import.
  if (formatVersion > SCRIPTORIA_ARCHIVE_VERSION) return failure('UNSUPPORTED_VERSION');

  if (!isRecord(sanitized['project'])) return failure('MISSING_PROJECT');

  let body = sanitized;
  const migrated = formatVersion < SCRIPTORIA_ARCHIVE_VERSION;
  if (migrated) {
    try {
      body = migrateArchiveBody(sanitized, formatVersion);
    } catch {
      return failure('NO_MIGRATION_PATH');
    }
  }

  return {
    ok: true,
    migrated,
    body,
    manifest: {
      format: SCRIPTORIA_ARCHIVE_FORMAT,
      formatVersion: SCRIPTORIA_ARCHIVE_VERSION,
      createdAt: readString(manifestValue['createdAt']) || new Date(0).toISOString(),
      appVersion: readString(manifestValue['appVersion']),
      projectType: (readString(manifestValue['projectType']) || 'CUSTOM') as ProjectType,
      writingLocale: readString(manifestValue['writingLocale']) || 'es-CO',
    },
  };
}

export function archiveFileName(title: string): string {
  const base = title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/gu, '')
    .replace(/[^A-Za-z0-9_-]+/gu, '-')
    .replace(/^-+|-+$/gu, '')
    .slice(0, 80);
  return `${base || 'proyecto-scriptoria'}${SCRIPTORIA_ARCHIVE_EXTENSION}`;
}

function failure(reason: ArchiveRejectionReason): ArchiveReadFailure {
  return { ok: false, reason, message: ARCHIVE_REJECTION_MESSAGES[reason] };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function readString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}
