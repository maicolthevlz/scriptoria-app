/**
 * DRAFT BRANCHES — narrative variants of one chapter or scene.
 *
 * Not Git for writers (§3.1). One document has one live text plus a set of
 * named snapshots; promoting a variant swaps which text is live. That is the
 * whole model, and it is deliberately small enough to explain in a sentence.
 *
 * Storage lives in `documents.metadata.branches`, so no migration is needed.
 * The live text stays in the document's own columns — a branch never holds
 * the current draft hostage inside a JSON blob.
 */

export interface DraftBranch {
  readonly id: string;
  readonly name: string;
  /** Full plain text of this variant at the moment it was captured. */
  readonly text: string;
  readonly wordCount: number;
  readonly createdAt: string;
  /** Set when this branch is a snapshot of a previously-live MAIN. */
  readonly wasMain?: boolean;
}

export interface BranchState {
  /** Name shown for the live text. */
  readonly mainName: string;
  readonly branches: readonly DraftBranch[];
}

export const MAX_BRANCHES = 6;
export const DEFAULT_MAIN_NAME = 'Principal';

const MAX_NAME_LENGTH = 60;

export function emptyBranchState(): BranchState {
  return { mainName: DEFAULT_MAIN_NAME, branches: [] };
}

export function readBranchState(metadata: Record<string, unknown> | null | undefined): BranchState {
  const source = metadata?.['branches'];
  if (!source || typeof source !== 'object' || Array.isArray(source)) return emptyBranchState();

  const record = source as Record<string, unknown>;
  const list = Array.isArray(record['list']) ? record['list'] : [];

  return {
    mainName: readName(record['mainName']) || DEFAULT_MAIN_NAME,
    branches: list.flatMap(item => {
      const branch = readBranch(item);
      return branch ? [branch] : [];
    }).slice(0, MAX_BRANCHES),
  };
}

export function writeBranchState(
  metadata: Record<string, unknown> | null | undefined,
  state: BranchState,
): Record<string, unknown> {
  return {
    ...(metadata ?? {}),
    branches: { mainName: state.mainName, list: state.branches },
  };
}

export function canCreateBranch(state: BranchState): boolean {
  return state.branches.length < MAX_BRANCHES;
}

/** Captures the current live text as a new named variant. */
export function createBranch(
  state: BranchState,
  input: { name: string; text: string; wordCount: number; wasMain?: boolean },
  now: Date = new Date(),
): BranchState {
  const branch: DraftBranch = {
    id: crypto.randomUUID(),
    name: readName(input.name) || `Variante ${state.branches.length + 1}`,
    text: input.text,
    wordCount: Math.max(0, input.wordCount),
    createdAt: now.toISOString(),
    ...(input.wasMain ? { wasMain: true } : {}),
  };

  return { ...state, branches: [...state.branches, branch].slice(-MAX_BRANCHES) };
}

export interface PromotionResult {
  readonly state: BranchState;
  /** The text that must become the document's live content. */
  readonly nextMainText: string;
  readonly nextMainName: string;
}

/**
 * Promotes a variant to be the live text.
 *
 * **The previous MAIN is always kept** (§3.2). Promotion is a swap, never a
 * replacement: an author trying an alternate ending must be able to change
 * their mind, and a product that quietly discarded the original would be
 * unusable for exactly the experiment it is meant to enable.
 */
export function promoteBranch(
  state: BranchState,
  branchId: string,
  currentMain: { text: string; wordCount: number },
  now: Date = new Date(),
): PromotionResult | null {
  const target = state.branches.find(branch => branch.id === branchId);
  if (!target) return null;

  const preserved: DraftBranch = {
    id: crypto.randomUUID(),
    name: state.mainName,
    text: currentMain.text,
    wordCount: Math.max(0, currentMain.wordCount),
    createdAt: now.toISOString(),
    wasMain: true,
  };

  return {
    state: {
      mainName: target.name,
      // The promoted branch leaves the list (it is now the live text) and the
      // old main takes its place, so the count never grows on promotion.
      branches: [...state.branches.filter(branch => branch.id !== branchId), preserved]
        .slice(-MAX_BRANCHES),
    },
    nextMainText: target.text,
    nextMainName: target.name,
  };
}

/** Explicit deletion only — nothing here removes a variant on the author's behalf. */
export function deleteBranch(state: BranchState, branchId: string): BranchState {
  return { ...state, branches: state.branches.filter(branch => branch.id !== branchId) };
}

export function renameBranch(state: BranchState, branchId: string, name: string): BranchState {
  const clean = readName(name);
  if (!clean) return state;

  return {
    ...state,
    branches: state.branches.map(branch =>
      branch.id === branchId ? { ...branch, name: clean } : branch,
    ),
  };
}

/* ══════════════════════════════════════════════════════════════════
   Comparison
   ══════════════════════════════════════════════════════════════════ */

export interface BranchComparison {
  readonly leftName: string;
  readonly rightName: string;
  readonly leftWords: number;
  readonly rightWords: number;
  readonly wordDelta: number;
  /** Paragraph-level alignment, enough to see where the versions diverge. */
  readonly rows: readonly ComparisonRow[];
}

export interface ComparisonRow {
  readonly left: string;
  readonly right: string;
  readonly status: 'SAME' | 'CHANGED' | 'ONLY_LEFT' | 'ONLY_RIGHT';
}

/**
 * Compares two variants paragraph by paragraph.
 *
 * Deliberately not a word-level diff: an author comparing two endings wants
 * to see which paragraphs differ, not a cloud of red and green fragments.
 */
export function compareBranches(
  left: { name: string; text: string },
  right: { name: string; text: string },
): BranchComparison {
  const leftParagraphs = paragraphs(left.text);
  const rightParagraphs = paragraphs(right.text);
  const rows: ComparisonRow[] = [];

  const length = Math.max(leftParagraphs.length, rightParagraphs.length);
  for (let index = 0; index < length; index += 1) {
    const leftText = leftParagraphs[index] ?? '';
    const rightText = rightParagraphs[index] ?? '';

    let status: ComparisonRow['status'];
    if (leftText && !rightText) status = 'ONLY_LEFT';
    else if (!leftText && rightText) status = 'ONLY_RIGHT';
    else status = leftText === rightText ? 'SAME' : 'CHANGED';

    rows.push({ left: leftText, right: rightText, status });
  }

  const leftWords = countWords(left.text);
  const rightWords = countWords(right.text);

  return {
    leftName: left.name,
    rightName: right.name,
    leftWords,
    rightWords,
    wordDelta: rightWords - leftWords,
    rows,
  };
}

function paragraphs(text: string): string[] {
  return text.split(/\n{2,}|\n/u).map(block => block.trim()).filter(Boolean);
}

function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/u).length : 0;
}

function readName(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, MAX_NAME_LENGTH) : '';
}

function readBranch(value: unknown): DraftBranch | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;

  const id = typeof record['id'] === 'string' ? record['id'] : '';
  const text = typeof record['text'] === 'string' ? record['text'] : '';
  if (!id) return null;

  return {
    id,
    name: readName(record['name']) || 'Variante',
    text,
    wordCount: typeof record['wordCount'] === 'number' && Number.isFinite(record['wordCount'])
      ? Math.max(0, record['wordCount'])
      : countWords(text),
    createdAt: typeof record['createdAt'] === 'string' ? record['createdAt'] : new Date(0).toISOString(),
    ...(record['wasMain'] === true ? { wasMain: true as const } : {}),
  };
}
