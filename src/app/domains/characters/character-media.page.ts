import {AccessibleDialogDirective} from '../../shared/accessibility/dialog.directive';
import {uiText} from '../../shared/i18n/ui-locale';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { IonContent, IonSpinner } from '@ionic/angular/standalone';
import { humanError } from '../../core/services';
import { EntityRepository } from '../../data/repositories/entity.repository';
import { MediaRepository } from '../../data/repositories/media.repository';
import { AdPolicyService } from '../monetization/ad-policy.service';
import { CharacterImageAllowance, canUploadCharacterImage, remainingCharacterImageSlots } from '../media/character-media-quota';
import { NarrativeEntity } from '../entities/entity.models';
import { MEDIA_CATEGORIES, MediaAssetWithUrl, MediaCategory, MediaValidationError } from '../media/media.models';
import { OfflineMediaUploadQueued } from '../offline/offline.models';

const CATEGORY_LABELS: Record<MediaCategory, string> = {
  get PROJECT_COVER(){return uiText("Portada del proyecto");},
  get PROJECT_IMAGE(){return uiText("Imagen del proyecto");},
  get PROFILE(){return uiText("Perfil");},
  get FULL_BODY(){return uiText("Cuerpo completo");},
  get FACE(){return uiText("Rostro");},
  get SIDE_VIEW(){return uiText("Vista lateral");},
  get EXPRESSION(){return uiText("Expresión");},
  get OUTFIT(){return uiText("Vestuario");},
  get TRANSFORMATION(){return uiText("Transformación");},
  get AGE_STAGE(){return uiText("Etapa de edad");},
  get SKETCH(){return uiText("Boceto");},
  get REFERENCE(){return uiText("Referencia");},
  get COLOR_PALETTE(){return uiText("Paleta de color");},
  get WEAPON(){return uiText("Arma");},
  get OBJECT(){return uiText("Objeto");},
  get SCENE(){return uiText("Escena");},
  get MAP(){return uiText("Mapa");},
  get EXTERIOR(){return uiText("Exterior");},
  get INTERIOR(){return uiText("Interior");},
  get STORYBOARD(){return uiText("Storyboard");},
  get PAGE_DRAFT(){return uiText("Página borrador");},
  get PAGE_FINAL(){return uiText("Página final");},
  get OTHER(){return uiText("Otra");},
};

@Component({
  standalone: true,
  imports: [AccessibleDialogDirective, CommonModule, ReactiveFormsModule, RouterLink, IonContent, IonSpinner],
  template: `
    <ion-content [fullscreen]="true">
      <div class="page media-page">
        <header><a [routerLink]="backRoute()">{{ tr('← Ficha') }}</a></header>
        <div class="center" *ngIf="loading()">
          <ion-spinner [attr.aria-label]="tr('Cargando galería')" />
        </div>
        <p class="error" role="alert" *ngIf="error()">{{ tr(error()) }}</p>
        <p class="muted" role="status" *ngIf="uploadStatus()">
          {{ uploadStatus() }}
        </p>
        <ng-container *ngIf="character() as item">
          <p class="eyebrow">{{ tr('Archivo visual de {p0}', {p0: (item.name)}) }}</p>
          <h1>{{ tr('Galería privada') }}</h1>
          <p class="muted">{{ tr('JPEG, PNG o WebP. Las imágenes se comprimen antes de guardarse en el espacio privado del proyecto.') }}</p>

          <section class="media-quota" *ngIf="isCharacterMedia() && quota() as allowance">
            <div>
              <strong>{{ quotaLabel(allowance) }}</strong>
              <small *ngIf="!allowance.unlimited">{{ tr('{p0} imágenes de personaje guardadas en este proyecto.', {p0: (allowance.usedCount)}) }}</small>
            </div>
            <span *ngIf="allowance.unlimited">{{ tr('Libertad total') }}</span>
          </section>

          <aside class="reward-gate" *ngIf="isCharacterMedia() && quota() && !canUpload()" [attr.aria-label]="tr('Desbloquear más imágenes')">
            <strong>{{ tr('Has usado los espacios disponibles de personajes.') }}</strong>
            <p>{{ tr('Desbloquea nuevos espacios viendo un anuncio. La recompensa se valida en el servidor antes de poder usarse.') }}</p>
            <div>
              <button type="button" class="primary" (click)="watchForImageSlots()" [disabled]="rewarding()">
                {{ rewarding() ? tr('Abriendo anuncio…') : tr('Desbloquear espacios viendo un anuncio') }}
              </button>
              <a routerLink="/apoyo">{{ tr('Ayuda al desarrollador · sin anuncios') }}</a>
              <button type="button" class="refresh-quota" (click)="refreshQuota()" [disabled]="rewarding()">{{ tr('Actualizar disponibilidad') }}</button>
            </div>
            <p class="muted" *ngIf="rewardStatus()" role="status">
              {{ rewardStatus() }}
            </p>
          </aside>

          <details class="upload-card">
            <summary>
              <span><strong>{{ tr('Subir imagen') }}</strong><small>{{ tr('Agrega una referencia y sus datos.') }}</small></span>
            </summary>
            <form [formGroup]="uploadForm" (ngSubmit)="upload()" class="section-fields">
              <label>{{ tr('Archivo') }}<input type="file" accept="image/jpeg,image/png,image/webp" (change)="selectFile($event)" /></label>
              <small class="selected-file" *ngIf="selectedFile()">{{ selectedFile()!.name }} · {{ fileSize(selectedFile()!.size) }}</small>
              <label>{{ tr('Título') }}<input formControlName="title" maxlength="160" /></label>
              <label
                >{{ tr('Categoría') }}<select formControlName="category">
                  <option *ngFor="let category of categories" [value]="category">
                    {{ categoryLabel(category) }}
                  </option>
                </select></label
              >
              <label>{{ tr('Descripción') }}<textarea formControlName="description" rows="3" maxlength="1000"></textarea></label>
              <label>{{ tr('Texto alternativo') }}<input formControlName="altText" maxlength="300" [placeholder]="tr('Describe la imagen para accesibilidad')" /></label>
              <label>{{ tr('Artista') }}<input formControlName="artistName" maxlength="160" /></label>
              <label>{{ tr('Fuente') }}<input formControlName="sourceUrl" type="url" [placeholder]="tr('https://')" /></label>
              <label>{{ tr('Etiquetas') }}<input formControlName="tags" [placeholder]="tr('ropa, batalla, referencia')" /></label>
              <button class="primary" [disabled]="!selectedFile() || uploading()">
                {{ uploading() ? tr('Comprimiendo y subiendo…') : tr('Subir imagen') }}
              </button>
            </form>
          </details>

          <div class="media-empty" *ngIf="!assets().length">
            <h2>{{ tr('Tu galería está vacía') }}</h2>
            <p class="muted">{{ tr('Sube una imagen para usarla como portada o referencia visual.') }}</p>
          </div>
          <section class="media-grid" *ngIf="assets().length" aria-live="polite">
            <article *ngFor="let asset of assets(); let index = index; trackBy: trackAsset" [class.cover]="item.coverMediaId === asset.id">
              <button class="image-button" type="button" (click)="openViewer(asset)"><img [src]="asset.signedUrl" [alt]="asset.altText || asset.title || 'Imagen de ' + item.name" width="640" height="400" loading="lazy" decoding="async" /><span *ngIf="item.coverMediaId === asset.id">{{ tr('Imagen principal') }}</span></button>
              <div class="media-copy">
                <strong>{{ asset.title || categoryLabel(asset.category) }}</strong
                ><small>{{ categoryLabel(asset.category) }} · {{ fileSize(asset.sizeBytes) }}</small>
                <p *ngIf="asset.description">{{ asset.description }}</p>
                <div class="tag-row" *ngIf="asset.tags.length">
                  <span *ngFor="let tag of asset.tags">{{ tag }}</span>
                </div>
              </div>
              <div class="media-actions">
                <button type="button" (click)="setCover(asset)" [disabled]="busyId()">
                  {{ item.coverMediaId === asset.id ? tr('Quitar portada') : tr('Usar de portada') }}
                </button>
                <button type="button" (click)="beginEdit(asset)" [disabled]="busyId()">{{ tr('Editar datos') }}</button>
                <button type="button" (click)="download(asset)" [disabled]="busyId() === asset.id">{{ tr('Descargar') }}</button>
                <button type="button" (click)="move(index, -1)" [disabled]="index === 0 || reordering()" [attr.aria-label]="tr('Mover imagen antes')">↑</button>
                <button type="button" (click)="move(index, 1)" [disabled]="index === assets().length - 1 || reordering()" [attr.aria-label]="tr('Mover imagen después')">↓</button>
                <button type="button" class="danger-link" (click)="remove(asset)" [disabled]="busyId() === asset.id">{{ tr('Eliminar') }}</button>
              </div>
            </article>
          </section>

          <div class="sheet-backdrop" *ngIf="editing() as asset" (click)="cancelEdit()">
            <section class="edit-sheet" role="dialog" aria-modal="true" scrDialog (scrDialogDismiss)="cancelEdit()" aria-labelledby="edit-media-title" (click)="$event.stopPropagation()">
              <h2 id="edit-media-title">{{ tr('Editar imagen') }}</h2>
              <form [formGroup]="editForm" (ngSubmit)="saveMetadata(asset)">
                <label>{{ tr('Título') }}<input formControlName="title" maxlength="160" /></label>
                <label
                  >{{ tr('Categoría') }}<select formControlName="category">
                    <option *ngFor="let category of categories" [value]="category">
                      {{ categoryLabel(category) }}
                    </option>
                  </select></label
                >
                <label>{{ tr('Descripción') }}<textarea formControlName="description" rows="3"></textarea></label>
                <label>{{ tr('Texto alternativo') }}<input formControlName="altText" maxlength="300" /></label>
                <label>{{ tr('Artista') }}<input formControlName="artistName" maxlength="160" /></label>
                <label>{{ tr('Fuente') }}<input formControlName="sourceUrl" type="url" /></label>
                <label>{{ tr('Etiquetas') }}<input formControlName="tags" /></label>
                <div class="two-actions"><button type="button" class="secondary" (click)="cancelEdit()">{{ tr('Cancelar') }}</button><button class="primary" [disabled]="busyId() === asset.id">{{ tr('Guardar') }}</button></div>
              </form>
            </section>
          </div>

          <div class="viewer" *ngIf="viewing() as asset" role="dialog" aria-modal="true" scrDialog (scrDialogDismiss)="closeViewer()" [attr.aria-label]="tr('Visor de imagen')">
            <div class="viewer-toolbar">
              <button type="button" (click)="closeViewer()">{{ tr('Cerrar') }}</button><label>{{ tr('Zoom') }}<input type="range" min="1" max="3" step="0.1" [value]="zoom()" (input)="setZoom($event)" /></label>
            </div>
            <div class="viewer-canvas" (click)="closeViewer()">
              <img [src]="asset.signedUrl" [alt]="asset.altText || asset.title || 'Imagen de ' + item.name" decoding="async" [style.transform]="'scale(' + zoom() + ')'" (click)="$event.stopPropagation()" />
            </div>
          </div>
        </ng-container>
      </div>
    </ion-content>
  `,
  styles: [
    `
      select {
        width: 100%;
        min-height: 50px;
        border: 1px solid var(--scr-border);
        border-radius: var(--scr-radius-lg);
        padding: 12px 14px;
        background: var(--scr-surface);
        color: var(--ion-text-color);
      }
      .upload-card {
        margin: 24px 0;
      }
      .media-quota {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin: 20px 0;
        padding: 13px 15px;
        border: 1px solid var(--scr-border);
        border-radius: var(--scr-radius-lg);
        background: var(--scr-surface-soft);
      }
      .media-quota div {
        display: grid;
        gap: 3px;
      }
      .media-quota small {
        color: var(--scr-muted);
        font-size: 0.78rem;
      }
      .media-quota > span {
        color: var(--scr-gold);
        font-size: 0.76rem;
        font-weight: var(--scr-weight-bold);
      }
      .reward-gate {
        display: grid;
        gap: 10px;
        margin: 20px 0;
        padding: 18px;
        border: 1px solid color-mix(in srgb, var(--scr-gold) 34%, var(--scr-border));
        border-radius: var(--scr-radius-xl);
        background: linear-gradient(135deg, color-mix(in srgb, var(--scr-gold) 8%, var(--scr-surface)), var(--scr-surface));
      }
      .reward-gate p {
        margin: 0;
      }
      .reward-gate > div {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 10px;
      }
      .reward-gate a,
      .refresh-quota {
        border: 0;
        background: transparent;
        color: var(--scr-gold);
        font: inherit;
        font-size: 0.8rem;
        font-weight: var(--scr-weight-bold);
        text-decoration: none;
      }
      .selected-file {
        color: var(--scr-primary-dark);
        font-weight: var(--scr-weight-bold);
      }
      .media-empty {
        display: grid;
        place-items: center;
        text-align: center;
        min-height: 260px;
      }
      .media-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 12px;
      }
      .media-grid article {
        display: grid;
        align-content: start;
        overflow: hidden;
        border: 1px solid var(--scr-border);
        border-radius: var(--scr-radius-xl);
        background: var(--scr-surface);
      }
      .media-grid article.cover {
        border-color: var(--scr-primary);
        box-shadow: 0 0 0 2px color-mix(in srgb, var(--scr-primary) 20%, transparent);
      }
      .image-button {
        position: relative;
        border: 0;
        padding: 0;
        background: var(--scr-surface-soft);
        min-height: 180px;
        overflow: hidden;
      }
      .image-button img {
        width: 100%;
        height: 200px;
        display: block;
        object-fit: cover;
      }
      .image-button span {
        position: absolute;
        left: 8px;
        bottom: 8px;
        background: var(--scr-primary);
        color: white;
        border-radius: 999px;
        padding: 5px 9px;
        font-size: 0.7rem;
        font-weight: var(--scr-weight-bold);
      }
      .media-copy {
        display: grid;
        gap: 5px;
        padding: 12px;
      }
      .media-copy small,
      .media-copy p {
        color: var(--scr-muted);
        margin: 0;
        font-size: 0.78rem;
      }
      .tag-row {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
      }
      .tag-row span {
        padding: 3px 7px;
        border-radius: 999px;
        background: var(--scr-surface-soft);
        font-size: var(--scr-type-eyebrow);
      }
      .media-actions {
        display: grid;
        grid-template-columns: repeat(2, 1fr);
        gap: 1px;
        background: var(--scr-border);
        margin-top: auto;
      }
      .media-actions button {
        border: 0;
        border-radius: 0;
        background: var(--scr-surface-soft);
        color: var(--scr-primary-dark);
        padding: 8px;
        min-height: 42px;
        font-size: 0.74rem;
        font-weight: var(--scr-weight-bold);
      }
      .media-actions .danger-link {
        color: var(--scr-danger);
      }
      .sheet-backdrop {
        position: fixed;
        inset: 0;
        z-index: 140;
        background: rgba(16, 12, 22, 0.58);
        display: grid;
        align-items: end;
      }
      .edit-sheet{width:min(100%,720px);max-height:calc(88dvh - var(--scr-keyboard-inset, 0px));overflow:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;margin:auto;background:var(--ion-background-color);padding:22px 20px max(22px,env(safe-area-inset-bottom));border-radius:24px 24px 0 0}
      .two-actions {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 10px;
      }
      .viewer {
        position: fixed;
        inset: 0;
        z-index: 150;
        background: #111;
        display: grid;
        grid-template-rows: auto 1fr;
      }
      .viewer-toolbar {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 16px;
        padding: max(12px, env(safe-area-inset-top)) 14px 12px;
        color: white;
      }
      .viewer-toolbar button {
        background: #29252f;
        border: 0;
        border-radius: var(--scr-radius-md);
        color: white;
        padding: 8px 14px;
      }
      .viewer-toolbar label {
        display: flex;
        grid-template-columns: auto 130px;
        align-items: center;
        gap: 8px;
      }
      .viewer-canvas {
        overflow: auto;
        display: grid;
        place-items: center;
      }
      .viewer-canvas img {
        max-width: 90%;
        max-height: 80dvh;
        transition: transform 0.15s;
        transform-origin: center;
      }
      @media (max-width: 520px) {
        .media-grid {
          grid-template-columns: 1fr;
        }
        .image-button img {
          height: 280px;
        }
        .media-quota {
          align-items: flex-start;
          flex-direction: column;
        }
      }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CharacterMediaPage implements OnInit {
  readonly tr = uiText;

  readonly projectId: string;
  readonly entityId: string;
  readonly categories = MEDIA_CATEGORIES.filter((category) => category !== 'PROJECT_COVER' && category !== 'PROJECT_IMAGE');
  readonly character = signal<NarrativeEntity | null>(null);
  readonly assets = signal<MediaAssetWithUrl[]>([]);
  readonly selectedFile = signal<File | null>(null);
  readonly editing = signal<MediaAssetWithUrl | null>(null);
  readonly viewing = signal<MediaAssetWithUrl | null>(null);
  readonly zoom = signal(1);
  readonly loading = signal(true);
  readonly uploading = signal(false);
  readonly reordering = signal(false);
  readonly busyId = signal('');
  readonly error = signal('');
  readonly uploadStatus = signal('');
  readonly quota = signal<CharacterImageAllowance | null>(null);
  readonly rewarding = signal(false);
  readonly rewardStatus = signal('');
  readonly uploadForm;
  readonly editForm;
  private readonly detailSegment: 'characters' | 'worldbuilding';
  private readonly ads = inject(AdPolicyService);
  readonly isCharacterMedia = computed(() => this.character()?.typeKey === 'CHARACTER');
  readonly canUpload = computed(() => !this.isCharacterMedia() || (this.quota() !== null && canUploadCharacterImage(this.quota()!)));

  constructor(
    route: ActivatedRoute,
    fb: FormBuilder,
    private readonly entities: EntityRepository,
    private readonly media: MediaRepository,
  ) {
    this.projectId = route.snapshot.paramMap.get('projectId') ?? '';
    this.entityId = route.snapshot.paramMap.get('entityId') ?? '';
    this.detailSegment = route.snapshot.routeConfig?.path?.includes('worldbuilding') ? 'worldbuilding' : 'characters';
    this.uploadForm = fb.nonNullable.group({
      title: [''],
      description: [''],
      category: ['PROFILE' as MediaCategory],
      altText: [''],
      artistName: [''],
      sourceUrl: [''],
      tags: [''],
    });
    this.editForm = fb.nonNullable.group({
      title: [''],
      description: [''],
      category: ['OTHER' as MediaCategory, Validators.required],
      altText: [''],
      artistName: [''],
      sourceUrl: [''],
      tags: [''],
    });
  }
  async ngOnInit(): Promise<void> {
    try {
      const [character, assets] = await Promise.all([this.entities.get(this.projectId, this.entityId, { status: 'ACTIVE' }), this.media.list({ projectId: this.projectId, entityId: this.entityId })]);
      this.character.set(character);
      this.assets.set(assets);
      if (character.typeKey === 'CHARACTER') await this.refreshQuota();
    } catch (error) {
      this.setError(error);
    } finally {
      this.loading.set(false);
    }
  }
  selectFile(event: Event): void {
    this.selectedFile.set((event.target as HTMLInputElement).files?.item(0) ?? null);
  }
  async upload(): Promise<void> {
    const file = this.selectedFile();
    if (!file || this.uploading()) return;
    this.uploading.set(true);
    this.error.set('');
    this.uploadStatus.set('');
    try {
      const value = this.uploadForm.getRawValue();
      await this.media.upload({
        projectId: this.projectId,
        entityId: this.entityId,
        file,
        title: value.title,
        description: value.description,
        category: value.category,
        altText: value.altText,
        artistName: value.artistName,
        sourceUrl: value.sourceUrl,
        tags: this.tags(value.tags),
      });
      this.selectedFile.set(null);
      this.uploadForm.reset({
        title: '',
        description: '',
        category: 'PROFILE',
        altText: '',
        artistName: '',
        sourceUrl: '',
        tags: '',
      });
      await this.reload();
      await this.refreshQuota();
    } catch (error) {
      if (error instanceof OfflineMediaUploadQueued) {
        this.selectedFile.set(null);
        this.uploadForm.reset({
          title: '',
          description: '',
          category: 'PROFILE',
          altText: '',
          artistName: '',
          sourceUrl: '',
          tags: '',
        });
        this.uploadStatus.set(error.message);
      } else {
        this.setError(error);
      }
    } finally {
      this.uploading.set(false);
    }
  }
  beginEdit(asset: MediaAssetWithUrl): void {
    this.editing.set(asset);
    this.editForm.setValue({
      title: asset.title ?? '',
      description: asset.description ?? '',
      category: asset.category,
      altText: asset.altText ?? '',
      artistName: asset.artistName ?? '',
      sourceUrl: asset.sourceUrl ?? '',
      tags: asset.tags.join(', '),
    });
  }
  cancelEdit(): void {
    this.editing.set(null);
  }
  async saveMetadata(asset: MediaAssetWithUrl): Promise<void> {
    if (this.busyId()) return;
    this.busyId.set(asset.id);
    this.error.set('');
    try {
      const value = this.editForm.getRawValue();
      await this.media.updateMetadata({
        projectId: this.projectId,
        mediaId: asset.id,
        ...value,
        tags: this.tags(value.tags),
      });
      this.editing.set(null);
      await this.reload();
    } catch (error) {
      this.setError(error);
    } finally {
      this.busyId.set('');
    }
  }
  async setCover(asset: MediaAssetWithUrl): Promise<void> {
    const character = this.character();
    if (!character || this.busyId()) return;
    this.busyId.set(asset.id);
    this.error.set('');
    try {
      const next = character.coverMediaId === asset.id ? null : asset.id;
      await this.media.setCover(this.projectId, this.entityId, next);
      this.character.set({ ...character, coverMediaId: next });
    } catch (error) {
      this.setError(error);
    } finally {
      this.busyId.set('');
    }
  }
  async download(asset: MediaAssetWithUrl): Promise<void> {
    if (this.busyId()) return;
    this.busyId.set(asset.id);
    this.error.set('');
    try {
      const result = await this.media.download(this.projectId, asset.id);
      const url = URL.createObjectURL(result.blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = result.fileName;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      this.setError(error);
    } finally {
      this.busyId.set('');
    }
  }
  async remove(asset: MediaAssetWithUrl): Promise<void> {
    if (!confirm(uiText("¿Eliminar esta imagen de forma permanente?")) || this.busyId()) return;
    this.busyId.set(asset.id);
    this.error.set('');
    try {
      await this.media.delete(this.projectId, asset.id);
      this.assets.update((items) => items.filter((item) => item.id !== asset.id));
      const character = this.character();
      if (character?.coverMediaId === asset.id) this.character.set({ ...character, coverMediaId: null });
      await this.refreshQuota();
    } catch (error) {
      this.setError(error);
    } finally {
      this.busyId.set('');
    }
  }
  async move(index: number, direction: -1 | 1): Promise<void> {
    const target = index + direction;
    if (target < 0 || target >= this.assets().length || this.reordering()) return;
    const previous = this.assets();
    const next = [...previous];
    [next[index], next[target]] = [next[target], next[index]];
    this.assets.set(next);
    this.reordering.set(true);
    try {
      await this.media.reorder({
        projectId: this.projectId,
        entityId: this.entityId,
        orderedMediaIds: next.map((item) => item.id),
      });
    } catch (error) {
      this.assets.set(previous);
      this.setError(error);
    } finally {
      this.reordering.set(false);
    }
  }
  openViewer(asset: MediaAssetWithUrl): void {
    this.zoom.set(1);
    this.viewing.set(asset);
  }
  closeViewer(): void {
    this.viewing.set(null);
  }
  setZoom(event: Event): void {
    this.zoom.set(Number((event.target as HTMLInputElement).value));
  }
  categoryLabel(category: MediaCategory): string {
    return CATEGORY_LABELS[category];
  }
  quotaLabel(allowance: CharacterImageAllowance): string {
    const remaining = remainingCharacterImageSlots(allowance);
    return remaining === null ? 'Imágenes de personajes sin límite' : `${remaining} espacio${remaining === 1 ? '' : 's'} disponible${remaining === 1 ? '' : 's'}`;
  }
  async refreshQuota(): Promise<void> {
    if (!this.isCharacterMedia() && this.character()) return;
    try {
      this.quota.set(await this.media.characterImageAllowance(this.projectId));
    } catch (error) {
      this.setError(error);
    }
  }
  async watchForImageSlots(): Promise<void> {
    if (this.rewarding() || this.canUpload()) return;
    this.rewarding.set(true);
    this.rewardStatus.set('');
    try {
      const outcome = await this.ads.showRewarded('CHARACTER_MEDIA_SLOTS');
      if (!outcome.earned) {
        this.rewardStatus.set(uiText("El anuncio no se completó o no está disponible todavía. Puedes volver a intentarlo más tarde."));
        return;
      }
      const granted = await this.waitForServerReward();
      this.rewardStatus.set(granted ? 'Tus nuevos espacios ya están disponibles.' : 'Anuncio completado. La recompensa sigue en validación del servidor; vuelve a esta pantalla en unos instantes.');
    } catch {
      this.rewardStatus.set(uiText("No fue posible abrir el anuncio. La galería sigue disponible cuando vuelvas a intentarlo."));
    } finally {
      this.rewarding.set(false);
    }
  }
  fileSize(bytes: number): string {
    return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }
  trackAsset(_index: number, asset: MediaAssetWithUrl): string {
    return asset.id;
  }
  backRoute(): string[] {
    return ['/projects', this.projectId, this.detailSegment, this.entityId];
  }
  private tags(value: string): string[] {
    return value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }
  private async reload(): Promise<void> {
    this.assets.set(
      await this.media.list({
        projectId: this.projectId,
        entityId: this.entityId,
      }),
    );
  }
  /** El servidor, nunca el cliente, concede los espacios tras el callback SSV. */
  private async waitForServerReward(): Promise<boolean> {
    for (let attempt = 0; attempt < 4; attempt++) {
      await this.refreshQuota();
      if (this.canUpload()) return true;
      if (attempt < 3) await new Promise<void>((resolve) => setTimeout(resolve, 1500));
    }
    return false;
  }
  private setError(error: unknown): void {
    this.error.set(error instanceof MediaValidationError ? error.message : humanError(error));
  }
}
