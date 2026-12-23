/** Physical image providers during the gradual Supabase Storage -> R2 move. */
export type MediaStorageProvider = 'SUPABASE' | 'R2';

export const MEDIA_VARIANTS = ['original', 'large', 'medium', 'thumbnail'] as const;
export type MediaVariant = typeof MEDIA_VARIANTS[number];

/**
 * Target widths are contracts only in O1. Variant generation belongs to O2.
 */
export const VARIANT_WIDTHS: Readonly<Record<MediaVariant, number | null>> = {
  original: null,
  large: 1600,
  medium: 800,
  thumbnail: 320,
};

/** Provider-neutral location used outside persistence adapters. */
export interface MediaStorageTarget {
  readonly id: string;
  readonly provider: MediaStorageProvider;
  readonly storagePath: string | null;
  readonly objectKey: string | null;
}

export interface StoreMediaObjectInput {
  readonly userId: string;
  readonly projectId: string;
  readonly mediaId: string;
  /** Existing private Supabase path, used by the safe fallback. */
  readonly storagePath: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly file: Blob;
  readonly entityId?: string | null;
  readonly documentId?: string | null;
  readonly variant?: MediaVariant;
}

export interface StoredObject {
  readonly storageProvider: MediaStorageProvider;
  /** Logical bucket label persisted as metadata; not a client credential. */
  readonly storageBucket: string;
  readonly storagePath: string | null;
  readonly objectKey: string | null;
  readonly sizeBytes: number;
  readonly mimeType: string;
  /** SHA-256 of the verified object when the provider can calculate it. */
  readonly checksum?: string | null;
}

/** Historical image-upload shape retained for schema compatibility. */
export interface UploadTicket {
  readonly uploadUrl: string;
  readonly objectKey: string;
  readonly contentType: string;
  readonly expiresAt: Date;
}

export interface RequestUploadInput {
  readonly projectId: string;
  readonly mediaId: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly variant?: MediaVariant;
}

export type StorageUnavailable = 'UNAVAILABLE' | 'QUOTA' | 'FORBIDDEN';

/**
 * Physical-provider strategy. Both implementations keep their buckets private.
 */
export abstract class MediaProviderStorageAdapter {
  abstract readonly provider: MediaStorageProvider;
  abstract isAvailable(): Promise<boolean>;
  abstract store(input: StoreMediaObjectInput): Promise<StoredObject | StorageUnavailable>;
  abstract resolveReadUrls(
    targets: readonly MediaStorageTarget[],
    expiresInSeconds: number,
  ): Promise<ReadonlyMap<string, string>>;
  abstract download(target: MediaStorageTarget): Promise<Blob | null>;
  abstract remove(target: MediaStorageTarget): Promise<boolean>;

  async removeMany(targets: readonly MediaStorageTarget[]): Promise<readonly MediaStorageTarget[]> {
    const outcomes = await Promise.all(targets.map(async target => ({
      target,
      removed: await this.remove(target),
    })));
    return outcomes.filter(outcome => !outcome.removed).map(outcome => outcome.target);
  }
}

/**
 * Application boundary for images only.
 *
 * Premium project files use PremiumFileStoragePort and never cross this port.
 */
export abstract class MediaStoragePort {
  abstract store(input: StoreMediaObjectInput): Promise<StoredObject>;
  abstract resolveReadUrls(
    targets: readonly MediaStorageTarget[],
    expiresInSeconds?: number,
  ): Promise<ReadonlyMap<string, string>>;
  abstract download(target: MediaStorageTarget): Promise<Blob>;
  abstract remove(target: MediaStorageTarget): Promise<boolean>;
  /** Returns only the objects that could not be removed. */
  abstract removeMany(targets: readonly MediaStorageTarget[]): Promise<readonly MediaStorageTarget[]>;
}

export function isStorageUnavailable(
  value: StoredObject | StorageUnavailable,
): value is StorageUnavailable {
  return typeof value === 'string';
}
