import {uiText} from '../../shared/i18n/ui-locale';
/**
 * Story Cards: tablero manual de momentos importantes por proyecto.
 *
 * DECISIÓN ANTI-DUPLICACIÓN (exigida por spec): Plot ya tiene `StoryBeat`
 * (hilos, causalidad, documentos, setup/payoff, Story Compiler). Las Story
 * Cards son OTRA cosa a propósito: fichas libres sin hilo, sin causalidad
 * y sin análisis — el escritor las crea y ordena a mano. Por eso aquí NO
 * hay SETUP/PAYOFF (viven en beats: SETUP/PROMISE/FULFILLMENT) ni
 * threadId/documentId. Puente futuro (no construido): promover card a beat.
 */

export type StoryCardType =
  | 'MOMENTO_CLAVE'
  | 'GIRO'
  | 'CONFLICTO'
  | 'REVELACION'
  | 'FINAL'
  | 'PISTA'
  | 'SECRETO'
  | 'SOSPECHOSO'
  | 'FALSA_PISTA';

export interface StoryCard {
  id: string;
  projectId: string;
  type: StoryCardType;
  title: string | null;
  content: string;
  /** Posición 0..n normalizada en cada guardado; el orden ES el array. */
  position: number;
  /** Idea de origen, si nació de una conversión. Solo referencia local. */
  sourceIdeaId: string | null;
  createdAt: string;
  updatedAt: string;
  /** Author-declared board links, not compiler causal edges. */
  connections?:{targetId:string;label:string}[];
}

export const STORY_CARD_TYPES: readonly { value: StoryCardType; label: string }[] = [
  { value: 'MOMENTO_CLAVE', get label(){return uiText("Momento clave");} },
  { value: 'GIRO', get label(){return uiText("Giro");} },
  { value: 'CONFLICTO', get label(){return uiText("Conflicto");} },
  { value: 'REVELACION', get label(){return uiText("Revelación");} },
  { value: 'FINAL', get label(){return uiText("Final");} },
  { value: 'PISTA', get label(){return uiText("Pista");} },
  { value: 'SECRETO', get label(){return uiText("Secreto propuesto");} },
  { value: 'SOSPECHOSO', get label(){return uiText("Sospechoso");} },
  { value: 'FALSA_PISTA', get label(){return uiText("Falsa pista");} },
];

const STORAGE_PREFIX = 'scriptoria.story-cards.v1';

export function storyCardTypeLabel(type: StoryCardType): string {
  return STORY_CARD_TYPES.find(entry => entry.value === type)?.label ?? type;
}

export function isStoryCardType(value: unknown): value is StoryCardType {
  return STORY_CARD_TYPES.some(entry => entry.value === value);
}

export function defaultStoryCard(projectId: string): StoryCard {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    projectId,
    type: 'MOMENTO_CLAVE',
    title: null,
    content: '',
    position: 0,
    sourceIdeaId: null,
    createdAt: now,
    updatedAt: now,
  };
}

export function sanitizeTitle(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const clean = value.trim().replace(/\s+/g, ' ').slice(0, 120);
  return clean ? clean : null;
}

export function sanitizeContent(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, 2000);
}

/** Valida una card desconocida; `null` si no es recuperable. */
export function sanitizeStoryCard(input: unknown): StoryCard | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const raw = input as Record<string, unknown>;
  if (typeof raw['id'] !== 'string' || !raw['id']) return null;
  if (typeof raw['projectId'] !== 'string' || !raw['projectId']) return null;
  const content = sanitizeContent(raw['content']);
  if (!content) return null;
  const now = new Date().toISOString();
  return {
    id: raw['id'],
    projectId: raw['projectId'],
    type: isStoryCardType(raw['type']) ? raw['type'] : 'MOMENTO_CLAVE',
    title: sanitizeTitle(raw['title']),
    content,
    position: Number.isFinite(Number(raw['position'])) ? Math.max(0, Math.trunc(Number(raw['position']))) : 0,
    sourceIdeaId: typeof raw['sourceIdeaId'] === 'string' && raw['sourceIdeaId'] ? raw['sourceIdeaId'] : null,
    createdAt: typeof raw['createdAt'] === 'string' && Number.isFinite(Date.parse(raw['createdAt']))
      ? raw['createdAt']
      : now,
    updatedAt: typeof raw['updatedAt'] === 'string' && Number.isFinite(Date.parse(raw['updatedAt']))
      ? raw['updatedAt']
      : now,
    ...(Array.isArray(raw['connections'])?{connections:raw['connections'].filter(link=>link&&typeof link.targetId==='string'&&link.targetId!==raw['id']&&typeof link.label==='string').slice(0,32).map(link=>({targetId:link.targetId.slice(0,80),label:link.label.slice(0,160)}))}:{}),
  };
}

/** Mueve una card una posición; bordes e ids desconocidos no hacen nada. */
export function moveStoryCard(cards: StoryCard[], cardId: string, direction: -1 | 1): StoryCard[] {
  const from = cards.findIndex(card => card.id === cardId);
  const to = from + direction;
  if (from === -1 || to < 0 || to >= cards.length) return [...cards];
  const next = [...cards];
  const moving = next[from] as StoryCard;
  next[from] = next[to] as StoryCard;
  next[to] = moving;
  return normalizePositions(next);
}

/** Reasigna 0..n en orden de array; el orden ES el array. */
export function normalizePositions(cards: StoryCard[]): StoryCard[] {
  return cards.map((card, index) => ({ ...card, position: index }));
}
export function connectStoryCards(cards:readonly StoryCard[],sourceId:string,targetId:string,label:string):StoryCard[]{
 const source=cards.find(card=>card.id===sourceId),target=cards.find(card=>card.id===targetId);
 if(!source||!target||sourceId===targetId||source.projectId!==target.projectId||!label.trim())return [...cards];
 const links=source.connections??[];if(links.length>=32&&!links.some(link=>link.targetId===targetId))return [...cards];
 return cards.map(card=>card.id===sourceId?{...card,connections:[...links.filter(link=>link.targetId!==targetId),{targetId,label:label.trim().slice(0,160)}],updatedAt:new Date().toISOString()}:card);
}

export function filterStoryCards(
  cards: StoryCard[],
  type: StoryCardType | 'all',
  query: string,
): StoryCard[] {
  const text = query.trim().toLowerCase();
  return cards.filter(card =>
    (type === 'all' || card.type === type) &&
    (!text || (card.title ?? '').toLowerCase().includes(text) || card.content.toLowerCase().includes(text)),
  );
}

function storageKey(userId: string | null, projectId: string): string {
  return `${STORAGE_PREFIX}.${userId ?? 'anonymous'}.${projectId}`;
}

export function loadStoryCards(userId: string | null, projectId: string): StoryCard[] {
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey(userId, projectId)) ?? '[]');
    if (!Array.isArray(raw)) return [];
    const mine = raw
      .map(sanitizeStoryCard)
      .filter((card): card is StoryCard => card !== null && card.projectId === projectId);
    return normalizePositions(mine.sort((a, b) => a.position - b.position));
  } catch {
    return [];
  }
}

export function saveStoryCards(userId: string | null, projectId: string, cards: StoryCard[]): boolean {
  try {
    localStorage.setItem(storageKey(userId, projectId), JSON.stringify(normalizePositions(cards)));
    return true;
  } catch {
    // Navegación privada: el tablero vive solo la sesión.
    return false;
  }
}
