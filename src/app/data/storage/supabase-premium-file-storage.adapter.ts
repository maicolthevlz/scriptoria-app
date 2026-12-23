import { Injectable } from '@angular/core';

import { supabase } from '../../core/services';
import {
  PremiumFileStorageError,
  PremiumFileUploadTicket,
  PremiumStorageUsage,
  ProjectFile,
  ProjectFileStatus,
  MAX_PROJECT_FILE_BYTES,
} from '../../domains/files/premium-file-storage.models';
import { PremiumFileStoragePort } from '../../domains/files/premium-file-storage.port';

const FUNCTION_NAME = 'premium-file-storage';

interface ProjectFileRow {
  id: string;
  project_id: string | null;
  filename: string;
  file_extension: string;
  mime_type: string;
  size_bytes: number;
  status: string;
  created_at: string;
  completed_at: string | null;
}

interface FunctionPayload {
  error?: string;
  message?: string;
  fileId?: string;
  intentId?: string;
  uploadUrl?: string;
  contentType?: string;
  expiresAt?: string;
  url?: string;
  file?: ProjectFileRow;
  deleted?: boolean;
}

@Injectable({ providedIn: 'root' })
export class SupabasePremiumFileStorageAdapter extends PremiumFileStoragePort {
  override async list(projectId: string): Promise<readonly ProjectFile[]> {
    const { data, error } = await supabase
      .from('project_files')
      .select('id,project_id,filename,file_extension,mime_type,size_bytes,status,created_at,completed_at')
      .eq('project_id', projectId)
      .eq('status', 'AVAILABLE')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return ((data ?? []) as ProjectFileRow[]).map(mapProjectFile);
  }

  override async usage(): Promise<PremiumStorageUsage | null> {
    const { data, error } = await supabase
      .from('my_premium_storage_usage')
      .select('used_bytes,quota_bytes')
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return {
      usedBytes: Number((data as { used_bytes: number }).used_bytes ?? 0),
      quotaBytes: Number((data as { quota_bytes: number }).quota_bytes ?? 0),
    };
  }

  override async upload(projectId: string, file: File): Promise<ProjectFile> {
    if (file.size > MAX_PROJECT_FILE_BYTES) {
      throw new PremiumFileStorageError('file_too_large', 'El archivo supera el limite de 5 MB.');
    }
    if (file.type.toLowerCase().startsWith('image/')) {
      throw new PremiumFileStorageError(
        'images_not_allowed',
        'Las imagenes usan un flujo independiente y no se pueden subir como archivos Premium.',
      );
    }

    const request = await this.call({
      action: 'request-upload',
      projectId,
      filename: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
    });
    const ticket = this.ticket(request);

    let uploaded = false;
    try {
      const response = await fetch(ticket.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': ticket.contentType },
        body: file,
      });
      uploaded = response.ok;
    } catch {
      uploaded = false;
    }

    if (!uploaded) {
      await this.bestEffortDelete(ticket.fileId);
      throw new PremiumFileStorageError('upload_failed', 'No fue posible subir el archivo.');
    }

    const completed = await this.call({
      action: 'complete-upload',
      intentId: ticket.intentId,
    });
    if (!completed.file) {
      await this.bestEffortDelete(ticket.fileId);
      throw this.errorFrom(completed, 'completion_failed');
    }
    return mapProjectFile(completed.file);
  }

  override async downloadUrl(fileId: string): Promise<string> {
    const response = await this.call({ action: 'read-url', fileId });
    if (!response.url) throw this.errorFrom(response, 'download_unavailable');
    return response.url;
  }

  override async download(fileId: string): Promise<Blob> {
    const response = await fetch(await this.downloadUrl(fileId));
    if (!response.ok) {
      throw new PremiumFileStorageError('download_failed', 'No fue posible descargar el archivo.');
    }
    return response.blob();
  }

  override async remove(fileId: string): Promise<void> {
    const response = await this.call({ action: 'delete', fileId });
    if (!response.deleted) throw this.errorFrom(response, 'delete_failed');
  }

  private ticket(payload: FunctionPayload): PremiumFileUploadTicket {
    if (
      !payload.fileId || !payload.intentId || !payload.uploadUrl ||
      !payload.contentType || !payload.expiresAt
    ) {
      throw this.errorFrom(payload, 'storage_unavailable');
    }
    return {
      fileId: payload.fileId,
      intentId: payload.intentId,
      uploadUrl: payload.uploadUrl,
      contentType: payload.contentType,
      expiresAt: new Date(payload.expiresAt),
    };
  }

  private async bestEffortDelete(fileId: string): Promise<void> {
    try {
      await this.call({ action: 'delete', fileId });
    } catch {
      // The server-side cleanup job still owns every abandoned intent.
    }
  }

  private async call(body: Record<string, unknown>): Promise<FunctionPayload> {
    try {
      const { data, error } = await supabase.functions.invoke(FUNCTION_NAME, { body });
      if (error) {
        const payload = await functionErrorPayload(error);
        throw this.errorFrom(payload ?? {}, 'function_error');
      }
      const payload = (data ?? {}) as FunctionPayload;
      if (payload.error) throw this.errorFrom(payload, payload.error);
      return payload;
    } catch (error) {
      if (error instanceof PremiumFileStorageError) throw error;
      throw new PremiumFileStorageError('storage_unavailable', 'El almacenamiento Premium no esta disponible.');
    }
  }

  private errorFrom(payload: FunctionPayload, fallbackCode: string): PremiumFileStorageError {
    const code = payload.error ?? fallbackCode;
    return new PremiumFileStorageError(code, payload.message ?? messageFor(code));
  }
}

function mapProjectFile(row: ProjectFileRow): ProjectFile {
  if (!row.project_id) throw new Error('Project file is no longer attached to a project.');
  return {
    id: row.id,
    projectId: row.project_id,
    filename: row.filename,
    extension: row.file_extension,
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes),
    status: row.status as ProjectFileStatus,
    createdAt: new Date(row.created_at),
    completedAt: row.completed_at ? new Date(row.completed_at) : null,
  };
}

async function functionErrorPayload(error: unknown): Promise<FunctionPayload | null> {
  const context = error !== null && typeof error === 'object'
    ? (error as { context?: unknown }).context
    : null;
  if (!context || typeof (context as { json?: unknown }).json !== 'function') return null;
  try {
    return await (context as { json: () => Promise<FunctionPayload> }).json();
  } catch {
    return null;
  }
}

function messageFor(code: string): string {
  const messages: Readonly<Record<string, string>> = {
    premium_required: 'Necesitas Premium para subir archivos nuevos.',
    quota_exceeded: 'Alcanzaste tu cuota de archivos Premium.',
    images_not_allowed: 'Las imagenes no se admiten en el almacenamiento de archivos.',
    storage_unavailable: 'El almacenamiento Premium aun no esta configurado.',
    forbidden: 'No tienes permiso para acceder a este archivo.',
    not_found: 'El archivo ya no existe.',
  };
  return messages[code] ?? 'No fue posible completar la operacion de almacenamiento.';
}
