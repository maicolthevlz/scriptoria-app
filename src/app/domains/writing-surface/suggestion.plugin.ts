import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import type { EditorState } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';

/**
 * Trigger detection for `@`, `/` and `#`.
 *
 * This is deliberately *only* detection — it reports "the writer is typing a
 * query" and lets Angular own the menu. Nothing here touches the network, and
 * the work per keystroke is one bounded regex over the text between the start
 * of the current block and the cursor.
 *
 * `@tiptap/suggestion` would have done this too, but it is not a dependency of
 * this project and adding one to render a dropdown we already have components
 * for was not worth the bundle.
 */

export type SuggestionTrigger = '@' | '/' | '#' | 'word';

export interface SuggestionState {
  readonly trigger: SuggestionTrigger;
  readonly query: string;
  /** Document range covering the sigil and the query, for replacement. */
  readonly from: number;
  readonly to: number;
  /** Caret rectangle in viewport coordinates, for menu placement. */
  readonly rect: DOMRect | null;
}

export interface SuggestionHandlers {
  allowPlainCompletion?():boolean;
  onUpdate(state: SuggestionState | null): void;
  /** Return true to consume the key. Called only while a menu is open. */
  onKeyDown(event: KeyboardEvent): boolean;
}

export const suggestionPluginKey = new PluginKey<SuggestionState | null>('scriptoriaSuggestion');

const TRIGGERS: readonly SuggestionTrigger[] = ['@', '/', '#'];

/** `/` only opens a menu at the start of a block; mid-sentence it is a slash. */
const BLOCK_START_ONLY: ReadonlySet<SuggestionTrigger> = new Set(['/']);

/**
 * Long enough for "Castillo de Eryndor", short enough that a paragraph typed
 * after a stray `@` stops querying. Past this the menu simply closes.
 */
const MAX_QUERY_LENGTH = 48;

export function detectSuggestion(state: EditorState,allowPlainCompletion=false): Omit<SuggestionState, 'rect'> | null {
  const { selection } = state;
  if (!selection.empty) return null;

  const { $from } = selection;
  // Never inside a code block — `/` and `#` are ordinary characters there.
  if ($from.parent.type.spec.code) return null;

  const blockStart = $from.start();
  const cursor = $from.pos;
  if (cursor <= blockStart) return null;

  const textBefore = state.doc.textBetween(
    Math.max(blockStart, cursor - (MAX_QUERY_LENGTH + 1)),
    cursor,
    '￼',
    '￼',
  );

  for (const trigger of TRIGGERS) {
    const sigilIndex = textBefore.lastIndexOf(trigger);
    if (sigilIndex === -1) continue;

    const query = textBefore.slice(sigilIndex + 1);
    if (query.length > MAX_QUERY_LENGTH) continue;
    // A newline or an atom between sigil and cursor means the writer moved on.
    if (/[\n￼]/u.test(query)) continue;

    const from = cursor - (textBefore.length - sigilIndex);

    // The sigil must open a word. Without this, an email address would pop the
    // reference menu on every keystroke after the `@`.
    const charBefore = sigilIndex === 0
      ? (from > blockStart ? state.doc.textBetween(from - 1, from, '￼', '￼') : '')
      : textBefore[sigilIndex - 1];
    if (charBefore && !/[\s(¡¿"'«—-]/u.test(charBefore)) continue;

    if (BLOCK_START_ONLY.has(trigger) && from !== blockStart) continue;

    return { trigger, query, from, to: cursor };
  }

  if(allowPlainCompletion){
    const match=/(?:^|[\s(¡¿"'«—-])([\p{L}][\p{L}\p{M}\p{N}’'-]{1,31})$/u.exec(textBefore);
    const query=match?.[1];if(query)return {trigger:'word',query,from:cursor-query.length,to:cursor};
  }
  return null;
}

export function createSuggestionExtension(handlers: SuggestionHandlers): Extension {
  return Extension.create({
    name: 'scriptoriaSuggestion',

    addProseMirrorPlugins() {
      return [
        new Plugin<SuggestionState | null>({
          key: suggestionPluginKey,

          state: {
            init: () => null,
            apply(transaction, previous, _oldState, newState) {
              // A programmatic replacement (picking from the menu) closes the
              // menu rather than re-reading the document it just changed.
              if (transaction.getMeta(suggestionPluginKey) === 'dismiss') return null;
              const detected = detectSuggestion(newState,handlers.allowPlainCompletion?.()??false);
              if (!detected) return null;
              return { ...detected, rect: previous?.rect ?? null };
            },
          },

          view: () => ({
            update: (view: EditorView) => {
              const detected = suggestionPluginKey.getState(view.state) ?? null;
              if (!detected) {
                handlers.onUpdate(null);
                return;
              }
              let rect: DOMRect | null = null;
              try {
                const coords = view.coordsAtPos(detected.from);
                rect = new DOMRect(
                  coords.left,
                  coords.top,
                  0,
                  Math.max(0, coords.bottom - coords.top),
                );
              } catch {
                // The position can be momentarily unmapped mid-transaction;
                // the menu falls back to its anchored placement.
              }
              handlers.onUpdate({ ...detected, rect });
            },
            destroy: () => handlers.onUpdate(null),
          }),

          props: {
            handleKeyDown(view, event) {
              if (!suggestionPluginKey.getState(view.state)) return false;
              return handlers.onKeyDown(event);
            },
          },
        }),
      ];
    },
  });
}

/** Closes the menu without waiting for the next document change. */
export function dismissSuggestion(view: EditorView): void {
  view.dispatch(view.state.tr.setMeta(suggestionPluginKey, 'dismiss'));
}
