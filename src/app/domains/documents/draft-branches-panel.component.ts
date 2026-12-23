import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';

import {
  BranchState,
  DraftBranch,
  MAX_BRANCHES,
  canCreateBranch,
  compareBranches,
} from './draft-branch.models';

export interface BranchCreateRequest {
  readonly name: string;
}

/**
 * "Variantes" — alternate takes on the open chapter or scene.
 *
 * The panel never mutates anything itself: creating, promoting and deleting
 * are emitted upward to the editor, which owns the document's optimistic
 * locking. A branch panel that wrote directly would be a second writer of
 * the same row.
 */
@Component({
  selector: 'app-draft-branches-panel',
  standalone: true,
  template: `
    <details class="branches">
      <summary>
        <span>
          <strong>{{ tr('Variantes') }}</strong>
          <small>
            {{ tr('{p0} de {p1} · actual: {p2}', {p0: (state().branches.length), p1: (maxBranches), p2: (state().mainName)}) }}</small>
        </span>
      </summary>

      <div class="branch-body">
        <p class="branch-hint">
          
          {{ tr('Guarda una versión alternativa de este texto sin duplicar el proyecto. Al promover una variante, la versión actual se conserva.') }}
        </p>
        <p class="branch-hint">
          
          {{ tr('Estas variantes guardan solo texto; no son snapshots completos del documento. Para comparar título, formato y metadata, usa «Historial y comparación».') }}
        </p>

        @if (state().branches.length) {
          <ul class="branch-list">
            @for (branch of state().branches; track branch.id) {
              <li [class.is-selected]="branch.id === selectedId()">
                <button type="button" class="branch-pick" (click)="select(branch)">
                  <span class="branch-dot" aria-hidden="true"></span>
                  <span class="branch-copy">
                    <strong>{{ branch.name }}</strong>
                    <small>
                      {{ tr('{p0} palabras', {p0: (branch.wordCount)}) }}@if (branch.wasMain) {  {{ tr('· versión anterior') }} }
                    </small>
                  </span>
                </button>

                <span class="branch-actions">
                  <button type="button" [disabled]="busy()" (click)="promote.emit(branch)">
                    
                    {{ tr('Usar') }}
                  </button>
                  <button type="button" class="is-danger" [disabled]="busy()" (click)="confirmDelete(branch)">
                    
                    {{ tr('Borrar') }}
                  </button>
                </span>
              </li>
            }
          </ul>
        } @else {
          <p class="branch-empty">{{ tr('Todavía no has guardado ninguna variante.') }}</p>
        }

        <form class="branch-create" (submit)="submitCreate($event)">
          <input
            [attr.aria-label]="tr('Nombre de la versión')" type="text"
            maxlength="60"
            [placeholder]="tr('Nombre de la variante (ej.: Final oscuro)')"
            [value]="draftName()"
            [disabled]="!canCreate() || busy()"
            (input)="draftName.set(inputValue($event))"
          />
          <button type="submit" class="scr-button is-secondary" [disabled]="!canCreate() || busy()">
            
            {{ tr('Guardar variante') }}
          </button>
        </form>

        @if (!canCreate()) {
          <p class="branch-hint">
            {{ tr('Has llegado al máximo de {p0} variantes. Borra alguna para guardar otra.', {p0: (maxBranches)}) }}</p>
        }

        @if (comparison(); as diff) {
          <div class="branch-compare">
            <p class="compare-head">
              <strong>{{ diff.leftName }}</strong> ⇄ <strong>{{ diff.rightName }}</strong>
              <span [class.is-longer]="diff.wordDelta > 0">
                {{ tr('{p0}{p1} palabras', {p0: (diff.wordDelta > 0 ? '+' : ''), p1: (diff.wordDelta)}) }}</span>
            </p>

            <div class="compare-rows">
              @for (row of diff.rows; track $index) {
                <div class="compare-row" [attr.data-status]="row.status">
                  <p>{{ row.left || '—' }}</p>
                  <p>{{ row.right || '—' }}</p>
                </div>
              }
            </div>
          </div>
        }
      </div>
    </details>
  `,
  styles: [`
    :host { display: contents; }

    .branch-body { display: grid; gap: 10px; padding-top: 12px; }

    .branch-hint, .branch-empty {
      color: var(--scr-text-muted);
      font-size: var(--scr-type-micro);
      line-height: var(--scr-leading-normal);
    }

    .branch-list { display: grid; gap: 4px; margin: 0; padding: 0; list-style: none; }

    .branch-list li {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 8px;
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-sm);
      background: var(--scr-panel-bg);
    }

    .branch-list li.is-selected { border-color: var(--scr-violet-strong); background: var(--scr-violet-soft); }

    .branch-pick {
      display: flex;
      align-items: center;
      gap: 8px;
      flex: 1 1 auto;
      min-width: 0;
      border: 0;
      background: transparent;
      color: inherit;
      text-align: left;
    }

    .branch-dot {
      flex: none;
      width: 8px;
      height: 8px;
      border: 1px solid var(--scr-border-strong);
      border-radius: 50%;
    }

    .is-selected .branch-dot { border-color: var(--scr-accent); background: var(--scr-accent); }

    .branch-copy { display: grid; gap: 1px; min-width: 0; }
    .branch-copy strong { overflow: hidden; font-size: var(--scr-type-small); font-weight: var(--scr-weight-medium); text-overflow: ellipsis; white-space: nowrap; }
    .branch-copy small { color: var(--scr-text-muted); font-size: var(--scr-type-micro); }

    .branch-actions { display: flex; flex: none; gap: 4px; }

    .branch-actions button {
      min-height: 28px;
      padding: 3px 9px;
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-xs);
      background: transparent;
      color: var(--scr-text-secondary);
      font-size: var(--scr-type-micro);
    }

    .branch-actions button.is-danger { color: var(--scr-danger); border-color: var(--scr-danger-soft); }

    .branch-create { display: grid; gap: 6px; }
    .branch-create input { min-height: 34px; font-size: var(--scr-type-small); }

    .branch-compare {
      display: grid;
      gap: 6px;
      padding: 10px;
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-sm);
      background: var(--scr-panel-inset);
    }

    .compare-head { display: flex; flex-wrap: wrap; gap: 8px; font-size: var(--scr-type-micro); }
    .compare-head span { color: var(--scr-text-muted); }
    .compare-head span.is-longer { color: var(--scr-success); }

    .compare-rows { display: grid; gap: 4px; max-height: 260px; overflow-y: auto; }

    .compare-row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
      padding: 5px 6px;
      border-radius: var(--scr-radius-xs);
      font-size: var(--scr-type-micro);
      line-height: var(--scr-leading-normal);
    }

    .compare-row[data-status='CHANGED'] { background: var(--scr-warning-soft); }
    .compare-row[data-status='ONLY_LEFT'] { background: var(--scr-danger-soft); }
    .compare-row[data-status='ONLY_RIGHT'] { background: var(--scr-success-soft); }

    @media (max-width: 640px) {
      .compare-row { grid-template-columns: 1fr; }
      .branch-list li { flex-wrap: wrap; }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DraftBranchesPanelComponent {
  readonly tr = uiText;

  readonly state = input.required<BranchState>();
  /** Live document text, for comparison against a selected variant. */
  readonly currentText = input.required<string>();
  readonly busy = input(false);

  readonly create = output<BranchCreateRequest>();
  readonly promote = output<DraftBranch>();
  readonly remove = output<DraftBranch>();

  readonly maxBranches = MAX_BRANCHES;
  readonly draftName = signal('');
  readonly selectedId = signal('');

  readonly canCreate = computed(() => canCreateBranch(this.state()));

  readonly comparison = computed(() => {
    const selected = this.state().branches.find(branch => branch.id === this.selectedId());
    if (!selected) return null;

    return compareBranches(
      { name: this.state().mainName, text: this.currentText() },
      { name: selected.name, text: selected.text },
    );
  });

  select(branch: DraftBranch): void {
    this.selectedId.update(current => (current === branch.id ? '' : branch.id));
  }

  inputValue(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  submitCreate(event: Event): void {
    event.preventDefault();
    if (!this.canCreate() || this.busy()) return;

    this.create.emit({ name: this.draftName() });
    this.draftName.set('');
  }

  /**
   * Deleting a variant is irreversible and explicit (§3): the author asked
   * for it by name, so the confirmation names it back.
   */
  confirmDelete(branch: DraftBranch): void {
    if (!confirm(uiText("¿Borrar la variante «{p0}»? No se puede deshacer.", {p0: (branch.name)}))) return;
    this.remove.emit(branch);
  }
}
