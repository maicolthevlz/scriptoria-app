import { Signal, WritableSignal, computed, signal } from '@angular/core';

import { ReferenceSuggestionService } from './reference-suggestion.service';
import {
  SuggestionItem,
  candidateItem,
  commandItem,
  createItem,
  tagItem,
} from './suggestion-menu.component';
import { SuggestionState } from './suggestion.plugin';
import {
  ACTIVE_REFERENCE_KINDS,
  MAX_SUGGESTIONS,
  ReferenceCandidate,
  ReferenceKind,
  SlashCommandId,
  slugifyTag,
  rankCommands,
  typeKeyForKind,
} from './writing-surface.models';

export interface WritingSurfaceHost {
  readonly projectId: string;
  insertReference(range: Range, attrs: { entityId: string; typeKey: string; label: string }): void;
  insertPlainReference?(range: Range,attrs:{entityId:string;typeKey:string;label:string}):void;
  insertTag(range: Range, attrs: { slug: string; label: string }): void;
  clearRange(range: Range): void;
  insertDivider(range: Range): void;
  dismiss(): void;
  /** `/imagen`, `/nota`, `/escena` — the page owns what these mean. */
  runCommand(command: SlashCommandId, range: Range): void;
  /** `@` on a name that does not exist yet. */
  createEntity(kind: ReferenceKind, name: string, range: Range): void;
}

interface Range {
  from: number;
  to: number;
}

/**
 * Drives the `@` / `/` / `#` menu.
 *
 * A plain class rather than an Angular service: it holds per-editor state, and
 * making it injectable would have meant one shared menu across every open
 * editor instance. It is also directly unit-testable without a TestBed.
 */
export class WritingSurfaceController {
  private readonly state = signal<SuggestionState | null>(null);
  private readonly remote: WritableSignal<readonly ReferenceCandidate[]> = signal([]);
  readonly activeIndex = signal(0);

  constructor(
    private readonly suggestions: ReferenceSuggestionService,
    private readonly host: WritingSurfaceHost,
  ) {}

  readonly open = computed(() => this.state() !== null && (this.state()?.trigger!=='word'||this.items().length>0));
  readonly anchorLeft = computed(() => this.state()?.rect?.left ?? 16);
  /** Below the caret line, so the menu never covers the word being typed. */
  readonly anchorTop = computed(() => {
    const rect = this.state()?.rect;
    return rect ? rect.bottom + 6 : 120;
  });

  readonly loading = computed(() => {
    const current = this.state();
    if (!current || current.trigger !== '@') return false;
    return this.suggestions.suggest(this.host.projectId, current.query) === null;
  });

  readonly ariaLabel = computed(() => {
    switch (this.state()?.trigger) {
      case '@': return 'Referencias';
      case 'word': return 'Autocompletado del universo';
      case '#': return 'Etiquetas';
      case '/': return 'Comandos';
      default: return 'Sugerencias';
    }
  });

  readonly items: Signal<readonly SuggestionItem[]> = computed(() => {
    const current = this.state();
    if (!current) return [];
    switch (current.trigger) {
      case '@': return this.referenceItems(current.query);
      case 'word': return this.candidates(current.query).slice(0,MAX_SUGGESTIONS).map(candidateItem);
      case '#': return this.tagItems(current.query);
      case '/': return rankCommands(current.query).map(commandItem);
      default: return [];
    }
  });

  /* ── Editor events ─────────────────────────────────────────────── */

  onSuggestion(state: SuggestionState | null): void {
    const previous = this.state();
    this.state.set(state);

    if (!state) {
      this.suggestions.cancelRemote();
      this.remote.set([]);
      return;
    }

    // Keep the highlighted row only while the same query is being refined.
    if (!previous || previous.trigger !== state.trigger || previous.query !== state.query) {
      this.activeIndex.set(0);
    }

    if (state.trigger === '@') this.requestRemote(state.query);
    else this.suggestions.cancelRemote();
  }

  /** Returns true when the key belonged to the menu. */
  onKeyDown(event: KeyboardEvent): boolean {
    if (!this.state()) return false;
    const total = this.items().length;

    switch (event.key) {
      case 'ArrowDown':
        if (!total) return false;
        this.activeIndex.update(index => (index + 1) % total);
        return true;
      case 'ArrowUp':
        if (!total) return false;
        this.activeIndex.update(index => (index - 1 + total) % total);
        return true;
      case 'Enter':
      case 'Tab':
        if (!total) return false;
        this.pick(this.activeIndex());
        return true;
      case 'Escape':
        // Closing the menu must not also exit Writer Mode, so this key is
        // consumed here rather than falling through to the page handler.
        this.host.dismiss();
        this.state.set(null);
        return true;
      default:
        return false;
    }
  }

  setActive(index: number): void {
    this.activeIndex.set(index);
  }

  /* ── Applying a choice ─────────────────────────────────────────── */

  pick(index: number): void {
    const current = this.state();
    const item = this.items()[index];
    if (!current || !item) return;

    const range: Range = { from: current.from, to: current.to };
    this.state.set(null);

    switch (current.trigger) {
      case '@': return this.applyReference(item, current.query, range);
      case 'word': {
        const candidate=this.candidates(current.query).find(value=>value.entityId===item.id);
        if(candidate&&this.host.insertPlainReference){this.suggestions.rememberUsage?.(this.host.projectId,candidate.entityId);this.host.insertPlainReference(range,{entityId:candidate.entityId,typeKey:candidate.typeKey,label:candidate.name});}
        return;
      }
      case '#': return this.applyTag(item, current.query, range);
      case '/': return this.applyCommand(item.id as SlashCommandId, range);
    }
  }

  private applyReference(item: SuggestionItem, query: string, range: Range): void {
    if (item.isCreate) {
      // A new name defaults to a character: it is by far the most common thing
      // a writer invents mid-sentence, and the type is editable afterwards.
      this.host.createEntity('CHARACTER', query.trim(), range);
      return;
    }
    const candidate = this.candidates(query).find(entry => entry.entityId === item.id);
    if (!candidate) {
      this.host.dismiss();
      return;
    }
    this.suggestions.rememberUsage?.(this.host.projectId,candidate.entityId);
    this.host.insertReference(range, {
      entityId: candidate.entityId,
      typeKey: candidate.typeKey,
      label: candidate.name,
    });
  }

  private applyTag(item: SuggestionItem, query: string, range: Range): void {
    const label = item.isCreate ? query.trim() : item.label;
    const slug = item.isCreate ? slugifyTag(query) : item.id;
    if (!slug) {
      this.host.dismiss();
      return;
    }
    this.host.insertTag(range, { slug, label: label || slug });
  }

  private applyCommand(command: SlashCommandId, range: Range): void {
    if (command === 'DIVIDER') {
      this.host.insertDivider(range);
      return;
    }
    this.host.runCommand(command, range);
  }

  /* ── Item construction ─────────────────────────────────────────── */

  private candidates(query: string): readonly ReferenceCandidate[] {
    const local = this.suggestions.suggest(this.host.projectId, query) ?? [];
    if (local.length) return local;
    return this.remote();
  }

  private referenceItems(query: string): SuggestionItem[] {
    const items = this.candidates(query).slice(0, MAX_SUGGESTIONS).map(candidateItem);
    const trimmed = query.trim();

    // Offer creation only for a name the project does not already have, so the
    // row does not shadow an exact match the writer meant to pick.
    const exists = items.some(item => item.label.localeCompare(trimmed, 'es', {
      sensitivity: 'base',
    }) === 0);
    if (trimmed.length >= 2 && !exists) {
      items.push(createItem(trimmed, 'Crear personaje nuevo', 'user-plus'));
    }
    return items;
  }

  private tagItems(query: string): SuggestionItem[] {
    const items = this.suggestions.suggestTags(this.host.projectId, query).map(tagItem);
    const slug = slugifyTag(query);
    if (slug && !items.some(item => item.id === slug)) {
      items.unshift(createItem(query.trim(), `Crear #${slug}`, 'hash'));
    }
    return items;
  }

  private requestRemote(query: string): void {
    // The warm catalogue already answered, so there is nothing worth asking
    // the server. This is the guard that keeps typing free of network traffic.
    const local = this.suggestions.suggest(this.host.projectId, query);
    if (local === null || local.length) {
      this.suggestions.cancelRemote();
      return;
    }

    this.suggestions.searchRemote(
      this.host.projectId,
      query,
      ACTIVE_REFERENCE_KINDS,
      candidates => {
        // Guard against a slow response landing after the writer moved on.
        const current = this.state();
        if (!current || current.trigger !== '@' || current.query !== query) return;
        this.remote.set(candidates);
      },
    );
  }

  /** Type keys the `@` menu can produce, for the page's create flow. */
  static typeKeyFor(kind: ReferenceKind): string {
    return typeKeyForKind(kind);
  }
}
