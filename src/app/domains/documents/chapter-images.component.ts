import {uiText} from '../../shared/i18n/ui-locale';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnInit,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';

import { MediaRepository } from '../../data/repositories/media.repository';
import { MediaAssetWithUrl, MediaValidationError } from '../media/media.models';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { humanError } from '../../core/services';
import { OfflineMediaUploadQueued } from '../offline/offline.models';

/**
 * The structural ceiling for images inside one chapter.
 *
 * This mirrors `assert_document_image_capacity` in SQL. The database is the
 * authority — this constant exists so the writer is told *before* uploading,
 * not so the rule is enforced here.
 */
export const MAX_CHAPTER_IMAGES = 3;

@Component({
  selector: 'app-chapter-images',
  standalone: true,
  imports: [ScriptoriaIconComponent],
  template: `
    <section class="chapter-images" aria-labelledby="chapter-images-title">
      <header>
        <h3 id="chapter-images-title">
          <app-icon name="image" [size]="16" />
          
          {{ tr('Imágenes') }}
        </h3>
        <span class="count" [class.full]="isFull()">{{ images().length }} / {{ max }}</span>
      </header>

      @if (loading()) {
        <p class="muted">{{ tr('Cargando imágenes…') }}</p>
      } @else {
        @if (images().length) {
          <ul class="grid">
            @for (image of images(); track image.id) {
              <li>
                <figure>
                  <!-- Lazy + async so three chapter images never block the
                       first paint of the manuscript itself. -->
                  <img
                    [src]="image.signedUrl"
                    [alt]="image.altText || image.title || tr('Imagen del capítulo')"
                    loading="lazy"
                    decoding="async"
                  >
                  @if (image.title) { <figcaption>{{ image.title }}</figcaption> }
                </figure>
                <button
                  type="button"
                  class="remove"
                  [disabled]="busyId() === image.id"
                  (click)="remove(image)"
                  [attr.aria-label]="tr('Quitar {p0}', {p0: ((image.title || tr('imagen')))})"
                >
                  <app-icon name="trash-2" [size]="14" />
                </button>
              </li>
            }
          </ul>
        }

        @if (isFull()) {
          <p class="notice">{{ tr('Este capítulo ya tiene el máximo de {p0} imágenes.', {p0: (max)}) }}</p>
        } @else {
          <label class="upload" [class.busy]="uploading()">
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/avif"
              [disabled]="uploading()"
              (change)="upload($event)"
            >
            <app-icon [name]="uploading() ? 'loader' : 'image-plus'" [size]="16" />
            {{ uploading() ? tr('Optimizando…') : tr('Añadir imagen') }}
          </label>
          <p class="muted small">{{ tr('Se convierte a WebP y se comprime automáticamente. Máximo 5 MB.') }}</p>
        }

        @if (error()) { <p class="error" role="alert">{{ tr(error()) }}</p> }
        @if (status()) { <p class="notice" role="status">{{ tr(status()) }}</p> }
      }
    </section>
  `,
  styles: [`
    .chapter-images { display: flex; flex-direction: column; gap: .6rem; }
    header { display: flex; align-items: center; justify-content: space-between; gap: .5rem; }
    h3 {
      display: flex; align-items: center; gap: .4rem;
      margin: 0; font-size: .82rem; text-transform: uppercase;
      letter-spacing: .06em; opacity: .7;
    }
    .count { font-size: .78rem; opacity: .6; font-variant-numeric: tabular-nums; }
    .count.full { color: var(--scr-warning, #d9a441); opacity: 1; }

    .grid {
      list-style: none; margin: 0; padding: 0;
      display: grid; gap: .5rem;
      grid-template-columns: repeat(auto-fill, minmax(7.5rem, 1fr));
    }
    .grid li { position: relative; }
    figure { margin: 0; }
    img {
      width: 100%; aspect-ratio: 4 / 3; object-fit: cover;
      border-radius: .55rem; background: var(--scr-panel-inset);
    }
    figcaption {
      margin-top: .25rem; font-size: var(--scr-type-eyebrow); opacity: .65;
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }
    .remove {
      position: absolute; top: .3rem; right: .3rem;
      display: grid; place-items: center;
      width: 1.75rem; height: 1.75rem;
      border: 0; border-radius: 50%;
      background: rgba(0,0,0,.6); color: #fff; cursor: pointer;
    }
    .remove:disabled { opacity: .5; cursor: progress; }

    .upload {
      display: inline-flex; align-items: center; gap: .45rem;
      padding: .5rem .8rem; min-height: 2.75rem;
      border: 1px dashed var(--scr-border, rgba(255,255,255,.2));
      border-radius: .6rem; cursor: pointer; font-size: .85rem;
      align-self: flex-start;
    }
    .upload.busy { cursor: progress; opacity: .7; }
    .upload input { position: absolute; width: 1px; height: 1px; opacity: 0; }

    .muted { margin: 0; font-size: .8rem; opacity: .6; }
    .small { font-size: var(--scr-type-eyebrow); }
    .notice {
      margin: 0; padding: .5rem .65rem; font-size: .8rem;
      border-radius: .5rem;
      background: color-mix(in srgb, var(--scr-warning, #d9a441) 14%, transparent);
    }
    .error { margin: 0; font-size: .8rem; color: var(--scr-danger, #e5484d); }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChapterImagesComponent implements OnInit {
  readonly tr = uiText;

  readonly projectId = input.required<string>();
  readonly documentId = input.required<string>();

  readonly max = MAX_CHAPTER_IMAGES;
  readonly images = signal<MediaAssetWithUrl[]>([]);
  readonly loading = signal(true);
  readonly uploading = signal(false);
  readonly busyId = signal('');
  readonly error = signal('');
  readonly status = signal('');

  readonly isFull = computed(() => this.images().length >= MAX_CHAPTER_IMAGES);

  private readonly media = inject(MediaRepository);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);

  async ngOnInit(): Promise<void> {
    await this.reload();
  }

  /**
   * Entry point for `/imagen`.
   *
   * Scrolls rather than opening a file dialog directly: browsers only allow a
   * picker from a real user gesture, and the writer should see the 3-image
   * budget before choosing anything.
   */
  focusUpload(): void {
    const host = this.element.nativeElement;
    host.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    if (this.isFull()) return;
    host.querySelector<HTMLElement>('.upload')?.focus();
  }

  async upload(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.item(0);
    // Clearing lets the same file be chosen again after a failure.
    input.value = '';
    if (!file || this.uploading()) return;

    // A client-side check for a fast, kind message. The trigger in SQL is what
    // actually makes the rule hold — a hand-built request still gets rejected.
    if (this.isFull()) {
      this.error.set(uiText("Este capítulo ya tiene el máximo de {p0} imágenes.", {p0: (MAX_CHAPTER_IMAGES)}));
      return;
    }

    this.uploading.set(true);
    this.error.set('');
    this.status.set('');
    try {
      await this.media.upload({
        projectId: this.projectId(),
        documentId: this.documentId(),
        file,
        category: 'SCENE',
      });
      await this.reload();
    } catch (error) {
      if (error instanceof OfflineMediaUploadQueued) this.status.set(error.message);
      else this.error.set(this.message(error));
    } finally {
      this.uploading.set(false);
    }
  }

  async remove(image: MediaAssetWithUrl): Promise<void> {
    if (this.busyId()) return;
    this.busyId.set(image.id);
    this.error.set('');
    try {
      await this.media.delete(this.projectId(), image.id);
      this.images.update(items => items.filter(item => item.id !== image.id));
    } catch (error) {
      this.error.set(this.message(error));
    } finally {
      this.busyId.set('');
    }
  }

  private async reload(): Promise<void> {
    try {
      const assets = await this.media.list({
        projectId: this.projectId(),
        documentId: this.documentId(),
      });
      this.images.set(assets.slice(0, MAX_CHAPTER_IMAGES));
    } catch (error) {
      this.error.set(this.message(error));
    } finally {
      this.loading.set(false);
    }
  }

  /** Turns the server's error codes into something a writer can act on. */
  private message(error: unknown): string {
    if (error instanceof MediaValidationError) return error.message;
    const raw = error instanceof Error ? error.message : String(error);
    if (raw.includes('document_image_limit_reached')) {
      return uiText("Este capítulo ya tiene el máximo de {p0} imágenes.", {p0: (MAX_CHAPTER_IMAGES)});
    }
    if (raw.includes('media_object_exceeds_5_mib') || raw.includes('media_upload_exceeds_5_mib')) {
      return uiText("La imagen supera el límite de 5 MB incluso después de optimizarla.");
    }
    return humanError(error);
  }
}
