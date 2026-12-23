import {uiText} from '../../shared/i18n/ui-locale';
import { MediaStorageProvider, MediaVariant } from './media-storage.port';
export const PROJECT_MEDIA_BUCKET = 'project-media' as const;

/** Maximum size of every image object persisted in R2. */
export const MAX_MEDIA_FILE_BYTES = 5 * 1024 * 1024;
/** Local decode guard; the source is never uploaded and must become <= 5 MiB. */
export const MAX_IMAGE_SOURCE_BYTES = 40 * 1024 * 1024;
export const MAX_MEDIA_TAGS = 30;
export const MAX_MEDIA_TAG_LENGTH = 50;

export const SUPPORTED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export type SupportedImageMimeType =
  typeof SUPPORTED_IMAGE_MIME_TYPES[number];

export const MEDIA_CATEGORIES = [
  'PROJECT_COVER',
  'PROJECT_IMAGE',
  'PROFILE',
  'FULL_BODY',
  'FACE',
  'SIDE_VIEW',
  'EXPRESSION',
  'OUTFIT',
  'TRANSFORMATION',
  'AGE_STAGE',
  'SKETCH',
  'REFERENCE',
  'COLOR_PALETTE',
  'WEAPON',
  'OBJECT',
  'SCENE',
  'MAP',
  'EXTERIOR',
  'INTERIOR',
  'STORYBOARD',
  'PAGE_DRAFT',
  'PAGE_FINAL',
  'OTHER',
] as const;

export type MediaCategory =
  typeof MEDIA_CATEGORIES[number];

export type MediaCategoryGroup =
  | 'PROJECT'
  | 'CHARACTER'
  | 'WORLD'
  | 'PRODUCTION'
  | 'REFERENCE'
  | 'OTHER';

export interface MediaCategoryDefinition {
  id: MediaCategory;
  label: string;
  shortLabel: string;
  description: string;
  group: MediaCategoryGroup;
}

export const MEDIA_CATEGORY_GROUP_LABELS:
  Readonly<Record<MediaCategoryGroup, string>> = {
    get PROJECT(){return uiText("Proyecto");},
    get CHARACTER(){return uiText("Personajes");},
    get WORLD(){return uiText("Mundo");},
    get PRODUCTION(){return uiText("Producción");},
    get REFERENCE(){return uiText("Referencias");},
    get OTHER(){return uiText("Otros");},
  };

export const MEDIA_CATEGORY_DEFINITIONS:
  readonly MediaCategoryDefinition[] = [
    {
      id: 'PROJECT_COVER',
      get label(){return uiText("Portada del proyecto");},
      shortLabel: 'Portada',
      get description(){return uiText("Imagen principal utilizada como identidad visual del proyecto.");},
      group: 'PROJECT',
    },
    {
      id: 'PROJECT_IMAGE',
      get label(){return uiText("Imagen del proyecto");},
      shortLabel: 'Proyecto',
      get description(){return uiText("Arte general, banners y material visual del proyecto.");},
      group: 'PROJECT',
    },
    {
      id: 'PROFILE',
      get label(){return uiText("Perfil");},
      shortLabel: 'Perfil',
      get description(){return uiText("Vista de perfil o retrato principal de un personaje.");},
      group: 'CHARACTER',
    },
    {
      id: 'FULL_BODY',
      get label(){return uiText("Cuerpo completo");},
      shortLabel: 'Cuerpo',
      get description(){return uiText("Diseño completo, silueta y proporciones del personaje.");},
      group: 'CHARACTER',
    },
    {
      id: 'FACE',
      get label(){return uiText("Rostro");},
      shortLabel: 'Rostro',
      get description(){return uiText("Detalles faciales y rasgos reconocibles.");},
      group: 'CHARACTER',
    },
    {
      id: 'SIDE_VIEW',
      get label(){return uiText("Vista lateral");},
      shortLabel: 'Lateral',
      get description(){return uiText("Referencia lateral del personaje, objeto o escenario.");},
      group: 'CHARACTER',
    },
    {
      id: 'EXPRESSION',
      get label(){return uiText("Expresión");},
      shortLabel: 'Expresión',
      get description(){return uiText("Gestos, emociones y lenguaje facial.");},
      group: 'CHARACTER',
    },
    {
      id: 'OUTFIT',
      get label(){return uiText("Vestuario");},
      shortLabel: 'Vestuario',
      get description(){return uiText("Ropa, uniformes, accesorios y variaciones de atuendo.");},
      group: 'CHARACTER',
    },
    {
      id: 'TRANSFORMATION',
      get label(){return uiText("Transformación");},
      shortLabel: 'Transformación',
      get description(){return uiText("Cambios físicos, formas alternativas y evoluciones.");},
      group: 'CHARACTER',
    },
    {
      id: 'AGE_STAGE',
      get label(){return uiText("Etapa de edad");},
      shortLabel: 'Edad',
      get description(){return uiText("Diseño del personaje en diferentes momentos de su vida.");},
      group: 'CHARACTER',
    },
    {
      id: 'SKETCH',
      get label(){return uiText("Boceto");},
      shortLabel: 'Boceto',
      get description(){return uiText("Exploraciones tempranas, pruebas y conceptos sin terminar.");},
      group: 'REFERENCE',
    },
    {
      id: 'REFERENCE',
      get label(){return uiText("Referencia");},
      shortLabel: 'Referencia',
      get description(){return uiText("Material de inspiración y apoyo visual.");},
      group: 'REFERENCE',
    },
    {
      id: 'COLOR_PALETTE',
      get label(){return uiText("Paleta de color");},
      shortLabel: 'Paleta',
      get description(){return uiText("Colores clave para mantener coherencia visual.");},
      group: 'REFERENCE',
    },
    {
      id: 'WEAPON',
      get label(){return uiText("Arma");},
      shortLabel: 'Arma',
      get description(){return uiText("Diseños de armas, herramientas ofensivas y equipo.");},
      group: 'WORLD',
    },
    {
      id: 'OBJECT',
      get label(){return uiText("Objeto");},
      shortLabel: 'Objeto',
      get description(){return uiText("Artefactos, utilería y objetos importantes para la historia.");},
      group: 'WORLD',
    },
    {
      id: 'SCENE',
      get label(){return uiText("Escena");},
      shortLabel: 'Escena',
      get description(){return uiText("Momentos narrativos, composiciones y atmósferas.");},
      group: 'WORLD',
    },
    {
      id: 'MAP',
      get label(){return uiText("Mapa");},
      shortLabel: 'Mapa',
      get description(){return uiText("Mapas del mundo, ciudades, rutas y localizaciones.");},
      group: 'WORLD',
    },
    {
      id: 'EXTERIOR',
      get label(){return uiText("Exterior");},
      shortLabel: 'Exterior',
      get description(){return uiText("Fachadas, paisajes y espacios abiertos.");},
      group: 'WORLD',
    },
    {
      id: 'INTERIOR',
      get label(){return uiText("Interior");},
      shortLabel: 'Interior',
      get description(){return uiText("Habitaciones, edificios y espacios cerrados.");},
      group: 'WORLD',
    },
    {
      id: 'STORYBOARD',
      get label(){return uiText("Storyboard");},
      shortLabel: 'Storyboard',
      get description(){return uiText("Secuencias visuales para planear escenas y ritmo.");},
      group: 'PRODUCTION',
    },
    {
      id: 'PAGE_DRAFT',
      get label(){return uiText("Borrador de página");},
      shortLabel: 'Borrador',
      get description(){return uiText("Composición preliminar de páginas, viñetas o paneles.");},
      group: 'PRODUCTION',
    },
    {
      id: 'PAGE_FINAL',
      get label(){return uiText("Página final");},
      shortLabel: 'Página final',
      get description(){return uiText("Página terminada o arte listo para publicación.");},
      group: 'PRODUCTION',
    },
    {
      id: 'OTHER',
      get label(){return uiText("Otro");},
      shortLabel: 'Otro',
      get description(){return uiText("Contenido visual que no pertenece a otra categoría.");},
      group: 'OTHER',
    },
  ];

export const PROJECT_GALLERY_CATEGORIES:
  readonly MediaCategoryDefinition[] =
  MEDIA_CATEGORY_DEFINITIONS.filter(
    definition =>
      definition.id !== 'PROJECT_COVER' &&
      definition.id !== 'PROJECT_IMAGE',
  );

const MEDIA_CATEGORY_LOOKUP =
  new Map<MediaCategory, MediaCategoryDefinition>(
    MEDIA_CATEGORY_DEFINITIONS.map(
      definition => [definition.id, definition],
    ),
  );

export interface ImageCompressionOptions {
  maxWidth: number;
  maxHeight: number;
  quality: number;
}

export interface CompressedImage {
  file: File;
  mimeType: SupportedImageMimeType;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  compressed: boolean;
}

export type ImageUploadProfile = 'avatar' | 'cover' | 'project' | 'thumbnail';

export const IMAGE_UPLOAD_PROFILES: Readonly<Record<ImageUploadProfile, ImageCompressionOptions>> = {
  avatar: { maxWidth: 640, maxHeight: 640, quality: 0.8 },
  cover: { maxWidth: 1600, maxHeight: 2400, quality: 0.82 },
  project: { maxWidth: 1920, maxHeight: 1920, quality: 0.8 },
  thumbnail: { maxWidth: 480, maxHeight: 480, quality: 0.72 },
};

export function imageProfileForMediaCategory(
  category: MediaCategory | undefined,
): Extract<ImageUploadProfile, 'avatar' | 'cover' | 'project'> {
  if (category === 'PROJECT_COVER') return 'cover';
  if (category === 'PROFILE' || category === 'FACE') return 'avatar';
  return 'project';
}

/** Metadata only; derived binary variants live in the selected provider. */
export interface MediaVariantAsset {
  readonly objectKey: string;
  readonly mimeType: string;
  readonly width: number;
  readonly height: number;
  readonly sizeBytes: number;
  readonly checksum?: string | null;
}

export type MediaVariantMap = Partial<Record<MediaVariant, MediaVariantAsset>>;

export interface MediaAsset {
  id: string;
  projectId: string;
  entityId: string | null;
  documentId: string | null;
  storageBucket: typeof PROJECT_MEDIA_BUCKET;
  /**
   * Dónde viven los bytes. Scriptoria usa dos proveedores a la vez mientras
   * dura la migración a R2; la regla para filas antiguas está en
   * `resolveStorageLocator`, no repartida por el código.
   */
  storageProvider: MediaStorageProvider;
  /** Ruta en Supabase Storage. Nula cuando el archivo vive en R2. */
  storagePath: string | null;
  /** Clave en R2. Nula cuando el archivo vive en Supabase. */
  objectKey: string | null;
  /** Suma de verificación del original, cuando se conoce. */
  checksum: string | null;
  /** References to optimized derivatives; O1 defines the model, O2 creates them. */
  variants: MediaVariantMap;
  mimeType: SupportedImageMimeType;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  title: string | null;
  description: string | null;
  category: MediaCategory;
  altText: string | null;
  artistName: string | null;
  sourceUrl: string | null;
  copyrightNote: string | null;
  storyDate: string | null;
  sortOrder: number;
  tags: string[];
  metadata: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

export interface MediaAssetWithUrl extends MediaAsset {
  signedUrl: string;
  signedUrlExpiresAt: Date;
}

/**
 * Resolves one portrait per entity from a project-wide media read.
 *
 * `coverMediaId` wins when it points at a real asset. Otherwise the entity's
 * own first asset is used, so a portrait that was uploaded but never promoted
 * to cover still shows instead of falling back to a placeholder. Assets are
 * expected in `sort_order` then `created_at` order, which is what
 * `MediaRepository.list` returns.
 */
export function resolvePortraitByEntity(
  entities: readonly { readonly id: string; readonly coverMediaId: string | null }[],
  assets: readonly MediaAssetWithUrl[],
): Map<string, string> {
  const byMediaId = new Map(assets.map(asset => [asset.id, asset] as const));
  const firstByEntity = new Map<string, MediaAssetWithUrl>();
  for (const asset of assets) {
    if (asset.entityId && !firstByEntity.has(asset.entityId)) {
      firstByEntity.set(asset.entityId, asset);
    }
  }

  const resolved = new Map<string, string>();
  for (const entity of entities) {
    const cover = entity.coverMediaId ? byMediaId.get(entity.coverMediaId) : undefined;
    const asset = cover ?? firstByEntity.get(entity.id);
    if (asset) resolved.set(entity.id, asset.signedUrl);
  }
  return resolved;
}

export interface MediaListQuery {
  projectId: string;
  entityId?: string;
  /** Fetches media for a visible entity page without loading the entire project gallery. */
  entityIds?: readonly string[];
  documentId?: string;
  /** Restricts the result to assets that belong directly to the project. */
  projectLevelOnly?: boolean;
  category?: MediaCategory;
  signedUrlExpiresInSeconds?: number;
}

/**
 * Metadata produced by the client-side optimizer before an upload is sent.
 *
 * Keeping this beside the optimized file lets the offline queue persist a
 * <= 5 MiB WebP and replay it without decoding and recompressing it again on
 * Android. The remote repository still validates the bytes before trusting
 * this metadata.
 */
export interface PreparedMediaUpload {
  originalFileName: string;
  originalMimeType: SupportedImageMimeType;
  originalSizeBytes: number;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  compressed: boolean;
}

export interface UploadMediaInput {
  /** Stable client id used to make an offline retry idempotent. */
  mediaId?: string;
  projectId: string;
  entityId?: string;
  /** Associates the image with a structured document (page, panel, chapter, and so on). */
  documentId?: string;
  /** UUID used as the private storage folder when the asset is project-level. */
  contextId?: string;
  file: File;
  title?: string;
  description?: string;
  category?: MediaCategory;
  altText?: string;
  artistName?: string;
  sourceUrl?: string;
  copyrightNote?: string;
  storyDate?: string;
  tags?: readonly string[];
  metadata?: Record<string, unknown>;
  imageProfile?: ImageUploadProfile;
  compression?: Partial<ImageCompressionOptions>;
  /** Internal hand-off from the offline-aware adapter after optimization. */
  prepared?: PreparedMediaUpload;
  /** Display-only durable state; every remote upload rechecks server permission. */
  unlockState?: 'pending_unlock' | 'unlocked';
  profileAvatar?: boolean;
}

export interface UpdateMediaMetadataInput {
  projectId: string;
  mediaId: string;
  title?: string | null;
  description?: string | null;
  category?: MediaCategory;
  altText?: string | null;
  artistName?: string | null;
  sourceUrl?: string | null;
  copyrightNote?: string | null;
  storyDate?: string | null;
  tags?: readonly string[];
}

export interface ReorderMediaInput {
  projectId: string;
  entityId?: string;
  documentId?: string;
  orderedMediaIds: readonly string[];
}

export interface MediaDownload {
  blob: Blob;
  fileName: string;
}

export interface ImageCandidate {
  name: string;
  type: string;
  size: number;
}

export class MediaValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MediaValidationError';
  }
}

export function mediaCategoryDefinition(
  value: MediaCategory,
): MediaCategoryDefinition {
  return (
    MEDIA_CATEGORY_LOOKUP.get(value) ??
    MEDIA_CATEGORY_LOOKUP.get('OTHER')!
  );
}

export function mediaCategoryLabel(
  value: MediaCategory,
): string {
  return mediaCategoryDefinition(value).label;
}

export function mediaCategoryDescription(
  value: MediaCategory,
): string {
  return mediaCategoryDefinition(value).description;
}

export function isSupportedImageMimeType(
  value: string,
): value is SupportedImageMimeType {
  return (
    SUPPORTED_IMAGE_MIME_TYPES as readonly string[]
  ).includes(value);
}

export function isMediaCategory(
  value: string,
): value is MediaCategory {
  return (
    MEDIA_CATEGORIES as readonly string[]
  ).includes(value);
}

export function validateImageCandidate(
  candidate: ImageCandidate,
): SupportedImageMimeType {
  if (!candidate.name.trim()) {
    throw new MediaValidationError(
      'La imagen debe tener un nombre de archivo.',
    );
  }

  if (!isSupportedImageMimeType(candidate.type)) {
    throw new MediaValidationError(
      'Solo se permiten imágenes JPEG, PNG y WebP.',
    );
  }

  if (
    !Number.isFinite(candidate.size) ||
    candidate.size <= 0
  ) {
    throw new MediaValidationError(
      'La imagen está vacía.',
    );
  }

  if (candidate.size > MAX_IMAGE_SOURCE_BYTES) {
    throw new MediaValidationError(
      'La imagen original supera el límite local de procesamiento de 40 MB.',
    );
  }

  return candidate.type;
}

export async function detectImageMimeType(
  blob: Blob,
): Promise<SupportedImageMimeType | null> {
  const bytes =
    new Uint8Array(
      await blob.slice(0, 12).arrayBuffer(),
    );

  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return 'image/jpeg';
  }

  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}

export async function validateImageFile(
  file: File,
): Promise<SupportedImageMimeType> {
  const declaredType =
    validateImageCandidate(file);

  const detectedType =
    await detectImageMimeType(file);

  if (!detectedType) {
    throw new MediaValidationError(
      'El archivo no contiene una imagen JPEG, PNG o WebP válida.',
    );
  }

  if (detectedType !== declaredType) {
    throw new MediaValidationError(
      'El contenido de la imagen no coincide con su tipo de archivo.',
    );
  }

  return detectedType;
}

export function normalizeMediaTags(
  values: readonly string[],
): string[] {
  const result: string[] = [];
  const seen = new Set<string>();

  for (const value of values) {
    const tag =
      value.trim().replace(/\s+/g, ' ');

    if (!tag) {
      continue;
    }

    if (tag.length > MAX_MEDIA_TAG_LENGTH) {
      throw new MediaValidationError(
        `Cada etiqueta puede tener máximo ${MAX_MEDIA_TAG_LENGTH} caracteres.`,
      );
    }

    const identity =
      tag.toLocaleLowerCase('es');

    if (seen.has(identity)) {
      continue;
    }

    if (result.length >= MAX_MEDIA_TAGS) {
      throw new MediaValidationError(
        `Puedes guardar máximo ${MAX_MEDIA_TAGS} etiquetas.`,
      );
    }

    seen.add(identity);
    result.push(tag);
  }

  return result;
}

export function parseMediaTagInput(
  value: string,
): string[] {
  return normalizeMediaTags(
    value
      .split(',')
      .map(tag => tag.trim()),
  );
}

export function mediaTagsFromMetadata(
  metadata: Record<string, unknown>,
): string[] {
  const value = metadata['tags'];

  if (!Array.isArray(value)) {
    return [];
  }

  const strings =
    value.filter(
      (tag): tag is string =>
        typeof tag === 'string',
    );

  try {
    return normalizeMediaTags(strings);
  } catch {
    return strings
      .map(tag => tag.trim())
      .filter(Boolean)
      .slice(0, MAX_MEDIA_TAGS);
  }
}

export function mediaExtension(
  mimeType: SupportedImageMimeType,
): 'jpg' | 'png' | 'webp' {
  if (mimeType === 'image/jpeg') {
    return 'jpg';
  }

  if (mimeType === 'image/png') {
    return 'png';
  }

  return 'webp';
}

export function formatMediaFileSize(
  sizeBytes: number,
): string {
  if (
    !Number.isFinite(sizeBytes) ||
    sizeBytes <= 0
  ) {
    return uiText("0 B");
  }

  if (sizeBytes < 1024) {
    return uiText("{p0} B", {p0: (Math.round(sizeBytes))});
  }

  const kilobytes = sizeBytes / 1024;

  if (kilobytes < 1024) {
    return uiText("{p0} KB", {p0: (kilobytes.toFixed(
      kilobytes >= 100 ? 0 : 1,
    ))});
  }

  const megabytes = kilobytes / 1024;

  return uiText("{p0} MB", {p0: (megabytes.toFixed(
    megabytes >= 10 ? 1 : 2,
  ))});
}

export function mediaResolutionLabel(
  asset: Pick<MediaAsset, 'width' | 'height'>,
): string {
  if (!asset.width || !asset.height) {
    return uiText("Resolución no disponible");
  }

  return uiText("{p0} × {p1} px", {p0: (asset.width), p1: (asset.height)});
}

export function mediaAspectRatioLabel(
  asset: Pick<MediaAsset, 'width' | 'height'>,
): string {
  if (!asset.width || !asset.height) {
    return uiText("Proporción desconocida");
  }

  const divisor =
    greatestCommonDivisor(
      asset.width,
      asset.height,
    );

  return `${asset.width / divisor}:${asset.height / divisor}`;
}

export function mediaDisplayTitle(
  asset: Pick<MediaAsset, 'title' | 'id'>,
): string {
  return (
    asset.title?.trim() ||
    `Imagen ${asset.id.slice(0, 8)}`
  );
}

export function mediaAssetSearchText(
  asset: Pick<
    MediaAsset,
    | 'title'
    | 'description'
    | 'altText'
    | 'artistName'
    | 'category'
    | 'tags'
  >,
): string {
  return [
    asset.title,
    asset.description,
    asset.altText,
    asset.artistName,
    mediaCategoryLabel(asset.category),
    ...asset.tags,
  ]
    .filter(
      (value): value is string =>
        typeof value === 'string' &&
        Boolean(value.trim()),
    )
    .join(' ')
    .toLocaleLowerCase('es');
}

export function assertMediaUuid(
  value: string,
  label: string,
): void {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      .test(value)
  ) {
    throw new MediaValidationError(
      `${label} no es un identificador válido.`,
    );
  }
}

export function buildMediaStoragePath(
  userId: string,
  projectId: string,
  contextId: string,
  fileId: string,
  mimeType: SupportedImageMimeType,
): string {
  assertMediaUuid(userId, 'El usuario');
  assertMediaUuid(projectId, 'El proyecto');
  assertMediaUuid(contextId, 'El contexto');
  assertMediaUuid(fileId, 'El archivo');

  return [
    userId,
    projectId,
    contextId,
    `${fileId}.${mediaExtension(mimeType)}`,
  ].join('/');
}

export function buildMediaDownloadName(
  title: string | null,
  id: string,
  mimeType: SupportedImageMimeType,
): string {
  const base =
    (title ?? `scriptoria-${id}`)
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 100) ||
    `scriptoria-${id}`;

  return `${base}.${mediaExtension(mimeType)}`;
}

function greatestCommonDivisor(
  first: number,
  second: number,
): number {
  let a = Math.abs(first);
  let b = Math.abs(second);

  while (b !== 0) {
    [a, b] = [b, a % b];
  }

  return a || 1;
}
