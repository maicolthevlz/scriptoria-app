import { describe, expect, it } from 'vitest';
import {
  STORY_CARD_TYPES,
  filterStoryCards,
  moveStoryCard,
  normalizePositions,
  sanitizeContent,
  sanitizeStoryCard,
  sanitizeTitle,
  storyCardTypeLabel,
} from './story-cards.models';
import type { StoryCard } from './story-cards.models';

function card(overrides: Partial<StoryCard> = {}): StoryCard {
  return {
    id: crypto.randomUUID(),
    projectId: 'p1',
    type: 'GIRO',
    title: 'Título',
    content: 'Contenido',
    position: 0,
    sourceIdeaId: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('story-cards models', () => {
  it('conserva cinco tipos manuales y añade misterios, sin SETUP/PAYOFF de Plot', () => {
    expect(STORY_CARD_TYPES.map(entry => entry.value)).toEqual([
      'MOMENTO_CLAVE',
      'GIRO',
      'CONFLICTO',
      'REVELACION',
      'FINAL',
      'PISTA','SECRETO','SOSPECHOSO','FALSA_PISTA',
    ]);
    expect(storyCardTypeLabel('REVELACION')).toBe('Revelación');
  });

  it('sanea título y contenido con límites seguros', () => {
    expect(sanitizeTitle('  Hola   mundo  ')).toBe('Hola mundo');
    expect(sanitizeTitle('   ')).toBeNull();
    expect(sanitizeTitle(42)).toBeNull();
    expect(sanitizeContent('  texto  ')).toBe('texto');
    expect(sanitizeContent(null)).toBe('');
  });

  it('rechaza cards irrecuperables y repara tipos', () => {
    expect(sanitizeStoryCard(null)).toBeNull();
    expect(sanitizeStoryCard({ id: 'a' })).toBeNull();
    expect(sanitizeStoryCard({ id: 'a', projectId: 'p', content: '  ' })).toBeNull();
    const repaired = sanitizeStoryCard({ id: 'a', projectId: 'p', content: 'x', type: 'SETUP' });
    expect(repaired?.type).toBe('MOMENTO_CLAVE');
  });

  it('reordena por intercambio y normaliza posiciones', () => {
    const cards = [card({ id: 'a' }), card({ id: 'b' }), card({ id: 'c' })];
    expect(moveStoryCard(cards, 'b', -1).map(c => c.id)).toEqual(['b', 'a', 'c']);
    expect(moveStoryCard(cards, 'b', 1).map(c => c.id)).toEqual(['a', 'c', 'b']);
    expect(moveStoryCard(cards, 'a', -1).map(c => c.id)).toEqual(['a', 'b', 'c']);
    expect(moveStoryCard(cards, 'zzz', 1).map(c => c.id)).toEqual(['a', 'b', 'c']);
    const moved = moveStoryCard(cards, 'c', -1);
    expect(moved.map(c => c.position)).toEqual([0, 1, 2]);
    expect(normalizePositions([card({ position: 9 }), card({ position: 3 })]).map(c => c.position))
      .toEqual([0, 1]);
  });

  it('filtra por tipo y texto (título o contenido)', () => {
    const cards = [
      card({ type: 'GIRO', title: 'Elena descubre', content: 'algo' }),
      card({ type: 'CONFLICTO', title: null, content: 'Pedro confronta' }),
    ];
    expect(filterStoryCards(cards, 'GIRO', '').length).toBe(1);
    expect(filterStoryCards(cards, 'all', 'pedro').length).toBe(1);
    expect(filterStoryCards(cards, 'all', 'elena').length).toBe(1);
    expect(filterStoryCards(cards, 'FINAL', '').length).toBe(0);
  });
});
