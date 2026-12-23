import {uiText} from '../../shared/i18n/ui-locale';
/**
 * The `@` / `/` / `#` writing surface.
 *
 * References are stored as editor nodes carrying an `entityId`, never as raw
 * text. Renaming María to Mariana therefore changes what the reference *reads*
 * without changing what it *points at* — the whole reason this layer exists.
 */

/* ══════════════════════════════════════════════════════════════════
   Reference kinds
   ══════════════════════════════════════════════════════════════════ */

/**
 * Reference kinds the writing surface understands.
 *
 * These are presentation-level kinds. They are deliberately NOT the persisted
 * discriminator: what gets stored is the project's own `entities.type_key`,
 * so a project that renames or adds a type keeps working without a migration.
 */
export const REFERENCE_KINDS = [
  'CHARACTER',
  'LOCATION',
  'OBJECT',
  'CREATURE',
  'CONCEPT',
  // Reserved. Already routable, not yet offered in the `@` menu.
  'EVENT',
  'FACTION',
  'LORE',
  'CHAPTER',
  'PROJECT',
] as const;

export type ReferenceKind = typeof REFERENCE_KINDS[number];

/** Kinds the `@` menu offers today. The rest are wired but not surfaced. */
export const ACTIVE_REFERENCE_KINDS: readonly ReferenceKind[] = [
  'CHARACTER',
  'LOCATION',
  'OBJECT',
  'EVENT',
  'FACTION',
  'LORE',
  'CREATURE',
  'CONCEPT',
];

/**
 * Presentation kind → the project's real `entities.type_key`.
 *
 * The brief asks for `LOCATION`; this repository has always called that type
 * `PLACE`, and the whole worldbuilding module is built on it. Mapping here was
 * the compatible choice — introducing a second `LOCATION` type would have
 * split places across two modules and orphaned existing data.
 */
const KIND_TO_TYPE_KEY: Readonly<Record<ReferenceKind, string>> = {
  CHARACTER: 'CHARACTER',
  LOCATION: 'PLACE',
  OBJECT: 'OBJECT',
  CREATURE: 'CREATURE',
  CONCEPT: 'CONCEPT',
  EVENT: 'EVENT',
  FACTION: 'ORGANIZATION',
  LORE: 'LORE',
  CHAPTER: 'CHAPTER',
  PROJECT: 'PROJECT',
};

const TYPE_KEY_TO_KIND: ReadonlyMap<string, ReferenceKind> = new Map(
  [...Object.entries(KIND_TO_TYPE_KEY).map(([kind, typeKey]) => [typeKey, kind as ReferenceKind] as const), ['FACTION','FACTION'] as const, ['NOTE','LORE'] as const],
);

export function typeKeyForKind(kind: ReferenceKind): string {
  return KIND_TO_TYPE_KEY[kind];
}

/**
 * A project may define its own types (`CUSTOM_*`). Those are still referenceable
 * — they simply present as OBJECT rather than being rejected.
 */
export function kindForTypeKey(typeKey: string): ReferenceKind {
  return TYPE_KEY_TO_KIND.get(typeKey) ?? 'OBJECT';
}

export const REFERENCE_KIND_LABELS: Readonly<Record<ReferenceKind, string>> = {
  get CHARACTER(){return uiText("Personaje");},
  get LOCATION(){return uiText("Lugar");},
  get OBJECT(){return uiText("Objeto");},
  get CREATURE(){return uiText("Criatura");},
  get CONCEPT(){return uiText("Concepto");},
  get EVENT(){return uiText("Evento");},
  get FACTION(){return uiText("Facción");},
  get LORE(){return uiText("Lore");},
  get CHAPTER(){return uiText("Capítulo");},
  get PROJECT(){return uiText("Proyecto");},
};

export const REFERENCE_KIND_ICONS: Readonly<Record<ReferenceKind, string>> = {
  CHARACTER: 'scr-character',
  LOCATION: 'scr-place',
  OBJECT: 'scr-object',
  CREATURE: 'scr-object',
  CONCEPT: 'book-open',
  EVENT: 'calendar',
  FACTION: 'scr-organization',
  LORE: 'book-open',
  CHAPTER: 'file-text',
  PROJECT: 'folder',
};

/* ══════════════════════════════════════════════════════════════════
   References
   ══════════════════════════════════════════════════════════════════ */

/**
 * One `@` reference as it lives inside a chapter.
 *
 * `displayText` is a snapshot for offline rendering only. Whenever the entity
 * is resolvable, its current name wins — that is what keeps a renamed entity
 * correct everywhere it was ever mentioned.
 */
export interface EntityReference {
  readonly entityId: string;
  readonly entityType: ReferenceKind;
  /** The project's own type key, preserved so custom types survive a round trip. */
  readonly typeKey: string;
  readonly displayText: string;
}

/** A reference plus where it sits, for "jump to the exact mention". */
export interface PositionedEntityReference extends EntityReference {
  /** ProseMirror document position. Absent for references read off the server. */
  readonly position: number | null;
}

/** What the `@` menu renders for one candidate. */
export interface ReferenceCandidate {
  readonly entityId: string;
  readonly name: string;
  /** Otras formas de nombrarla. Solo las usa el emparejador de menciones. */
  readonly aliases?: readonly string[];
  readonly kind: ReferenceKind;
  readonly typeKey: string;
  readonly summary: string;
  /** Signed thumbnail URL. Null renders the type glyph instead. */
  readonly thumbnailUrl: string | null;
  readonly recentOrder?: number;
  readonly usageCount?: number;
}

export const MAX_SUGGESTIONS = 8;

/**
 * Accent- and case-insensitive fold.
 *
 * Spanish writers type `maria` and expect `María`. Matching on the raw string
 * would make the feature feel broken in its own primary language.
 */
export function foldForSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/gu, '')
    .toLocaleLowerCase('es');
}

/**
 * Ranks candidates for a query. Prefix beats word-start beats substring, so
 * typing `@mar` puts María above "Comarca de Mar".
 */
export function rankCandidates(
  candidates: readonly ReferenceCandidate[],
  query: string,
  limit = MAX_SUGGESTIONS,
): ReferenceCandidate[] {
  const folded = foldForSearch(query.trim());
  const scored: { candidate: ReferenceCandidate; score: number }[] = [];
  for (const candidate of candidates) {
    let score = folded ? -1 : 0;
    for(const form of [candidate.name,...(candidate.aliases??[])]) {
      const name=foldForSearch(form);
      const match=name.startsWith(folded)?0:name.split(/[^\p{L}\p{M}\p{N}]+/u).some(word=>word.startsWith(folded))?1:name.includes(folded)?2:-1;
      if(match>=0&&(score<0||match<score))score=match;
    }
    if (score >= 0) scored.push({ candidate, score });
  }

  scored.sort((first, second) => {
    if (first.score !== second.score) return first.score - second.score;
    const recent=(second.candidate.recentOrder??0)-(first.candidate.recentOrder??0);
    if(recent)return recent;
    const frequent=(second.candidate.usageCount??0)-(first.candidate.usageCount??0);
    if(frequent)return frequent;
    return first.candidate.name.localeCompare(second.candidate.name, 'es', { sensitivity: 'base' });
  });

  return scored.slice(0, limit).map(entry => entry.candidate);
}

/* ══════════════════════════════════════════════════════════════════
   `#` tags
   ══════════════════════════════════════════════════════════════════ */

export interface ProjectTag {
  readonly id: string;
  readonly projectId: string;
  readonly slug: string;
  readonly label: string;
  readonly color: string | null;
}

/** Mirrors the `slug ~ '^[a-z0-9][a-z0-9-]{0,48}$'` check in SQL. */
export const MAX_TAG_LENGTH = 49;
export const MAX_TAGS_PER_DOCUMENT = 50;

/**
 * `#Plot Twist!` → `plot-twist`. Returns '' when nothing usable survives, which
 * callers treat as "not a tag" rather than creating an empty one.
 */
export function slugifyTag(value: string): string {
  return foldForSearch(value)
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '')
    .slice(0, MAX_TAG_LENGTH);
}

export function isValidTagSlug(slug: string): boolean {
  return /^[a-z0-9][a-z0-9-]{0,48}$/u.test(slug);
}

/* ══════════════════════════════════════════════════════════════════
   `/` commands
   ══════════════════════════════════════════════════════════════════ */

export type SlashCommandId =
  | 'CHARACTER'
  | 'LOCATION'
  | 'OBJECT'
  | 'IMAGE'
  | 'NOTE'
  | 'ASSISTANT'
  | 'SCENE'
  | 'DIVIDER';

export interface SlashCommand {
  readonly id: SlashCommandId;
  readonly label: string;
  readonly hint: string;
  readonly icon: string;
  /** Words the command also answers to, so `/foto` finds `/imagen`. */
  readonly keywords: readonly string[];
}

export const SLASH_COMMANDS: readonly SlashCommand[] = [
  {
    id: 'CHARACTER',
    get label(){return uiText("Personaje");},
    get hint(){return uiText("Menciona o crea un personaje");},
    icon: 'scr-character',
    keywords: ['personaje', 'character', 'quien'],
  },
  {
    id: 'LOCATION',
    get label(){return uiText("Lugar");},
    get hint(){return uiText("Menciona o crea un lugar");},
    icon: 'scr-place',
    keywords: ['lugar', 'sitio', 'location', 'donde'],
  },
  {
    id: 'OBJECT',
    get label(){return uiText("Objeto");},
    get hint(){return uiText("Menciona o crea un objeto");},
    icon: 'scr-object',
    keywords: ['objeto', 'item', 'cosa', 'arma'],
  },
  {
    id: 'IMAGE',
    get label(){return uiText("Imagen");},
    get hint(){return uiText("Añade una imagen al capítulo (máx. 3)");},
    icon: 'image',
    keywords: ['imagen', 'foto', 'ilustracion', 'image'],
  },
  {
    id: 'NOTE',
    get label(){return uiText("Nota");},
    get hint(){return uiText("Escribe una nota al margen");},
    icon: 'sticky-note',
    keywords: ['nota', 'note', 'recordatorio'],
  },
  {
    id: 'ASSISTANT',
    get label(){return uiText("Asistente");},
    get hint(){return uiText("Ideas, revisión o continuación con IA");},
    icon: 'sparkles',
    keywords: ['asistente', 'ia', 'gemini', 'idea', 'revisar', 'continuar'],
  },
  {
    id: 'SCENE',
    get label(){return uiText("Escena");},
    get hint(){return uiText("Abre una escena nueva");},
    icon: 'clapperboard',
    keywords: ['escena', 'scene'],
  },
  {
    id: 'DIVIDER',
    get label(){return uiText("Separador");},
    get hint(){return uiText("Inserta un corte visual");},
    icon: 'minus',
    keywords: ['separador', 'divider', 'corte', 'linea'],
  },
];

export function rankCommands(query: string): SlashCommand[] {
  const folded = foldForSearch(query.trim());
  if (!folded) return [...SLASH_COMMANDS];
  return SLASH_COMMANDS.filter(command =>
    foldForSearch(command.label).startsWith(folded) ||
    command.keywords.some(keyword => keyword.startsWith(folded)),
  );
}

/* ══════════════════════════════════════════════════════════════════
   Reading references back out of a saved chapter
   ══════════════════════════════════════════════════════════════════ */

interface EditorNode {
  type?: string;
  attrs?: Record<string, unknown>;
  content?: EditorNode[];
  text?:string;
  marks?:{type?:string;attrs?:Record<string,unknown>}[];
}

/**
 * Walks stored TipTap JSON and collects every `@` reference.
 *
 * Iterative rather than recursive: a deeply nested document from an import
 * should not be able to blow the stack during an autosave.
 */
export function collectReferences(content: unknown): EntityReference[] {
  const found = new Map<string, EntityReference>();
  for (const node of walk(content)) {
    for(const mark of node.marks??[]){
      if(mark.type!=='narrativeReference')continue;
      const entityId=typeof mark.attrs?.['entityId']==='string'?mark.attrs['entityId']:'';
      const typeKey=typeof mark.attrs?.['typeKey']==='string'?mark.attrs['typeKey']:'CHARACTER';
      if(entityId&&!found.has(entityId))found.set(entityId,{entityId,typeKey,entityType:kindForTypeKey(typeKey),displayText:node.text??''});
    }
    if (node.type !== 'entityReference') continue;
    const attrs = node.attrs ?? {};
    const entityId = typeof attrs['entityId'] === 'string' ? attrs['entityId'] : '';
    if (!entityId) continue;
    const typeKey = typeof attrs['typeKey'] === 'string' && attrs['typeKey']
      ? attrs['typeKey']
      : 'CHARACTER';
    // First occurrence wins; a chapter linking the same entity twice is still
    // one relationship.
    if (found.has(entityId)) continue;
    found.set(entityId, {
      entityId,
      entityType: kindForTypeKey(typeKey),
      typeKey,
      displayText: typeof attrs['label'] === 'string' ? attrs['label'] : '',
    });
  }
  return [...found.values()];
}

/** Same walk for `#` tags, deduplicated by slug. */
export function collectTags(content: unknown): { slug: string; label: string }[] {
  const found = new Map<string, string>();
  for (const node of walk(content)) {
    if (node.type !== 'projectTag') continue;
    const attrs = node.attrs ?? {};
    const slug = typeof attrs['slug'] === 'string' ? attrs['slug'] : '';
    if (!slug || !isValidTagSlug(slug) || found.has(slug)) continue;
    const label = typeof attrs['label'] === 'string' && attrs['label'].trim()
      ? attrs['label'].trim().slice(0, 50)
      : slug;
    found.set(slug, label);
  }
  return [...found.entries()]
    .slice(0, MAX_TAGS_PER_DOCUMENT)
    .map(([slug, label]) => ({ slug, label }));
}

/**
 * Depth-first walk in document order.
 *
 * Iterative rather than recursive so a deeply nested imported document cannot
 * overflow the stack during an autosave. Children are pushed in reverse so
 * they pop back in reading order — order is what decides which tags survive
 * the `MAX_TAGS_PER_DOCUMENT` cap.
 */
function* walk(content: unknown): Generator<EditorNode> {
  if (!content || typeof content !== 'object') return;
  const stack: EditorNode[] = [content as EditorNode];
  while (stack.length) {
    const node = stack.pop()!;
    yield node;
    const children = node.content;
    if (!Array.isArray(children)) continue;
    for (let index = children.length - 1; index >= 0; index--) {
      const child = children[index];
      if (child && typeof child === 'object') stack.push(child);
    }
  }
}
