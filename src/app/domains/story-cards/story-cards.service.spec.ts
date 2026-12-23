import { afterEach, describe, expect, it, vi } from 'vitest';

import type { SessionService } from '../../core/services';
import type { QuickIdeaRepository } from '../../data/repositories/quick-idea.repository';
import type { QuickIdea } from '../ideas/quick-idea.models';
import { StoryCardsService } from './story-cards.service';

function installFakeStorage(): void {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => store.clear(),
    get length() {
      return store.size;
    },
    key: (index: number) => [...store.keys()][index] ?? null,
  });
}

function idea(overrides: Partial<QuickIdea> = {}): QuickIdea {
  return {
    id: 'idea-1',
    projectId: 'p1',
    title: 'El villano',
    content: 'El villano podría ser el padre de Elena',
    ideaType: 'PLOT',
    status: 'UNCLASSIFIED',
    mediaAssetId: null,
    mediaUrl: null,
    convertedEntityId: null,
    convertedDocumentId: null,
    convertedEventId: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  };
}

function mocks() {
  const session = { user: () => ({ id: 'u1' }) } as unknown as SessionService;
  const ideas = {
    list: vi.fn().mockResolvedValue({ items: [], page: 0, pageSize: 50, hasMore: false }),
    setStatus: vi.fn().mockResolvedValue(undefined),
  } as unknown as QuickIdeaRepository;
  return { session, ideas };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('StoryCardsService', () => {
  it('reports non-durable session state if browser storage fails',()=>{
    vi.stubGlobal('localStorage',{getItem:()=>null,setItem:()=>{throw Error('Quota exceeded');}});
    const {session,ideas}=mocks(),service=new StoryCardsService(session,ideas);
    service.create('p1',{type:'PISTA',title:'Pista',content:'Contenido conservado en memoria'});
    expect(service.cards()).toHaveLength(1);expect(service.error()).toContain('solo viven en esta sesión');
  });
  it('crea, edita, cambia tipo, duplica y elimina sin Story Compiler ni Plot', async () => {
    installFakeStorage();
    const { session, ideas } = mocks();
    const service = new StoryCardsService(session, ideas);
    service.load('p1');

    const created = service.create('p1', { type: 'GIRO', title: 'T', content: 'x' })!;
    service.updateCard('p1', created.id, { type: 'REVELACION', title: 'T2', content: 'y' });
    expect(service.cards()[0]).toMatchObject({ type: 'REVELACION', title: 'T2', content: 'y' });

    service.duplicate('p1', created.id);
    expect(service.cards()).toHaveLength(2);

    service.remove('p1', created.id);
    expect(service.cards()).toHaveLength(1);
    expect(ideas.list).not.toHaveBeenCalled();
  });

  it('reordena y persiste el orden entre instancias', () => {
    installFakeStorage();
    const { session, ideas } = mocks();
    const first = new StoryCardsService(session, ideas);
    first.load('p1');
    const a = first.create('p1', { type: 'GIRO', title: '', content: 'a' })!;
    first.create('p1', { type: 'GIRO', title: '', content: 'b' });
    first.move('p1', a.id, 1);

    const second = new StoryCardsService(session, ideas);
    second.load('p1');
    expect(second.cards().map(card => card.content)).toEqual(['b', 'a']);
    expect(second.cards().map(card => card.position)).toEqual([0, 1]);
  });

  it('convierte Idea en Story Card conservando el texto y sin borrarla', async () => {
    installFakeStorage();
    const { session, ideas } = mocks();
    const service = new StoryCardsService(session, ideas);
    service.load('p1');

    const converted = await service.convertIdea('p1', idea(), 'REVELACION');
    expect(converted).toMatchObject({
      type: 'REVELACION',
      title: 'El villano',
      content: 'El villano podría ser el padre de Elena',
      sourceIdeaId: 'idea-1',
    });
    expect(service.cards()).toHaveLength(1);
    expect(ideas.setStatus).toHaveBeenCalledWith('p1', 'idea-1', 'CONVERTED');
  });

  it('si el servidor falla no crea la card', async () => {
    installFakeStorage();
    const { session, ideas } = mocks();
    vi.mocked(ideas.setStatus).mockRejectedValueOnce(new Error('offline'));
    const service = new StoryCardsService(session, ideas);
    service.load('p1');

    expect(await service.convertIdea('p1', idea(), 'GIRO')).toBeNull();
    expect(service.cards()).toHaveLength(0);
    expect(service.error()).toBe('offline');
  });

  it('aísla proyectos entre sí', () => {
    installFakeStorage();
    const { session, ideas } = mocks();
    const service = new StoryCardsService(session, ideas);
    service.load('p1');
    service.create('p1', { type: 'GIRO', title: '', content: 'solo p1' });
    service.load('p2');
    expect(service.cards()).toHaveLength(0);
  });
});
