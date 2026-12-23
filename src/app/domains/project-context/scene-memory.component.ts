import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {SessionService} from '../../core/services';
import {AssistantContextRefreshGate} from '../assistant/assistant-context-refresh-gate';

import { ProjectContextRepository } from '../../data/repositories/project-context.repository';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import {
  ProjectDna,
  SceneMemory,
  declaredDnaRules,
  projectDnaIsEmpty,
  sceneMemoryIsWorthShowing,
} from './project-context.models';
import { ProjectDnaService } from './project-dna.service';

const DISMISSED_KEY = 'scriptoria.scene-memory-dismissed.v1';

/**
 * "Antes de continuar" — what you need to remember before writing on.
 *
 * Everything shown is something the author already recorded: linked
 * characters, the scene's own objective, the previous scene's synopsis, the
 * declared DNA. Nothing is generated, because a plausible invented memory is
 * worse than none — it would rewrite the author's story back at them.
 *
 * It stays quiet unless the writer has actually been away (≥3 days) or the
 * scene carries unresolved revision marks, and it can always be dismissed.
 */
@Component({
  selector: 'app-scene-memory',
  standalone: true,
  imports: [RouterLink, ScriptoriaIconComponent],
  template: `
    @if(forceOpen()&&contextError()){<p role="status">{{tr(contextError())}}</p>}
    @if (visible()) {
      @if (memory(); as data) {
        <aside class="scene-memory" role="note">
          <header>
            <span class="memory-title">
              <app-icon name="compass" size="15" />
              
              {{ tr('Esta escena · contexto registrado') }}
            </span>

            <button type="button" class="memory-close" [attr.aria-label]="tr('Ocultar contexto')" (click)="dismiss()">
              <app-icon name="x" size="15" />
            </button>
          </header>

          <dl class="memory-grid">
            @if (data.povEntity; as pov) {
              <div>
                <dt>POV</dt>
                <dd>
                  @if (pov.route; as route) {
                    <a [routerLink]="route">{{ pov.label }}</a>
                  } @else { {{ pov.label }} }
                </dd>
              </div>
            }

            @if (data.place; as place) {
              <div>
                <dt>{{ tr('Lugar') }}</dt>
                <dd>
                  @if (place.route; as route) {
                    <a [routerLink]="route">{{ place.label }}</a>
                  } @else { {{ place.label }} }
                </dd>
              </div>
            }

            @if (data.characters.length) {
              <div>
                <dt>{{ tr('Personajes') }}</dt>
                <dd class="memory-people">
                  @for (character of data.characters; track character.id) {
                    @if (character.route; as route) {
                      <a [routerLink]="route">{{ character.label }}</a>
                    }
                  }
                </dd>
              </div>
            }

            @if (data.objective) {
              <div class="is-wide">
                <dt>{{ tr('Objetivo') }}</dt>
                <dd>{{ data.objective }}</dd>
              </div>
            }
            @if (otherReferences().length) {
              <div class="is-wide"><dt>{{ tr('Otras referencias vinculadas') }}</dt><dd class="memory-people">
              @for(item of otherReferences();track item.ref.id){@if(item.ref.route;as route){<a [routerLink]="route">{{item.ref.label}} · {{item.typeKey}} · {{item.role}}</a>}}
              </dd></div>
            }
            @if(data.partial){<div class="is-wide"><dt>{{ tr('Cobertura parcial') }}</dt><dd>{{ tr('Se muestran hasta 40 vínculos guardados. Una mención no confirma presencia ni conocimiento.') }}</dd></div>}

            @if (data.previousSceneSummary) {
              <div class="is-wide">
                <dt>{{ tr('Escena anterior') }}</dt>
                <dd>{{ data.previousSceneSummary }}</dd>
              </div>
            }

            @if (data.notes.length) {
              <div class="is-wide">
                <dt>{{ tr('Notas') }}</dt>
                <dd>
                  @for (note of data.notes; track $index) {
                    <span class="memory-note">{{ note }}</span>
                  }
                </dd>
              </div>
            }

            @if (dnaRules().length) {
              <div class="is-wide">
                <dt>{{ tr('Reglas de la obra') }}</dt>
                <dd class="memory-rules">
                  @for (rule of dnaRules(); track rule.id) {
                    <span>{{ rule.label }}</span>
                  }
                </dd>
              </div>
            }
          </dl>

          <footer>
            @if (data.openRevisionMarks > 0) {
              <span class="memory-flag">
                <app-icon name="alert-circle" size="13" />
                {{ tr('{p0} marcas por revisar', {p0: (data.openRevisionMarks)}) }}</span>
            }
            @if (lastEdited(); as label) {
              <span class="memory-when">{{ tr('Última edición {p0}', {p0: (label)}) }}</span>
            }
          </footer>
        </aside>
      }
    }
  `,
  styles: [`
    :host { display: block; }

    .scene-memory {
      display: grid;
      gap: var(--scr-space-3);
      padding: var(--scr-space-4);
      border: 1px solid var(--scr-violet-strong);
      border-radius: var(--scr-radius-lg);
      background:
        radial-gradient(90% 120% at 100% 0%, var(--scr-violet-soft), transparent 60%),
        var(--scr-panel-bg);
    }

    .scene-memory header { display: flex; align-items: center; justify-content: space-between; gap: var(--scr-space-3); }

    .memory-title {
      display: flex;
      align-items: center;
      gap: 6px;
      color: var(--scr-accent-contrast);
      font-size: var(--scr-type-eyebrow);
      font-weight: var(--scr-weight-semibold);
      letter-spacing: var(--scr-tracking-eyebrow);
      text-transform: uppercase;
    }

    .memory-close {
      display: grid;
      place-items: center;
      width: 28px;
      height: 28px;
      border: 0;
      border-radius: var(--scr-radius-xs);
      background: transparent;
      color: var(--scr-text-muted);
    }

    .memory-close:hover { background: var(--scr-panel-hover); color: var(--scr-text-primary); }

    .memory-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
      gap: var(--scr-space-3);
      margin: 0;
    }

    .memory-grid > div { min-width: 0; }
    .memory-grid > div.is-wide { grid-column: 1 / -1; }

    dt {
      margin-bottom: 2px;
      color: var(--scr-text-muted);
      font-size: var(--scr-type-eyebrow);
      font-weight: var(--scr-weight-semibold);
      letter-spacing: var(--scr-tracking-eyebrow);
      text-transform: uppercase;
    }

    dd {
      margin: 0;
      color: var(--scr-text-primary);
      font-size: var(--scr-type-small);
      line-height: var(--scr-leading-normal);
    }

    .memory-people, .memory-rules { display: flex; flex-wrap: wrap; gap: 6px; }

    .memory-people a, .memory-rules span, .memory-note {
      padding: 2px 8px;
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-pill);
      background: var(--scr-panel-inset);
      font-size: var(--scr-type-micro);
    }

    .memory-note { display: inline-block; margin-right: 6px; }

    .scene-memory footer {
      display: flex;
      flex-wrap: wrap;
      gap: var(--scr-space-3);
      padding-top: var(--scr-space-2);
      border-top: 1px solid var(--scr-divider);
      color: var(--scr-text-muted);
      font-size: var(--scr-type-micro);
    }

    .memory-flag { display: flex; align-items: center; gap: 4px; color: var(--scr-warning); }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SceneMemoryComponent {
  readonly tr = uiText;

  readonly projectId = input.required<string>();
  readonly documentId = input.required<string>();
  /** Forces the panel open, for a "mostrar contexto" control in Writer. */
  readonly forceOpen = input(false);
  readonly sourceRevision=input(0);

  private readonly repository = inject(ProjectContextRepository);
  private readonly dna = inject(ProjectDnaService);
  private readonly sessions=inject(SessionService);
  private readonly refreshGate=new AssistantContextRefreshGate();
  readonly otherReferences=computed(()=>{const memory=this.memory();if(!memory)return [];const shown=new Set([memory.povEntity?.id,memory.place?.id,...memory.characters.map(item=>item.id)]);return (memory.references??[]).filter(item=>!shown.has(item.ref.id));});

  readonly memory = signal<SceneMemory | null>(null);
  readonly contextError=signal('');
  readonly dismissed = signal(false);
  private readonly projectDna = signal<ProjectDna | null>(null);

  readonly dnaRules = computed(() => {
    const dna = this.projectDna();
    if (!dna || projectDnaIsEmpty(dna)) return [];
    return declaredDnaRules(dna).slice(0, 4);
  });

  readonly visible = computed(() => {
    const memory = this.memory();
    if (!memory || this.dismissed()&&!this.forceOpen()) return false;
    return this.forceOpen() || sceneMemoryIsWorthShowing(memory);
  });

  readonly lastEdited = computed(() => {
    const at = this.memory()?.lastEditedAt;
    if (!at) return '';

    const days = Math.floor((Date.now() - Date.parse(at)) / 86_400_000);
    if (!Number.isFinite(days)) return '';
    if (days <= 0) return 'hoy';
    if (days === 1) return 'ayer';
    return `hace ${days} días`;
  });

  constructor() {
    let owner=this.sessions.user()?.id;
    inject(DestroyRef).onDestroy(this.sessions.onUserChange(user=>{if(owner===user?.id)return;owner=user?.id;this.refreshGate.invalidate();this.memory.set(null);this.projectDna.set(null);this.contextError.set('');}));
    inject(DestroyRef).onDestroy(()=>this.refreshGate.invalidate());
    effect(() => {
      const projectId = this.projectId();
      const documentId = this.documentId();
      this.forceOpen();this.sourceRevision();
      if (!projectId || !documentId) return;

      this.dismissed.set(isDismissed(documentId));
      void this.load(projectId, documentId);
    });
  }

  dismiss(): void {
    this.dismissed.set(true);
    rememberDismissal(this.documentId());
  }

  /**
   * Both reads are best-effort. Scene Memory is a courtesy panel; a failure
   * here must never keep the writer out of their own chapter.
   */
  private async load(projectId: string, documentId: string): Promise<void> {
    const generation=this.refreshGate.begin(),owner=this.sessions.user()?.id;
    this.memory.set(null);this.projectDna.set(null);this.contextError.set('');
    const [memory, dna] = await Promise.allSettled([
      this.repository.getSceneMemory(projectId, documentId),
      this.dna.get(projectId),
    ]);

    if(!this.refreshGate.isCurrent(generation)||owner!==this.sessions.user()?.id||projectId!==this.projectId()||documentId!==this.documentId())return;
    this.memory.set(memory.status === 'fulfilled' ? memory.value : null);
    this.contextError.set(memory.status==='rejected'||memory.value===null?'Contexto no disponible en este momento. No se muestra una copia antigua y tu manuscrito permanece intacto.':'');
    this.projectDna.set(dna.status === 'fulfilled' ? dna.value : null);
  }
}

/**
 * Dismissals are per document and device-local: saying "not now" about one
 * scene should not silence the panel across the whole book.
 */
function isDismissed(documentId: string): boolean {
  try {
    const raw = JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? '[]');
    return Array.isArray(raw) && raw.includes(documentId);
  } catch {
    return false;
  }
}

function rememberDismissal(documentId: string): void {
  try {
    const raw = JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? '[]');
    const list = Array.isArray(raw) ? raw as string[] : [];
    // Bounded: a long-lived device should not accumulate a dismissal per
    // scene forever.
    const next = [documentId, ...list.filter(id => id !== documentId)].slice(0, 200);
    localStorage.setItem(DISMISSED_KEY, JSON.stringify(next));
  } catch {
    /* private mode — the panel will simply offer itself again */
  }
}
