export interface StartupSchedulingHost {
  requestAnimationFrame?: (callback: FrameRequestCallback) => number;
  cancelAnimationFrame?: (id: number) => void;
  requestIdleCallback?: (callback: IdleRequestCallback, options?: IdleRequestOptions) => number;
  cancelIdleCallback?: (id: number) => void;
  setTimeout: (callback: () => void, delay: number) => number;
  clearTimeout: (id: number) => void;
}

/**
 * Lets Angular paint and lets Android present that frame before optional
 * account maintenance, SQLite sync and push SDK setup compete for the thread.
 */
export function scheduleAfterFirstPaint(
  task: () => void,
  host: StartupSchedulingHost = globalThis as unknown as StartupSchedulingHost,
): () => void {
  let cancelled = false;
  let firstFrame: number | undefined;
  let secondFrame: number | undefined;
  let idleCallback: number | undefined;
  let timer: number | undefined;

  const run = () => {
    if (!cancelled) task();
  };
  const scheduleIdle = () => {
    if (cancelled) return;
    if (host.requestIdleCallback) {
      idleCallback = host.requestIdleCallback(run, { timeout: 1500 });
    } else {
      timer = host.setTimeout(run, 180);
    }
  };

  if (host.requestAnimationFrame) {
    firstFrame = host.requestAnimationFrame(() => {
      secondFrame = host.requestAnimationFrame?.(scheduleIdle);
    });
  } else {
    timer = host.setTimeout(scheduleIdle, 0);
  }

  return () => {
    cancelled = true;
    if (firstFrame !== undefined) host.cancelAnimationFrame?.(firstFrame);
    if (secondFrame !== undefined) host.cancelAnimationFrame?.(secondFrame);
    if (idleCallback !== undefined) host.cancelIdleCallback?.(idleCallback);
    if (timer !== undefined) host.clearTimeout(timer);
  };
}
