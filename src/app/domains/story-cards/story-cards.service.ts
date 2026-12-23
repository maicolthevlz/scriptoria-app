import {uiText} from '../../shared/i18n/ui-locale';
import { Injectable, OnDestroy, signal } from '@angular/core';

import { SessionService } from '../../core/services';
import { QuickIdeaRepository } from '../../data/repositories/quick-idea.repository';
import type { QuickIdea } from '../ideas/quick-idea.models';
import type { StoryCard, StoryCardType } from './story-cards.models';
import {
  defaultStoryCard,
  loadStoryCards,
  moveStoryCard,
  sanitizeContent,
  sanitizeTitle,
  saveStoryCards,
  connectStoryCards,
} from './story-cards.models';

export interface StoryCardDraft {
  readonly type: StoryCardType;
  readonly title: string;
  readonly content: string;
}

/**
 * Tablero manual de Story Cards.
 *
 * Persistencia local por usuario+proyecto (patrón Collections, clave con
 * forma de sync futuro). La única escritura ajena es marcar la idea origen
 * como CONVERTED con el método existente del repositorio — nunca al revés.
 */
@Injectable({ providedIn: 'root' })
export class StoryCardsService implements OnDestroy {
  readonly cards = signal<StoryCard[]>([]);
  readonly inboxIdeas = signal<QuickIdea[]>([]);
  readonly error = signal('');
  readonly busy = signal(false);
  private loadedProject:string|null=null;private loadedUser:string|null=null;
  private releaseOwnerListener?:()=>void;
  private ensureScope(projectId:string):void{if(this.loadedProject!==projectId||this.loadedUser!==(this.session.user()?.id??null))this.load(projectId);}

  /**
   * Inyección por constructor (patrón del dominio): permite `new` con dobles
   * en specs sin TestBed.
   */
  constructor(
    private readonly session: SessionService,
    private readonly ideas: QuickIdeaRepository,
  ) {if(typeof this.session.onUserChange==='function')this.releaseOwnerListener=this.session.onUserChange(user=>{if((user?.id??null)!==this.loadedUser){this.loadedProject=null;this.loadedUser=user?.id??null;this.cards.set([]);this.inboxIdeas.set([]);}});}
  ngOnDestroy():void{this.releaseOwnerListener?.();}

  load(projectId: string): void {
    this.loadedProject=projectId;this.loadedUser=this.session.user()?.id??null;
    this.cards.set(loadStoryCards(this.session.user()?.id ?? null, projectId));
    this.error.set('');
  }

  create(projectId: string, draft: StoryCardDraft): StoryCard | null {
    this.ensureScope(projectId);
    const content = sanitizeContent(draft.content);
    if (!content) return null;
    const now = new Date().toISOString();
    const card: StoryCard = {
      ...defaultStoryCard(projectId),
      type: draft.type,
      title: sanitizeTitle(draft.title),
      content,
      position: this.cards().length,
      createdAt: now,
      updatedAt: now,
    };
    this.cards.update(items => [...items, card]);
    this.persist(projectId);
    return card;
  }

  updateCard(projectId: string, cardId: string, draft: StoryCardDraft): void {
    this.ensureScope(projectId);
    const content = sanitizeContent(draft.content);
    if (!content) return;
    this.cards.update(items => items.map(item =>
      item.id === cardId
        ? { ...item, type: draft.type, title: sanitizeTitle(draft.title), content, updatedAt: new Date().toISOString() }
        : item,
    ));
    this.persist(projectId);
  }

  duplicate(projectId: string, cardId: string): void {
    this.ensureScope(projectId);
    const original = this.cards().find(item => item.id === cardId);
    if (!original) return;
    const now = new Date().toISOString();
    const copy: StoryCard = {
      ...original,
      id: crypto.randomUUID(),
      position: this.cards().length,
      createdAt: now,
      updatedAt: now,
    };
    this.cards.update(items => [...items, copy]);
    this.persist(projectId);
  }

  remove(projectId: string, cardId: string): void {
    this.ensureScope(projectId);
    this.cards.update(items => items.filter(item => item.id !== cardId));
    this.persist(projectId);
  }

  move(projectId: string, cardId: string, direction: -1 | 1): void {
    this.ensureScope(projectId);
    this.cards.set(moveStoryCard(this.cards(), cardId, direction));
    this.persist(projectId);
  }
  connect(projectId:string,sourceId:string,targetId:string,label:string):boolean{this.ensureScope(projectId);const next=connectStoryCards(this.cards(),sourceId,targetId,label);const connected=next.some(card=>card.id===sourceId&&card.connections?.some(link=>link.targetId===targetId&&link.label===label.trim().slice(0,160)));if(!connected)return false;this.cards.set(next);this.persist(projectId);return true;}
  disconnect(projectId:string,sourceId:string,targetId:string):void{this.ensureScope(projectId);this.cards.update(cards=>cards.map(card=>card.id===sourceId?{...card,connections:(card.connections??[]).filter(link=>link.targetId!==targetId)}:card));this.persist(projectId);}

  /** Ideas convertibles (bandeja real): solo lectura del sistema existente. */
  async loadInboxIdeas(projectId: string): Promise<void> {
    this.error.set('');
    try {
      const [unclassified, organized] = await Promise.all([
        this.ideas.list({ projectId, status: 'UNCLASSIFIED', pageSize: 50 }),
        this.ideas.list({ projectId, status: 'ORGANIZED', pageSize: 50 }),
      ]);
      this.inboxIdeas.set([...unclassified.items, ...organized.items]);
    } catch {
      this.inboxIdeas.set([]);
      this.error.set(uiText("No fue posible leer tu bandeja de ideas."));
    }
  }

  /**
   * IDEA → STORY CARD: marca la idea CONVERTED con el método existente y
   * crea la card local con el texto (original o editado en el formulario).
   * La idea jamás se borra. Si el servidor falla, no se crea nada.
   */
  async convertIdea(
    projectId: string,
    idea: QuickIdea,
    type: StoryCardType,
    draft?: { title: string; content: string },
  ): Promise<StoryCard | null> {
    if (this.busy()) return null;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.ideas.setStatus(projectId, idea.id, 'CONVERTED');
      const created = this.create(projectId, {
        type,
        title: draft?.title ?? idea.title ?? '',
        content: draft?.content?.trim() ? draft.content : idea.content,
      });
      if (!created) return null;
      this.cards.update(items => items.map(item =>
        item.id === created.id ? { ...item, sourceIdeaId: idea.id } : item,
      ));
      this.persist(projectId);
      this.inboxIdeas.update(items => items.filter(item => item.id !== idea.id));
      return { ...created, sourceIdeaId: idea.id };
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'No fue posible convertir la idea.');
      return null;
    } finally {
      this.busy.set(false);
    }
  }

  private persist(projectId: string): void {
    const saved=saveStoryCards(this.session.user()?.id ?? null, projectId, this.cards());
    this.error.set(saved?'':'El navegador no permite guardar este tablero. Los cambios solo viven en esta sesión; copia el contenido antes de cerrar.');
  }
}
