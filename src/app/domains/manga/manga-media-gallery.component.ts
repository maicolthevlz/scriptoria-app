import {AccessibleDialogDirective} from '../../shared/accessibility/dialog.directive';
import {uiText} from '../../shared/i18n/ui-locale';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, Input, OnInit, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { humanError } from '../../core/services';
import { MediaRepository } from '../../data/repositories/media.repository';
import { MediaAssetWithUrl, MediaCategory, MediaValidationError } from '../media/media.models';
import { OfflineMediaUploadQueued } from '../offline/offline.models';
import { MangaImageCategory } from './manga.models';

const IMAGE_CATEGORIES: readonly MangaImageCategory[] = ['STORYBOARD', 'PAGE_DRAFT', 'PAGE_FINAL'];
const IMAGE_LABELS: Record<MangaImageCategory, string> = {
  get STORYBOARD(){return uiText("Storyboard");},
  get PAGE_DRAFT(){return uiText("Página borrador");},
  get PAGE_FINAL(){return uiText("Página final");},
};

@Component({
  selector: 'app-manga-media-gallery',
  standalone: true,
  imports: [AccessibleDialogDirective, CommonModule, ReactiveFormsModule],
  template: `
    <section class="manga-gallery">
      <div class="section-heading">
        <span><strong>{{ tr('Arte y producción') }}</strong><small>{{ tr('Storyboard, borrador y página final.') }}</small></span
        ><button type="button" class="secondary compact" (click)="toggleUpload()">
          {{ showUpload() ? tr('Cerrar') : tr('Subir imagen') }}
        </button>
      </div>
      <form *ngIf="showUpload()" [formGroup]="form" (ngSubmit)="upload()" class="upload-form">
        <label>{{ tr('Archivo') }}<input type="file" accept="image/jpeg,image/png,image/webp" (change)="selectFile($event)" /></label>
        <label
          >{{ tr('Etapa') }}<select formControlName="category">
            <option *ngFor="let category of categories" [value]="category">
              {{ categoryLabel(category) }}
            </option>
          </select></label
        >
        <label>{{ tr('Título') }}<input formControlName="title" maxlength="160" /></label>
        <label>{{ tr('Descripción') }}<textarea formControlName="description" rows="2" maxlength="1000"></textarea></label>
        <button class="primary" [disabled]="!file() || uploading()">
          {{ uploading() ? tr('Comprimiendo y subiendo…') : tr('Guardar imagen') }}
        </button>
      </form>
      <p class="error" *ngIf="error()">{{ tr(error()) }}</p>
      <p class="muted" role="status" *ngIf="status()">{{ tr(status()) }}</p>
      <p class="muted empty-copy" *ngIf="!loading() && !assets().length">{{ tr('Aún no hay imágenes de producción para este elemento.') }}</p>
      <div class="art-grid" *ngIf="assets().length">
        <article *ngFor="let asset of assets(); let index = index; trackBy: trackAsset">
          <button class="art-preview" [attr.aria-label]="asset.altText || asset.title || categoryLabel(asset.category)" type="button" (click)="viewer.set(asset)">
            <img [src]="asset.signedUrl" [alt]="asset.altText || asset.title || categoryLabel(asset.category)" width="640" height="360" loading="lazy" decoding="async" />
          </button>
          <div class="art-copy">
            <strong>{{ asset.title || categoryLabel(asset.category) }}</strong
            ><small>{{ categoryLabel(asset.category) }} · {{ fileSize(asset.sizeBytes) }}</small>
          </div>
          <div class="art-actions"><button type="button" (click)="move(index, -1)" [disabled]="index === 0 || reordering()" [attr.aria-label]="tr('Mover antes')">↑</button><button type="button" (click)="move(index, 1)" [disabled]="index === assets().length - 1 || reordering()" [attr.aria-label]="tr('Mover después')">↓</button><button type="button" (click)="remove(asset)" [disabled]="busyId() === asset.id">{{ tr('Eliminar') }}</button></div>
        </article>
      </div>
      <div class="viewer" *ngIf="viewer() as asset" role="dialog" aria-modal="true" scrDialog (scrDialogDismiss)="viewer.set(null)" [attr.aria-label]="tr('Visor de arte y producción')" (click)="viewer.set(null)"><button type="button" (click)="viewer.set(null)">{{ tr('Cerrar') }}</button><img [src]="asset.signedUrl" [alt]="asset.altText || asset.title || categoryLabel(asset.category)" decoding="async" (click)="$event.stopPropagation()" /></div>
    </section>
  `,
  styles: [
    `
      .manga-gallery {
        display: grid;
        gap: 14px;
        margin-top: 16px;
        padding: 16px;
        border: 1px solid var(--scr-border);
        border-radius: var(--scr-radius-xl);
        background: var(--scr-surface);
      }
      .section-heading {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
      }
      .section-heading span,
      .art-copy {
        display: grid;
        gap: 3px;
      }
      .section-heading small,
      .art-copy small {
        color: var(--scr-muted);
      }
      .upload-form {
        display: grid;
        gap: 12px;
        padding: 14px;
        border-radius: var(--scr-radius-lg);
        background: var(--scr-surface-soft);
      }
      select {
        width: 100%;
        min-height: 48px;
        border: 1px solid var(--scr-border);
        border-radius: var(--scr-radius-md);
        padding: 10px;
        background: var(--scr-surface);
        color: var(--ion-text-color);
      }
      .empty-copy {
        margin: 4px 0;
      }
      .art-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
      }
      .art-grid article {
        overflow: hidden;
        border: 1px solid var(--scr-border);
        border-radius: var(--scr-radius-lg);
      }
      .art-preview {
        display: block;
        width: 100%;
        height: 180px;
        border: 0;
        padding: 0;
        background: var(--scr-surface-soft);
      }
      .art-preview img {
        width: 100%;
        height: 100%;
        object-fit: cover;
      }
      .art-copy {
        padding: 10px;
      }
      .art-actions {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        border-top: 1px solid var(--scr-border);
      }
      .art-actions button {
        min-height: 42px;
        border: 0;
        border-right: 1px solid var(--scr-border);
        background: var(--scr-surface-soft);
        color: var(--scr-primary-dark);
        font-weight: var(--scr-weight-bold);
      }
      .art-actions button:last-child {
        border: 0;
        color: var(--scr-danger);
      }
      .viewer {
        position: fixed;
        inset: 0;
        z-index: 140;
        display: grid;
        place-items: center;
        padding: 70px 18px 18px;
        background: rgba(10, 8, 12, 0.92);
      }
      .viewer > button {
        position: absolute;
        top: max(16px, env(safe-area-inset-top));
        right: 16px;
        border: 0;
        border-radius: var(--scr-radius-md);
        padding: 10px 16px;
        background: #29252f;
        color: white;
      }
      .viewer img {
        max-width: 100%;
        max-height: 100%;
        object-fit: contain;
      }
      @media (max-width: 520px) {
        .art-grid {
          grid-template-columns: 1fr;
        }
        .art-preview {
          height: 260px;
        }
        .section-heading {
          align-items: flex-start;
        }
      }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MangaMediaGalleryComponent implements OnInit {
  readonly tr = uiText;

  @Input({ required: true }) projectId = '';
  @Input({ required: true }) documentId = '';
  readonly categories = IMAGE_CATEGORIES;
  readonly assets = signal<MediaAssetWithUrl[]>([]);
  readonly file = signal<File | null>(null);
  readonly showUpload = signal(false);
  readonly loading = signal(true);
  readonly uploading = signal(false);
  readonly reordering = signal(false);
  readonly busyId = signal('');
  readonly error = signal('');
  readonly status = signal('');
  readonly viewer = signal<MediaAssetWithUrl | null>(null);
  readonly form;

  constructor(
    fb: FormBuilder,
    private readonly media: MediaRepository,
  ) {
    this.form = fb.nonNullable.group({
      category: ['STORYBOARD' as MangaImageCategory],
      title: [''],
      description: [''],
    });
  }

  async ngOnInit(): Promise<void> {
    try {
      await this.reload();
    } catch (error) {
      this.setError(error);
    } finally {
      this.loading.set(false);
    }
  }

  selectFile(event: Event): void {
    this.file.set((event.target as HTMLInputElement).files?.item(0) ?? null);
  }
  toggleUpload(): void {
    this.showUpload.update((value) => !value);
  }

  async upload(): Promise<void> {
    const file = this.file();
    if (!file || this.uploading()) return;
    this.uploading.set(true);
    this.error.set('');
    this.status.set('');
    try {
      const value = this.form.getRawValue();
      await this.media.upload({
        projectId: this.projectId,
        documentId: this.documentId,
        file,
        category: value.category,
        title: value.title,
        description: value.description,
      });
      this.file.set(null);
      this.form.reset({ category: 'STORYBOARD', title: '', description: '' });
      this.showUpload.set(false);
      await this.reload();
    } catch (error) {
      if (error instanceof OfflineMediaUploadQueued) {
        this.file.set(null);
        this.form.reset({ category: 'STORYBOARD', title: '', description: '' });
        this.showUpload.set(false);
        this.status.set(error.message);
      } else {
        this.setError(error);
      }
    } finally {
      this.uploading.set(false);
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
    this.error.set('');
    try {
      await this.media.reorder({
        projectId: this.projectId,
        documentId: this.documentId,
        orderedMediaIds: next.map((item) => item.id),
      });
    } catch (error) {
      this.assets.set(previous);
      this.setError(error);
    } finally {
      this.reordering.set(false);
    }
  }

  async remove(asset: MediaAssetWithUrl): Promise<void> {
    if (!confirm(uiText("¿Eliminar esta imagen de producción de forma permanente?")) || this.busyId()) return;
    this.busyId.set(asset.id);
    this.error.set('');
    try {
      await this.media.delete(this.projectId, asset.id);
      this.assets.update((items) => items.filter((item) => item.id !== asset.id));
    } catch (error) {
      this.setError(error);
    } finally {
      this.busyId.set('');
    }
  }

  categoryLabel(category: MediaCategory): string {
    return IMAGE_LABELS[category as MangaImageCategory] ?? category;
  }
  fileSize(bytes: number): string {
    return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }
  trackAsset(_index: number, asset: MediaAssetWithUrl): string {
    return asset.id;
  }
  private async reload(): Promise<void> {
    this.assets.set(
      await this.media.list({
        projectId: this.projectId,
        documentId: this.documentId,
      }),
    );
  }
  private setError(error: unknown): void {
    this.error.set(error instanceof MediaValidationError ? error.message : humanError(error));
  }
}
