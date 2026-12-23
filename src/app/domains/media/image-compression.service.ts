import { Injectable } from '@angular/core';
import {
  CompressedImage,
  ImageCompressionOptions,
  ImageUploadProfile,
  IMAGE_UPLOAD_PROFILES,
  MAX_MEDIA_FILE_BYTES,
  MediaValidationError,
  SupportedImageMimeType,
  mediaExtension,
  validateImageFile,
} from './media.models';
import { PerformanceTelemetryService } from '../../core/performance-telemetry.service';

export const DEFAULT_IMAGE_COMPRESSION: ImageCompressionOptions = {
  maxWidth: 2048,
  maxHeight: 2048,
  quality: 0.82,
};

export interface ContainedImageDimensions {
  width: number;
  height: number;
  resized: boolean;
}

interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  dispose: () => void;
}

export function resolveCompressionOptions(options: Partial<ImageCompressionOptions> = {}): ImageCompressionOptions {
  const resolved = { ...DEFAULT_IMAGE_COMPRESSION, ...options };
  if (!Number.isFinite(resolved.maxWidth) || resolved.maxWidth <= 0 || resolved.maxWidth > 8192) {
    throw new MediaValidationError('El ancho máximo de compresión no es válido.');
  }
  if (!Number.isFinite(resolved.maxHeight) || resolved.maxHeight <= 0 || resolved.maxHeight > 8192) {
    throw new MediaValidationError('El alto máximo de compresión no es válido.');
  }
  if (!Number.isFinite(resolved.quality) || resolved.quality <= 0 || resolved.quality > 1) {
    throw new MediaValidationError('La calidad de compresión debe estar entre 0 y 1.');
  }
  return {
    maxWidth: Math.round(resolved.maxWidth),
    maxHeight: Math.round(resolved.maxHeight),
    quality: resolved.quality,
  };
}

export function calculateContainedDimensions(width: number, height: number, maxWidth: number, maxHeight: number): ContainedImageDimensions {
  if (![width, height, maxWidth, maxHeight].every(value => Number.isFinite(value) && value > 0)) {
    throw new MediaValidationError('Las dimensiones de la imagen no son válidas.');
  }
  const scale = Math.min(1, maxWidth / width, maxHeight / height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    resized: scale < 1,
  };
}

@Injectable({ providedIn: 'root' })
export class ImageCompressionService {
  constructor(private readonly telemetry: PerformanceTelemetryService) {}

  async compress(
    file: File,
    options: Partial<ImageCompressionOptions> = {},
    profile: ImageUploadProfile = 'project',
  ): Promise<CompressedImage> {
    const startedAt = performance.now();
    const sourceMimeType = await validateImageFile(file);
    const cap = IMAGE_UPLOAD_PROFILES[profile];
    const settings = resolveCompressionOptions({
      maxWidth: Math.min(cap.maxWidth, options.maxWidth ?? Number.POSITIVE_INFINITY),
      maxHeight: Math.min(cap.maxHeight, options.maxHeight ?? Number.POSITIVE_INFINITY),
      quality: Math.min(cap.quality, options.quality ?? 1),
    });
    const decoded = await this.decode(file);

    try {
      if (decoded.width * decoded.height > 80_000_000) {
        throw new MediaValidationError('La resolución de la imagen es demasiado grande para procesarla con seguridad.');
      }
      const base = calculateContainedDimensions(decoded.width, decoded.height, settings.maxWidth, settings.maxHeight);
      const encoded = await this.encodeWebpWithinBudget(decoded, base, settings.quality, file.size);
      if (!encoded) {
        throw new MediaValidationError('No fue posible convertir la imagen a WebP sin aumentar su tamaño ni superar 5 MB.');
      }
      const compressedFile = new File(
        [encoded.blob],
        replaceFileExtension(file.name, 'image/webp'),
        { type: 'image/webp', lastModified: Date.now() },
      );
      this.telemetry.record({
        metric: 'IMAGE_OPTIMIZATION',
        context: 'MEDIA',
        durationMs: performance.now() - startedAt,
        numericValue: compressedFile.size,
      });
      return {
        file: compressedFile,
        mimeType: 'image/webp',
        width: encoded.width,
        height: encoded.height,
        originalWidth: decoded.width,
        originalHeight: decoded.height,
        compressed: true,
      };
    } finally {
      decoded.dispose();
    }
  }

  private async decode(file: File): Promise<DecodedImage> {
    if (typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, dispose: () => bitmap.close() };
    }
    if (typeof document === 'undefined' || typeof Image === 'undefined') {
      throw new MediaValidationError('Este entorno no permite procesar imágenes.');
    }

    const objectUrl = URL.createObjectURL(file);
    return new Promise<DecodedImage>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve({
        source: image,
        width: image.naturalWidth,
        height: image.naturalHeight,
        dispose: () => URL.revokeObjectURL(objectUrl),
      });
      image.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new MediaValidationError('No fue posible leer la imagen.'));
      };
      image.src = objectUrl;
    });
  }

  private async encodeWebpWithinBudget(
    decoded: DecodedImage,
    base: ContainedImageDimensions,
    preferredQuality: number,
    sourceBytes: number,
  ): Promise<{ blob: Blob; width: number; height: number } | null> {
    const byteBudget = Math.min(sourceBytes, MAX_MEDIA_FILE_BYTES);
    const qualities = [...new Set([preferredQuality, 0.76, 0.68, 0.6, 0.52])];
    for (const scale of [1, 0.9, 0.8, 0.7]) {
      const width = Math.max(1, Math.round(base.width * scale));
      const height = Math.max(1, Math.round(base.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d', { alpha: true });
      if (!context) throw new MediaValidationError('Este dispositivo no permite procesar imágenes.');
      context.drawImage(decoded.source, 0, 0, width, height);
      for (const quality of qualities) {
        const blob = await this.canvasToBlob(canvas, quality);
        if (blob.size <= byteBudget) return { blob, width, height };
      }
    }
    return null;
  }

  private canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
    return new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(blob => {
        if (blob) resolve(blob);
        else reject(new MediaValidationError('No fue posible comprimir la imagen.'));
      }, 'image/webp', quality);
    });
  }
}

function replaceFileExtension(fileName: string, mimeType: SupportedImageMimeType): string {
  const base = fileName.replace(/\.[^.]+$/, '').trim() || 'scriptoria-image';
  return `${base}.${mediaExtension(mimeType)}`;
}
