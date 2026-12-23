import {uiText} from '../../shared/i18n/ui-locale';
/**
 * Círculo de lectores beta.
 *
 * The gap between writing and publishing is readers, and today that means
 * PDFs over WhatsApp. A share link turns a chapter into something a friend can
 * read on a phone and react to in place — and gives the writer the one thing
 * nobody hands them: the map of where people stopped reading.
 */

export type BetaReactionKind = 'LOVE' | 'CONFUSED' | 'BORED' | 'MOVED';

export interface BetaReactionOption {
  readonly kind: BetaReactionKind;
  readonly label: string;
  readonly icon: string;
}

/**
 * Four, deliberately. Enough to say something useful, few enough that a reader
 * answers instead of deliberating — and each one is a note the writer can act
 * on, not a score.
 */
export const BETA_REACTIONS: readonly BetaReactionOption[] = [
  { kind: 'LOVE', get label(){return uiText("Me encantó");}, icon: 'heart' },
  { kind: 'MOVED', get label(){return uiText("Me emocionó");}, icon: 'sparkles' },
  { kind: 'CONFUSED', get label(){return uiText("Me perdí");}, icon: 'help-circle' },
  { kind: 'BORED', get label(){return uiText("Se me hizo largo");}, icon: 'clock' },
];

export interface BetaShareLink {
  readonly id: string;
  readonly documentId: string;
  readonly documentTitle: string;
  readonly token: string;
  readonly label: string;
  readonly expiresAt: string;
  readonly revokedAt: string | null;
  readonly createdAt: string;
}

export interface BetaChapter {
  readonly found: boolean;
  readonly projectTitle: string;
  readonly chapterTitle: string;
  readonly label: string;
  readonly paragraphs: readonly string[];
}

export interface BetaReactionTally {
  readonly paragraph: number;
  readonly kind: BetaReactionKind;
  readonly count: number;
}

export interface BetaDropOffPoint {
  readonly paragraph: number;
  readonly readers: number;
}

export interface BetaLinkReport {
  readonly readers: number;
  readonly reactions: readonly BetaReactionTally[];
  readonly dropOff: readonly BetaDropOffPoint[];
}

/** Base64url, 32 characters. Matches the column's own check. */
export function newShareToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/gu, '-').replace(/\//gu, '_').replace(/=+$/u, '');
}

/**
 * A per-browser key so one person cannot count ten times.
 *
 * It identifies nobody: it is random, lives only in the reader's own storage,
 * and never leaves the link it was used on. Losing it costs one duplicate
 * reaction, which is the right trade against asking a beta reader to sign up.
 */
const READER_KEY = 'scriptoria.beta-reader.v1';

export function readerKey(storage: Pick<Storage, 'getItem' | 'setItem'>): string {
  const existing = storage.getItem(READER_KEY);
  if (existing && existing.length >= 8) return existing;
  const fresh = newShareToken();
  storage.setItem(READER_KEY, fresh);
  return fresh;
}

/**
 * Where readers stopped, as a share of those who started.
 *
 * The count for a paragraph is everyone whose furthest point was at or beyond
 * it — a survival curve, not a histogram. A histogram would show a spike at
 * the end and read as "most people finished" even when most did not.
 */
export function retentionCurve(
  dropOff: readonly BetaDropOffPoint[],
  paragraphCount: number,
): { paragraph: number; readers: number; share: number }[] {
  if (paragraphCount <= 0) return [];
  const started = dropOff.reduce((sum, point) => sum + point.readers, 0);
  if (!started) return [];

  const curve: { paragraph: number; readers: number; share: number }[] = [];
  for (let paragraph = 0; paragraph < paragraphCount; paragraph++) {
    const reached = dropOff
      .filter(point => point.paragraph >= paragraph)
      .reduce((sum, point) => sum + point.readers, 0);
    curve.push({ paragraph, readers: reached, share: reached / started });
  }
  return curve;
}

/** The paragraph where the steepest single drop happens, if there is one. */
export function steepestDrop(
  curve: readonly { paragraph: number; share: number }[],
): { paragraph: number; lost: number } | null {
  let worst: { paragraph: number; lost: number } | null = null;
  for (let index = 1; index < curve.length; index++) {
    const lost = curve[index - 1]!.share - curve[index]!.share;
    if (lost > 0 && (!worst || lost > worst.lost)) {
      worst = { paragraph: curve[index]!.paragraph, lost };
    }
  }
  return worst;
}
