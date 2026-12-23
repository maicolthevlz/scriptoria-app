import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { IonContent, IonSpinner } from '@ionic/angular/standalone';

import { humanError } from '../../core/services';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import {
  PageHeaderComponent,
  SectionHeaderComponent,
  StatusBadgeComponent,
  StatusTone,
} from '../../shared/design-system/primitives';
import { ScriptoriaArchiveService } from '../archive/scriptoria-archive.service';
import { OfflineRecord } from '../offline/offline.models';
import {
  ProtectionSeverity,
  ProtectionSignal,
  ProtectionSignalKind,
  ProtectionSnapshot,
  RecoveryActionKind,
  actionsForSignals,
} from './recovery.models';
import { RecoveryService } from './recovery.service';

const SIGNAL_ICONS: Readonly<Record<ProtectionSignalKind, string>> = {
  CONFLICT: 'git-branch',
  SYNC_FAILED: 'alert-triangle',
  INTERRUPTED_SAVE: 'alert-circle',
  PENDING_SYNC: 'refresh-cw',
  LOCAL_AHEAD: 'upload',
  STALE_BACKUP: 'download',
  VERSION_AVAILABLE: 'clock',
  SYNCED: 'check-circle',
};

const STATE_COPY: Readonly<Record<ProtectionSeverity, { title: string; detail: string; tone: StatusTone }>> = {
  OK: {
    get title(){return uiText("Sin pendientes detectados");},
    get detail(){return uiText("Este estado describe las copias verificadas; no sustituye un respaldo externo.");},
    tone: 'success',
  },
  ATTENTION: {
    get title(){return uiText("Hay trabajo por asegurar");},
    get detail(){return uiText("Hay copias locales por confirmar. Revísalas y exporta un respaldo si es necesario.");},
    tone: 'warning',
  },
  AT_RISK: {
    get title(){return uiText("Necesitamos tu decisión");},
    get detail(){return uiText("Hay cambios que no pudieron guardarse solos.");},
    tone: 'danger',
  },
};

/**
 * Recovery Center — how protected this project actually is.
 *
 * The page shows the *worst* truth first and never rounds it up. Everything
 * rendered here traces back to a real mechanism: the offline queue, the sync
 * state machine, and the `.scriptoria` bookkeeping from C3.
 */
@Component({
  selector: 'app-recovery-center',
  standalone: true,
  imports: [
    RouterLink,
    IonContent,
    IonSpinner,
    ScriptoriaIconComponent,
    PageHeaderComponent,
    SectionHeaderComponent,
    StatusBadgeComponent,
  ],
  template: `
    <ion-content [fullscreen]="true">
      <div class="scr-page is-narrow recovery-page">
        <app-page-header
          [heading]="tr('Protección del proyecto')"
          [eyebrow]="tr('Centro de recuperación')"
          icon="shield"
          [subheading]="tr('Qué está guardado, qué está en camino y qué necesita tu decisión.')"
        >
          <a class="scr-button is-ghost" [routerLink]="['/projects', projectId]">
            <app-icon name="arrow-left" size="15" />
            
            {{ tr('Proyecto') }}
          </a>
        </app-page-header>

        @if(error()){<p class="error" role="alert">{{tr(error())}}</p>}
        <section class="signal-list" [attr.aria-label]="tr('Copias en este dispositivo')">
          <h2>{{ tr('Copias locales recuperables') }}</h2>
          <p>{{ tr('Se muestran solo las copias de esta cuenta. Exportar no consulta Supabase ni modifica el manuscrito.') }}</p>
          @for(copy of localCopies();track copy.localId){
            <article class="recovery-copy"><strong>{{copy.title}}</strong><span>{{copy.syncState}} · {{copy.updatedAt}}</span>
              <button type="button" class="scr-button is-secondary" (click)="exportLocal(copy)">{{ tr('Exportar copia íntegra JSON') }}</button>
              <a [routerLink]="['/projects',projectId,'offline']">{{ tr('Revisar copia local') }}</a>
              @if(copy.remoteId){<a [routerLink]="['/projects',projectId,'documents',copy.remoteId]">{{ tr('Abrir documento / historial') }}</a>}
            </article>
          }@empty{<p>{{ tr('No se ha encontrado una copia local verificada. Esto no demuestra que el servidor haya perdido la obra.') }}</p>}
        </section>

        @if (loading()) {
          <div class="state-block"><ion-spinner [attr.aria-label]="tr('Comprobando protección')" /></div>
        } @else {
          @if (snapshot(); as state) {
            <!-- Headline: the worst signal, never an average. -->
            <section class="headline" [attr.data-state]="state.state">
              <span class="headline-icon">
                <app-icon [name]="headlineIcon()" size="24" />
              </span>

              <div class="headline-copy">
                <strong>{{ headline().title }}</strong>
                <p>{{ headline().detail }}</p>
              </div>

              <app-status-badge [label]="stateLabel()" [tone]="headline().tone" />
            </section>

            <!-- Mechanisms, each with its real timestamp. -->
            <section class="mechanisms">
              <article>
                <span class="mechanism-label">
                  <app-icon name="refresh-cw" size="15" />
                  
                  {{ tr('Sincronización') }}
                </span>
                <strong [class.is-off]="!recovery.online()">
                  {{ recovery.online() ? tr('Conectado') : tr('Sin conexión') }}
                </strong>
                <small>{{ lastSyncLabel() }}</small>
              </article>

              <article>
                <span class="mechanism-label">
                  <app-icon name="save" size="15" />
                  
                  {{ tr('Autoguardado') }}
                </span>
                <strong>{{ tr('Confirmación por guardado') }}</strong>
                <small>{{ tr('Revisa el indicador del editor; si falla, exporta su copia de emergencia.') }}</small>
              </article>

              <article>
                <span class="mechanism-label">
                  <app-icon name="download" size="15" />
                  
                  {{ tr('Respaldo .scriptoria') }}
                </span>
                <strong>{{ archiveLabel() }}</strong>
                <small>{{ tr('Copia de texto que tú controlas.') }}</small>
              </article>
            </section>

            @if (error(); as message) {
              <p class="error" role="alert">{{ message }}</p>
            }
            @if (notice(); as message) {
              <p class="success" role="status">{{ message }}</p>
            }

            <!-- Signals -->
            <app-section-header [label]="tr('Estado detallado')" icon="activity" />

            <section class="signal-list">
              @for (item of state.signals; track item.kind + item.summary) {
                <article class="signal" [attr.data-severity]="item.severity">
                  <span class="signal-icon">
                    <app-icon [name]="iconFor(item.kind)" size="16" />
                  </span>
                  <p>{{ tr(item.summary) }}</p>
                  <app-status-badge [label]="severityLabel(item.severity)" [tone]="toneFor(item.severity)" />
                </article>
              }
            </section>

            <!-- Actions the current state actually warrants -->
            <app-section-header [label]="tr('Acciones')" icon="wand" />

            <section class="action-row">
              @for (action of actions(); track action.kind) {
                <button
                  type="button"
                  class="scr-button"
                  [class.is-primary]="action.kind === primaryAction()"
                  [class.is-secondary]="action.kind !== primaryAction()"
                  [disabled]="busy()"
                  (click)="run(action.kind)"
                >
                  {{ busy() === action.kind ? tr('Trabajando…') : action.label }}
                </button>
              }
            </section>

            <!-- Conflicts need an explicit, per-record decision -->
            @if (conflicts().length) {
              <app-section-header [label]="tr('Conflictos por resolver')" icon="git-branch" [count]="conflicts().length" />

              <section class="conflict-list">
                @for (record of conflicts(); track record.localId) {
                  <article class="conflict">
                    <div class="conflict-copy">
                      <strong>{{ record.title }}</strong>
                      <small>{{ record.lastError }}</small>
                    </div>

                    <div class="conflict-actions">
                      <button
                        type="button"
                        class="scr-button is-secondary"
                        [disabled]="busy()"
                        (click)="keepLocal(record)"
                      >
                        
                        {{ tr('Conservar la mía') }}
                      </button>
                      <button
                        type="button"
                        class="scr-button is-ghost"
                        [disabled]="busy()"
                        (click)="keepRemote(record)"
                      >
                        
                        {{ tr('Usar la de la nube') }}
                      </button>
                    </div>
                  </article>
                }
              </section>

              <p class="conflict-note">
                
                {{ tr('«Conservar la mía» sobrescribe la versión del servidor. Es la única acción de esta pantalla que reemplaza contenido remoto.') }}
              </p>
            }
          }
        }
      </div>
    </ion-content>
  `,
  styles: [`
    .recovery-page { display: grid; align-content: start; gap: var(--scr-space-4); }
    .recovery-copy{display:flex;flex-wrap:wrap;align-items:center;gap:12px;padding:16px;border:1px solid var(--scr-border);border-radius:12px;min-width:0;}
    .recovery-copy strong{flex:1 1 180px;min-width:0;overflow-wrap:anywhere;}
    .recovery-copy span{flex:1 1 220px;min-width:0;overflow-wrap:anywhere;font-size:.85rem;}
    .recovery-copy a,.recovery-copy button{min-height:44px;max-width:100%;white-space:normal;}
    @media(max-width:600px){.recovery-copy{flex-direction:column;align-items:stretch;}.recovery-copy strong,.recovery-copy span{flex-basis:auto;}.recovery-copy a,.recovery-copy button{width:100%;}}

    .state-block { display: grid; place-items: center; min-height: 240px; }

    .headline {
      display: flex;
      align-items: center;
      gap: var(--scr-space-4);
      padding: var(--scr-space-5);
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-lg);
      background: var(--scr-panel-bg);
    }

    .headline[data-state='OK'] { border-color: var(--scr-success-soft); }
    .headline[data-state='ATTENTION'] { border-color: var(--scr-warning-soft); }
    .headline[data-state='AT_RISK'] { border-color: var(--scr-danger-soft); }

    .headline-icon {
      display: grid;
      flex: none;
      place-items: center;
      width: 48px;
      height: 48px;
      border-radius: var(--scr-radius-md);
      background: var(--scr-panel-inset);
      color: var(--scr-text-secondary);
    }

    .headline[data-state='OK'] .headline-icon { background: var(--scr-success-soft); color: var(--scr-success); }
    .headline[data-state='ATTENTION'] .headline-icon { background: var(--scr-warning-soft); color: var(--scr-warning); }
    .headline[data-state='AT_RISK'] .headline-icon { background: var(--scr-danger-soft); color: var(--scr-danger); }

    .headline-copy { flex: 1 1 auto; min-width: 0; }

    .headline-copy strong {
      display: block;
      font-family: var(--scr-font-display);
      font-size: 1.1rem;
      font-weight: var(--scr-weight-semibold);
    }

    .headline-copy p {
      margin-top: 3px;
      color: var(--scr-text-secondary);
      font-size: var(--scr-type-small);
    }

    .mechanisms {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
      gap: var(--scr-space-2);
    }

    .mechanisms article {
      display: grid;
      gap: 3px;
      padding: var(--scr-space-3) var(--scr-space-4);
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-md);
      background: var(--scr-panel-bg);
    }

    .mechanism-label {
      display: flex;
      align-items: center;
      gap: 6px;
      color: var(--scr-text-muted);
      font-size: var(--scr-type-eyebrow);
      font-weight: var(--scr-weight-semibold);
      letter-spacing: var(--scr-tracking-eyebrow);
      text-transform: uppercase;
    }

    .mechanisms strong { font-size: var(--scr-type-small); }
    .mechanisms strong.is-off { color: var(--scr-warning); }
    .mechanisms small { color: var(--scr-text-muted); font-size: var(--scr-type-micro); }

    .signal-list { display: grid; gap: var(--scr-space-2); }

    .signal {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: center;
      gap: var(--scr-space-3);
      padding: var(--scr-space-3);
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-md);
      background: var(--scr-panel-bg);
    }

    .signal-icon {
      display: grid;
      place-items: center;
      width: 32px;
      height: 32px;
      border-radius: var(--scr-radius-sm);
      background: var(--scr-panel-inset);
      color: var(--scr-text-muted);
    }

    .signal[data-severity='AT_RISK'] .signal-icon { color: var(--scr-danger); }
    .signal[data-severity='ATTENTION'] .signal-icon { color: var(--scr-warning); }
    .signal[data-severity='OK'] .signal-icon { color: var(--scr-success); }

    .signal p { font-size: var(--scr-type-small); }

    .action-row { display: flex; flex-wrap: wrap; gap: var(--scr-space-2); }

    .conflict-list { display: grid; gap: var(--scr-space-2); }

    .conflict {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--scr-space-3);
      padding: var(--scr-space-3) var(--scr-space-4);
      border: 1px solid var(--scr-danger-soft);
      border-radius: var(--scr-radius-md);
      background: var(--scr-panel-bg);
    }

    .conflict-copy { min-width: 0; }
    .conflict-copy strong { display: block; font-size: var(--scr-type-small); }
    .conflict-copy small { color: var(--scr-text-secondary); font-size: var(--scr-type-micro); }
    .conflict-actions { display: flex; flex: none; gap: var(--scr-space-2); }

    .conflict-note { color: var(--scr-text-muted); font-size: var(--scr-type-micro); }

    .success {
      padding: 10px 13px;
      border-radius: var(--scr-radius-md);
      background: var(--scr-success-soft);
      color: var(--scr-success);
      font-size: var(--scr-type-small);
    }

    @media (max-width: 640px) {
      .headline { flex-wrap: wrap; }
      .conflict { flex-direction: column; align-items: stretch; }
      .conflict-actions { flex-wrap: wrap; }
      .conflict-actions button { flex: 1 1 auto; }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecoveryCenterPage implements OnInit {
  readonly tr = uiText;

  readonly recovery = inject(RecoveryService);
  private readonly archive = inject(ScriptoriaArchiveService);

  readonly projectId: string;
  readonly loading = signal(true);
  readonly busy = signal<RecoveryActionKind | null>(null);
  readonly error = signal('');
  readonly notice = signal('');
  readonly snapshot = signal<ProtectionSnapshot | null>(null);
  readonly conflicts = signal<OfflineRecord[]>([]);
  readonly localCopies=signal<OfflineRecord[]>([]);
  exportLocal(record:OfflineRecord):void{
    const url=URL.createObjectURL(new Blob([JSON.stringify({format:'scriptoria-local-recovery-v1',record},null,2)],{type:'application/json;charset=utf-8'}));
    const link=document.createElement('a');link.href=url;link.download=`scriptoria-recovery-${record.localId}.json`;link.click();setTimeout(()=>URL.revokeObjectURL(url),30_000);
  }

  readonly headline = computed(() => STATE_COPY[this.snapshot()?.state ?? 'OK']);

  readonly headlineIcon = computed(() => {
    const state = this.snapshot()?.state ?? 'OK';
    if (state === 'AT_RISK') return 'alert-triangle';
    if (state === 'ATTENTION') return 'alert-circle';
    return 'shield';
  });

  readonly stateLabel = computed(() => {
    const state = this.snapshot()?.state ?? 'OK';
    if (state === 'AT_RISK') return uiText('En riesgo');
    if (state === 'ATTENTION') return uiText('Atención');
    return uiText('Al día');
  });

  readonly actions = computed(() => actionsForSignals(this.snapshot()?.signals ?? []));

  /** The action the current state most wants; everything else is secondary. */
  readonly primaryAction = computed<RecoveryActionKind>(() => {
    const kinds = new Set((this.snapshot()?.signals ?? []).map(signal => signal.kind));
    if (kinds.has('CONFLICT')) return 'REVIEW_CONFLICT';
    if (kinds.has('SYNC_FAILED') || kinds.has('PENDING_SYNC')) return 'RETRY_SYNC';
    return 'DOWNLOAD_ARCHIVE';
  });

  readonly lastSyncLabel = computed(() => {
    const at = this.snapshot()?.lastSyncedAt;
    return at ? uiText('Última vez: {p0}', {p0: relative(at)}) : uiText('Sin registros locales sincronizados.');
  });

  readonly archiveLabel = computed(() => {
    const at = this.snapshot()?.lastArchiveAt;
    return at ? relative(at) : uiText('Todavía ninguno');
  });

  constructor(route: ActivatedRoute) {
    this.projectId = route.snapshot.paramMap.get('projectId') ?? '';
  }

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try{this.localCopies.set(await this.recovery.localCopies(this.projectId));}catch{this.error.set(uiText("No se pudo verificar el almacén local. No borres datos ni reinstales."));}
    try {
      const [snapshot, conflicts] = await Promise.all([
        this.recovery.snapshot(this.projectId),
        this.recovery.conflicts(this.projectId),
      ]);
      this.snapshot.set(snapshot);
      this.conflicts.set(conflicts);
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.loading.set(false);
    }
  }

  async run(action: RecoveryActionKind): Promise<void> {
    if (this.busy()) return;
    this.busy.set(action);
    this.error.set('');
    this.notice.set('');

    try {
      if (action === 'RETRY_SYNC') {
        const snapshot = await this.recovery.retrySync(this.projectId);
        this.snapshot.set(snapshot);
        this.conflicts.set(await this.recovery.conflicts(this.projectId));
        this.notice.set(uiText("Sincronización reintentada."));
      } else if (action === 'DOWNLOAD_ARCHIVE') {
        await this.archive.download(this.projectId);
        this.notice.set(uiText("Respaldo .scriptoria descargado."));
        await this.load();
      } else {
        // COMPARE_LOCAL, RESTORE_VERSION and REVIEW_CONFLICT all resolve to
        // the per-record decisions below; refreshing surfaces them.
        await this.load();
      }
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.busy.set(null);
    }
  }

  async keepLocal(record: OfflineRecord): Promise<void> {
    await this.resolve(record, () => this.recovery.keepLocal(this.projectId, record),
      'Se conservó tu versión local.');
  }

  async keepRemote(record: OfflineRecord): Promise<void> {
    await this.resolve(record, () => this.recovery.keepRemote(record),
      'Se conservó la versión de la nube.');
  }

  iconFor(kind: ProtectionSignalKind): string {
    return SIGNAL_ICONS[kind];
  }

  severityLabel(severity: ProtectionSeverity): string {
    if (severity === 'AT_RISK') return uiText("En riesgo");
    if (severity === 'ATTENTION') return uiText("Atención");
    return uiText("Correcto");
  }

  toneFor(severity: ProtectionSeverity): StatusTone {
    if (severity === 'AT_RISK') return 'danger';
    if (severity === 'ATTENTION') return 'warning';
    return 'success';
  }

  trackSignal(_index: number, signal: ProtectionSignal): string {
    return `${signal.kind}:${signal.summary}`;
  }

  private async resolve(
    record: OfflineRecord,
    task: () => Promise<void>,
    message: string,
  ): Promise<void> {
    if (this.busy()) return;
    this.busy.set('REVIEW_CONFLICT');
    this.error.set('');
    this.notice.set('');

    try {
      await task();
      this.conflicts.update(items => items.filter(item => item.localId !== record.localId));
      this.snapshot.set(await this.recovery.snapshot(this.projectId));
      this.notice.set(message);
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.busy.set(null);
    }
  }
}

function relative(value: string): string {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return 'Sin fecha';

  const minutes = Math.floor(Math.max(0, Date.now() - timestamp) / 60_000);
  if (minutes < 1) return 'hace un momento';
  if (minutes < 60) return `hace ${minutes} min`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;

  const days = Math.floor(hours / 24);
  return days === 1 ? 'ayer' : `hace ${days} días`;
}
