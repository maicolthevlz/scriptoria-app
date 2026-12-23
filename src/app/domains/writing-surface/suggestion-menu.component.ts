import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';

import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import {
  ProjectTag,
  REFERENCE_KIND_ICONS,
  REFERENCE_KIND_LABELS,
  ReferenceCandidate,
  SlashCommand,
} from './writing-surface.models';

/** One row, whatever the trigger produced it. */
export interface SuggestionItem {
  readonly id: string;
  readonly label: string;
  readonly hint: string;
  readonly icon: string;
  readonly thumbnailUrl: string | null;
  /** True for "create «X»" rows, which get an accent and no thumbnail. */
  readonly isCreate: boolean;
}

export function candidateItem(candidate: ReferenceCandidate): SuggestionItem {
  return {
    id: candidate.entityId,
    label: candidate.name,
    hint: candidate.summary.trim() || REFERENCE_KIND_LABELS[candidate.kind],
    icon: REFERENCE_KIND_ICONS[candidate.kind],
    thumbnailUrl: candidate.thumbnailUrl,
    isCreate: false,
  };
}

export function tagItem(tag: ProjectTag): SuggestionItem {
  return {
    id: tag.slug,
    label: tag.label,
    hint: `#${tag.slug}`,
    icon: 'hash',
    thumbnailUrl: null,
    isCreate: false,
  };
}

export function commandItem(command: SlashCommand): SuggestionItem {
  return {
    id: command.id,
    label: command.label,
    hint: command.hint,
    icon: command.icon,
    thumbnailUrl: null,
    isCreate: false,
  };
}

export function createItem(label: string, hint: string, icon = 'plus'): SuggestionItem {
  return { id: `__create__${label}`, label, hint, icon, thumbnailUrl: null, isCreate: true };
}

/**
 * The `@` / `/` / `#` menu.
 *
 * Rendering only — it owns no data and performs no lookup. The editor page
 * decides what goes in it, which keeps every network decision in one place.
 */
@Component({
  selector: 'app-suggestion-menu',
  standalone: true,
  imports: [ScriptoriaIconComponent],
  template: `
    @if (items().length || loading()) {
      <div
        class="menu"
        [style.left.px]="clampedLeft()"
        [style.top.px]="anchorTop()"
        role="listbox"
        [attr.aria-label]="ariaLabel()"
      >
        @if (loading() && !items().length) {
          <p class="empty">{{ tr('Cargando…') }}</p>
        }
        @for (item of items(); track item.id; let index = $index) {
          <button
            type="button"
            role="option"
            class="row"
            [class.active]="index === activeIndex()"
            [class.create]="item.isCreate"
            [attr.aria-selected]="index === activeIndex()"
            (pointerdown)="choose($event, index)"
            (mouseenter)="hover.emit(index)"
          >
            @if (item.thumbnailUrl) {
              <img class="thumb" [src]="item.thumbnailUrl" alt="" loading="lazy" decoding="async">
            } @else {
              <span class="glyph"><app-icon [name]="item.icon" [size]="16" /></span>
            }
            <span class="text">
              <span class="label">{{ item.label }}</span>
              @if (item.hint) { <span class="hint">{{ item.hint }}</span> }
            </span>
          </button>
        }
      </div>
    }
  `,
  styles: [`
    .menu {
      position: fixed;
      z-index: 900;
      width: min(20rem, calc(100vw - 1.5rem));
      max-height: min(17rem, 45dvh);
      overflow-y: auto;
      overscroll-behavior: contain;
      -webkit-overflow-scrolling: touch;
      padding: .25rem;
      border-radius: .85rem;
      border: 1px solid var(--scr-border, rgba(255,255,255,.12));
      background: var(--scr-surface-raised, #17171f);
      box-shadow: 0 1.25rem 2.5rem rgba(0,0,0,.45);
    }
    .row {
      display: flex; align-items: center; gap: .6rem;
      width: 100%; padding: .5rem .55rem;
      border: 0; border-radius: .6rem; background: transparent;
      color: inherit; text-align: left; cursor: pointer;
      /* Touch target floor, so this is usable with a thumb. */
      min-height: 2.75rem;
    }
    .row.active { background: color-mix(in srgb, var(--scr-accent, #7257B8) 22%, transparent); }
    .row.create .label { color: var(--scr-accent, #7257B8); }
    .thumb, .glyph {
      flex: 0 0 auto; width: 1.75rem; height: 1.75rem;
      border-radius: .45rem; object-fit: cover;
    }
    .glyph {
      display: grid; place-items: center;
      background: color-mix(in srgb, currentColor 12%, transparent);
      opacity: .8;
    }
    .text { display: flex; flex-direction: column; min-width: 0; }
    .label { font-size: .9rem; font-weight: 600; }
    .label, .hint { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .hint { font-size: .75rem; opacity: .62; }
    .empty { margin: 0; padding: .7rem .6rem; font-size: .82rem; opacity: .65; }

    @media (prefers-reduced-motion: no-preference) {
      .menu { animation: rise .12s ease-out; }
      @keyframes rise { from { opacity: 0; transform: translateY(.25rem); } }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SuggestionMenuComponent {
  readonly tr = uiText;

  readonly items = input<readonly SuggestionItem[]>([]);
  readonly activeIndex = input(0);
  readonly loading = input(false);
  readonly anchorLeft = input(0);
  readonly anchorTop = input(0);
  readonly ariaLabel = input('Sugerencias');

  readonly picked = output<number>();
  readonly hover = output<number>();

  /** Recomputed on resize so rotation does not strand the menu off-screen. */
  private readonly viewportWidth = signal(
    typeof window === 'undefined' ? 1024 : window.innerWidth,
  );

  readonly clampedLeft = computed(() => {
    const width = Math.min(320, this.viewportWidth() - 24);
    return Math.max(12, Math.min(this.anchorLeft(), this.viewportWidth() - width - 12));
  });

  /**
   * `pointerdown` rather than `click`: a click fires after the editor has
   * already lost focus, and on Android that closes the soft keyboard and
   * collapses the selection before the replacement can be applied.
   */
  choose(event: Event, index: number): void {
    event.preventDefault();
    this.picked.emit(index);
  }
}
