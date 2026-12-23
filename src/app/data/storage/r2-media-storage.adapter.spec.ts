import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { R2MediaStorageAdapter, R2MediaUploadError } from './r2-media-storage.adapter';

const input = () => {
  const file = new File(['final-webp-payload'], 'cover.webp', { type: 'image/webp' });
  return {
    userId: '11111111-1111-4111-8111-111111111111',
    projectId: '22222222-2222-4222-8222-222222222222',
    mediaId: '33333333-3333-4333-8333-333333333333',
    storagePath: 'unused/with-r2.webp',
    mimeType: 'image/webp',
    sizeBytes: file.size,
    file,
  };
};

const ticket = {
  intentId: '44444444-4444-4444-8444-444444444444',
  objectKey: 'private/image.webp',
  uploadUrl: 'https://example.invalid/signed-upload',
  contentType: 'image/webp',
  expiresAt: '2030-01-01T00:00:00.000Z',
};

describe('R2MediaStorageAdapter upload stages', () => {
  beforeEach(() => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('aborts a stalled PUT without confirming the upload', async () => {
    vi.useFakeTimers();
    const adapter = new R2MediaStorageAdapter();
    vi.spyOn(adapter, 'isAvailable').mockResolvedValue(true);
    const call = mockFunctionCall(adapter).mockResolvedValueOnce(ticket).mockResolvedValueOnce({ deleted: true });
    const fetch = vi.fn().mockImplementation(() => new Promise(() => undefined));
    vi.stubGlobal('fetch', fetch);
    const failure = adapter.store(input()).then(() => null, error => error);
    await vi.advanceTimersByTimeAsync(60001);
    expect(await failure).toMatchObject({ stage: 'R2_CORS_FAILED' });
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
    expect(call).not.toHaveBeenCalledWith({ action: 'complete-upload', intentId: ticket.intentId });
  });

  it('sends the final WebP blob directly, then completes the same intent', async () => {
    const adapter = new R2MediaStorageAdapter();
    vi.spyOn(adapter, 'isAvailable').mockResolvedValue(true);
    const call = mockFunctionCall(adapter)
      .mockResolvedValueOnce(ticket)
      .mockResolvedValueOnce({
        objectKey: ticket.objectKey,
        mimeType: 'image/webp',
        sizeBytes: input().file.size,
        checksum: 'checksum',
      });
    const fetch = vi.fn().mockResolvedValue(new Response(null, {
      status: 200,
      headers: { etag: 'verified' },
    }));
    vi.stubGlobal('fetch', fetch);

    const result = await adapter.store(input());

    expect(fetch).toHaveBeenCalledWith(ticket.uploadUrl, expect.objectContaining({
      method: 'PUT',
      mode: 'cors',
      credentials: 'omit',
      headers: { 'Content-Type': 'image/webp' },
      body: expect.any(File),
    }));
    expect(call).toHaveBeenNthCalledWith(2, { action: 'complete-upload', intentId: ticket.intentId });
    expect(console.info).toHaveBeenCalledWith('[media-upload] request:success', expect.objectContaining({
      intentId: ticket.intentId,
      mediaId: input().mediaId,
      contentType: ticket.contentType,
    }));
    expect(console.info).toHaveBeenCalledWith('[media-upload] put:start', {
      intentId: ticket.intentId,
      contentType: ticket.contentType,
      blobSize: input().file.size,
    });
    expect(console.info).toHaveBeenCalledWith('[media-upload] complete:start', {
      intentId: ticket.intentId,
      attempt: 1,
    });
    expect(result).toMatchObject({
      storageProvider: 'R2',
      objectKey: ticket.objectKey,
      mimeType: 'image/webp',
    });
  });

  it('reports a signed URL mismatch and never completes a rejected PUT', async () => {
    const adapter = new R2MediaStorageAdapter();
    vi.spyOn(adapter, 'isAvailable').mockResolvedValue(true);
    const call = mockFunctionCall(adapter)
      .mockResolvedValueOnce(ticket)
      .mockResolvedValueOnce({ deleted: true });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(
      '<Error><Code>SignatureDoesNotMatch</Code></Error>',
      { status: 403 },
    )));

    await expect(adapter.store(input())).rejects.toMatchObject<R2MediaUploadError>({
      stage: 'UPLOAD_SIGNATURE_MISMATCH',
      status: 403,
      technicalCode: 'SignatureDoesNotMatch',
    });
    expect(call).toHaveBeenCalledTimes(2);
    expect(call).toHaveBeenNthCalledWith(2, {
      action: 'cancel-upload',
      intentId: ticket.intentId,
      reason: 'r2_put_failed',
    });
    expect(console.info).toHaveBeenCalledWith('[media-upload] cancel:start', {
      intentId: ticket.intentId,
    });
    expect(call).not.toHaveBeenCalledWith({ action: 'complete-upload', intentId: ticket.intentId });
  });

  it('labels a browser-level fetch failure without attempting completion', async () => {
    const adapter = new R2MediaStorageAdapter();
    vi.spyOn(adapter, 'isAvailable').mockResolvedValue(true);
    const call = mockFunctionCall(adapter)
      .mockResolvedValueOnce(ticket)
      .mockResolvedValueOnce({ deleted: true });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    await expect(adapter.store(input())).rejects.toMatchObject<R2MediaUploadError>({
      stage: 'R2_CORS_FAILED',
      technicalCode: 'TypeError',
    });
    expect(call).toHaveBeenCalledTimes(2);
    expect(call).toHaveBeenNthCalledWith(2, {
      action: 'cancel-upload',
      intentId: ticket.intentId,
      reason: 'r2_cors_failed',
    });
  });

  it('retries completion with the same intent instead of requesting another upload', async () => {
    const adapter = new R2MediaStorageAdapter();
    vi.spyOn(adapter, 'isAvailable').mockResolvedValue(true);
    const retryable = Object.assign(new Error('Temporary completion failure'), { status: 500 });
    const call = mockFunctionCall(adapter)
      .mockResolvedValueOnce(ticket)
      .mockRejectedValueOnce(retryable)
      .mockResolvedValueOnce({
        mediaId: input().mediaId,
        objectKey: ticket.objectKey,
        mimeType: 'image/webp',
        sizeBytes: input().file.size,
        checksum: 'checksum',
      });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 200 })));

    await expect(adapter.store(input())).resolves.toMatchObject({ objectKey: ticket.objectKey });

    expect(call).toHaveBeenCalledTimes(3);
    expect(call).toHaveBeenNthCalledWith(2, { action: 'complete-upload', intentId: ticket.intentId });
    expect(call).toHaveBeenNthCalledWith(3, { action: 'complete-upload', intentId: ticket.intentId });
    expect(call).toHaveBeenCalledTimes(3);
    expect(call.mock.calls.filter(([body]) => body['action'] === 'request-upload')).toHaveLength(1);
  });

  it('cancels the same intent after exhausted completion retries before allowing a new reservation', async () => {
    const adapter = new R2MediaStorageAdapter();
    vi.spyOn(adapter, 'isAvailable').mockResolvedValue(true);
    const retryable = Object.assign(new Error('Temporary completion failure'), { status: 500 });
    const call = mockFunctionCall(adapter)
      .mockResolvedValueOnce(ticket)
      .mockRejectedValueOnce(retryable)
      .mockRejectedValueOnce(retryable)
      .mockRejectedValueOnce(retryable)
      .mockResolvedValueOnce({ cancelled: true });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 200 })));

    await expect(adapter.store(input())).rejects.toMatchObject<R2MediaUploadError>({
      stage: 'COMPLETE_UPLOAD_FAILED',
      status: 500,
    });

    expect(call).toHaveBeenCalledTimes(5);
    expect(call).toHaveBeenNthCalledWith(5, {
      action: 'cancel-upload',
      intentId: ticket.intentId,
      reason: 'complete_failed',
    });
    expect(call.mock.calls.filter(([body]) => body['action'] === 'request-upload')).toHaveLength(1);
  });

  it('rejects an unprepared image before reserving an upload intent', async () => {
    const adapter = new R2MediaStorageAdapter();
    vi.spyOn(adapter, 'isAvailable').mockResolvedValue(true);
    const call = mockFunctionCall(adapter);
    const invalid = input();
    Object.assign(invalid, { mimeType: 'image/png' });

    await expect(adapter.store(invalid)).rejects.toMatchObject<R2MediaUploadError>({
      stage: 'IMAGE_VALIDATION_FAILED',
    });
    expect(call).not.toHaveBeenCalled();
  });
});

function mockFunctionCall(adapter: R2MediaStorageAdapter) {
  return vi.spyOn(
    adapter as unknown as { call: (body: Record<string, unknown>) => Promise<unknown> },
    'call',
  );
}

describe('R2 read URL batching for all consumers', () => {
  const targets = Array.from({ length: 250 }, (_, i) => ({
    id: `asset-${i}`, provider: 'R2' as const, storagePath: null, objectKey: `private/${i}`,
  }));
  afterEach(() => vi.restoreAllMocks());

  it('deduplicates IDs and signs sequential batches of at most 100', async () => {
    const adapter = new R2MediaStorageAdapter();
    let active = 0, peak = 0;
    const call = mockFunctionCall(adapter).mockImplementation(async body => {
      active++; peak = Math.max(peak, active);
      await Promise.resolve(); active--;
      const ids = body['mediaIds'] as string[];
      expect(body).not.toHaveProperty('objectKey');
      expect(body).not.toHaveProperty('objectKeys');
      expect(ids.every(id => targets.some(target => target.id === id))).toBe(true);
      expect(ids.length).toBeLessThanOrEqual(100);
      expect(body['expiresInSeconds']).toBe(300);
      return { urls: Object.fromEntries(ids.map(id => [id, `signed:${id}`])) };
    });
    const urls = await adapter.resolveReadUrls([...targets, targets[0]], 300);
    expect(urls.size).toBe(250);
    expect(urls.get('asset-249')).toBe('signed:asset-249');
    expect(call).toHaveBeenCalledTimes(3);
    expect(peak).toBe(1);
  });

  it('does not return a complete-looking result after a later batch fails', async () => {
    const adapter = new R2MediaStorageAdapter();
    const call = mockFunctionCall(adapter).mockResolvedValueOnce({ urls: {} })
      .mockRejectedValueOnce(new Error('signing unavailable'));
    await expect(adapter.resolveReadUrls(targets, 300)).rejects.toThrow('signing unavailable');
    expect(call).toHaveBeenCalledTimes(2);
  });
});
