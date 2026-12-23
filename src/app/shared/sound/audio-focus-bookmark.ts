export interface AudioFocusBookmark { root: HTMLElement; anchor: number; focus: number; }
/** Text offsets survive non-mutating editor decorations replacing text nodes. */
export function captureAudioFocus(focus: HTMLElement | null, selection: Selection | null): AudioFocusBookmark | null {
  const root = focus?.closest<HTMLElement>('[contenteditable="true"]');
  if (!root || !selection?.anchorNode || !selection.focusNode || !root.contains(selection.anchorNode) || !root.contains(selection.focusNode)) return null;
  const position = (node: Node, offset: number): number => {
    const range = document.createRange(); range.selectNodeContents(root); range.setEnd(node, offset); return range.toString().length;
  };
  return { root, anchor: position(selection.anchorNode, selection.anchorOffset), focus: position(selection.focusNode, selection.focusOffset) };
}
export function restoreAudioFocus(bookmark: AudioFocusBookmark): void {
  if (!bookmark.root.isConnected) return;
  const point = (position: number): [Node, number] => {
    const walker = document.createTreeWalker(bookmark.root, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode(), last: Node = bookmark.root;
    while (node) {
      const length = node.textContent?.length ?? 0;
      if (position <= length) return [node, position];
      position -= length; last = node; node = walker.nextNode();
    }
    return [last, last === bookmark.root ? 0 : last.textContent?.length ?? 0];
  };
  const [anchor, anchorOffset] = point(bookmark.anchor), [focus, focusOffset] = point(bookmark.focus);
  document.getSelection()?.setBaseAndExtent(anchor, anchorOffset, focus, focusOffset);
  // Let the editor's existing selection observer adopt the restored selection.
  document.dispatchEvent(new Event('selectionchange'));
}
