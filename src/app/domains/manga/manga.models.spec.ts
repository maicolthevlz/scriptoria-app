import { describe, expect, it } from 'vitest';
import {
  EMPTY_MANGA_PANEL,
  defaultMangaMetadata,
  mergeMangaMetadata,
  nextMangaDocumentType,
  panelPreviewLines,
  readMangaPageMetadata,
  readMangaPanelMetadata,
} from './manga.models';

describe('manga models', () => {
  it('recorre la jerarquía narrativa completa', () => {
    expect(nextMangaDocumentType(null)).toBe('ARC');
    expect(nextMangaDocumentType('ARC')).toBe('VOLUME');
    expect(nextMangaDocumentType('VOLUME')).toBe('CHAPTER');
    expect(nextMangaDocumentType('CHAPTER')).toBe('PAGE');
    expect(nextMangaDocumentType('PAGE')).toBe('PANEL');
    expect(nextMangaDocumentType('PANEL')).toBeNull();
  });

  it('normaliza metadatos incompletos de viñeta sin compartir arreglos', () => {
    const panel = readMangaPanelMetadata({ manga: { dialogue: 'Hola', characterIds: ['a', 'a', 2], placeId: '' } });
    expect(panel).toEqual({ ...EMPTY_MANGA_PANEL, dialogue: 'Hola', characterIds: ['a'] });
    panel.characterIds.push('b');
    expect(EMPTY_MANGA_PANEL.characterIds).toEqual([]);
  });

  it('conserva metadatos ajenos al guardar datos manga', () => {
    expect(mergeMangaMetadata({ source: 'import', manga: { legacy: true } }, { ...EMPTY_MANGA_PANEL, action: 'Corre' }))
      .toEqual({ source: 'import', manga: { legacy: true, ...EMPTY_MANGA_PANEL, action: 'Corre' } });
  });

  it('crea páginas numeradas y descarta números inválidos', () => {
    expect(readMangaPageMetadata(defaultMangaMetadata('PAGE', 2)).pageNumber).toBe(3);
    expect(readMangaPageMetadata({ manga: { pageNumber: -4 } }).pageNumber).toBeNull();
  });

  it('genera una previsualización compacta solo con contenido', () => {
    expect(panelPreviewLines({ ...EMPTY_MANGA_PANEL, visualDescription: 'Plano de la ciudad', dialogue: 'Llegamos', soundEffects: 'BUM' }))
      .toEqual(['Plano de la ciudad', '“Llegamos”', 'SFX: BUM']);
  });
});
