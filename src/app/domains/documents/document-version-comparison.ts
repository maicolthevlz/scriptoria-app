import {uiText} from '../../shared/i18n/ui-locale';
import { DocumentVersion, NarrativeDocument, SaveDocumentInput } from './document.models';
import { WritingLocale } from '../../shared/i18n/scriptoria-i18n.models';
import { DiffPart, MAX_DIFF_PARAGRAPHS, diffParagraphs, paragraphs } from '../offline/conflict-diff';

export type VersionTextComparisonState = 'READY' | 'TOO_LARGE';
export type RichContentComparisonState = 'MATCH' | 'DIFFERENT' | 'UNAVAILABLE';

export interface VersionFieldChange {
  readonly path: string;
  readonly before: string;
  readonly after: string;
}

interface PathChanges {
  readonly paths: string[];
  readonly changes: VersionFieldChange[];
  readonly limited: boolean;
}

export interface DocumentVersionComparison {
  readonly left: DocumentVersion;
  readonly right: DocumentVersion;
  readonly textState: VersionTextComparisonState;
  readonly textParts: readonly DiffPart[];
  readonly leftParagraphs: number;
  readonly rightParagraphs: number;
  readonly addedParagraphs: number;
  readonly removedParagraphs: number;
  readonly replacedParagraphPairs: number;
  readonly titleChanged: boolean;
  readonly summaryChanged: boolean;
  readonly statusChanged: boolean;
  readonly metadataChanges: readonly VersionFieldChange[];
  readonly metadataChangesLimited: boolean;
  readonly richContentState: RichContentComparisonState;
  readonly richContentChanges: readonly VersionFieldChange[];
  readonly richContentChangesLimited: boolean;
}

export const MAX_REPORTED_PATHS = 40;
const MAX_JSON_DEPTH = 32;

/** Compare complete stored snapshots, not draft branches or recovery exports. */
export function compareDocumentVersions(
  left: DocumentVersion,
  right: DocumentVersion,
): DocumentVersionComparison {
  const leftParagraphs = paragraphs(left.plainText);
  const rightParagraphs = paragraphs(right.plainText);
  const overLimit = leftParagraphs.length > MAX_DIFF_PARAGRAPHS
    || rightParagraphs.length > MAX_DIFF_PARAGRAPHS;
  const textParts = overLimit ? [] : diffParagraphs(left.plainText, right.plainText);
  const metadata = changedPaths(left.metadata, right.metadata, '', false);
  const rich = left.contentJson && right.contentJson
    ? changedPaths(left.contentJson, right.contentJson, '', true)
    : null;

  return {
    left,
    right,
    textState: overLimit ? 'TOO_LARGE' : 'READY',
    textParts,
    leftParagraphs: leftParagraphs.length,
    rightParagraphs: rightParagraphs.length,
    addedParagraphs: textParts.filter(part => part.kind === 'REMOTE').length,
    removedParagraphs: textParts.filter(part => part.kind === 'LOCAL').length,
    replacedParagraphPairs: countReplacementPairs(textParts),
    titleChanged: left.title !== right.title,
    summaryChanged: left.summary !== right.summary,
    statusChanged: left.status !== right.status || left.writingStatus !== right.writingStatus,
    metadataChanges: metadata.changes,
    metadataChangesLimited: metadata.limited,
    richContentState: rich === null ? 'UNAVAILABLE' : rich.paths.length ? 'DIFFERENT' : 'MATCH',
    richContentChanges: rich?.changes ?? [],
    richContentChangesLimited: rich?.limited ?? false,
  };
}

/**
 * The paragraph diff is safe for up to 600 paragraphs. Above that threshold
 * the UI must say it did not compare; the original snapshots remain untouched.
 */
export function canCompareParagraphs(left: string, right: string): boolean {
  return paragraphs(left).length <= MAX_DIFF_PARAGRAPHS
    && paragraphs(right).length <= MAX_DIFF_PARAGRAPHS;
}

/** Restoration is a mutation and must never consume an unsynchronized draft. */
export function canRestoreDocumentVersion(input: {
  readonly online: boolean;
  readonly editorSaved: boolean;
  readonly saving: boolean;
  readonly sameDocument: boolean;
  readonly historicalVersion: boolean;
}): boolean {
  return input.online && input.editorSaved && !input.saving
    && input.sameDocument && input.historicalVersion;
}

/** Build a normal save payload from a historical snapshot; the repository's
 * existing optimistic-save transaction stores the displaced current revision. */
export function versionRestoreInput(
  version: DocumentVersion,
  current: NarrativeDocument,
  writingLocale?: WritingLocale,
): SaveDocumentInput {
  return {
    projectId: current.projectId,
    documentId: current.id,
    expectedVersion: current.version,
    title: version.title,
    summary: version.summary ?? '',
    contentJson: version.contentJson,
    plainText: version.plainText,
    ...(writingLocale ? { writingLocale } : {}),
    status: version.status,
    writingStatus: version.writingStatus,
    metadata: version.metadata,
  };
}

export function persistedDocumentSnapshot(document: NarrativeDocument): DocumentVersion {
  return {
    id: `persisted:${document.id}:${document.version}`,
    projectId: document.projectId,
    documentId: document.id,
    version: document.version,
    title: document.title,
    summary: document.summary,
    contentJson: document.contentJson,
    plainText: document.plainText,
    status: document.status,
    writingStatus: document.writingStatus,
    metadata: document.metadata,
    wordCount: document.wordCount,
    createdAt: document.updatedAt,
  };
}

/** A DraftBranch contains only text; it is not a complete document snapshot. */
export function historyKindLabel(kind: 'VERSION' | 'BRANCH' | 'RECOVERY'): string {
  switch (kind) {
    case 'VERSION': return uiText("Versión persistida · snapshot del documento");
    case 'BRANCH': return uiText("Alternativa de texto · no incluye metadata ni estructura");
    case 'RECOVERY': return uiText("Copia de recuperación · fuente y cobertura propias");
  }
}

function countReplacementPairs(parts: readonly DiffPart[]): number {
  let localInHunk = 0;
  let remoteInHunk = 0;
  let replacements = 0;
  const finish = () => {
    replacements += Math.min(localInHunk, remoteInHunk);
    localInHunk = 0;
    remoteInHunk = 0;
  };

  for (const part of parts) {
    if (part.kind === 'SAME') {
      finish();
    } else if (part.kind === 'LOCAL') {
      localInHunk += 1;
    } else {
      remoteInHunk += 1;
    }
  }
  finish();
  return replacements;
}

function changedPaths(
  before: unknown,
  after: unknown,
  path: string,
  ignoreText: boolean,
): PathChanges {
  const paths: string[] = [];
  const changes: VersionFieldChange[] = [];
  let limited = false;
  const recordChange = (at: string, left: unknown, right: unknown): void => {
    const displayPath = at || '/';
    paths.push(displayPath);
    changes.push({ path: displayPath, before: displayValue(left), after: displayValue(right) });
  };
  const visit = (left: unknown, right: unknown, at: string, depth: number): void => {
    if (deepEqual(left, right)) return;
    if (paths.length >= MAX_REPORTED_PATHS) {
      limited = true;
      return;
    }
    if (depth >= MAX_JSON_DEPTH) {
      recordChange(at, left, right);
      return;
    }
    if (Array.isArray(left) && Array.isArray(right)) {
      if (left.length !== right.length) recordChange(`${at || '/'} (longitud)`, left.length, right.length);
      const length = Math.min(left.length, right.length);
      for (let index = 0; index < length; index += 1) {
        visit(left[index], right[index], `${at}/${index}`, depth + 1);
        if (limited) return;
      }
      return;
    }
    if (isRecord(left) && isRecord(right)) {
      const keys = [...new Set([...Object.keys(left), ...Object.keys(right)])].sort();
      let visited = false;
      for (const key of keys) {
        if (ignoreText && key === 'text') continue;
        visited = true;
        if (!(key in left) || !(key in right)) {
          const addedOrRemoved = key in left ? 'eliminado' : 'añadido';
          recordChange(`${at}/${escapePath(key)} (${addedOrRemoved})`, left[key], right[key]);
        } else {
          visit(left[key], right[key], `${at}/${escapePath(key)}`, depth + 1);
        }
        if (paths.length >= MAX_REPORTED_PATHS) {
          limited = keys.indexOf(key) < keys.length - 1;
          return;
        }
      }
      if (!visited && !deepEqual(left, right)) recordChange(at, left, right);
      return;
    }
    // The prose itself is shown by the paragraph diff. Rich-content paths only
    // report node shape, marks, attributes, media and other non-text structure.
    recordChange(at, left, right);
  };

  visit(before, after, path, 0);
  return { paths, changes, limited };
}

function displayValue(value: unknown): string {
  if (value === undefined) return '—';
  if (value === null) return 'null';
  if (typeof value === 'string') {
    const serialized = JSON.stringify(value);
    return serialized.length > 120 ? `${serialized.slice(0, 117)}…` : serialized;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return `[${value.length} elementos]`;
  if (isRecord(value)) return `{${Object.keys(value).length} campos}`;
  return typeof value;
}

function deepEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((value, index) => deepEqual(value, right[index]));
  }
  if (!isRecord(left) || !isRecord(right)) return false;
  const leftKeys = Object.keys(left).sort();
  const rightKeys = Object.keys(right).sort();
  return leftKeys.length === rightKeys.length
    && leftKeys.every((key, index) => key === rightKeys[index] && deepEqual(left[key], right[key]));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function escapePath(value: string): string {
  return value.replaceAll('~', '~0').replaceAll('/', '~1');
}
