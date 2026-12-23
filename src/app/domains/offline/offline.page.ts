import {LocalizedDatePipe} from '../../shared/i18n/localized-format.pipe';
import {uiText} from '../../shared/i18n/ui-locale';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { IonContent, IonSpinner } from '@ionic/angular/standalone';
import { humanError, ProjectRepository } from '../../core/services';
import { VisualAssetComponent } from '../../shared/components/visual-asset.component';
import { OfflineKind, OfflineMediaUpload, OfflineRecord, OfflineSyncState } from './offline.models';
import { OfflineStoreService } from './offline-store.service';
import { OfflineSyncService } from './offline-sync.service';
import { OfflineLibraryService } from './offline-library.service';
import { describeAge, describeSize } from './offline-library';
import { ConflictChoice, ConflictResolverComponent } from './conflict-resolver.component';
import { DocumentRepository } from '../../data/repositories/document.repository';
import { SupabaseEntityRepository } from '../../data/supabase/supabase-entity.repository';
import { QuickIdeaSyncRepository } from '../../data/repositories/quick-idea-sync.repository';
import {ImageUploadGateService} from '../monetization/image-upload-gate.service';

@Component({
  standalone: true, imports: [LocalizedDatePipe, CommonModule, ReactiveFormsModule, RouterLink, IonContent, IonSpinner, VisualAssetComponent, ConflictResolverComponent],
  template: `
    <ion-content [fullscreen]="true"><div class="page offline-page">
      <header><a [routerLink]="['/projects', projectId]">{{ tr('← Proyecto') }}</a><span class="network" [class.offline]="!sync.online()">● {{sync.online() ? tr('Con conexión') : tr('Sin conexión')}}</span></header>
      <p class="eyebrow">{{ tr('Escritura sin interrupciones') }}</p><h1>{{ tr('Trabajo offline') }}</h1>
      <p class="muted">{{ tr('Tus borradores quedan en {p0}. Tú decides cuándo enviarlos a Scriptoria.', {p0: (platformLabel)}) }}</p>
      <p class="error" role="alert" *ngIf="error()">{{tr(error())}}</p><p class="success" role="status" *ngIf="message()">{{tr(message())}}</p>

      <section class="sync-summary">
        <div><strong>{{counts().LOCAL}}</strong><small>{{ tr('Locales') }}</small></div><div><strong>{{counts().PENDING}}</strong><small>{{ tr('Pendientes') }}</small></div><div><strong>{{counts().SYNCED}}</strong><small>{{ tr('Sincronizados') }}</small></div><div><strong>{{counts().CONFLICT}}</strong><small>{{ tr('Conflictos') }}</small></div>
      </section>
      <button class="primary sync-all" type="button" (click)="syncAll()" [disabled]="sync.syncing() || (!counts().LOCAL && !counts().PENDING)">{{sync.syncing() ? tr('Sincronizando…') : tr('Sincronizar pendientes')}}</button>

      <!-- La copia para leer. Es lo contrario de los borradores: aquello es
           trabajo que aún no subió; esto es la obra que ya está arriba, traída
           para poder abrirla sin red. -->
      <section class="library">
        <div class="library-head">
          <div>
            <small class="eyebrow">{{ tr('Leer sin conexión') }}</small>
            <h2>{{ tr('Copia de esta obra') }}</h2>
          </div>
          @if (library.downloading(); as progress) {
            <span class="library-progress">{{ tr('Descargando {p0} / {p1}', {p0: (progress.done), p1: (progress.total)}) }}</span>
          } @else if (downloadedHere(); as copy) {
            <span class="library-state">{{ tr('{p0} capítulos · {p1} · {p2}', {p0: (copy.documents), p1: (size(copy.bytes)), p2: (age(copy.cachedAt))}) }}</span>
          }
        </div>
        @if (downloadedHere(); as copy) {
          @if (copy.complete !== true) { <p class="error" role="status">{{ tr('Copia parcial o anterior sin verificar. Actualízala antes de depender de ella sin conexión.') }}</p> }
        }

        <p class="muted">
          
          {{ tr('Trae el índice y el texto de los capítulos a este dispositivo. Las imágenes no: son el grueso del tamaño y no hacen falta para escribir.') }}
        </p>

        <div class="library-actions">
          <button type="button" class="primary" [disabled]="!!library.downloading() || !sync.online()" (click)="downloadWork()">
            {{ downloadedHere() ? tr('Actualizar la copia') : tr('Descargar para leer sin conexión') }}
          </button>
          @if (downloadedHere()) {
            <button type="button" (click)="removeWork()">{{ tr('Quitar la copia') }}</button>
          }
        </div>

        @if (library.error(); as libraryError) {
          <p class="error" role="alert">{{libraryError}}</p>
        }
      </section>

      <details class="new-draft">
        <summary><span><strong>{{ tr('Nuevo borrador local') }}</strong><small>{{ tr('Idea, capítulo, escena o ficha.') }}</small></span></summary>
        <form [formGroup]="form" (ngSubmit)="create()" class="section-fields">
          <label>{{ tr('Tipo') }}<select formControlName="kind"><option value="IDEA">{{ tr('Idea rápida') }}</option><option value="CHAPTER">{{ tr('Capítulo') }}</option><option value="SCENE">{{ tr('Escena') }}</option><option value="ENTITY_SHEET">{{ tr('Ficha narrativa') }}</option></select></label>
          <label *ngIf="form.controls.kind.value === 'ENTITY_SHEET'">{{ tr('Clase de ficha') }}<select formControlName="entityType"><option value="CHARACTER">{{ tr('Personaje') }}</option><option value="PLACE">{{ tr('Lugar') }}</option><option value="OBJECT">{{ tr('Objeto') }}</option><option value="POWER">{{ tr('Poder') }}</option></select></label>
          <label>{{ tr('Título') }}<input formControlName="title" maxlength="160" [placeholder]="tr('Nombre provisional')"></label>
          <label>{{ tr('Contenido') }}<textarea formControlName="content" rows="7" maxlength="20000" [placeholder]="tr('Escribe aunque no tengas conexión…')"></textarea></label>
          <button class="primary" [disabled]="form.invalid || saving()">{{saving() ? tr('Guardando…') : tr('Guardar en este dispositivo')}}</button>
        </form>
      </details>

      <div class="center" *ngIf="loading()"><ion-spinner /></div>
      <section class="media-pending" *ngIf="!loading() && mediaUploads().length">
        <div class="record-heading"><div><small class="eyebrow">{{ tr('Archivos protegidos') }}</small><h2>{{ tr('Imágenes pendientes') }}</h2></div><span class="state" data-state="PENDING">{{mediaUploads().length}}</span></div>
        <p class="muted">{{ tr('Ya están optimizadas y guardadas en este dispositivo. Se subirán automáticamente al volver la conexión.') }}</p>
        <article *ngFor="let upload of mediaUploads(); trackBy: trackMediaUpload">
          <div><strong>{{upload.input.title || upload.fileName}}</strong><small class="muted">{{size(upload.file.size)}} · {{upload.createdAt | scrDate:'short'}}</small>@if (upload.lastError) { <small>{{upload.lastError}}</small> }</div>
          @if(upload.input.unlockState==='pending_unlock') { <button type="button" (click)="unlockMedia(upload)" [disabled]="busyId() === upload.id || !sync.online()">{{ tr('Desbloquear carga') }}</button> }
          <button class="danger-link" type="button" (click)="removeMedia(upload)" [disabled]="busyId() === upload.id">{{ tr('Descartar') }}</button>
        </article>
      </section>
      <section class="offline-list" *ngIf="!loading()">
        <div class="empty compact-empty offline-empty" *ngIf="!records().length && !mediaUploads().length"><app-visual-asset assetKey="stateOffline" /><div><h2>{{ tr('No hay trabajo local pendiente') }}</h2><p class="muted">{{ tr('Crea un borrador o sigue trabajando: Scriptoria protegerá lo que no pueda subir.') }}</p></div></div>
        <article *ngFor="let item of records(); trackBy: trackRecord">
          <div class="record-heading"><div><small class="eyebrow">{{kindLabel(item.kind)}}</small><h2>{{item.title}}</h2></div><span class="state" [attr.data-state]="item.syncState">{{stateLabel(item.syncState)}}</span></div>
          <p class="preview">{{content(item) || tr('Sin contenido todavía.')}}</p><small class="muted">{{ tr('Actualizado {p0}', {p0: (item.updatedAt | scrDate:'short')}) }}</small>
          <p class="conflict" *ngIf="item.lastError">{{item.lastError}}</p>
          @if (item.kind !== 'WORKSPACE' && !item.payload['contentJson'] && !item.payload['snapshot'] && !item.payload['deleted']) {
          <details><summary><span><strong>{{ tr('Editar copia local') }}</strong><small>{{ tr('Guarda el borrador en este dispositivo.') }}</small></span></summary>
            <div class="section-fields"><label>{{ tr('Título') }}<input [value]="draftTitle(item)" (input)="setDraft(item.localId, 'title', $event)" maxlength="160"></label><label>{{ tr('Contenido') }}<textarea [value]="draftContent(item)" (input)="setDraft(item.localId, 'content', $event)" rows="7" maxlength="20000"></textarea></label><button class="secondary" type="button" (click)="saveLocal(item)" [disabled]="busyId() === item.localId">{{ tr('Guardar localmente') }}</button></div>
          </details>
          }
          <button class="secondary" type="button" (click)="exportRecord(item)">{{ tr('Exportar copia íntegra') }}</button>
          <!-- El conflicto, con las dos versiones delante. Elegir a ciegas
               entre «la mía» y «la suya» es perder trabajo sin enterarse. -->
          @if (item.syncState === 'CONFLICT') {
            @if (resolvingId() === item.localId) {
              @if (remoteText() === null) {
                <p class="muted">{{ tr('Trayendo la versión del servidor…') }}</p>
              } @else {
                <app-conflict-resolver
                  [allowCopy]="item.kind !== 'WORKSPACE'"
                  [mine]="content(item)"
                  [theirs]="remoteText()!"
                  (choose)="resolve(item, $event)"
                  (dismiss)="resolvingId.set('')"
                />
              }
            } @else {
              <button class="secondary" type="button" (click)="openResolver(item)" [disabled]="!sync.online()">
                
                {{ tr('Ver las dos versiones') }}
              </button>
            }
          }

          <div class="record-actions">
            <button class="secondary" type="button" *ngIf="item.syncState === 'LOCAL'" (click)="send(item)" [disabled]="!sync.online() || busyId() === item.localId">{{ tr('Enviar ahora') }}</button>
            <a *ngIf="item.syncState === 'SYNCED' && item.remoteId" [routerLink]="remoteRoute(item)">{{ tr('Abrir versión sincronizada') }}</a>
            <button class="danger-link" type="button" (click)="remove(item)" [disabled]="busyId() === item.localId">{{ tr('Eliminar copia local') }}</button>
          </div>
        </article>
      </section>
    </div></ion-content>
  `,
  styles: [`
    header{display:flex;justify-content:space-between;gap:12px}.network{font-weight: var(--scr-weight-bold);color:var(--scr-success)}.network.offline{color:var(--scr-danger)}.sync-summary{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:20px 0}.sync-summary div{text-align:center;background:var(--scr-surface);border:1px solid var(--scr-border);border-radius: var(--scr-radius-lg);padding:12px 6px}.sync-summary strong,.sync-summary small{display:block}.sync-summary strong{font-size:1.35rem}.sync-summary small{color:var(--scr-muted);font-size:.7rem}.sync-all{width:100%;margin-bottom:16px}.library{border:1px solid var(--scr-border);background:var(--scr-surface);border-radius: var(--scr-radius-xl);padding:17px;margin-bottom:20px;display:grid;gap:10px}.library-head{display:flex;justify-content:space-between;gap:12px;align-items:start}.library-head h2{margin:.2rem 0}.library-state,.library-progress{font-size:var(--scr-type-micro);color:var(--scr-muted);text-align:right}.library-progress{color:var(--scr-accent)}.library-actions{display:flex;gap:9px;flex-wrap:wrap}.library-actions button{min-height:44px;padding:0 16px;border:1px solid var(--scr-border);border-radius:999px;background:transparent;color:var(--ion-text-color)}.library-actions button.primary{border-color:var(--scr-primary)}.new-draft{margin:8px 0 24px}.media-pending{display:grid;gap:10px;margin:0 0 20px;padding:17px;border:1px solid color-mix(in srgb,var(--scr-warning,#d9a441) 42%,var(--scr-border));border-radius:var(--scr-radius-xl);background:var(--scr-surface)}.media-pending h2,.media-pending p{margin:.2rem 0}.media-pending article{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 0;border-top:1px solid var(--scr-border)}.media-pending article div{display:grid;gap:3px;min-width:0}.media-pending article strong{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.offline-list{display:grid;gap:14px}.offline-list article{border:1px solid var(--scr-border);background:var(--scr-surface);border-radius: var(--scr-radius-xl);padding:17px}.record-heading{display:flex;justify-content:space-between;gap:12px;align-items:start}.record-heading h2{margin:.2rem 0}.state{font-weight: var(--scr-weight-bold);font-size:var(--scr-type-eyebrow);padding:7px 9px;border-radius:999px;background:var(--scr-surface-soft)}.state[data-state=PENDING]{color:#9a6200}.state[data-state=SYNCED]{color:var(--scr-success)}.state[data-state=CONFLICT]{color:var(--scr-danger)}.preview{white-space:pre-wrap;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}.conflict{color:var(--scr-danger);font-weight: var(--scr-weight-bold)}.record-actions{display:flex;gap:9px;flex-wrap:wrap;align-items:center;margin-top:12px}.record-actions a{font-weight: var(--scr-weight-bold)}.danger-link{border:0;background:transparent;color:var(--scr-danger);min-height:44px;font-weight: var(--scr-weight-bold)}.compact-empty{min-height:260px}.offline-empty{position:relative;isolation:isolate;overflow:hidden;align-content:end;padding:22px}.offline-empty app-visual-asset{z-index:-2;opacity:.72}.offline-empty:after{content:'';position:absolute;z-index:-1;inset:0;background:linear-gradient(180deg,transparent 20%,var(--scr-app-bg) 92%)}.offline-empty>div{position:relative}select{width:100%;min-height:50px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-lg);padding:12px 14px;background:var(--scr-surface);color:var(--ion-text-color)}@media(max-width:430px){.sync-summary{grid-template-columns:repeat(2,1fr)}.media-pending article{align-items:flex-start;flex-direction:column}}
  `], changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OfflinePage implements OnInit {
  readonly tr = uiText;

  private readonly imageGate=inject(ImageUploadGateService);
  async unlockMedia(upload:OfflineMediaUpload):Promise<void>{
    if(this.busyId())return;this.busyId.set(upload.id);this.error.set('');
    try{if(await this.imageGate.unlock({...upload.input,projectId:upload.projectId,mediaId:upload.id})){await this.store.markMediaUnlockState(upload.id,'unlocked');await this.runSync();}}
    catch{this.error.set(uiText("La imagen sigue guardada. No pudimos verificar el desbloqueo."));}
    finally{this.busyId.set('');await this.reload();}
  }
  readonly projectId: string; get platformLabel(): string { return /android/i.test(navigator.userAgent) ? uiText('SQLite en Android') : uiText('IndexedDB del navegador'); }
  readonly records = signal<OfflineRecord[]>([]); readonly mediaUploads = signal<OfflineMediaUpload[]>([]); readonly loading = signal(true); readonly saving = signal(false); readonly busyId = signal(''); readonly error = signal(''); readonly message = signal('');
  readonly counts = computed(() => { const counts = this.records().reduce((sum, item) => ({ ...sum, [item.syncState]: sum[item.syncState] + 1 }), { LOCAL: 0, PENDING: 0, SYNCED: 0, CONFLICT: 0 } as Record<OfflineSyncState, number>); counts.PENDING += this.mediaUploads().length; return counts; });
  readonly form; private readonly drafts = signal<Record<string, { title: string; content: string }>>({});

  readonly library = inject(OfflineLibraryService);
  /** El resumen de la copia de **esta** obra, si la hay. */
  readonly downloadedHere = computed(() => this.library.downloaded().find(copy => copy.projectId === this.projectId) ?? null);

  constructor(route: ActivatedRoute, fb: FormBuilder, private readonly store: OfflineStoreService, readonly sync: OfflineSyncService) { this.projectId = route.snapshot.paramMap.get('projectId') ?? ''; this.form = fb.nonNullable.group({ kind: ['IDEA' as OfflineKind, Validators.required], entityType: ['CHARACTER'], title: ['', [Validators.required, Validators.maxLength(160)]], content: ['', Validators.maxLength(20000)] }); }
  async ngOnInit(): Promise<void> { await this.sync.initialize(); await this.library.refresh(); await this.reload(); if (this.sync.online() && (this.mediaUploads().length > 0 || this.records().some(item => item.syncState === 'PENDING'))) await this.runSync(); }

  size(bytes: number): string { return describeSize(bytes); }
  age(cachedAt: string): string { return describeAge(cachedAt, new Date()); }

  /* ── Conflictos ──────────────────────────────────────────────────── */

  readonly resolvingId = signal('');
  /** El texto del servidor. Nulo mientras se trae. */
  readonly remoteText = signal<string | null>(null);
  private readonly documents = inject(DocumentRepository);
  private readonly entities = inject(SupabaseEntityRepository);
  private readonly ideas = inject(QuickIdeaSyncRepository);
  private readonly projects = inject(ProjectRepository);
  private comparedRevision: string | number | undefined;

  async openResolver(item: OfflineRecord): Promise<void> {
    this.resolvingId.set(item.localId);
    this.remoteText.set(null);
    this.error.set('');
    this.comparedRevision = undefined;

    if (!item.remoteId) {
      // Sin id remoto no hay conflicto que comparar: es un documento nuevo.
      this.remoteText.set('');
      return;
    }

    try {
      if(item.kind==='WORKSPACE'){
        const remote=await this.projects.readWorkspaceRemote(item);
        this.comparedRevision=remote.revision;
        this.remoteText.set(JSON.stringify(remote.snapshot,null,2));return;
      }
      if (item.kind === 'ENTITY_SHEET') {
        const remote = await this.entities.get(this.projectId,item.remoteId);
        this.comparedRevision = remote.serverRevision ?? remote.updatedAt.toISOString();
        this.remoteText.set(JSON.stringify(remote,null,2));
        return;
      }
      if (item.kind === 'IDEA') {
        const remote = await this.ideas.get(this.projectId,item.remoteId);
        this.comparedRevision = remote.updatedAt;
        this.remoteText.set(remote.content ?? '');
        return;
      }
      const remote = await this.documents.getPersistedDocument(this.projectId, item.remoteId);
      this.comparedRevision = remote.version;
      this.remoteText.set(remote.plainText ?? '');
    } catch (error) {
      this.resolvingId.set('');
      this.error.set(humanError(error));
    }
  }

  /**
   * Las tres salidas.
   *
   * «Las dos» suelta el `remoteId` y deja que la sincronización cree un
   * documento nuevo; «la mía» fuerza el envío; «la del servidor» retira la
   * copia local. Solo esta última destruye algo, y por eso es la única que
   * pregunta.
   */
  async resolve(item: OfflineRecord, choice: ConflictChoice): Promise<void> {
    if (this.busyId()) return;
    this.busyId.set(item.localId);
    this.error.set('');

    try {
      if (choice === 'BOTH') {
        if(item.kind==='WORKSPACE')throw new Error('Exporta la copia de ajustes antes de elegir una versión.');
        const copy = await this.store.detachAsCopy(item);
        await this.runSync();
        this.message.set((await this.store.get(copy.localId))?.syncState === 'SYNCED'
          ? 'Se conservaron las dos: la copia aparte fue sincronizada.' : 'Se conservaron las dos: la copia aparte está guardada localmente y pendiente de sincronización.');
      } else if (choice === 'MINE') {
        if (this.comparedRevision === undefined) throw new Error('Compara la versión remota antes de reemplazarla.');
        await this.store.enqueue(item, true, this.comparedRevision);
        await this.runSync();
        const after = await this.store.get(item.localId);
        this.message.set(after?.syncState === 'SYNCED' ? 'Tu versión fue confirmada por el servidor.'
          : after?.syncState === 'CONFLICT' ? 'La versión remota cambió. Revisa de nuevo ambas copias.' : 'Tu versión está guardada localmente y sigue pendiente.');
      } else {
        if (!confirm(item.kind==='WORKSPACE'?'¿Descartar tus ajustes locales y usar la configuración del servidor? Puedes exportar la copia antes de continuar.':'¿Descartar tu copia local y quedarte con la del servidor? Esto sí borra tu texto.')) return;
        if(item.kind==='WORKSPACE'){
          await this.projects.acceptWorkspaceRemote(item);
          await this.reload();this.resolvingId.set('');this.message.set(uiText("Se guardó la configuración del servidor."));return;
        }
        if (item.remoteId) {
          const remote = item.kind === 'ENTITY_SHEET' ? await this.entities.get(this.projectId,item.remoteId)
            : item.kind === 'IDEA' ? null : await this.documents.getPersistedDocument(this.projectId,item.remoteId);
          if (remote) await this.library.rememberDurably(this.projectId,item.kind === 'ENTITY_SHEET'?'ENTITY':'DOCUMENT',item.remoteId,remote);
        }
        await this.store.remove(item.localId,item);
        await this.reload();
        this.message.set(uiText("Se descartó la copia local."));
      }
      this.resolvingId.set('');
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.busyId.set('');
    }
  }

  async downloadWork(): Promise<void> {
    this.message.set('');
    try {
      const documents = await this.library.download(this.projectId);
      this.message.set(uiText("{p0}: {p1} {p2} en este dispositivo.", {p0: (this.downloadedHere()?.complete === true ? 'Copia de texto y fichas lista' : 'Copia parcial'), p1: (documents), p2: (documents === 1 ? 'capítulo' : 'capítulos')}));
    } catch {
      // `library.error` ya lo cuenta en su sitio; repetirlo arriba sería el
      // mismo fallo dicho dos veces.
    }
  }

  async removeWork(): Promise<void> {
    if (!confirm('¿Quitar la copia local de esta obra? Lo que esté sin sincronizar no se toca.')) return;
    await this.library.remove(this.projectId);
    this.message.set(uiText("La copia local se retiró de este dispositivo."));
  }
  async reload(): Promise<void> { this.loading.set(true); try { const [items, mediaUploads] = await Promise.all([this.store.list(this.projectId), this.store.mediaUploads(this.projectId)]); this.records.set(items); this.mediaUploads.set(mediaUploads); this.drafts.set(Object.fromEntries(items.map(item => [item.localId, { title: item.title, content: this.content(item) }]))); } catch (error) { this.error.set(humanError(error)); } finally { this.loading.set(false); } }
  async create(): Promise<void> { this.form.markAllAsTouched(); if (this.form.invalid || this.saving()) return; this.saving.set(true); this.error.set(''); try { const record = await this.store.create({ projectId: this.projectId, ...this.form.getRawValue() }); this.records.update(items => [record, ...items]); this.drafts.update(items => ({ ...items, [record.localId]: { title: record.title, content: this.content(record) } })); this.form.reset({ kind: 'IDEA', entityType: 'CHARACTER', title: '', content: '' }); this.message.set(uiText("Borrador guardado en este dispositivo.")); } catch (error) { this.error.set(error instanceof Error ? error.message : humanError(error)); } finally { this.saving.set(false); } }
  async saveLocal(item: OfflineRecord): Promise<void> { const draft = this.drafts()[item.localId]; if (!draft?.title.trim() || this.busyId()) return; this.busyId.set(item.localId); try { const updated = await this.store.update(item, draft); this.replace(updated); this.message.set(uiText("Cambios guardados localmente.")); } catch (error) { this.error.set(humanError(error)); } finally { this.busyId.set(''); } }
  async send(item: OfflineRecord): Promise<void> { if (this.busyId()) return; this.busyId.set(item.localId); try { this.replace(await this.store.enqueue(item)); await this.runSync(); } catch (error) { this.error.set(humanError(error)); } finally { this.busyId.set(''); } }
  async syncAll(): Promise<void> { this.error.set(''); this.message.set(''); try { await this.store.enqueueAllLocal(this.projectId); await this.runSync(); } catch (error) { this.error.set(humanError(error)); } }
  async remove(item: OfflineRecord): Promise<void> { if (this.busyId() || !confirm(`¿Eliminar la copia local de “${item.title}”?`)) return; this.busyId.set(item.localId); try { await this.store.remove(item.localId,item); this.records.update(items => items.filter(record => record.localId !== item.localId)); } catch (error) { this.error.set(humanError(error)); } finally { this.busyId.set(''); } }
  async removeMedia(upload: OfflineMediaUpload): Promise<void> { if (this.busyId() || !confirm(`¿Descartar la imagen pendiente “${upload.input.title || upload.fileName}”? No se podrá recuperar.`)) return; this.busyId.set(upload.id); try { await this.store.removeMediaUpload(upload.id); this.mediaUploads.update(items => items.filter(item => item.id !== upload.id)); this.message.set(uiText("La imagen pendiente se retiró del dispositivo.")); } catch (error) { this.error.set(humanError(error)); } finally { this.busyId.set(''); } }
  private async runSync(): Promise<void> { const result = await this.sync.syncProject(this.projectId); await this.reload(); this.message.set(result.conflicts ? `${result.synced} sincronizados y ${result.conflicts} con conflicto.` : result.deferred ? `${result.synced} sincronizados; ${result.deferred} siguen locales.` : `${result.synced} borradores sincronizados.`); }
  exportRecord(item: OfflineRecord): void {
    const url = URL.createObjectURL(new Blob([JSON.stringify({format:'scriptoria-local-recovery-v1',record:item},null,2)],{type:'application/json;charset=utf-8'}));
    const anchor = document.createElement('a'); anchor.href=url; anchor.download=`scriptoria-recovery-${item.localId}.json`; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url),30_000);
  }
  content(item: OfflineRecord): string { return (item.kind === 'ENTITY_SHEET'||item.kind==='WORKSPACE') && item.payload['snapshot'] ? JSON.stringify(item.payload['snapshot'],null,2) : String(item.payload['content'] ?? ''); } draftTitle(item: OfflineRecord): string { return this.drafts()[item.localId]?.title ?? item.title; } draftContent(item: OfflineRecord): string { return this.drafts()[item.localId]?.content ?? this.content(item); }
  setDraft(id: string, field: 'title' | 'content', event: Event): void { const value = (event.target as HTMLInputElement | HTMLTextAreaElement).value; this.drafts.update(items => ({ ...items, [id]: { title: items[id]?.title ?? '', content: items[id]?.content ?? '', [field]: value } })); }
  remoteRoute(item: OfflineRecord): unknown[] { if(item.kind==='WORKSPACE')return ['/projects',this.projectId,'settings']; if (item.kind === 'IDEA') return ['/projects', this.projectId, 'ideas']; if (item.kind === 'CHAPTER' || item.kind === 'SCENE') return ['/projects', this.projectId, 'documents', item.remoteId]; const type = String(item.payload['entityType'] ?? 'CHARACTER'); return type === 'CHARACTER' ? ['/projects', this.projectId, 'characters', item.remoteId] : ['/projects', this.projectId, 'worldbuilding', item.remoteId]; }
  kindLabel(kind: OfflineKind): string { return ({ IDEA: 'Idea rápida', CHAPTER: 'Capítulo', SCENE: 'Escena', ENTITY_SHEET: 'Ficha narrativa',WORKSPACE:'Ajustes de la obra' } as const)[kind]; } stateLabel(state: OfflineSyncState): string { return ({ LOCAL: 'Local', PENDING: 'Pendiente', SYNCED: 'Sincronizado', CONFLICT: 'Conflicto' } as const)[state]; }
  trackRecord(_index: number, item: OfflineRecord): string { return item.localId; } trackMediaUpload(_index: number, upload: OfflineMediaUpload): string { return upload.id; } private replace(updated: OfflineRecord): void { this.records.update(items => items.map(item => item.localId === updated.localId ? updated : item)); }
}
