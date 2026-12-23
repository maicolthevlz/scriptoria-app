import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ProjectContextRepository } from '../../data/repositories/project-context.repository';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { SectionHeaderComponent, StatusBadgeComponent } from '../../shared/design-system/primitives';
import { BacklinkRelation, EntityBacklinks, NarrativeBacklink } from './project-context.models';

const RELATION_LABELS: Readonly<Record<BacklinkRelation, string>> = {
  get APPEARS_IN(){return uiText("Aparece en");},
  get MENTIONED_IN(){return uiText("Mencionada en");},
  get RELATED_TO(){return uiText("Relacionada con");},
  get LOCATED_AT(){return uiText("Ubicada en");},
  get PARTICIPATES_IN(){return uiText("Participa en");},
  get REFERENCED_BY(){return uiText("Referenciada por");},
};

const RELATION_ORDER: readonly BacklinkRelation[] = [
  'APPEARS_IN', 'MENTIONED_IN', 'RELATED_TO', 'PARTICIPATES_IN', 'LOCATED_AT', 'REFERENCED_BY',
];

/**
 * "Dónde aparece" — every explicit link into an entity.
 *
 * Groups by relation so the answer reads like a sentence about the work
 * ("aparece en 17 escenas, mencionada en 3 capítulos") rather than a flat
 * list of rows. Detected links, when a later pass adds them, carry a visible
 * badge: an inference must never look like a fact the author authored.
 */
@Component({
  selector: 'app-narrative-backlinks',
  standalone: true,
  imports: [RouterLink, ScriptoriaIconComponent, SectionHeaderComponent, StatusBadgeComponent],
  template: `
    <section class="backlinks">
      <app-section-header [label]="tr('Dónde aparece')" icon="network" [count]="total()" />

      @if (loading()) {
        <p class="backlinks-state">{{ tr('Reuniendo apariciones…') }}</p>
      } @else if (error()) {
        <p class="backlinks-state">{{ tr('No pudimos cargar las apariciones.') }}</p>
      } @else if (!total()) {
        <p class="backlinks-state">
          
          {{ tr('Todavía no está enlazada a ninguna escena, relación ni evento. Vincúlala desde el editor para verla aquí.') }}
        </p>
      } @else {
        @if (summary(); as line) {
          <p class="backlinks-summary">{{ line }}</p>
        }
        @if(data()?.partial){<p class="backlinks-state">{{ tr('Cobertura parcial de vínculos; no es un conteo exhaustivo del manuscrito.') }}</p>}
        @if(data()?.appearanceOrder;as order){<p class="backlinks-summary">{{order.note}}</p>@if(order.first?.route){<a class="link-row" [routerLink]="order.first!.route">{{ tr('Primera vinculada · {p0}', {p0: (order.first!.label)}) }}</a>}@if(order.last?.route){<a class="link-row" [routerLink]="order.last!.route">{{ tr('Última vinculada · {p0}', {p0: (order.last!.label)}) }}</a>}}

        @for (group of groups(); track group.relation) {
          <p class="group-label">{{ label(group.relation) }}</p>

          <div class="link-list">
            @for (link of group.links; track link.target.id + link.relation) {
              @if (link.target.route; as route) {
                <a class="link-row" [routerLink]="route">
                  <app-icon [name]="iconFor(link)" size="15" />
                  <span class="link-copy">
                    <strong>{{ link.target.label }}</strong>
                    @if (link.context) { <small>{{ link.context }}</small> }
                  </span>
                  @if (link.confidence === 'DETECTED') {
                    <app-status-badge [label]="tr('Detectado')" tone="warning" />
                  }
                  <app-icon name="chevron-right" size="14" />
                </a>
              }
            }
          </div>
        }
      }
    </section>
  `,
  styles: [`
    :host { display: block; }

    .backlinks { display: grid; gap: var(--scr-space-2); }

    .backlinks-state {
      padding: var(--scr-space-3);
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-md);
      background: var(--scr-panel-inset);
      color: var(--scr-text-muted);
      font-size: var(--scr-type-micro);
      line-height: var(--scr-leading-normal);
    }

    .backlinks-summary { color: var(--scr-text-secondary); font-size: var(--scr-type-small); }

    .group-label {
      margin-top: var(--scr-space-2);
      color: var(--scr-text-muted);
      font-size: var(--scr-type-eyebrow);
      font-weight: var(--scr-weight-semibold);
      letter-spacing: var(--scr-tracking-eyebrow);
      text-transform: uppercase;
    }

    .link-list { display: grid; gap: 4px; }

    .link-row {
      display: flex;
      align-items: center;
      gap: var(--scr-space-3);
      padding: 8px var(--scr-space-3);
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-sm);
      background: var(--scr-panel-bg);
      color: var(--scr-text-primary);
    }

    .link-row:hover { border-color: var(--scr-border-strong); background: var(--scr-panel-hover); }
    .link-row > app-icon:first-child { flex: none; color: var(--scr-text-muted); }
    .link-row > app-icon:last-child { flex: none; color: var(--scr-text-muted); }

    .link-copy { display: grid; gap: 1px; min-width: 0; flex: 1 1 auto; }
    .link-copy strong { overflow: hidden; font-size: var(--scr-type-small); font-weight: var(--scr-weight-medium); text-overflow: ellipsis; white-space: nowrap; }
    .link-copy small { color: var(--scr-text-muted); font-size: var(--scr-type-micro); }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NarrativeBacklinksComponent {
  readonly tr = uiText;

  readonly projectId = input.required<string>();
  readonly entityId = input.required<string>();

  private readonly repository = inject(ProjectContextRepository);

  readonly loading = signal(false);
  readonly error = signal(false);
  readonly data = signal<EntityBacklinks | null>(null);

  readonly total = computed(() => this.data()?.links.length ?? 0);

  readonly summary = computed(() => {
    const data = this.data();
    if (!data) return '';

    const parts: string[] = [];
    if (data.appearsInCount) {
      parts.push(`aparece en ${data.appearsInCount} ${plural(data.appearsInCount, 'documento', 'documentos')}`);
    }
    if (data.mentionedInCount) {
      parts.push(`mencionada en ${data.mentionedInCount}`);
    }
    return parts.length ? capitalize(parts.join(', ')) + '.' : '';
  });

  readonly groups = computed(() => {
    const links = this.data()?.links ?? [];
    return RELATION_ORDER
      .map(relation => ({ relation, links: links.filter(link => link.relation === relation) }))
      .filter(group => group.links.length > 0);
  });

  constructor() {
    effect(() => {
      const projectId = this.projectId();
      const entityId = this.entityId();
      if (projectId && entityId) void this.load(projectId, entityId);
    });
  }

  label(relation: BacklinkRelation): string {
    return RELATION_LABELS[relation];
  }

  iconFor(link: NarrativeBacklink): string {
    if (link.target.kind === 'ENTITY') return 'users';
    if (link.target.kind === 'TIMELINE_EVENT') return 'timeline';
    return 'book-text';
  }

  private async load(projectId: string, entityId: string): Promise<void> {
    this.loading.set(true);
    this.error.set(false);

    try {
      this.data.set(await this.repository.getEntityBacklinks(projectId, entityId));
    } catch {
      this.error.set(true);
      this.data.set(null);
    } finally {
      this.loading.set(false);
    }
  }
}

function plural(count: number, singular: string, many: string): string {
  return count === 1 ? singular : many;
}

function capitalize(value: string): string {
  return value.charAt(0).toLocaleUpperCase('es') + value.slice(1);
}
