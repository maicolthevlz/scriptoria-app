/** Never reopen a loaded ad over a different route, editor, form or dialog. */
export function browsingAdRoute(path: string): boolean {
  return /^\/(home|projects|recompensas|statistics|streaks|gamification|profile|ideas|search|archive)\/?$/u.test(path.split(/[?#]/u)[0]);
}

export function automaticAdSurfaceSafe(): boolean {
  return typeof location !== 'undefined' && browsingAdRoute(location.pathname)
    && (typeof document === 'undefined' || (document.visibilityState !== 'hidden'
      && !document.querySelector('ion-modal[is-open="true"],ion-alert,[aria-modal="true"],dialog[open],input:focus,textarea:focus,[contenteditable="true"]:focus,[data-critical-flow="true"]')));
}
