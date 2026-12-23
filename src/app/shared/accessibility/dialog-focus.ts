/** DOM-only dialog behavior, also exercised in a real Chromium browser. */
export interface DialogEntry {
  element: HTMLElement;
  dismiss: () => void;
  busy: () => boolean;
  opener: HTMLElement | null;
}
const candidates = 'a[href],button,input,select,textarea,summary,[contenteditable="true"],[tabindex]';
export function visibleElement(element: HTMLElement): boolean {
  return !element.closest('[hidden],[inert],.ion-page-hidden,[aria-hidden="true"]') &&
    element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden';
}
export function dialogTabStops(element: HTMLElement): HTMLElement[] {
  return Array.from(element.querySelectorAll<HTMLElement>(candidates)).filter(item =>
    item.tabIndex >= 0 && !item.matches(':disabled,[aria-disabled="true"]') && visibleElement(item));
}

export class DialogFocusManager {
  private readonly entries: DialogEntry[] = [];
  private readonly originals = new Map<HTMLElement, {inert: boolean; hidden: string | null}>();
  constructor(private readonly document: Document) {}

  open(element: HTMLElement, dismiss: () => void, busy: () => boolean): () => void {
    const entry = {element, dismiss, busy, opener: this.document.activeElement as HTMLElement | null};
    this.entries.push(entry);
    if (this.entries.length === 1) {
      this.document.addEventListener('keydown', this.keydown, true);
      this.document.addEventListener('focusin', this.focusin, true);
    }
    this.restoreIsolation();
    // Move focus before hiding the opener from the accessibility tree.
    this.focusInitial(element);
    this.isolate();
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const wasTop = this.top() === entry;
      this.entries.splice(this.entries.indexOf(entry), 1);
      this.isolate();
      if (!this.entries.length) {
        this.document.removeEventListener('keydown', this.keydown, true);
        this.document.removeEventListener('focusin', this.focusin, true);
      }
      if (!wasTop) return;
      const next = this.top();
      if (entry.opener?.isConnected && visibleElement(entry.opener) && (!next || next.element.contains(entry.opener))) {
        entry.opener.focus({preventScroll: true});
      } else if (next) this.focusInitial(next.element);
    };
  }

  isTop(element: HTMLElement): boolean { return this.top()?.element === element; }
  private top(): DialogEntry | undefined { return this.entries.at(-1); }
  private focusInitial(element: HTMLElement): void {
    const preferred = element.querySelector<HTMLElement>('[data-dialog-initial-focus],[autofocus]');
    const target = preferred && visibleElement(preferred) && !preferred.matches(':disabled') ? preferred : dialogTabStops(element)[0];
    if (target) target.focus({preventScroll: true});
    else { if (!element.hasAttribute('tabindex')) element.tabIndex = -1; element.focus({preventScroll: true}); }
  }
  private readonly focusin = (event: FocusEvent): void => {
    const entry = this.top();
    if (entry && !entry.element.contains(event.target as Node)) this.focusInitial(entry.element);
  };
  private readonly keydown = (event: KeyboardEvent): void => {
    const entry = this.top();
    if (!entry || event.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault(); event.stopImmediatePropagation();
      if (!entry.busy()) entry.dismiss();
    } else if (event.key === 'Tab') {
      const stops = dialogTabStops(entry.element), current = this.document.activeElement;
      if (!stops.length) { event.preventDefault(); this.focusInitial(entry.element); }
      else if (event.shiftKey && (current === stops[0] || !stops.includes(current as HTMLElement))) {
        event.preventDefault(); stops.at(-1)?.focus();
      } else if (!event.shiftKey && (current === stops.at(-1) || !stops.includes(current as HTMLElement))) {
        event.preventDefault(); stops[0].focus();
      }
    }
  };
  private isolate(): void {
    this.restoreIsolation();
    const top = this.top();
    if (!top) return;
    for (let branch: HTMLElement | null = top.element; branch?.parentElement; branch = branch.parentElement) {
      for (const sibling of Array.from(branch.parentElement.children)) {
        if (!(sibling instanceof HTMLElement) || sibling === branch || sibling.matches('script,style,link,[data-dialog-backdrop],.create-backdrop,.palette-scrim,.assistant-backdrop,.sidebar-scrim')) continue;
        this.originals.set(sibling, {inert: sibling.inert, hidden: sibling.getAttribute('aria-hidden')});
        sibling.inert = true;
        sibling.setAttribute('aria-hidden', 'true');
      }
      if (branch.parentElement === this.document.body) break;
    }
  }
  private restoreIsolation():void {
    for (const [element, original] of this.originals) {
      element.inert = original.inert;
      if (original.hidden === null) element.removeAttribute('aria-hidden');
      else element.setAttribute('aria-hidden', original.hidden);
    }
    this.originals.clear();
  }
}
