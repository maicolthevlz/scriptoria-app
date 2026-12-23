export type SpecializedStructureKind =
  | 'PANEL'
  | 'CLIFFHANGER'
  | 'AUDIO_CUE'
  | 'MUSIC'
  | 'SFX'
  | 'PRODUCTION_NOTE'
  | 'TRANSITION';

export interface SpecializedStructureItem {
  readonly id: string;
  readonly kind: SpecializedStructureKind;
  readonly title: string;
  readonly detail: string;
  readonly timing: string;
}

export interface CreatedStructureItem {
  readonly item: SpecializedStructureItem;
  readonly nextSequence: number;
}

const STRUCTURE_KINDS = new Set<SpecializedStructureKind>([
  'PANEL',
  'CLIFFHANGER',
  'AUDIO_CUE',
  'MUSIC',
  'SFX',
  'PRODUCTION_NOTE',
  'TRANSITION',
]);

const MAX_ITEMS = 120;

export function normalizeSpecializedStructureItems(value: unknown): readonly SpecializedStructureItem[] {
  if (!Array.isArray(value)) return [];

  const usedIds = new Set<string>();
  const normalized: SpecializedStructureItem[] = [];
  for (const candidate of value.slice(0, MAX_ITEMS)) {
    const item = asRecord(candidate);
    const kind = item['kind'];
    const id = cleanText(item['id'], 80);
    if (!id || usedIds.has(id) || !isStructureKind(kind)) continue;

    usedIds.add(id);
    normalized.push({
      id,
      kind,
      title: cleanText(item['title'], 120),
      detail: cleanText(item['detail'], 1200),
      timing: cleanText(item['timing'], 24),
    });
  }
  return normalized;
}

export function createSpecializedStructureItem(
  items: readonly SpecializedStructureItem[],
  nextSequence: number | undefined,
  kind: SpecializedStructureKind,
  defaults: Partial<Pick<SpecializedStructureItem, 'title' | 'detail' | 'timing'>> = {},
): CreatedStructureItem {
  const usedIds = new Set(items.map(item => item.id));
  let sequence = Math.max(1, Math.floor(nextSequence ?? items.length + 1));
  let id = `${kind.toLowerCase()}-${sequence}`;
  while (usedIds.has(id)) {
    sequence += 1;
    id = `${kind.toLowerCase()}-${sequence}`;
  }

  return {
    item: {
      id,
      kind,
      title: cleanText(defaults.title, 120),
      detail: cleanText(defaults.detail, 1200),
      timing: cleanText(defaults.timing, 24),
    },
    nextSequence: sequence + 1,
  };
}

export function moveSpecializedStructureItem(
  items: readonly SpecializedStructureItem[],
  index: number,
  offset: -1 | 1,
): readonly SpecializedStructureItem[] {
  const target = index + offset;
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) return items;
  const next = [...items];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export function updateSpecializedStructureItem(
  items: readonly SpecializedStructureItem[],
  index: number,
  patch: Partial<Pick<SpecializedStructureItem, 'title' | 'detail' | 'timing'>>,
): readonly SpecializedStructureItem[] {
  if (index < 0 || index >= items.length) return items;
  return items.map((item, itemIndex) => itemIndex === index
    ? {
        ...item,
        ...(patch.title !== undefined ? { title: cleanText(patch.title, 120) } : {}),
        ...(patch.detail !== undefined ? { detail: cleanText(patch.detail, 1200) } : {}),
        ...(patch.timing !== undefined ? { timing: cleanText(patch.timing, 24) } : {}),
      }
    : item);
}

export function removeSpecializedStructureItem(
  items: readonly SpecializedStructureItem[],
  index: number,
): readonly SpecializedStructureItem[] {
  if (index < 0 || index >= items.length) return items;
  return items.filter((_, itemIndex) => itemIndex !== index);
}

function isStructureKind(value: unknown): value is SpecializedStructureKind {
  return typeof value === 'string' && STRUCTURE_KINDS.has(value as SpecializedStructureKind);
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function cleanText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}
