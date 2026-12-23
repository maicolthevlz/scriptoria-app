export type BackgroundContentSafety = 'standard' | 'dense' | 'reading';

/** Routes with prose or dense cards always get a stricter attention budget. */
export function backgroundContentSafety(url: string): BackgroundContentSafety {
  const path = url.split(/[?#]/u, 1)[0] ?? '';
  if (/\/(documents\/[^/]+|leer(?:-beta)?(?:\/|$)|legal\/)/u.test(path) || path === '/escribir') return 'reading';
  if (/^\/(projects(?:\/|$)|profile(?:\/|$)|recompensas(?:\/|$)|gamification(?:\/|$)|settings(?:\/|$))/u.test(path)) return 'dense';
  return 'standard';
}
