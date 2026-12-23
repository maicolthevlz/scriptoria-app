import {uiText} from '../../shared/i18n/ui-locale';
import { DocumentType } from '../documents/document.models';

export type MangaDocumentType = Extract<
  DocumentType,
  'ARC' | 'VOLUME' | 'CHAPTER' | 'PAGE' | 'PANEL'
>;

export type MangaImageCategory = 'STORYBOARD' | 'PAGE_DRAFT' | 'PAGE_FINAL';

/**
 * La jerarquía real que Scriptoria ya usa para manga/cómic.
 *
 * No se introduce ISSUE ni ningún tipo documental nuevo aquí: Comic puede
 * presentar "Número" a nivel UX sin forzar una migración del modelo.
 */
export const MANGA_HIERARCHY: readonly MangaDocumentType[] = [
  'ARC',
  'VOLUME',
  'CHAPTER',
  'PAGE',
  'PANEL',
] as const;

export const MANGA_TYPE_LABELS: Record<
  MangaDocumentType,
  { singular: string; plural: string }
> = {
  ARC: { singular: 'arco', get plural(){return uiText("Arcos");} },
  VOLUME: { singular: 'volumen', get plural(){return uiText("Volúmenes");} },
  CHAPTER: { get singular(){return uiText("capítulo");}, get plural(){return uiText("Capítulos");} },
  PAGE: { get singular(){return uiText("página");}, get plural(){return uiText("Páginas");} },
  PANEL: { get singular(){return uiText("viñeta");}, get plural(){return uiText("Viñetas");} },
};

/**
 * Presets de UI.
 *
 * Los campos siguen siendo `string`: estos arrays no cambian el contrato
 * persistido ni requieren migración. Solo evitan strings dispersos por las
 * pantallas y permiten ofrecer una experiencia de estudio más especializada.
 */
export const MANGA_SHOT_PRESETS = [
  'Gran plano general',
  'Plano general',
  'Plano entero',
  'Plano americano',
  'Plano medio',
  'Primer plano',
  'Primerísimo primer plano',
  'Plano detalle',
  'Otro',
] as const;

export const MANGA_ANGLE_PRESETS = [
  'Normal',
  'Picado',
  'Contrapicado',
  'Cenital',
  'Nadir',
  'Holandés',
  'POV',
  'Otro',
] as const;

export const MANGA_PAGE_LAYOUT_PRESETS = [
  'Libre',
  '1 viñeta',
  '2 viñetas',
  '3 viñetas',
  '4 viñetas',
  '5 viñetas',
  '6 viñetas',
  'Splash page',
  'Doble página',
  'Otro',
] as const;

export const MANGA_PACING_PRESETS = [
  'Lento',
  'Equilibrado',
  'Dinámico',
] as const;

export interface MangaPanelMetadata {
  visualDescription: string;
  characterIds: string[];
  placeId: string | null;
  action: string;
  shot: string;
  angle: string;
  dialogue: string;
  thought: string;
  narration: string;
  soundEffects: string;
  background: string;
  lighting: string;
}

export interface MangaPageMetadata {
  pageNumber: number | null;
  layout: string;
  pacing: string;
  productionNotes: string;
}

export const EMPTY_MANGA_PANEL: MangaPanelMetadata = {
  visualDescription: '',
  characterIds: [],
  placeId: null,
  action: '',
  shot: '',
  angle: '',
  dialogue: '',
  thought: '',
  narration: '',
  soundEffects: '',
  background: '',
  lighting: '',
};

export const EMPTY_MANGA_PAGE: MangaPageMetadata = {
  pageNumber: null,
  layout: '',
  pacing: '',
  productionNotes: '',
};

/**
 * Devuelve el siguiente nivel permitido dentro de la jerarquía.
 *
 * null -> ARC -> VOLUME -> CHAPTER -> PAGE -> PANEL -> null
 */
export function nextMangaDocumentType(
  parentType: MangaDocumentType | null,
): MangaDocumentType | null {
  if (parentType === null) {
    return 'ARC';
  }

  const index = MANGA_HIERARCHY.indexOf(parentType);

  return index >= 0 && index < MANGA_HIERARCHY.length - 1
    ? MANGA_HIERARCHY[index + 1]
    : null;
}

export function isMangaDocumentType(
  value: unknown,
): value is MangaDocumentType {
  return (
    typeof value === 'string' &&
    (MANGA_HIERARCHY as readonly string[]).includes(value)
  );
}

/**
 * Metadata inicial compatible con la estructura existente.
 *
 * La numeración de página parte de la posición visual del documento. No
 * introduce IDs, contratos ni estructuras paralelas.
 */
export function defaultMangaMetadata(
  type: MangaDocumentType,
  position = 0,
): Record<string, unknown> {
  if (type === 'PAGE') {
    return {
      manga: {
        ...EMPTY_MANGA_PAGE,
        pageNumber: Math.max(1, Math.floor(position) + 1),
      },
    };
  }

  if (type === 'PANEL') {
    return {
      manga: {
        ...EMPTY_MANGA_PANEL,
        characterIds: [],
      },
    };
  }

  return { manga: {} };
}

/**
 * Lee metadata de viñeta de forma tolerante.
 *
 * Nunca devuelve referencias al array original de metadata y normaliza strings
 * para que una ficha parcialmente antigua no rompa el nuevo estudio.
 */
export function readMangaPanelMetadata(
  metadata: Record<string, unknown>,
): MangaPanelMetadata {
  const manga = asObject(metadata['manga']);

  return {
    visualDescription: text(manga['visualDescription']),
    characterIds: stringList(manga['characterIds']),
    placeId: nullableText(manga['placeId']),
    action: text(manga['action']),
    shot: text(manga['shot']),
    angle: text(manga['angle']),
    dialogue: text(manga['dialogue']),
    thought: text(manga['thought']),
    narration: text(manga['narration']),
    soundEffects: text(manga['soundEffects']),
    background: text(manga['background']),
    lighting: text(manga['lighting']),
  };
}

/**
 * Lee metadata de página sin exigir migración.
 *
 * Aceptamos también números serializados como string porque pueden existir
 * registros históricos/forms que los hayan persistido así.
 */
export function readMangaPageMetadata(
  metadata: Record<string, unknown>,
): MangaPageMetadata {
  const manga = asObject(metadata['manga']);

  return {
    pageNumber: positiveIntegerOrNull(manga['pageNumber']),
    layout: text(manga['layout']),
    pacing: text(manga['pacing']),
    productionNotes: text(manga['productionNotes']),
  };
}

/**
 * Mezcla únicamente la rama `manga` y conserva el resto de metadata del
 * NarrativeDocument.
 */
export function mergeMangaMetadata(
  metadata: Record<string, unknown>,
  manga: MangaPanelMetadata | MangaPageMetadata,
): Record<string, unknown> {
  return {
    ...metadata,
    manga: {
      ...asObject(metadata['manga']),
      ...manga,
      // Evita reutilizar por referencia un array editable desde el formulario.
      ...('characterIds' in manga
        ? { characterIds: [...manga.characterIds] }
        : {}),
    },
  };
}

/**
 * Resumen corto para cards/listas de viñetas.
 *
 * El orden prioriza información visual y narrativa. El workspace puede seguir
 * haciendo `.slice(0, 2)` cuando solo necesita dos líneas.
 */
export function panelPreviewLines(
  panel: MangaPanelMetadata,
): string[] {
  return [
    panel.visualDescription,
    panel.action,
    panel.dialogue && `“${panel.dialogue}”`,
    panel.thought && `Pensamiento: ${panel.thought}`,
    panel.narration && `Narración: ${panel.narration}`,
    panel.soundEffects && `SFX: ${panel.soundEffects}`,
  ].filter((value): value is string => Boolean(value?.trim()));
}

/**
 * True cuando existe contenido narrativo/visual suficiente para mostrar una
 * previsualización útil de la viñeta.
 */
export function hasMangaPanelContent(
  panel: MangaPanelMetadata,
): boolean {
  return panelPreviewLines(panel).length > 0 ||
    Boolean(
      panel.placeId ||
      panel.characterIds.length ||
      panel.shot.trim() ||
      panel.angle.trim() ||
      panel.background.trim() ||
      panel.lighting.trim(),
    );
}

/**
 * Devuelve un número de página seguro para UI cuando no existe uno explícito.
 * No modifica metadata: es solo presentación.
 */
export function mangaPageDisplayNumber(
  metadata: Record<string, unknown>,
  fallbackIndex: number,
): number {
  return readMangaPageMetadata(metadata).pageNumber ??
    Math.max(1, Math.floor(fallbackIndex) + 1);
}

function asObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function nullableText(value: unknown): string | null {
  const valueText = text(value);
  return valueText || null;
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const normalized = value
    .filter((item): item is string => typeof item === 'string')
    .map(item => item.trim())
    .filter(Boolean);

  return [...new Set(normalized)];
}

function positiveIntegerOrNull(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return Math.floor(value);
  }

  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);

    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.floor(parsed);
    }
  }

  return null;
}