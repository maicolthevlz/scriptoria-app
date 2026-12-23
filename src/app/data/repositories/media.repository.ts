import {
  MediaAsset,
  MediaAssetWithUrl,
  MediaDownload,
  MediaListQuery,
  ReorderMediaInput,
  UpdateMediaMetadataInput,
  UploadMediaInput,
} from '../../domains/media/media.models';
import { CharacterImageAllowance } from '../../domains/media/character-media-quota';

export abstract class MediaRepository {
  abstract list(query: MediaListQuery): Promise<MediaAssetWithUrl[]>;
  /** Server-calculated quota; only relevant to the CHARACTER media workspace. */
  abstract characterImageAllowance(projectId: string): Promise<CharacterImageAllowance>;
  abstract upload(input: UploadMediaInput): Promise<MediaAsset>;
  abstract updateMetadata(input: UpdateMediaMetadataInput): Promise<MediaAsset>;
  abstract reorder(input: ReorderMediaInput): Promise<void>;
  abstract download(projectId: string, mediaId: string): Promise<MediaDownload>;
  abstract delete(projectId: string, mediaId: string): Promise<void>;
  abstract setCover(projectId: string, entityId: string, mediaId: string | null): Promise<void>;
  abstract setProjectVisual(projectId: string, kind: 'cover' | 'representative', mediaId: string | null): Promise<void>;
}
