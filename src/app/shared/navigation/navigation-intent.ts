import {uiText} from '../i18n/ui-locale';
import { TextDirection } from '../i18n/scriptoria-i18n.models';

/**
 * NAVIGATION EXPERIENCE — shared contracts
 *
 * Three features move through the app and must not each invent their own
 * idea of "where can I go and what may interrupt me":
 *
 *   Gesture Navigation (C2)  edge swipe → back, interactively
 *   Command Palette    (C5)  search → action / entity / destination
 *   Reader Mode       (C12)  a chrome-free reading surface
 *
 * The gesture math here is deliberately pure: threshold behaviour, direction
 * and RTL handling are the part that is easy to get subtly wrong and
 * impossible to test through a real touch device in CI.
 */

/* ══════════════════════════════════════════════════════════════════
   Gesture navigation
   ══════════════════════════════════════════════════════════════════ */

export interface EdgeSwipeConfig {
  /** How far in from the edge a touch must start to count, in px. */
  readonly edgeWidth: number;
  /** Fraction of viewport width that completes the navigation on release. */
  readonly completionRatio: number;
  /** Velocity (px/ms) that completes regardless of distance travelled. */
  readonly flingVelocity: number;
  /** Below this the drag is treated as a scroll/tap, not a navigation. */
  readonly activationDistance: number;
}

export const DEFAULT_EDGE_SWIPE: EdgeSwipeConfig = {
  edgeWidth: 24,
  completionRatio: 0.35,
  flingVelocity: 0.5,
  activationDistance: 12,
};

/**
 * Why a gesture was refused. Surfaced for telemetry and debugging only —
 * the author never sees these, they just see nothing happen.
 */
export type GestureRejection =
  | 'NOT_FROM_EDGE'
  | 'WRONG_DIRECTION'
  | 'MULTI_TOUCH'
  | 'GUARDED'
  | 'NO_HISTORY';

export interface EdgeSwipeStart {
  readonly clientX: number;
  readonly viewportWidth: number;
  readonly direction: TextDirection;
  readonly touchCount: number;
}

/**
 * Whether a touch may begin an edge-swipe back gesture.
 *
 * The edge constraint is the whole safety story (§1): a swipe that can start
 * anywhere collides with text selection, the manuscript canvas, carousels
 * and manga/webtoon panning. Starting from the edge is unambiguous.
 *
 * In RTL the back gesture mirrors — a reader of Arabic or Hebrew reaches for
 * the right edge, because that is where "previous" lives in their reading
 * order.
 */
export function canStartEdgeSwipe(
  start: EdgeSwipeStart,
  config: EdgeSwipeConfig = DEFAULT_EDGE_SWIPE,
): { readonly allowed: boolean; readonly reason: GestureRejection | null } {
  if (start.touchCount > 1) return { allowed: false, reason: 'MULTI_TOUCH' };

  const fromLeadingEdge = start.direction === 'ltr'
    ? start.clientX <= config.edgeWidth
    : start.clientX >= start.viewportWidth - config.edgeWidth;

  return fromLeadingEdge
    ? { allowed: true, reason: null }
    : { allowed: false, reason: 'NOT_FROM_EDGE' };
}

/** Positive drag distance means "moving toward completing the back gesture". */
export function edgeSwipeProgress(input: {
  readonly startX: number;
  readonly currentX: number;
  readonly viewportWidth: number;
  readonly direction: TextDirection;
}): number {
  const travelled = input.direction === 'ltr'
    ? input.currentX - input.startX
    : input.startX - input.currentX;

  if (travelled <= 0 || input.viewportWidth <= 0) return 0;
  return Math.min(1, travelled / input.viewportWidth);
}

/**
 * On release: complete the navigation, or spring back.
 *
 * A fast flick counts even when it barely moved — that is how the gesture
 * feels native. A slow drag has to clear the distance threshold, so an
 * accidental brush never navigates away from an author mid-sentence.
 */
export function shouldCompleteEdgeSwipe(input: {
  readonly progress: number;
  readonly velocity: number;
  readonly config?: EdgeSwipeConfig;
}): boolean {
  const config = input.config ?? DEFAULT_EDGE_SWIPE;
  if (input.velocity >= config.flingVelocity && input.progress > 0) return true;
  return input.progress >= config.completionRatio;
}

/**
 * A surface that can veto the gesture.
 *
 * Writer Mode registers one of these (§1.3): while a save is in flight, a
 * selection is active, or the soft keyboard is up, the back gesture must not
 * fire. The guard is a function rather than a flag so the surface can decide
 * per-attempt without pushing state into the navigation layer.
 */
export interface GestureGuard {
  readonly id: string;
  /** Return true to block the gesture for this attempt. */
  blocks(): boolean;
}

/* ══════════════════════════════════════════════════════════════════
   Command palette
   ══════════════════════════════════════════════════════════════════ */

export type CommandGroup =
  | 'ACTION'
  | 'NAVIGATION'
  | 'PROJECT'
  | 'DOCUMENT'
  | 'CHARACTER'
  | 'PLACE'
  | 'NOTE';

export const COMMAND_GROUP_LABELS: Readonly<Record<CommandGroup, string>> = {
  get ACTION(){return uiText("Acciones");},
  get NAVIGATION(){return uiText("Ir a");},
  get PROJECT(){return uiText("Proyectos");},
  get DOCUMENT(){return uiText("Documentos");},
  get CHARACTER(){return uiText("Personajes");},
  get PLACE(){return uiText("Lugares");},
  get NOTE(){return uiText("Notas");},
};

/** Order groups appear in the palette. Actions first: they are why you opened it. */
export const COMMAND_GROUP_ORDER: readonly CommandGroup[] = [
  'ACTION',
  'NAVIGATION',
  'PROJECT',
  'DOCUMENT',
  'CHARACTER',
  'PLACE',
  'NOTE',
];

export interface CommandDescriptor {
  readonly id: string;
  readonly group: CommandGroup;
  readonly label: string;
  /** Second line: enough to disambiguate two characters with one name. */
  readonly detail: string;
  readonly icon: string;
  readonly route: readonly string[] | null;
  readonly queryParams?: Readonly<Record<string, string>>;
  /** Extra words that should match this command but are not displayed. */
  readonly keywords?: readonly string[];
  /** Only meaningful with a project open. Hidden otherwise. */
  readonly requiresProject?: boolean;
}

/**
 * Accent- and case-insensitive fold.
 *
 * Spanish authors type "cronologia" for "Cronología" and "elena" for
 * "Élena"; a palette that only matches exact accents is a palette people
 * stop using.
 */
export function foldSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\p{Diacritic}]/gu, '')
    .toLocaleLowerCase('es');
}

export function commandMatches(command: CommandDescriptor, query: string): boolean {
  const needle = foldSearchText(query.trim());
  if (!needle) return true;

  const haystack = foldSearchText(
    [command.label, command.detail, ...(command.keywords ?? [])].join(' '),
  );
  return needle.split(/\s+/u).every(term => haystack.includes(term));
}

/**
 * Ranks matches: label prefix beats label substring beats detail/keyword.
 *
 * Lower is better. Stable on ties so the caller's own ordering survives.
 */
export function commandRank(command: CommandDescriptor, query: string): number {
  const needle = foldSearchText(query.trim());
  if (!needle) return 2;

  const label = foldSearchText(command.label);
  if (label.startsWith(needle)) return 0;
  if (label.includes(needle)) return 1;
  return 2;
}

export function rankCommands(
  commands: readonly CommandDescriptor[],
  query: string,
): CommandDescriptor[] {
  return commands
    .filter(command => commandMatches(command, query))
    .map((command, index) => ({ command, index, rank: commandRank(command, query) }))
    .sort((first, second) => first.rank - second.rank || first.index - second.index)
    .map(entry => entry.command);
}

export function groupCommands(
  commands: readonly CommandDescriptor[],
): readonly { readonly group: CommandGroup; readonly commands: readonly CommandDescriptor[] }[] {
  return COMMAND_GROUP_ORDER
    .map(group => ({ group, commands: commands.filter(command => command.group === group) }))
    .filter(section => section.commands.length > 0);
}

/* ══════════════════════════════════════════════════════════════════
   Reader mode
   ══════════════════════════════════════════════════════════════════ */

/**
 * Reader Mode is a chrome level, not a route family.
 *
 * `ShellStateService.chrome` already distinguishes `full` / `immersive` /
 * `bare`; Reader Mode is `immersive` plus its own reading surface, so C12
 * extends that enum rather than introducing a parallel concept.
 */
export interface ReaderPosition {
  readonly documentId: string;
  /** 0–1 through the current document. Persisted per project, locally. */
  readonly progress: number;
  readonly updatedAt: string;
}

export const READER_MEASURE_CH = 66;
