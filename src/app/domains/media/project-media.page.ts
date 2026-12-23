import {AccessibleDialogDirective} from '../../shared/accessibility/dialog.directive';
import {LocalizedDatePipe, LocalizedNumberPipe} from '../../shared/i18n/localized-format.pipe';
import {uiText} from '../../shared/i18n/ui-locale';
import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  OnDestroy,
  OnInit,
  computed,
  signal,
} from '@angular/core';
import {
  FormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import {
  ActivatedRoute,
  RouterLink,
} from '@angular/router';
import {
  IonContent,
  IonSpinner,
} from '@ionic/angular/standalone';

import {
  ProjectRepository,
  humanError,
} from '../../core/services';
import { MediaRepository } from '../../data/repositories/media.repository';
import { OfflineMediaUploadQueued } from '../offline/offline.models';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { VisualAssetComponent } from '../../shared/components/visual-asset.component';
import {
  PROJECT_GALLERY_CATEGORIES,
  MediaAssetWithUrl,
  MediaCategory,
  MediaCategoryDefinition,
  MediaValidationError,
  formatMediaFileSize,
  mediaAspectRatioLabel,
  mediaAssetSearchText,
  mediaCategoryDefinition,
  mediaCategoryLabel,
  mediaDisplayTitle,
  mediaResolutionLabel,
  parseMediaTagInput,
  validateImageFile,
} from './media.models';

type GalleryViewMode = 'GRID' | 'LIST';
type GallerySortMode =
  | 'MANUAL'
  | 'NEWEST'
  | 'OLDEST'
  | 'TITLE'
  | 'SIZE';

type CategoryFilter =
  | 'ALL'
  | MediaCategory;

interface GalleryMetric {
  readonly label: string;
  readonly value: string;
  readonly icon: string;
  readonly detail: string;
}

@Component({
  selector: 'app-project-media',
  standalone: true,
  imports: [AccessibleDialogDirective, LocalizedDatePipe, LocalizedNumberPipe, 
    CommonModule,
    ReactiveFormsModule,
    RouterLink,
    IonContent,
    IonSpinner,
    ScriptoriaIconComponent,
    VisualAssetComponent,
  ],
  templateUrl: './project-media.page.html',
  styleUrls: ['./project-media.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectMediaPage
  implements OnInit, OnDestroy {
  readonly tr = uiText;

  readonly projectId: string;

  readonly projectTitle =
    signal<string | undefined>(undefined);

  readonly categoryDefinitions =
    PROJECT_GALLERY_CATEGORIES;

  readonly assets =
    signal<MediaAssetWithUrl[]>([]);

  readonly loading = signal(true);
  readonly uploading = signal(false);
  readonly busyId = signal('');
  readonly error = signal('');
  readonly message = signal('');

  readonly filtersOpen = signal(false);
  readonly uploadPanelOpen = signal(false);
  readonly editingAsset =
    signal<MediaAssetWithUrl | null>(null);

  readonly selectedFile =
    signal<File | null>(null);

  readonly previewUrl =
    signal<string | null>(null);

  readonly viewer =
    signal<MediaAssetWithUrl | null>(null);

  readonly zoom = signal(1);
  readonly rotation = signal(0);

  readonly search = signal('');
  readonly categoryFilter =
    signal<CategoryFilter>('ALL');

  readonly viewMode =
    signal<GalleryViewMode>('GRID');

  readonly sortMode =
    signal<GallerySortMode>('MANUAL');

  readonly skeletonItems =
    [1, 2, 3, 4, 5, 6];

  readonly uploadForm;
  readonly editForm;

  readonly filteredAssets = computed(() => {
    const query =
      this.search()
        .trim()
        .toLocaleLowerCase('es');

    const category =
      this.categoryFilter();

    const items =
      this.assets().filter(asset => {
        const matchesCategory =
          category === 'ALL' ||
          asset.category === category;

        const matchesSearch =
          !query ||
          mediaAssetSearchText(asset)
            .includes(query);

        return (
          matchesCategory &&
          matchesSearch
        );
      });

    return this.sortAssets(items);
  });

  readonly totalBytes = computed(
    () =>
      this.assets().reduce(
        (total, asset) =>
          total + Math.max(0, asset.sizeBytes),
        0,
      ),
  );

  readonly categoryCount = computed(
    () =>
      new Set(
        this.assets().map(
          asset => asset.category,
        ),
      ).size,
  );

  readonly withDescriptionCount =
    computed(
      () =>
        this.assets().filter(
          asset =>
            Boolean(
              asset.description?.trim(),
            ),
        ).length,
    );

  readonly missingAltTextCount =
    computed(
      () =>
        this.assets().filter(
          asset =>
            !asset.altText?.trim(),
        ).length,
    );

  readonly containsContextMedia = computed(
    () =>
      this.assets().some(
        asset => Boolean(asset.entityId || asset.documentId),
      ),
  );

  readonly canReorder = computed(
    () =>
      this.sortMode() === 'MANUAL' &&
      this.categoryFilter() === 'ALL' &&
      !this.search().trim() &&
      !this.containsContextMedia(),
  );

  readonly galleryMetrics =
    computed<readonly GalleryMetric[]>(() => [
      {
        get label(){return uiText("Imágenes");},
        value: String(this.assets().length),
        icon: 'image',
        get detail(){return uiText('Archivos reales del proyecto');},
      },
      {
        get label(){return uiText("Almacenamiento");},
        value:
          formatMediaFileSize(
            this.totalBytes(),
          ),
        icon: 'book-text',
        get detail(){return uiText('Tamaño total visible');},
      },
      {
        get label(){return uiText("Categorías");},
        value:
          String(this.categoryCount()),
        icon: 'sparkles',
        get detail(){return uiText('Categorías con contenido');},
      },
      {
        get label(){return uiText("Sin texto alternativo");},
        value:
          String(
            this.missingAltTextCount(),
          ),
        icon: 'alert-triangle',
        get detail(){return uiText('Pendientes de accesibilidad');},
      },
    ]);

  readonly selectedCategoryDefinition =
    computed<MediaCategoryDefinition | null>(
      () => {
        const selected =
          this.categoryFilter();

        return selected === 'ALL'
          ? null
          : mediaCategoryDefinition(selected);
      },
    );

  readonly viewerPosition = computed(
    () => {
      const asset = this.viewer();

      if (!asset) {
        return -1;
      }

      return this.filteredAssets()
        .findIndex(
          item => item.id === asset.id,
        );
    },
  );

  readonly canShowPrevious =
    computed(
      () => this.viewerPosition() > 0,
    );

  readonly canShowNext =
    computed(
      () => {
        const position =
          this.viewerPosition();

        return (
          position >= 0 &&
          position <
            this.filteredAssets().length - 1
        );
      },
    );

  private messageTimer?:
    ReturnType<typeof setTimeout>;

  constructor(
    private readonly route: ActivatedRoute,
    fb: FormBuilder,
    private readonly media: MediaRepository,
    private readonly projects: ProjectRepository,
  ) {
    this.projectId =
      this.route.snapshot.paramMap
        .get('projectId') ?? '';

    this.uploadForm =
      fb.nonNullable.group({
        category: [
          'REFERENCE' as MediaCategory,
        ],
        title: [
          '',
          Validators.maxLength(120),
        ],
        description: [
          '',
          Validators.maxLength(1000),
        ],
        altText: [
          '',
          Validators.maxLength(300),
        ],
        artistName: [
          '',
          Validators.maxLength(120),
        ],
        sourceUrl: [
          '',
          Validators.maxLength(500),
        ],
        copyrightNote: [
          '',
          Validators.maxLength(500),
        ],
        storyDate: [''],
        tags: [
          '',
          Validators.maxLength(500),
        ],
      });

    this.editForm =
      fb.nonNullable.group({
        category: [
          'OTHER' as MediaCategory,
        ],
        title: [
          '',
          Validators.maxLength(120),
        ],
        description: [
          '',
          Validators.maxLength(1000),
        ],
        altText: [
          '',
          Validators.maxLength(300),
        ],
        artistName: [
          '',
          Validators.maxLength(120),
        ],
        sourceUrl: [
          '',
          Validators.maxLength(500),
        ],
        copyrightNote: [
          '',
          Validators.maxLength(500),
        ],
        storyDate: [''],
        tags: [
          '',
          Validators.maxLength(500),
        ],
      });

    this.restorePreferences();
  }

  ngOnInit(): void {
    void this.initialize();
  }

  ngOnDestroy(): void {
    this.revokePreviewUrl();
    clearTimeout(this.messageTimer);
  }

  @HostListener(
    'document:keydown',
    ['$event'],
  )
  handleKeyboard(
    event: KeyboardEvent,
  ): void {
    if (event.key === 'Escape') {
      this.closeTransientUi();
      return;
    }

    if (!this.viewer()) {
      return;
    }

    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      this.showPrevious();
    }

    if (event.key === 'ArrowRight') {
      event.preventDefault();
      this.showNext();
    }

    if (
      event.key === '+' ||
      event.key === '='
    ) {
      event.preventDefault();
      this.changeZoom(0.25);
    }

    if (event.key === '-') {
      event.preventDefault();
      this.changeZoom(-0.25);
    }
  }

  async reload(): Promise<void> {
    this.loading.set(true);
    this.error.set('');

    if (!this.projectId) {
      this.error.set(
        uiText("No encontramos el identificador del proyecto."),
      );
      this.loading.set(false);
      return;
    }

    try {
      const assets =
        await this.media.list({
          projectId: this.projectId,
        });

      this.assets.set(assets);
    } catch (error) {
      this.showError(error);
    } finally {
      this.loading.set(false);
    }
  }

  async chooseFile(
    event: Event,
  ): Promise<void> {
    const input =
      event.target as HTMLInputElement;

    const file =
      input.files?.[0] ?? null;

    if (!file) {
      this.clearSelectedFile();
      return;
    }

    this.error.set('');

    try {
      await validateImageFile(file);

      this.revokePreviewUrl();
      this.selectedFile.set(file);
      this.previewUrl.set(
        URL.createObjectURL(file),
      );
    } catch (error) {
      input.value = '';
      this.clearSelectedFile();
      this.showError(error);
    }
  }

  openUploadPanel(): void {
    this.error.set('');
    this.editingAsset.set(null);
    this.uploadPanelOpen.set(true);
    this.releaseFocus();
  }

  closeUploadPanel(): void {
    if (this.uploading()) {
      return;
    }

    this.uploadPanelOpen.set(false);
    this.resetUploadForm();
    this.error.set('');
  }

  removeSelectedFile(): void {
    if (this.uploading()) {
      return;
    }

    this.clearSelectedFile();
  }

  async upload(): Promise<void> {
    const file =
      this.selectedFile();

    if (
      !file ||
      this.uploading() ||
      this.uploadForm.invalid
    ) {
      this.uploadForm.markAllAsTouched();
      return;
    }

    this.uploading.set(true);
    this.error.set('');

    try {
      const value =
        this.uploadForm.getRawValue();

      await this.media.upload({
        projectId: this.projectId,
        contextId: this.projectId,
        file,
        category: value.category,
        title:
          this.optionalText(value.title),
        description:
          this.optionalText(
            value.description,
          ),
        altText:
          this.optionalText(
            value.altText,
          ),
        artistName:
          this.optionalText(
            value.artistName,
          ),
        sourceUrl:
          this.optionalText(
            value.sourceUrl,
          ),
        copyrightNote:
          this.optionalText(
            value.copyrightNote,
          ),
        storyDate:
          this.optionalText(
            value.storyDate,
          ),
        tags:
          parseMediaTagInput(
            value.tags,
          ),
      });

      this.uploadPanelOpen.set(false);
      this.resetUploadForm();
      await this.reload();

      this.showMessage(
        'La imagen fue añadida a la galería.',
      );
    } catch (error) {
      if (error instanceof OfflineMediaUploadQueued) {
        this.uploadPanelOpen.set(false);
        this.resetUploadForm();
        this.showMessage(error.message);
      } else {
        this.showError(error);
      }
    } finally {
      this.uploading.set(false);
    }
  }

  edit(
    asset: MediaAssetWithUrl,
  ): void {
    this.error.set('');
    this.uploadPanelOpen.set(false);
    this.editingAsset.set(asset);

    this.editForm.reset({
      category: asset.category,
      title: asset.title ?? '',
      description:
        asset.description ?? '',
      altText: asset.altText ?? '',
      artistName:
        asset.artistName ?? '',
      sourceUrl:
        asset.sourceUrl ?? '',
      copyrightNote:
        asset.copyrightNote ?? '',
      storyDate:
        asset.storyDate ?? '',
      tags: asset.tags.join(', '),
    });

    this.releaseFocus();
  }

  closeEditPanel(): void {
    if (this.busyId()) {
      return;
    }

    this.editingAsset.set(null);
    this.error.set('');
  }

  async saveMetadata(): Promise<void> {
    const asset =
      this.editingAsset();

    if (
      !asset ||
      this.busyId() ||
      this.editForm.invalid
    ) {
      this.editForm.markAllAsTouched();
      return;
    }

    this.busyId.set(asset.id);
    this.error.set('');

    try {
      const value =
        this.editForm.getRawValue();

      await this.media.updateMetadata({
        projectId: this.projectId,
        mediaId: asset.id,
        category: value.category,
        title:
          this.nullableText(value.title),
        description:
          this.nullableText(
            value.description,
          ),
        altText:
          this.nullableText(
            value.altText,
          ),
        artistName:
          this.nullableText(
            value.artistName,
          ),
        sourceUrl:
          this.nullableText(
            value.sourceUrl,
          ),
        copyrightNote:
          this.nullableText(
            value.copyrightNote,
          ),
        storyDate:
          this.nullableText(
            value.storyDate,
          ),
        tags:
          parseMediaTagInput(
            value.tags,
          ),
      });

      this.editingAsset.set(null);
      await this.reload();

      this.showMessage(
        'Los datos de la imagen fueron actualizados.',
      );
    } catch (error) {
      this.showError(error);
    } finally {
      this.busyId.set('');
    }
  }

  setSearch(
    event: Event,
  ): void {
    this.search.set(
      (
        event.target as HTMLInputElement
      ).value,
    );
  }

  clearSearch(): void {
    this.search.set('');
  }

  setCategory(
    category: CategoryFilter,
  ): void {
    this.categoryFilter.set(category);
  }

  setSortMode(
    event: Event,
  ): void {
    this.sortMode.set(
      (
        event.target as HTMLSelectElement
      ).value as GallerySortMode,
    );

    this.persistPreferences();
  }

  setViewMode(
    mode: GalleryViewMode,
  ): void {
    this.viewMode.set(mode);
    this.persistPreferences();
  }

  toggleFilters(): void {
    this.filtersOpen.update((value) => !value);
  }

  resetFilters(): void {
    this.search.set('');
    this.categoryFilter.set('ALL');
    this.sortMode.set('MANUAL');
    this.persistPreferences();
  }

  categoryCountFor(
    category: MediaCategory,
  ): number {
    return this.assets()
      .filter(
        asset =>
          asset.category === category,
      ).length;
  }

  categoryLabel(
    category: MediaCategory,
  ): string {
    return mediaCategoryLabel(category);
  }

  assetTitle(
    asset: MediaAssetWithUrl,
  ): string {
    return mediaDisplayTitle(asset);
  }

  assetResolution(
    asset: MediaAssetWithUrl,
  ): string {
    return mediaResolutionLabel(asset);
  }

  assetAspectRatio(
    asset: MediaAssetWithUrl,
  ): string {
    return mediaAspectRatioLabel(asset);
  }

  assetSize(
    asset: MediaAssetWithUrl,
  ): string {
    return formatMediaFileSize(
      asset.sizeBytes,
    );
  }

  selectedFileSize(): string {
    const file =
      this.selectedFile();

    return file
      ? formatMediaFileSize(file.size)
      : '';
  }

  openViewer(
    asset: MediaAssetWithUrl,
  ): void {
    this.viewer.set(asset);
    this.zoom.set(1);
    this.rotation.set(0);
    this.releaseFocus();
  }

  closeViewer(): void {
    this.viewer.set(null);
    this.zoom.set(1);
    this.rotation.set(0);
  }

  changeZoom(
    delta: number,
  ): void {
    this.zoom.update(
      value =>
        Math.min(
          4,
          Math.max(
            0.5,
            Number(
              (value + delta)
                .toFixed(2),
            ),
          ),
        ),
    );
  }

  rotateViewer(): void {
    this.rotation.update(
      value => (value + 90) % 360,
    );
  }

  resetViewer(): void {
    this.zoom.set(1);
    this.rotation.set(0);
  }

  showPrevious(): void {
    if (!this.canShowPrevious()) {
      return;
    }

    const previous =
      this.filteredAssets()[
        this.viewerPosition() - 1
      ];

    if (previous) {
      this.openViewer(previous);
    }
  }

  showNext(): void {
    if (!this.canShowNext()) {
      return;
    }

    const next =
      this.filteredAssets()[
        this.viewerPosition() + 1
      ];

    if (next) {
      this.openViewer(next);
    }
  }

  async move(
    asset: MediaAssetWithUrl,
    direction: -1 | 1,
  ): Promise<void> {
    if (
      !this.canReorder() ||
      this.busyId()
    ) {
      return;
    }

    const current =
      this.assets();

    const index =
      current.findIndex(
        item => item.id === asset.id,
      );

    const target =
      index + direction;

    if (
      index < 0 ||
      target < 0 ||
      target >= current.length
    ) {
      return;
    }

    const next =
      [...current];

    [
      next[index],
      next[target],
    ] = [
      next[target],
      next[index],
    ];

    this.assets.set(next);
    this.busyId.set('ORDER');
    this.error.set('');

    try {
      await this.media.reorder({
        projectId: this.projectId,
        orderedMediaIds:
          next.map(item => item.id),
      });

      this.showMessage(
        'El orden de la galería fue actualizado.',
      );
    } catch (error) {
      this.assets.set(current);
      this.showError(error);
    } finally {
      this.busyId.set('');
    }
  }

  isFirst(
    asset: MediaAssetWithUrl,
  ): boolean {
    return (
      this.assets()[0]?.id === asset.id
    );
  }

  isLast(
    asset: MediaAssetWithUrl,
  ): boolean {
    const items = this.assets();

    return (
      items[
        items.length - 1
      ]?.id === asset.id
    );
  }

  async download(
    asset: MediaAssetWithUrl,
  ): Promise<void> {
    if (this.busyId()) {
      return;
    }

    this.busyId.set(asset.id);
    this.error.set('');

    try {
      const value =
        await this.media.download(
          this.projectId,
          asset.id,
        );

      const url =
        URL.createObjectURL(value.blob);

      const link =
        document.createElement('a');

      link.href = url;
      link.download = value.fileName;
      link.click();

      setTimeout(
        () =>
          URL.revokeObjectURL(url),
        1000,
      );

      this.showMessage(
        'La descarga comenzó.',
      );
    } catch (error) {
      this.showError(error);
    } finally {
      this.busyId.set('');
    }
  }

  async remove(
    asset: MediaAssetWithUrl,
  ): Promise<void> {
    if (
      this.busyId() ||
      !confirm(
        uiText("¿Eliminar “{p0}” definitivamente?", {p0: (this.assetTitle(asset))}),
      )
    ) {
      return;
    }

    this.busyId.set(asset.id);
    this.error.set('');

    try {
      await this.media.delete(
        this.projectId,
        asset.id,
      );

      this.assets.update(
        items =>
          items.filter(
            item => item.id !== asset.id,
          ),
      );

      if (
        this.viewer()?.id === asset.id
      ) {
        this.closeViewer();
      }

      if (
        this.editingAsset()?.id ===
        asset.id
      ) {
        this.editingAsset.set(null);
      }

      this.showMessage(
        'La imagen fue eliminada.',
      );
    } catch (error) {
      this.showError(error);
    } finally {
      this.busyId.set('');
    }
  }

  trackAsset(
    _index: number,
    asset: MediaAssetWithUrl,
  ): string {
    return asset.id;
  }

  clearMessage(): void {
    clearTimeout(this.messageTimer);
    this.message.set('');
  }

  releaseFocus(): void {
    const activeElement =
      document.activeElement;

    if (
      activeElement instanceof HTMLElement
    ) {
      activeElement.blur();
    }
  }

  private async initialize(): Promise<void> {
    await Promise.allSettled([
      this.loadProjectTitle(),
      this.reload(),
    ]);
  }

  private async loadProjectTitle(): Promise<void> {
    if (!this.projectId) {
      return;
    }

    try {
      const workspace =
        await this.projects.get(
          this.projectId,
        );

      this.projectTitle.set(
        workspace.project.title,
      );
    } catch {
      this.projectTitle.set(undefined);
    }
  }

  private closeTransientUi(): void {
    if (this.viewer()) {
      this.closeViewer();
      return;
    }

    if (this.editingAsset()) {
      this.closeEditPanel();
      return;
    }

    if (this.uploadPanelOpen()) {
      this.closeUploadPanel();
      return;
    }

  }

  private resetUploadForm(): void {
    this.clearSelectedFile();

    this.uploadForm.reset({
      category: 'REFERENCE',
      title: '',
      description: '',
      altText: '',
      artistName: '',
      sourceUrl: '',
      copyrightNote: '',
      storyDate: '',
      tags: '',
    });
  }

  private clearSelectedFile(): void {
    this.selectedFile.set(null);
    this.revokePreviewUrl();
  }

  private revokePreviewUrl(): void {
    const value =
      this.previewUrl();

    if (value) {
      URL.revokeObjectURL(value);
      this.previewUrl.set(null);
    }
  }

  private optionalText(
    value: string,
  ): string | undefined {
    const normalized =
      value.trim();

    return normalized || undefined;
  }

  private nullableText(
    value: string,
  ): string | null {
    const normalized =
      value.trim();

    return normalized || null;
  }

  private showError(
    error: unknown,
  ): void {
    this.error.set(
      error instanceof MediaValidationError
        ? error.message
        : humanError(error),
    );
  }

  private showMessage(
    value: string,
  ): void {
    clearTimeout(this.messageTimer);
    this.message.set(value);

    this.messageTimer =
      setTimeout(
        () =>
          this.message.set(''),
        3600,
      );
  }

  private sortAssets(
    assets: readonly MediaAssetWithUrl[],
  ): MediaAssetWithUrl[] {
    const items = [...assets];

    if (this.sortMode() === 'MANUAL') {
      return items;
    }

    if (this.sortMode() === 'NEWEST') {
      return items.sort(
        (first, second) =>
          second.createdAt.getTime() -
          first.createdAt.getTime(),
      );
    }

    if (this.sortMode() === 'OLDEST') {
      return items.sort(
        (first, second) =>
          first.createdAt.getTime() -
          second.createdAt.getTime(),
      );
    }

    if (this.sortMode() === 'SIZE') {
      return items.sort(
        (first, second) =>
          second.sizeBytes -
          first.sizeBytes,
      );
    }

    return items.sort(
      (first, second) =>
        this.assetTitle(first)
          .localeCompare(
            this.assetTitle(second),
            'es',
            {
              sensitivity: 'base',
            },
          ),
    );
  }

  private restorePreferences(): void {
    if (
      typeof window === 'undefined'
    ) {
      return;
    }

    const storedView =
      window.localStorage.getItem(
        'scriptoria.media.view',
      );

    const storedSort =
      window.localStorage.getItem(
        'scriptoria.media.sort',
      );

    if (
      storedView === 'GRID' ||
      storedView === 'LIST'
    ) {
      this.viewMode.set(storedView);
    }

    if (
      storedSort === 'MANUAL' ||
      storedSort === 'NEWEST' ||
      storedSort === 'OLDEST' ||
      storedSort === 'TITLE' ||
      storedSort === 'SIZE'
    ) {
      this.sortMode.set(storedSort);
    }
  }

  private persistPreferences(): void {
    if (
      typeof window === 'undefined'
    ) {
      return;
    }

    window.localStorage.setItem(
      'scriptoria.media.view',
      this.viewMode(),
    );

    window.localStorage.setItem(
      'scriptoria.media.sort',
      this.sortMode(),
    );
  }
}
