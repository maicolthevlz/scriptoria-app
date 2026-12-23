import {uiText} from '../i18n/ui-locale';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SyncEngineService } from '../../domains/offline/sync-engine.service';
import { ShellStateService } from '../shell/shell-state.service';
import { SketchDraftStore } from './sketch-draft.store';

@Component({
  selector: 'scr-local-sync-status',
  standalone: true,
  imports: [RouterLink],
  template: `
    @if (shell.projectId()) {
      <div class="sync-status" [attr.data-state]="engine.state()" [attr.data-tone]="tone()">
        <span class="sync-dot" aria-hidden="true"></span>
        <span class="sync-label" role="status" aria-live="polite" aria-atomic="true">{{ label() }}</span>
        <a class="sync-link" [routerLink]="['/projects', shell.projectId(), 'offline']">{{ tr('Revisar guardado') }}</a>
      </div>
    }
  `,
  styles: [`
    :host{display:block;min-width:0}
    .sync-status{--tone:var(--scr-success,#5fb98a);display:flex;align-items:center;gap:10px;min-height:32px;padding:4px clamp(16px,3vw,32px);font-size:.78rem;line-height:1.35;color:var(--scr-text-secondary);border-bottom:1px solid color-mix(in srgb,var(--scr-border) 60%,transparent);background:color-mix(in srgb,var(--scr-surface) 55%,transparent);overflow-wrap:anywhere}
    .sync-status[data-tone=pending]{--tone:var(--scr-warning,#d9a441)}
    .sync-status[data-tone=error]{--tone:var(--scr-danger,#e06c6c);color:var(--scr-danger)}
    .sync-status[data-tone=local]{--tone:var(--scr-accent-quiet,#c9894f)}
    .sync-dot{flex:none;width:7px;height:7px;border-radius:50%;background:var(--tone);box-shadow:0 0 0 3px color-mix(in srgb,var(--tone) 22%,transparent)}
    .sync-label{min-width:0;flex:1 1 auto}
    .sync-link{flex:none;display:inline-flex;align-items:center;min-height:44px;margin-block:-8px;padding-inline:8px;color:var(--scr-accent-quiet);font-weight:var(--scr-weight-semibold,600);text-decoration:none;border-radius:var(--scr-radius-sm,6px)}
    .sync-link:hover{color:var(--scr-accent-contrast);background:color-mix(in srgb,var(--scr-accent) 10%,transparent)}
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LocalSyncStatusComponent {
  readonly tr=uiText;
  readonly engine = inject(SyncEngineService);
  readonly shell = inject(ShellStateService);
  private readonly sketch = inject(SketchDraftStore);
  /** Color del punto: verde guardado, ámbar pendiente, rojo problema, cobre solo-local. */
  readonly tone = computed(() => {
    if (this.sketch.active()) return this.sketch.state() === 'error' ? 'error' : this.sketch.state() === 'saved' ? 'local' : 'pending';
    if (this.engine.storageError() || this.engine.conflicts()) return 'error';
    if (!this.engine.ready() || this.engine.pending()) return 'pending';
    return 'ok';
  });
  readonly label = computed(() => {
    // En Bocetos la barra habla del dibujo, que vive solo en este dispositivo:
    // decir «Sincronizado» ahí prometía una protección que no existía (QA-01).
    if (this.sketch.active()) {
      switch (this.sketch.state()) {
        case 'loading': return this.tr('Abriendo el boceto guardado…');
        case 'saving': return this.tr('Guardando el boceto en este dispositivo…');
        case 'error': return this.tr('No se pudo guardar el boceto · Exporta la imagen para no perderla');
        default: return this.tr('Boceto guardado en este dispositivo · No se sincroniza');
      }
    }
    if (this.engine.storageError()) return this.tr(this.engine.storageError());
    if (!this.engine.ready()) return this.tr('Comprobando guardado local…');
    if (this.engine.conflicts()) return this.tr('{p0} en conflicto · Revisar versiones', {p0: this.engine.conflicts()});
    if (this.engine.requiresAuthentication() && this.engine.pending()) return this.tr('Guardado localmente · Inicia sesión para sincronizar');
    if (this.engine.pending()) return this.engine.syncing() && this.engine.online()
      ? this.tr('Guardado localmente · Sincronizando {p0}', {p0: this.engine.pending()})
      : this.tr('Guardado localmente · {p0} pendientes', {p0: this.engine.pending()});
    return this.engine.online() ? this.tr('Sincronizado · Sin cambios pendientes') : this.tr('Sin cambios pendientes · Sin conexión');
  });
}
