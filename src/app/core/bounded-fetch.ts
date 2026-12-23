/** Bound dead/captive connections without ever interpreting timeout as an ACK.
 * The server may have committed; stable ids/CAS make the subsequent replay safe. */
export function boundedFetch(fetcher: typeof fetch, timeoutMs = 30_000): typeof fetch {
  return async (input, init) => {
    const controller = new AbortController();
    const upstream = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    const abort = () => controller.abort(upstream?.reason);
    if (upstream?.aborted) abort();
    else upstream?.addEventListener('abort',abort,{once:true});
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const deadline = new Promise<never>((_,reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error('Network timeout: el cambio sigue pendiente de confirmación.'));
        },timeoutMs);
      });
      return await Promise.race([fetcher(input,{...init,signal:controller.signal}),deadline]);
    } finally {
      clearTimeout(timer);
      upstream?.removeEventListener('abort',abort);
    }
  };
}
