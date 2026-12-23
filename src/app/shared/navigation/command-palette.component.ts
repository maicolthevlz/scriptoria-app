import {AccessibleDialogDirective} from '../accessibility/dialog.directive';
import {uiText} from '../i18n/ui-locale';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  ViewChild,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';

import { ScriptoriaIconComponent } from '../components/scriptoria-icon.component';
import { CommandRegistryService } from './command-registry.service';
import {
  COMMAND_GROUP_LABELS,
  CommandDescriptor,
  groupCommands,
  rankCommands,
} from './navigation-intent';
import { CommandPaletteService } from './command-palette.service';

/**
 * Command Palette — one way into everything.
 *
 * Local commands render on the first keystroke; entity results arrive
 * debounced behind them, so the list never blocks waiting on the network.
 * Late results are dropped if the query moved on (§5.2).
 */
@Component({
  selector: 'app-command-palette',
  standalone: true,
  imports: [AccessibleDialogDirective, ScriptoriaIconComponent],
  template: `
    @if (palette.open()) {
      <div class="palette-scrim" (click)="palette.close()"></div>

      <div
        class="palette"
        role="dialog"
        aria-modal="true" scrDialog (scrDialogDismiss)="palette.close()"
        [attr.aria-label]="tr('Paleta de comandos')"
      >
        <div class="palette-input">
          <app-icon name="search" size="18" />
          <input
            [attr.aria-label]="tr('Buscar comandos')"
            #field
            type="text"
            autocomplete="off"
            spellcheck="false"
            role="combobox" aria-autocomplete="list" aria-expanded="true" aria-controls="scriptoria-command-results"
            [attr.aria-activedescendant]="activeId() ? 'command-option-' + activeId() : null"
            [placeholder]="tr('Busca una acción, un lugar o un personaje…')"
            [value]="query()"
            (input)="onQuery($event)"
          />
          @if (loading()) {
            <span class="palette-spinner" aria-hidden="true"></span>
          }
          <kbd>{{ tr('esc') }}</kbd>
          <button type="button" (click)="palette.close()" [attr.aria-label]="tr('Cerrar búsqueda')">×</button>
        </div>

        <div class="palette-results" id="scriptoria-command-results" [attr.aria-label]="tr('Comandos')" role="listbox" #list>
          @for (section of sections(); track section.group) {
            <p class="palette-group">{{ groupLabel(section.group) }}</p>

            @for (command of section.commands; track command.id) {
              <button
                type="button"
                role="option"
                tabindex="-1" [id]="'command-option-' + command.id"
                class="palette-item"
                [class.is-active]="command.id === activeId()"
                [attr.aria-selected]="command.id === activeId()"
                [attr.data-command-id]="command.id"
                (mouseenter)="activeId.set(command.id)"
                (click)="run(command)"
              >
                <span class="item-icon"><app-icon [name]="command.icon" size="16" /></span>
                <span class="item-copy">
                  <strong>{{ command.label }}</strong>
                  @if (command.detail) {
                    <small>{{ command.detail }}</small>
                  }
                </span>
                <app-icon name="arrow-right" size="14" />
              </button>
            }
          } @empty {
            <p class="palette-empty">
              @if (loading()) {
                
                {{ tr('Buscando…') }}
              } @else {
                {{ tr('Sin resultados para «{p0}».', {p0: (query())}) }}}
            </p>
          }
        </div>

        <footer class="palette-hints">
          <span><kbd>↑</kbd><kbd>↓</kbd>  {{ tr('moverse') }}</span>
          <span><kbd>{{ tr('enter') }}</kbd>  {{ tr('abrir') }}</span>
          <span><kbd>{{ tr('esc') }}</kbd>  {{ tr('cerrar') }}</span>
        </footer>
      </div>
    }
  `,
  styles: [`
    :host { display: contents; }

    .palette-scrim {
      position: fixed;
      inset: 0;
      z-index: 200;
      background: var(--scr-scrim);
      backdrop-filter: var(--scr-glass-blur-soft);
    }

    .palette {
      position: fixed;
      top: 12dvh;
      left: 50%;
      z-index: 201;
      display: flex;
      flex-direction: column;
      width: min(620px, calc(100vw - 32px));
      max-height: min(60dvh, 520px);
      border: 1px solid var(--scr-border-strong);
      border-radius: var(--scr-radius-lg);
      background: var(--scr-surface-floating);
      box-shadow: var(--scr-inset-rule),var(--scr-shadow-lg);
      overflow: hidden;
      transform: translateX(-50%);
    }

    .palette-input {
      display: flex;
      flex: none;
      align-items: center;
      gap: var(--scr-space-3);
      padding: var(--scr-space-4);
      border-bottom: 1px solid var(--scr-divider);
    }

    .palette-input > app-icon { color: var(--scr-text-muted); }

    .palette-input input {
      flex: 1 1 auto;
      min-height: 0;
      padding: 0;
      border: 0;
      background: transparent;
      font-size: 1rem;
    }

    .palette-input input:focus { box-shadow: none; }

    .palette-spinner {
      width: 14px;
      height: 14px;
      border: 2px solid var(--scr-border-strong);
      border-top-color: var(--scr-accent);
      border-radius: 50%;
      animation: palette-spin .65s linear infinite;
    }

    @keyframes palette-spin { to { transform: rotate(360deg); } }

    kbd {
      padding: 2px 6px;
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-xs);
      background: var(--scr-panel-inset);
      color: var(--scr-text-muted);
      font-family: var(--scr-font-mono);
      font-size: var(--scr-type-eyebrow);
    }

    .palette-results { flex: 1 1 auto; padding: var(--scr-space-2); overflow-y: auto; }

    .palette-group {
      padding: var(--scr-space-2) var(--scr-space-3) 4px;
      color: var(--scr-text-muted);
      font-size: var(--scr-type-eyebrow);
      font-weight: var(--scr-weight-semibold);
      letter-spacing: var(--scr-tracking-eyebrow);
      text-transform: uppercase;
    }

    .palette-item {
      display: flex;
      align-items: center;
      gap: var(--scr-space-3);
      width: 100%;
      min-height: 46px;
      padding: 8px var(--scr-space-3);
      border: 0;
      border-radius: var(--scr-radius-sm);
      background: transparent;
      color: var(--scr-text-primary);
      text-align: left;
    }

    .palette-item.is-active { background: var(--scr-surface-selected); box-shadow:inset 3px 0 var(--scr-accent-quiet); }
    .palette-item.is-active > app-icon { color: var(--scr-accent-contrast); }
    .palette-item > app-icon { color: transparent; }

    .item-icon {
      display: grid;
      flex: none;
      place-items: center;
      width: 30px;
      height: 30px;
      border-radius: var(--scr-radius-xs);
      background: var(--scr-panel-inset);
      color: var(--scr-text-secondary);
    }

    .item-copy { display: grid; gap: 1px; min-width: 0; flex: 1 1 auto; }
    .item-copy strong { font-size: var(--scr-type-small); font-weight: var(--scr-weight-medium); }

    .item-copy small {
      overflow: hidden;
      color: var(--scr-text-muted);
      font-size: var(--scr-type-micro);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .palette-empty { padding: var(--scr-space-6); color: var(--scr-text-muted); font-size: var(--scr-type-small); text-align: center; }

    .palette-hints {
      display: flex;
      flex: none;
      gap: var(--scr-space-4);
      padding: var(--scr-space-2) var(--scr-space-4);
      border-top: 1px solid var(--scr-divider);
      color: var(--scr-text-muted);
      font-size: var(--scr-type-micro);
    }

    .palette-hints span { display: flex; align-items: center; gap: 4px; }

    /* Phone: a full sheet, not a shrunken desktop dialog. */
    @media (max-width: 640px) {
      .palette {
        top: 0;
        left: 0;
        width: 100vw;
        max-height: 100dvh;
        height: 100dvh;
        border: 0;
        border-radius: 0;
        padding-top: var(--scr-safe-top);
        transform: none;
      }

      .palette-hints { display: none; }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CommandPaletteComponent {
  readonly tr = uiText;

  readonly palette = inject(CommandPaletteService);
  private readonly registry = inject(CommandRegistryService);
  private readonly router = inject(Router);

  @ViewChild('field') private field?: ElementRef<HTMLInputElement>;
  @ViewChild('list') private list?: ElementRef<HTMLElement>;

  readonly query = signal('');
  readonly loading = signal(false);
  readonly activeId = signal('');

  private readonly remote = signal<CommandDescriptor[]>([]);
  private debounce?: ReturnType<typeof setTimeout>;
  private abort?: AbortController;
  private revision = 0;

  /** Local first, remote appended — the list never waits on the network. */
  readonly results = computed(() =>
    rankCommands([...this.registry.local(), ...this.remote()], this.query()),
  );

  readonly sections = computed(() => groupCommands(this.results()));

  constructor() {
    effect(() => {
      if (!this.palette.open()) {
        this.reset();
        return;
      }
      // Focus after the dialog paints; a same-tick focus lands on nothing.
      queueMicrotask(() => this.field?.nativeElement.focus());
    });

    // Keep a valid selection as results change beneath the cursor.
    effect(() => {
      const results = this.results();
      if (!results.length) {
        this.activeId.set('');
        return;
      }
      if (!results.some(command => command.id === this.activeId())) {
        this.activeId.set(results[0].id);
      }
    });
  }

  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (!this.palette.open()) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      this.palette.close();
      return;
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      this.move(event.key === 'ArrowDown' ? 1 : -1);
      return;
    }

    if (event.key === 'Enter' && event.target === this.field?.nativeElement) {
      const active = this.results().find(command => command.id === this.activeId());
      if (active) {
        event.preventDefault();
        void this.run(active);
      }
    }
  }

  onQuery(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.query.set(value);
    this.scheduleRemote(value);
  }

  groupLabel(group: keyof typeof COMMAND_GROUP_LABELS): string {
    return COMMAND_GROUP_LABELS[group];
  }

  async run(command: CommandDescriptor): Promise<void> {
    // Actions without a route act in place and leave the palette open only
    // when the result is visible behind it; privacy is the one such case.
    if (this.registry.isPrivacyCommand(command)) {
      this.registry.togglePrivacy();
      this.palette.close();
      return;
    }

    if (!command.route) return;

    this.palette.close();
    await this.router.navigate([...command.route], {
      queryParams: command.queryParams ?? undefined,
    });
  }

  private move(delta: number): void {
    const results = this.results();
    if (!results.length) return;

    const index = results.findIndex(command => command.id === this.activeId());
    const next = (index + delta + results.length) % results.length;
    this.activeId.set(results[next].id);
    this.scrollActiveIntoView(results[next].id);
  }

  private scrollActiveIntoView(id: string): void {
    const host = this.list?.nativeElement;
    const target = host?.querySelector<HTMLElement>(`[data-command-id="${cssEscape(id)}"]`);
    target?.scrollIntoView({ block: 'nearest' });
  }

  private scheduleRemote(term: string): void {
    clearTimeout(this.debounce);
    this.abort?.abort();

    if (term.trim().length < 2) {
      this.remote.set([]);
      this.loading.set(false);
      return;
    }

    this.loading.set(true);
    this.debounce = setTimeout(() => void this.loadRemote(term), 220);
  }

  private async loadRemote(term: string): Promise<void> {
    const revision = ++this.revision;
    const controller = new AbortController();
    this.abort = controller;

    try {
      const results = await this.registry.entities(term, controller.signal);
      // A late response for an abandoned query must not repopulate the list.
      if (revision !== this.revision) return;
      this.remote.set(results);
    } catch {
      if (revision === this.revision) this.remote.set([]);
    } finally {
      if (revision === this.revision) this.loading.set(false);
    }
  }

  private reset(): void {
    clearTimeout(this.debounce);
    this.abort?.abort();
    this.revision += 1;
    this.query.set('');
    this.remote.set([]);
    this.loading.set(false);
    this.activeId.set('');
  }
}

/** `CSS.escape` is not available in every embedded webview we ship into. */
function cssEscape(value: string): string {
  return value.replace(/["\\]/gu, '\\$&');
}
