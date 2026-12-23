/** A native WebView's localhost origin cannot be opened in an external browser. */
export function publicLegalLinkTarget(native: boolean): '_self' | '_blank' {
  return native ? '_self' : '_blank';
}

/** Route predicate shared by the root and shell so legal pages stay public. */
export function isPublicLegalUrl(url: string): boolean {
  return /^\/legal(?:\/|$)/u.test(url.split('?')[0] ?? '');
}

/**
 * Router.url starts at '/' until initial navigation completes. Reading the
 * browser path as a second signal prevents a private bootstrap flash when a
 * legal URL is opened directly from an external link.
 */
export function isCurrentBrowserLegalUrl(): boolean {
  return typeof location !== 'undefined' && isPublicLegalUrl(location.pathname);
}
