import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { LUCIDE_ALIASES, LUCIDE_NODES, type LucideNode } from '../icons/lucide-icon-data.generated';
import { SCRIPTORIA_GLYPHS, ScriptoriaGlyph } from '../icons/scriptoria-glyphs';

const LEGACY_ICON_ALIASES: Readonly<Record<string, string>> = {
  'albums-outline': 'panels-top-left',
  'book-outline': 'book-open',
  'bulb-outline': 'scr-idea',
  'color-palette-outline': 'palette',
  'create-outline': 'pen-line',
  'cube-outline': 'scr-object',
  'document-text-outline': 'file-pen-line',
  'film-outline': 'film',
  'flash-outline': 'scr-power',
  'globe-outline': 'globe-2',
  'leaf-outline': 'leaf',
  // Entity types seeded before the glyph layer existed still write these
  // Ionic-era names into the database. Pointing the alias at a Scriptoria
  // glyph upgrades those rows without a migration.
  'location-outline': 'scr-place',
  'panels-outline': 'panels-top-left',
  'paw-outline': 'paw-print',
  // Was mapped to `building-2`: an office tower standing in for a faction of
  // people. Now Scriptoria's own standard-with-nodes.
  'people-circle-outline': 'scr-organization',
  'people-outline': 'scr-character',
  'sparkles-outline': 'sparkles',
};

@Component({
  selector: 'app-icon',
  standalone: true,
  template: `
    @if (glyph(); as shape) {
      <!-- Scriptoria's own domain glyph. Same box and optical size as Lucide,
           so swapping one in never shifts a layout. -->
      <svg
        [attr.width]="size()"
        [attr.height]="size()"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        [attr.stroke-width]="strokeWidth()"
        stroke-linecap="round"
        stroke-linejoin="round"
        [attr.role]="title() ? 'img' : null"
        [attr.aria-label]="title()"
        [attr.aria-hidden]="title() ? null : 'true'"
        focusable="false"
      >
        @if (title()) {
          <svg:title>{{ title() }}</svg:title>
        }

        @for (d of shape.paths; track $index) {
          <svg:path [attr.d]="d" />
        }
        @for (ring of shape.rings ?? []; track $index) {
          <svg:circle [attr.cx]="ring[0]" [attr.cy]="ring[1]" [attr.r]="ring[2]" />
        }
        @for (oval of shape.ellipses ?? []; track $index) {
          <svg:ellipse
            [attr.cx]="oval[0]"
            [attr.cy]="oval[1]"
            [attr.rx]="oval[2]"
            [attr.ry]="oval[3]"
          />
        }
        @for (d of shape.solid ?? []; track $index) {
          <svg:path [attr.d]="d" fill="currentColor" stroke="none" />
        }
        @for (dot of shape.dots ?? []; track $index) {
          <svg:circle
            [attr.cx]="dot[0]"
            [attr.cy]="dot[1]"
            [attr.r]="dot[2]"
            fill="currentColor"
            stroke="none"
          />
        }
      </svg>
    } @else {
      <svg
        class="lucide"
        [attr.width]="size()"
        [attr.height]="size()"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        [attr.stroke-width]="strokeWidth()"
        stroke-linecap="round"
        stroke-linejoin="round"
        [attr.role]="title() ? 'img' : null"
        [attr.aria-label]="title()"
        [attr.aria-hidden]="title() ? null : 'true'"
        focusable="false"
      >
        @if (title()) {
          <svg:title>{{ title() }}</svg:title>
        }

        @for (child of iconNodes(); track child[1]['key'] ?? $index) {
          @let attrs = child[1];
          @switch (child[0]) {
            @case ('path') {
              <svg:path [attr.d]="attrs['d']" [attr.fill]="attrs['fill']" />
            }
            @case ('line') {
              <svg:line
                [attr.x1]="attrs['x1']" [attr.x2]="attrs['x2']"
                [attr.y1]="attrs['y1']" [attr.y2]="attrs['y2']"
              />
            }
            @case ('polygon') {
              <svg:polygon [attr.points]="attrs['points']" />
            }
            @case ('polyline') {
              <svg:polyline [attr.points]="attrs['points']" />
            }
            @case ('circle') {
              <svg:circle
                [attr.cx]="attrs['cx']" [attr.cy]="attrs['cy']"
                [attr.r]="attrs['r']" [attr.fill]="attrs['fill']"
              />
            }
            @case ('ellipse') {
              <svg:ellipse
                [attr.cx]="attrs['cx']" [attr.cy]="attrs['cy']"
                [attr.rx]="attrs['rx']" [attr.ry]="attrs['ry']"
              />
            }
            @case ('rect') {
              <svg:rect
                [attr.x]="attrs['x']" [attr.y]="attrs['y']"
                [attr.width]="attrs['width']" [attr.height]="attrs['height']"
                [attr.rx]="attrs['rx']" [attr.ry]="attrs['ry']"
              />
            }
          }
        }
      </svg>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScriptoriaIconComponent {
  readonly name = input('circle-dot');
  readonly size = input<number | string>(24);
  readonly strokeWidth = input<number | string>(1.8);
  readonly title = input<string | null>(null);

  /** Normalised name, shared by both the glyph lookup and the Lucide lookup. */
  private readonly resolved = computed(() => {
    const raw = this.name().trim();
    return (LEGACY_ICON_ALIASES[raw] ?? raw)
      .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
      .replace(/([a-zA-Z])([0-9])/g, '$1-$2')
      .replace(/([0-9])([a-zA-Z])/g, '$1-$2')
      .replace(/[_\s]+/g, '-')
      .toLowerCase();
  });

  /** Scriptoria glyphs win over Lucide; anything unknown falls through. */
  readonly glyph = computed<ScriptoriaGlyph | null>(
    () => SCRIPTORIA_GLYPHS[this.resolved()] ?? null,
  );

  readonly iconNodes = computed<readonly LucideNode[]>(() => {
    const resolved = this.resolved() as keyof typeof LUCIDE_ALIASES;
    const iconName = LUCIDE_ALIASES[resolved] ?? 'LucideCircleDot';
    return LUCIDE_NODES[iconName];
  });
}
