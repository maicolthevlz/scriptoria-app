import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';

import { ProfileCardBackgroundSelectionService } from '../profile-card-background-selection.service';

/** Decorative full-bleed art layer for a full profile card, never for avatars. */
@Component({
  selector: 'app-profile-card-background',
  standalone: true,
  template: `
    @if (asset(); as cardBackground) {
      <img
        class="card-background-image"
        [src]="cardBackground.src"
        alt=""
        loading="eager"
        decoding="async"
        (error)="markFailed(cardBackground.id)"
      />
      <span class="card-background-overlay" aria-hidden="true"></span>
    }
  `,
  styles: [`
    :host { position:absolute; inset:0; z-index:0; display:block; overflow:hidden; border-radius:inherit; pointer-events:none; }
    .card-background-image { display:block; width:100%; height:100%; object-fit:cover; object-position:var(--profile-card-background-position, center); transform:scale(1.012); }
    .card-background-overlay { position:absolute; inset:0; background:linear-gradient(90deg, color-mix(in srgb, var(--gm-panel) 94%, transparent) 0%, color-mix(in srgb, var(--gm-panel) 79%, transparent) 37%, color-mix(in srgb, var(--gm-panel) 27%, transparent) 74%, color-mix(in srgb, var(--gm-panel) 38%, transparent) 100%), linear-gradient(0deg, color-mix(in srgb, var(--gm-panel) 48%, transparent), transparent 55%); }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfileCardBackgroundComponent {
  private readonly selection = inject(ProfileCardBackgroundSelectionService);
  private readonly failedId = signal<string | null>(null);

  readonly asset = computed(() => {
    const equipped = this.selection.equipped();
    return equipped?.id === this.failedId() ? null : equipped;
  });

  markFailed(assetId: string): void {
    this.failedId.set(assetId);
  }
}
