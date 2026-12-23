import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { IonContent } from '@ionic/angular/standalone';

import { DocumentRepository } from '../../data/repositories/document.repository';
import { SupabaseBetaReaderRepository } from '../../data/supabase/supabase-beta-reader.repository';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { EmptyStateComponent } from '../../shared/design-system/empty-state.component';
import { PageHeaderComponent } from '../../shared/design-system/primitives';
import {
  BETA_REACTIONS,
  BetaLinkReport,
  BetaShareLink,
  retentionCurve,
  steepestDrop,
} from './beta-reader.models';

interface ChapterOption {
  readonly id: string;
  readonly title: string;
}

/**
 * Círculo de lectores — the writer's side of the share link.
 *
 * The number that matters is not how many people opened it. It is where they
 * stopped, which is the one thing no beta reader ever tells you to your face.
 */
@Component({
  selector: 'app-beta-circle-page',
  standalone: true,
  imports: [IonContent, PageHeaderComponent, EmptyStateComponent, ScriptoriaIconComponent],
  template: `
    <ion-content [fullscreen]="true">
      <div class="scr-page circle">
        <app-page-header
          [heading]="tr('Círculo de lectores')"
          [eyebrow]="tr('Antes de publicar')"
          icon="users"
          [subheading]="tr('Comparte un capítulo con quien quieras. Leen sin instalar nada, marcan cómo les llegó, y tú ves dónde dejaron de leer.')"
        />

        @if (chapters().length) {
          <div class="compose">
            <label>
              <span>{{ tr('Capítulo') }}</span>
              <select [value]="selected()" (change)="selected.set($any($event.target).value)">
                @for (chapter of chapters(); track chapter.id) {
                  <option [value]="chapter.id">{{ chapter.title }}</option>
                }
              </select>
            </label>
            <label>
              <span>{{ tr('Para quién (opcional)') }}</span>
              <input
                [value]="label()"
                (input)="label.set($any($event.target).value)"
                maxlength="80"
                [placeholder]="tr('Mi grupo de escritura')"
              />
            </label>
            <button type="button" class="scr-button primary" [disabled]="creating()" (click)="create()">
              {{ creating() ? tr('Creando…') : tr('Crear enlace') }}
            </button>
          </div>
        }

        @if (error(); as message) { <p class="error" role="alert">{{ message }}</p> }

        @if (loading()) {
          <p class="state">{{ tr('Cargando…') }}</p>
        } @else if (!links().length) {
          <app-empty-state
            icon="users"
            [heading]="tr('Todavía no has compartido nada')"
            [message]="tr('Un capítulo compartido vale más que diez releídos a solas. El enlace caduca a los 90 días y puedes retirarlo cuando quieras.')"
          />
        } @else {
          <ul class="links">
            @for (link of links(); track link.id) {
              <li class="link" [class.dead]="isDead(link)">
                <div class="link-head">
                  <div>
                    <strong>{{ link.documentTitle }}</strong>
                    @if (link.label) { <small>{{ link.label }}</small> }
                  </div>
                  <span class="status">{{ statusOf(link) }}</span>
                </div>

                @if (!isDead(link)) {
                  <div class="url">
                    <code>{{ urlFor(link) }}</code>
                    <button type="button" (click)="copy(link)">
                      <app-icon [name]="copied() === link.id ? 'check-circle' : 'copy'" size="14" />
                      {{ copied() === link.id ? tr('Copiado') : tr('Copiar') }}
                    </button>
                  </div>
                }

                @if (reports()[link.id]; as report) {
                  @if (report.readers) {
                    <div class="report">
                      <p class="readers">
                        <strong>{{ report.readers }}</strong>
                        {{ report.readers === 1 ? tr('lector') : tr('lectores') }}
                      </p>
                      @if (dropLabel(link, report); as drop) {
                        <p class="drop"><app-icon name="alert-triangle" size="13" /> {{ drop }}</p>
                      }
                      @if (topReactions(report); as top) {
                        <ul class="tally">
                          @for (item of top; track item.label) {
                            <li><app-icon [name]="item.icon" size="13" /> {{ item.label }} · {{ item.count }}</li>
                          }
                        </ul>
                      }
                    </div>
                  } @else {
                    <p class="quiet">{{ tr('Nadie lo ha abierto todavía.') }}</p>
                  }
                }

                <div class="actions">
                  <button type="button" (click)="loadReport(link)">{{ tr('Ver respuesta') }}</button>
                  @if (!isDead(link)) {
                    <button type="button" class="danger" (click)="revoke(link)">{{ tr('Retirar') }}</button>
                  }
                </div>
              </li>
            }
          </ul>
        }
      </div>
    </ion-content>
  `,
  styles: [`
    ion-content { flex: 1 1 auto; width: 100%; min-height: 0; }
    .circle { display: grid; align-content: start; gap: var(--scr-space-5); }

    .compose { display: grid; gap: var(--scr-space-3); padding: var(--scr-space-4); border: 1px solid var(--scr-border-subtle); border-radius: var(--scr-radius-lg); background: var(--scr-panel-bg); }
    .compose label { display: grid; gap: 5px; }
    .compose span { color: var(--scr-text-muted); font-size: var(--scr-type-micro); }
    .compose select, .compose input { min-height: var(--scr-touch-target); padding: 0 var(--scr-space-3); border: 1px solid var(--scr-border-subtle); border-radius: var(--scr-radius-sm); background: var(--scr-panel-inset); color: var(--scr-text-primary); }

    .links { display: grid; gap: var(--scr-space-3); margin: 0; padding: 0; list-style: none; }
    .link { display: grid; gap: var(--scr-space-3); padding: var(--scr-space-4); border: 1px solid var(--scr-border-subtle); border-radius: var(--scr-radius-lg); background: var(--scr-panel-bg); }
    .link.dead { opacity: .62; }
    .link-head { display: flex; align-items: start; justify-content: space-between; gap: var(--scr-space-3); }
    .link-head small { display: block; color: var(--scr-text-muted); font-size: var(--scr-type-micro); }
    .status { color: var(--scr-text-muted); font-size: var(--scr-type-nano); text-transform: uppercase; letter-spacing: var(--scr-tracking-eyebrow); white-space: nowrap; }

    .url { display: flex; align-items: center; gap: var(--scr-space-2); }
    .url code { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 8px 10px; border-radius: var(--scr-radius-sm); background: var(--scr-panel-inset); font-family: var(--scr-font-mono); font-size: var(--scr-type-micro); }
    .url button, .actions button { display: inline-flex; align-items: center; gap: 5px; min-height: var(--scr-touch-target); padding: 0 var(--scr-space-3); border: 1px solid var(--scr-border-subtle); border-radius: var(--scr-radius-sm); background: transparent; color: var(--scr-text-primary); font-size: var(--scr-type-micro); white-space: nowrap; }
    .actions { display: flex; gap: var(--scr-space-2); flex-wrap: wrap; }
    .actions .danger { color: var(--scr-danger); border-color: color-mix(in srgb, var(--scr-danger) 40%, var(--scr-border-subtle)); }

    .report { display: grid; gap: 6px; padding: var(--scr-space-3); border-radius: var(--scr-radius-md); background: var(--scr-panel-inset); }
    .readers { margin: 0; font-size: var(--scr-type-micro); color: var(--scr-text-secondary); }
    .readers strong { color: var(--scr-text-primary); font-size: var(--scr-type-heading); }
    .drop { display: flex; align-items: center; gap: 6px; margin: 0; color: var(--scr-warning); font-size: var(--scr-type-micro); }
    .tally { display: flex; flex-wrap: wrap; gap: var(--scr-space-3); margin: 0; padding: 0; list-style: none; color: var(--scr-text-muted); font-size: var(--scr-type-micro); }
    .tally li { display: flex; align-items: center; gap: 5px; }
    .quiet, .state { margin: 0; color: var(--scr-text-muted); font-size: var(--scr-type-micro); }
    .error { margin: 0; color: var(--scr-danger); font-size: var(--scr-type-micro); }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BetaCirclePage implements OnInit {
  readonly tr = uiText;

  private readonly route = inject(ActivatedRoute);
  private readonly repository = inject(SupabaseBetaReaderRepository);
  private readonly documents = inject(DocumentRepository);

  private readonly projectId = this.route.snapshot.paramMap.get('projectId') ?? '';

  readonly chapters = signal<ChapterOption[]>([]);
  readonly links = signal<BetaShareLink[]>([]);
  readonly reports = signal<Record<string, BetaLinkReport>>({});
  readonly selected = signal('');
  readonly label = signal('');
  readonly loading = signal(true);
  readonly creating = signal(false);
  readonly copied = signal('');
  readonly error = signal('');

  async ngOnInit(): Promise<void> {
    try {
      // Filtered server-side: a work with two hundred chapters should not pull
      // the other document types across just to discard them here.
      const page = await this.documents.list({
        projectId: this.projectId,
        documentType: 'CHAPTER',
        pageSize: 200,
      });
      this.chapters.set(page.items.map(item => ({ id: item.id, title: item.title })));
      if (this.chapters().length) this.selected.set(this.chapters()[0]!.id);
      this.links.set(await this.repository.listLinks(this.projectId));
    } catch {
      this.error.set(uiText("No fue posible cargar tus enlaces."));
    } finally {
      this.loading.set(false);
    }
  }

  isDead(link: BetaShareLink): boolean {
    return Boolean(link.revokedAt) || new Date(link.expiresAt).getTime() < Date.now();
  }

  statusOf(link: BetaShareLink): string {
    if (link.revokedAt) return 'Retirado';
    const days = Math.ceil((new Date(link.expiresAt).getTime() - Date.now()) / 86_400_000);
    return days <= 0 ? 'Caducado' : `${days} días`;
  }

  urlFor(link: BetaShareLink): string {
    return `${location.origin}/leer-beta/${link.token}`;
  }

  async copy(link: BetaShareLink): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.urlFor(link));
      this.copied.set(link.id);
    } catch {
      this.error.set(uiText("No se pudo copiar. Mantén pulsado el enlace para copiarlo a mano."));
    }
  }

  async create(): Promise<void> {
    if (!this.selected() || this.creating()) return;
    this.creating.set(true);
    this.error.set('');
    try {
      await this.repository.createLink(this.projectId, this.selected(), this.label());
      this.label.set('');
      this.links.set(await this.repository.listLinks(this.projectId));
    } catch {
      this.error.set(uiText("No fue posible crear el enlace."));
    } finally {
      this.creating.set(false);
    }
  }

  async revoke(link: BetaShareLink): Promise<void> {
    try {
      await this.repository.revoke(link.id);
      this.links.set(await this.repository.listLinks(this.projectId));
    } catch {
      this.error.set(uiText("No fue posible retirar el enlace."));
    }
  }

  async loadReport(link: BetaShareLink): Promise<void> {
    try {
      const report = await this.repository.report(link.id);
      this.reports.set({ ...this.reports(), [link.id]: report });
    } catch {
      this.error.set(uiText("No fue posible leer la respuesta."));
    }
  }

  /**
   * The sentence the whole feature exists for.
   *
   * Reported as a share of the readers who started, not a count: "half of them
   * stopped here" is actionable, "three people stopped here" is not.
   */
  dropLabel(link: BetaShareLink, report: BetaLinkReport): string | null {
    const total = Math.max(...report.dropOff.map(point => point.paragraph), 0) + 1;
    const curve = retentionCurve(report.dropOff, total);
    const worst = steepestDrop(curve);
    if (!worst || worst.lost < 0.25) return null;
    return uiText("El {p0} % de tus lectores dejó de leer en el párrafo {p1}.", {p0: (Math.round(worst.lost * 100)), p1: (worst.paragraph + 1)});
  }

  topReactions(report: BetaLinkReport): { label: string; icon: string; count: number }[] {
    const totals = new Map<string, number>();
    for (const item of report.reactions) {
      totals.set(item.kind, (totals.get(item.kind) ?? 0) + item.count);
    }
    return BETA_REACTIONS
      .map(reaction => ({
        label: reaction.label,
        icon: reaction.icon,
        count: totals.get(reaction.kind) ?? 0,
      }))
      .filter(item => item.count > 0);
  }
}
