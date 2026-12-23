export const HALLOWEEN_EVENT_KEY = 'HALLOWEEN';
export const HALLOWEEN_START_MONTH = 9;
export const HALLOWEEN_START_DAY = 20;
export const HALLOWEEN_END_MONTH = 10;
export const HALLOWEEN_END_DAY = 1;
export const HALLOWEEN_QA_STORAGE_KEY = 'scriptoria.halloween.qa.v1';

/** Inclusive local-calendar window: October 20 through November 1. */
export function isHalloweenEventActive(now = new Date(), qaOverride = readHalloweenQaOverride()): boolean {
  if (qaOverride) return true;
  const month = now.getMonth();
  const day = now.getDate();
  return (month === HALLOWEEN_START_MONTH && day >= HALLOWEEN_START_DAY)
    || (month === HALLOWEEN_END_MONTH && day <= HALLOWEEN_END_DAY);
}

export function isHalloweenAssetAvailable(
  event: string | null | undefined,
  now = new Date(),
  qaOverride = readHalloweenQaOverride(),
): boolean {
  return event !== HALLOWEEN_EVENT_KEY || isHalloweenEventActive(now, qaOverride);
}

export function readHalloweenQaOverride(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(HALLOWEEN_QA_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeHalloweenQaOverride(enabled: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (enabled) localStorage.setItem(HALLOWEEN_QA_STORAGE_KEY, '1');
    else localStorage.removeItem(HALLOWEEN_QA_STORAGE_KEY);
  } catch {
    // Private browsing can block storage; the in-memory signal still enables QA.
  }
}
