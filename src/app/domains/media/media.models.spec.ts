import { describe, expect, it } from 'vitest';
import {
  MAX_MEDIA_FILE_BYTES,
  MAX_IMAGE_SOURCE_BYTES,
  MediaValidationError,
  buildMediaDownloadName,
  buildMediaStoragePath,
  detectImageMimeType,
  normalizeMediaTags,
  resolvePortraitByEntity,
  validateImageCandidate,
} from './media.models';
import type { MediaAssetWithUrl } from './media.models';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const PROJECT_ID = '22222222-2222-4222-8222-222222222222';
const ENTITY_ID = '33333333-3333-4333-8333-333333333333';
const FILE_ID = '44444444-4444-4444-8444-444444444444';

describe('media validation', () => {
  it('accepts supported sources that can be processed locally', () => {
    expect(validateImageCandidate({ name: 'portrait.webp', type: 'image/webp', size: 1024 })).toBe('image/webp');
    expect(() => validateImageCandidate({ name: 'animation.gif', type: 'image/gif', size: 1024 })).toThrow(MediaValidationError);
    expect(MAX_MEDIA_FILE_BYTES).toBe(5 * 1024 * 1024);
    expect(() => validateImageCandidate({ name: 'huge.jpg', type: 'image/jpeg', size: MAX_IMAGE_SOURCE_BYTES + 1 })).toThrow(/40 MB/);
  });

  it('detects supported formats by their binary signature', async () => {
    const jpeg = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])]);
    const png = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])]);
    const webp = new Blob([new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])]);
    expect(await detectImageMimeType(jpeg)).toBe('image/jpeg');
    expect(await detectImageMimeType(png)).toBe('image/png');
    expect(await detectImageMimeType(webp)).toBe('image/webp');
    expect(await detectImageMimeType(new Blob([new Uint8Array([1, 2, 3])]))).toBeNull();
  });
});

describe('media storage helpers', () => {
  it('builds the private path required by the storage policies', () => {
    expect(buildMediaStoragePath(USER_ID, PROJECT_ID, ENTITY_ID, FILE_ID, 'image/jpeg'))
      .toBe(`${USER_ID}/${PROJECT_ID}/${ENTITY_ID}/${FILE_ID}.jpg`);
    expect(() => buildMediaStoragePath('unsafe/path', PROJECT_ID, ENTITY_ID, FILE_ID, 'image/png')).toThrow(MediaValidationError);
  });

  it('normalizes and deduplicates tags without losing display casing', () => {
    expect(normalizeMediaTags([' Heroína ', 'heroína', '  Arco   final  ', '']))
      .toEqual(['Heroína', 'Arco final']);
  });

  it('creates a safe download name with the actual media extension', () => {
    expect(buildMediaDownloadName('Retrato: Éowyn', FILE_ID, 'image/webp')).toBe('Retrato-Eowyn.webp');
  });
});

describe('resolvePortraitByEntity', () => {
  const asset = (id: string, entityId: string | null, signedUrl: string) =>
    ({ id, entityId, signedUrl } as MediaAssetWithUrl);

  it('prefers the explicit cover over the entity gallery', () => {
    const portraits = resolvePortraitByEntity(
      [{ id: 'e1', coverMediaId: 'm2' }],
      [asset('m1', 'e1', 'first.webp'), asset('m2', 'e1', 'cover.webp')],
    );
    expect(portraits.get('e1')).toBe('cover.webp');
  });

  it('falls back to the first gallery asset when no cover was promoted', () => {
    const portraits = resolvePortraitByEntity(
      [{ id: 'e1', coverMediaId: null }],
      [asset('m1', 'e1', 'first.webp'), asset('m2', 'e1', 'second.webp')],
    );
    expect(portraits.get('e1')).toBe('first.webp');
  });

  it('ignores a cover id that no longer resolves, without losing the gallery', () => {
    const portraits = resolvePortraitByEntity(
      [{ id: 'e1', coverMediaId: 'deleted' }],
      [asset('m1', 'e1', 'first.webp')],
    );
    expect(portraits.get('e1')).toBe('first.webp');
  });

  it('leaves entities without any image unresolved so the fallback renders', () => {
    const portraits = resolvePortraitByEntity(
      [{ id: 'e1', coverMediaId: null }, { id: 'e2', coverMediaId: null }],
      [asset('m1', 'e2', 'only-e2.webp')],
    );
    expect(portraits.has('e1')).toBe(false);
    expect(portraits.get('e2')).toBe('only-e2.webp');
  });

  it('never borrows a project-level asset for an entity', () => {
    const portraits = resolvePortraitByEntity(
      [{ id: 'e1', coverMediaId: null }],
      [asset('m1', null, 'project-cover.webp')],
    );
    expect(portraits.size).toBe(0);
  });
});
