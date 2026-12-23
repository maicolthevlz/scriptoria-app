import {
  SpecializedStructureItem,
  normalizeSpecializedStructureItems,
} from './specialized-editor-structure';

export interface SpecializedEditorState {
  readonly activeTab?: string;
  readonly activeTool?: string;
  readonly pov?: string;
  readonly location?: string;
  readonly moment?: string;
  readonly dateContext?: string;
  readonly act?: string;
  readonly selectedPanel?: number;
  readonly panelSpacing?: 'TIGHT' | 'NORMAL' | 'AIRY';
  readonly audioUrl?: string;
  readonly bpm?: number;
  readonly songKey?: string;
  readonly songMood?: string;
  readonly sequenceItems?: readonly SpecializedStructureItem[];
  readonly nextSequence?: number;
  readonly sequenceInitialized?: boolean;
}

const STATE_KEY = 'specializedEditor';

/** Reads only supported primitive values so malformed document metadata stays harmless. */
export function readSpecializedEditorState(
  metadata: Record<string, unknown> | null | undefined,
): SpecializedEditorState {
  const stored = object(metadata?.[STATE_KEY]);
  const audioUrl = text(stored['audioUrl']) || text(metadata?.['audioUrl']);
  const bpm = number(stored['bpm']);
  const selectedPanel = number(stored['selectedPanel']);
  const nextSequence = number(stored['nextSequence']);
  const panelSpacing = stored['panelSpacing'];
  const sequenceItems = normalizeSpecializedStructureItems(stored['sequenceItems']);

  return {
    ...optionalText('activeTab', stored['activeTab']),
    ...optionalText('activeTool', stored['activeTool']),
    ...optionalText('pov', stored['pov']),
    ...optionalText('location', stored['location']),
    ...optionalText('moment', stored['moment']),
    ...optionalText('dateContext', stored['dateContext']),
    ...optionalText('act', stored['act']),
    ...(selectedPanel !== null ? { selectedPanel: Math.max(0, Math.floor(selectedPanel)) } : {}),
    ...(panelSpacing === 'TIGHT' || panelSpacing === 'NORMAL' || panelSpacing === 'AIRY'
      ? { panelSpacing }
      : {}),
    ...(audioUrl ? { audioUrl } : {}),
    ...(bpm !== null ? { bpm: Math.max(1, Math.min(400, bpm)) } : {}),
    ...optionalText('songKey', stored['songKey']),
    ...optionalText('songMood', stored['songMood']),
    ...(sequenceItems.length ? { sequenceItems } : {}),
    ...(nextSequence !== null ? { nextSequence: Math.max(1, Math.floor(nextSequence)) } : {}),
    ...(stored['sequenceInitialized'] === true ? { sequenceInitialized: true } : {}),
  };
}

/** Keeps format-local controls namespaced while preserving the established audio URL contract. */
export function writeSpecializedEditorState(
  metadata: Record<string, unknown> | null | undefined,
  state: SpecializedEditorState,
): Record<string, unknown> {
  const normalized = readSpecializedEditorState({ [STATE_KEY]: state });
  return {
    ...(metadata ?? {}),
    [STATE_KEY]: normalized,
    ...(normalized.audioUrl ? { audioUrl: normalized.audioUrl } : {}),
  };
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, 500) : '';
}

function number(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function optionalText<Key extends keyof SpecializedEditorState>(
  key: Key,
  value: unknown,
): Partial<Pick<SpecializedEditorState, Key>> {
  const result = text(value);
  return result ? { [key]: result } as Partial<Pick<SpecializedEditorState, Key>> : {};
}
