import { Injectable } from '@angular/core';
import { boundedFetch } from '../../core/bounded-fetch';

import { supabase } from '../../core/services';
import { PROJECT_MEDIA_BUCKET } from '../../domains/media/media.models';
import {
  MediaProviderStorageAdapter,
  MediaStorageProvider,
  MediaStorageTarget,
  StorageUnavailable,
  StoredObject,
  StoreMediaObjectInput,
} from '../../domains/media/media-storage.port';
import { environment } from '../../../environments/environment';

const FUNCTION_NAME = 'media-storage';
const COMPLETE_UPLOAD_ATTEMPTS = 3;
const transferFetch = boundedFetch((input,init) => globalThis.fetch(input,init),60_000);

interface FunctionPayload {
  error?: string;
  message?: string;
  reason?: string;
  stage?: string;
  intentId?: string;
  mediaId?: string;
  objectKey?: string;
  uploadUrl?: string;
  contentType?: string;
  expiresAt?: string;
  mimeType?: string;
  sizeBytes?: number;
  checksum?: string;
  urls?: Record<string, string>;
  deleted?: boolean;
  cancelled?: boolean;
}

export type R2MediaUploadStage =
  | 'REQUEST_UPLOAD_FAILED'
  | 'R2_CORS_FAILED'
  | 'R2_PUT_FAILED'
  | 'UPLOAD_SIGNATURE_MISMATCH'
  | 'COMPLETE_UPLOAD_FAILED'
  | 'IMAGE_VALIDATION_FAILED';

/** A user-safe failure with enough structure for development diagnostics. */
export class R2MediaUploadError extends Error {
  constructor(
    readonly stage: R2MediaUploadStage,
    message: string,
    readonly status?: number,
    readonly technicalCode?: string,
  ) {
    super(withDevelopmentDiagnostic(message, stage, status, technicalCode));
    this.name = 'R2MediaUploadError';
  }
}

class MediaStorageFunctionError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status?: number,
    readonly body: Readonly<Record<string, unknown>> = {},
  ) {
    super(message);
    this.name = 'MediaStorageFunctionError';
  }
}

interface UploadTicket {
  readonly intentId: string;
  readonly uploadUrl: string;
  readonly contentType: string;
  readonly expiresAt: string;
}

/** Private R2 image adapter. No account credential is present in Angular. */
@Injectable({ providedIn: 'root' })
export class R2MediaStorageAdapter extends MediaProviderStorageAdapter {
  override readonly provider: MediaStorageProvider = 'R2';

  override async isAvailable(): Promise<boolean> {
    return environment.r2Images?.enabled === true;
  }

  override async store(input: StoreMediaObjectInput): Promise<StoredObject | StorageUnavailable> {
    if (!await this.isAvailable()) return 'UNAVAILABLE';

    this.assertPreparedImage(input);
    this.trace('request:start', {
      mediaId: input.mediaId,
      projectId: input.projectId,
    });

    let ticket: UploadTicket;
    try {
      const requested = await this.call({
        action: 'request-upload',
        projectId: input.projectId,
        mediaId: input.mediaId,
        entityId: input.entityId ?? null,
        documentId: input.documentId ?? null,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        variant: input.variant ?? 'original',
      });
      ticket = this.ticket(requested);
      this.trace('request:success', {
        mediaId: input.mediaId,
        intentId: ticket.intentId,
        contentType: ticket.contentType,
      });
    } catch (error) {
      this.traceFunctionError('request:error', error, {
        mediaId: input.mediaId,
        projectId: input.projectId,
      });
      throw this.stageFailure('REQUEST_UPLOAD_FAILED', error);
    }

    try {
      this.trace('put:start', {
        intentId: ticket.intentId,
        contentType: ticket.contentType,
        blobSize: input.file.size,
      });
      // This is a direct R2 PUT. It deliberately sends the final WebP Blob,
      // no FormData/JSON/base64 wrapper, and no Supabase credentials.
      const response = await transferFetch(ticket.uploadUrl, {
        method: 'PUT',
        mode: 'cors',
        credentials: 'omit',
        headers: { 'Content-Type': ticket.contentType },
        body: input.file,
      });
      if (!response.ok) {
        const technicalCode = await r2ErrorCode(response);
        const stage = response.status === 403 && technicalCode === 'SignatureDoesNotMatch'
          ? 'UPLOAD_SIGNATURE_MISMATCH'
          : 'R2_PUT_FAILED';
        this.trace('put:error', {
          intentId: ticket.intentId,
          status: response.status,
          technicalCode,
          contentType: ticket.contentType,
          blobSize: input.file.size,
        });
        await this.bestEffortCancel(ticket.intentId, 'r2_put_failed');
        throw new R2MediaUploadError(stage, messageFor(stage), response.status, technicalCode);
      }
      this.trace('put:success', {
        intentId: ticket.intentId,
        status: response.status,
      });
    } catch (error) {
      if (error instanceof R2MediaUploadError) throw error;
      this.trace('put:error', {
        intentId: ticket.intentId,
        technicalCode: fetchFailureCode(error),
        contentType: ticket.contentType,
        blobSize: input.file.size,
      });
      await this.bestEffortCancel(ticket.intentId, 'r2_cors_failed');
      throw new R2MediaUploadError(
        'R2_CORS_FAILED',
        messageFor('R2_CORS_FAILED'),
        undefined,
        fetchFailureCode(error),
      );
    }

    let completed: FunctionPayload;
    try {
      completed = await this.completeUpload(ticket.intentId);
    } catch (error) {
      throw this.stageFailure('COMPLETE_UPLOAD_FAILED', error);
    }
    if (!completed.objectKey || !completed.mimeType || !completed.sizeBytes) {
      throw new R2MediaUploadError('COMPLETE_UPLOAD_FAILED', messageFor('COMPLETE_UPLOAD_FAILED'));
    }
    this.trace('complete:success', {
      intentId: ticket.intentId,
      mediaId: completed.mediaId ?? input.mediaId,
    });

    return {
      storageProvider: 'R2',
      // Logical metadata label; the physical R2 bucket name remains secret.
      storageBucket: PROJECT_MEDIA_BUCKET,
      storagePath: null,
      objectKey: completed.objectKey,
      mimeType: completed.mimeType,
      sizeBytes: completed.sizeBytes,
      checksum: completed.checksum ?? null,
    };
  }

  override async resolveReadUrls(
    targets: readonly MediaStorageTarget[],
    expiresInSeconds: number,
  ): Promise<ReadonlyMap<string, string>> {
    if (!targets.length) return new Map();
    const ids = [...new Set(targets.map(target => target.id))];
    const urls = new Map<string, string>();
    // Match Scriptoria's media-storage MAX_READ_BATCH, for every consumer.
    // Sequential batches avoid an unbounded function fan-out on large projects.
    for (let offset = 0; offset < ids.length; offset += 100) {
      const payload = await this.call({
        action: 'read-urls',
        mediaIds: ids.slice(offset, offset + 100),
        expiresInSeconds,
      });
      for (const [id, url] of Object.entries(payload.urls ?? {})) urls.set(id, url);
    }
    return urls;
  }

  override async download(target: MediaStorageTarget): Promise<Blob | null> {
    const urls = await this.resolveReadUrls([target], 300);
    const url = urls.get(target.id);
    if (!url) return null;
    const response = await transferFetch(url);
    if (!response.ok) return null;
    return response.blob();
  }

  override async remove(target: MediaStorageTarget): Promise<boolean> {
    try {
      const payload = await this.call({ action: 'delete', mediaId: target.id });
      return payload.deleted === true;
    } catch {
      return false;
    }
  }

  /**
   * A failed browser PUT has no media_assets row yet. Cancel by the opaque
   * reservation id so a retry cannot leave a PENDING upload intent behind.
   */
  private async completeUpload(intentId: string): Promise<FunctionPayload> {
    for (let attempt = 1; attempt <= COMPLETE_UPLOAD_ATTEMPTS; attempt += 1) {
      this.trace('complete:start', { intentId, attempt });
      try {
        return await this.call({ action: 'complete-upload', intentId });
      } catch (error) {
        this.traceFunctionError('complete:error', error, { intentId, attempt });
        const mayRetry = functionErrorStatus(error) >= 500;
        if (mayRetry && attempt < COMPLETE_UPLOAD_ATTEMPTS) continue;

        const cancelled = await this.bestEffortCancel(intentId, 'complete_failed');
        if (!cancelled) {
          throw new MediaStorageFunctionError(
            'upload_cleanup_pending',
            messageFor('upload_cleanup_pending'),
            409,
            { error: 'upload_cleanup_pending' },
          );
        }
        throw error;
      }
    }
    throw new MediaStorageFunctionError('completion_failed', messageFor('COMPLETE_UPLOAD_FAILED'));
  }

  private async bestEffortCancel(
    intentId: string,
    reason: 'r2_put_failed' | 'r2_cors_failed' | 'complete_failed',
  ): Promise<boolean> {
    this.trace('cancel:start', { intentId });
    try {
      const result = await this.call({ action: 'cancel-upload', intentId, reason });
      this.trace('cancel:success', { intentId, cancelled: result.cancelled === true });
      return result.cancelled === true;
    } catch (error) {
      // The scheduled server cleanup remains the last-resort recovery path.
      this.traceFunctionError('cancel:error', error, { intentId });
      return false;
    }
  }

  private async call(body: Record<string, unknown>): Promise<FunctionPayload> {
    const { data, error } = await supabase.functions.invoke(FUNCTION_NAME, { body });
    if (error) {
      const payload = await functionErrorPayload(error) ?? {};
      throw this.failure(payload, 'function_error', functionResponseStatus(error));
    }
    const payload = (data ?? {}) as FunctionPayload;
    if (payload.error) throw this.failure(payload, payload.error);
    return payload;
  }

  private ticket(payload: FunctionPayload): UploadTicket {
    if (
      !payload.intentId || !payload.objectKey || !payload.uploadUrl ||
      !payload.contentType || !payload.expiresAt || Number.isNaN(Date.parse(payload.expiresAt))
    ) {
      throw this.failure(payload, 'storage_unavailable');
    }
    return {
      intentId: payload.intentId,
      uploadUrl: payload.uploadUrl,
      contentType: payload.contentType,
      expiresAt: payload.expiresAt,
    };
  }

  private assertPreparedImage(input: StoreMediaObjectInput): void {
    const declaredMime = normalizeMime(input.mimeType);
    const actualMime = normalizeMime(input.file.type);
    if (
      declaredMime !== 'image/webp' || actualMime !== declaredMime ||
      input.file.size !== input.sizeBytes || input.sizeBytes <= 0
    ) {
      throw new R2MediaUploadError('IMAGE_VALIDATION_FAILED', messageFor('IMAGE_VALIDATION_FAILED'));
    }
  }

  private stageFailure(stage: R2MediaUploadStage, error: unknown): R2MediaUploadError {
    const failure = error instanceof MediaStorageFunctionError ? error : null;
    const status = failure?.status ?? (functionErrorStatus(error) || undefined);
    return new R2MediaUploadError(
      stage,
      messageFor(stage),
      status,
      failure?.code ?? fetchFailureCode(error),
    );
  }

  private failure(payload: FunctionPayload, fallback: string, status?: number): MediaStorageFunctionError {
    const code = payload.error ?? fallback;
    return new MediaStorageFunctionError(
      code,
      payload.message ?? messageFor(code),
      status,
      safeFunctionErrorBody(payload),
    );
  }

  private trace(stage: string, detail: Record<string, unknown>): void {
    if (!environment.production) console.info(`[media-upload] ${stage}`, detail);
  }

  private traceFunctionError(
    stage: string,
    error: unknown,
    detail: Record<string, unknown>,
  ): void {
    const failure = error instanceof MediaStorageFunctionError ? error : null;
    this.trace(stage, {
      ...detail,
      status: failure?.status,
      body: failure?.body ?? { error: fetchFailureCode(error) },
    });
  }
}

async function functionErrorPayload(error: unknown): Promise<FunctionPayload | null> {
  const context = error && typeof error === 'object'
    ? (error as { context?: unknown }).context
    : null;
  if (!context || typeof (context as { json?: unknown }).json !== 'function') return null;
  try {
    return await (context as { json: () => Promise<FunctionPayload> }).json();
  } catch {
    return null;
  }
}

function functionResponseStatus(error: unknown): number | undefined {
  const context = error && typeof error === 'object'
    ? (error as { context?: unknown }).context
    : null;
  const status = context && typeof context === 'object'
    ? (context as { status?: unknown }).status
    : null;
  return typeof status === 'number' ? status : undefined;
}

function safeFunctionErrorBody(payload: FunctionPayload): Readonly<Record<string, unknown>> {
  const body: Record<string, unknown> = {};
  if (payload.error) body['error'] = payload.error;
  if (payload.message) body['message'] = payload.message;
  if (payload.reason) body['reason'] = payload.reason;
  if (payload.stage) body['stage'] = payload.stage;
  return body;
}

function functionErrorStatus(error: unknown): number {
  if (typeof error !== 'object' || error === null) return 0;
  const status = (error as { status?: unknown }).status;
  return typeof status === 'number' && Number.isFinite(status) ? status : 0;
}

async function r2ErrorCode(response: Response): Promise<string | undefined> {
  try {
    const body = await response.clone().text();
    const match = /<Code>([^<]{1,100})<\/Code>/iu.exec(body);
    return match?.[1] ?? undefined;
  } catch {
    return undefined;
  }
}

function normalizeMime(value: string): string {
  return value.split(';', 1)[0]?.trim().toLowerCase() ?? '';
}

function fetchFailureCode(error: unknown): string {
  return error instanceof Error && error.name ? error.name : 'network_error';
}

function withDevelopmentDiagnostic(
  message: string,
  stage: R2MediaUploadStage,
  status?: number,
  technicalCode?: string,
): string {
  if (environment.production) return message;
  return `${message} [${stage}${status ? ` HTTP ${status}` : ''}${technicalCode ? ` ${technicalCode}` : ''}]`;
}

function messageFor(code: string): string {
  const messages: Readonly<Record<string, string>> = {
    REQUEST_UPLOAD_FAILED: 'No se pudo preparar la autorizacion de subida.',
    R2_CORS_FAILED: 'El navegador no pudo comunicarse con R2 para subir la imagen.',
    R2_PUT_FAILED: 'R2 rechazo la subida de la imagen.',
    UPLOAD_SIGNATURE_MISMATCH: 'La autorizacion firmada de R2 no coincide con la subida.',
    COMPLETE_UPLOAD_FAILED: 'La imagen llego a R2, pero no pudo verificarse ni registrarse.',
    IMAGE_VALIDATION_FAILED: 'La imagen optimizada no coincide con el WebP autorizado.',
    storage_unavailable: 'R2 para imagenes aun no esta configurado.',
    quota_exceeded: 'No tienes mas espacios de imagen disponibles.',
    storage_quota_exceeded: 'Alcanzaste tu cuota de almacenamiento de imagenes.',
    storage_budget_exceeded: 'Scriptoria alcanzo el limite gratuito protegido de R2.',
    forbidden: 'No tienes permiso para administrar esta imagen.',
    rejected_content: 'El contenido real no coincide con una imagen permitida.',
    upload_expired: 'La autorizacion de subida vencio. Intentalo otra vez.',
    not_uploaded: 'R2 no encontro el objeto para completar la subida.',
    unknown_upload: 'La autorizacion de subida ya no esta disponible.',
    upload_cleanup_pending: 'La subida no se reintentara hasta liberar su autorizacion pendiente.',
  };
  return messages[code] ?? 'No fue posible completar la operacion de imagen en R2.';
}
