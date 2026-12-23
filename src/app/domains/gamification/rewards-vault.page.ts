import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { IonContent } from '@ionic/angular/standalone';

import { PageHeaderComponent, StatTileComponent } from '../../shared/design-system/primitives';
import { RewardPersonalizationService } from './reward-personalization.service';
import { RewardVaultComponent, VaultView } from './reward-vault.component';
import { RewardsChromeComponent } from './rewards-chrome.component';

/**
 * Bóveda de recompensas — the collection surface from the mobile reference.
 *
 * Collection and Tinta store share the real reward library and protected
 * purchase RPC. A query parameter opens the store without a second route.
 */
@Component({
  selector: 'app-rewards-vault-page',
  standalone: true,
  imports: [IonContent, RouterLink, PageHeaderComponent, StatTileComponent, RewardVaultComponent, RewardsChromeComponent],
  template: `
    <app-rewards-chrome />
    <ion-content [fullscreen]="true">
    <div class="scr-page vault-page" [class.premium-view]="activeView() !== 'COLLECTION'">
      @if (activeView() === 'COLLECTION') {
      <app-page-header
        [heading]="tr('Bóveda de recompensas')"
        [eyebrow]="tr('Colección')"
        icon="gem"
        [subheading]="tr('Descubre qué puedes obtener por niveles, logros, Tinta, anuncios voluntarios y beneficios Supporter. Cada recompensa muestra su requisito.')"
      />
      }

      @if (activeView() === 'COLLECTION') {
      @if (library(); as summary) {
        <div class="vault-metrics">
          <app-stat-tile
            [value]="summary.unlocked"
            [label]="tr('Desbloqueadas')"
            icon="gem"
            tone="gold"
          />
          <app-stat-tile
            [value]="summary.total"
            [label]="tr('En el catálogo')"
            icon="layers"
            [quiet]="true"
          />
          <app-stat-tile
            [value]="summary.percent + '%'"
            [label]="tr('Colección completada')"
            icon="trophy"
            tone="gold"
          />
        </div>
      }

      <a class="supporter-invite" routerLink="/apoyo">
        <span>{{ tr('Ayuda al desarrollador') }}</span>
        <small>{{ tr('Sin anuncios · temas Supporter · más libertad') }}</small>
      </a>
      }

      <app-reward-vault [initialView]="activeView()" (viewChanged)="changeView($event)" />
    </div>
    </ion-content>
  `,
  styles: [`
    /* ion-content is this route's only vertical scroller: the shell slot it
       sits in is overflow:hidden and Ionic locks the document body. */
    ion-content { flex: 1 1 auto; width: 100%; min-height: 0; }

    .vault-page { display: grid; align-content: start; gap: var(--scr-space-5); }
    .vault-page.premium-view{gap:0;max-width:1520px;padding:22px 26px 32px;background:radial-gradient(ellipse at 80% 0,color-mix(in srgb,var(--scr-accent) 10%,transparent),transparent 50%);min-width:0}
    .premium-view app-reward-vault{background:var(--scr-bg-sunken);border-color:var(--scr-violet-strong);box-shadow:0 12px 44px #0003;backdrop-filter:none}
    @media(max-width:760px){.vault-page.premium-view{padding:0 10px 20px}.premium-view app-reward-vault{border:0;border-radius:0;box-shadow:none}}
    .vault-compact-header{padding:8px 0}.vault-compact-header span{font-size:.75rem;color:var(--scr-text-secondary)}.vault-compact-header h1{margin:4px 0;font-size:1.5rem}

    .vault-metrics {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: var(--scr-space-3);
    }

    app-reward-vault {
      display: block;
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-lg);
      background: color-mix(in srgb, var(--scr-panel-bg) 90%, transparent);
      backdrop-filter: var(--scr-glass-blur);
      overflow: hidden;
    }

    .supporter-invite {
      display: grid;
      gap: 3px;
      padding: var(--scr-space-4);
      border: 1px solid color-mix(in srgb, var(--scr-gold) 42%, var(--scr-border));
      border-radius: var(--scr-radius-lg);
      color: var(--scr-gold);
      background: linear-gradient(110deg, color-mix(in srgb, var(--scr-gold) 14%, transparent), color-mix(in srgb, var(--scr-panel-bg) 88%, transparent));
      text-decoration: none;
    }

    .supporter-invite small { color: var(--scr-text-secondary); }
    /* Acabado: invitación con voz editorial, flecha y un brillo dorado que no grita. */
    .supporter-invite {
      position: relative;
      padding: 18px 56px 18px 20px;
      background:
        radial-gradient(90% 140% at 0% 0%, color-mix(in srgb, var(--scr-gold) 18%, transparent), transparent 60%),
        var(--scr-surface-sheen),
        var(--scr-panel-bg);
      box-shadow: var(--scr-elevation-1);
      transition: transform 220ms cubic-bezier(.2, .8, .2, 1), box-shadow 220ms ease, border-color 160ms ease;
    }
    .supporter-invite span { font-family: var(--scr-font-display); font-size: 1.2rem; font-weight: var(--scr-weight-semibold); color: var(--scr-gold); }
    .supporter-invite::after {
      content: '→';
      position: absolute;
      right: 20px;
      top: 50%;
      transform: translateY(-50%);
      color: var(--scr-gold);
      font-size: 1.2rem;
      transition: transform 220ms ease;
    }
    .supporter-invite:hover { transform: translateY(-2px); border-color: color-mix(in srgb, var(--scr-gold) 60%, var(--scr-border)); box-shadow: var(--scr-elevation-2); }
    .supporter-invite:hover::after { transform: translate(4px, -50%); }
    @media(max-width:600px){.vault-metrics{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}}
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RewardsVaultPage {
  readonly tr = uiText;

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly initialView = this.route.snapshot.queryParamMap.get('vista') === 'tienda' ? 'STORE' as const : 'COLLECTION' as const;
  readonly activeView = signal<VaultView>(this.initialView);
  private readonly rewards = inject(RewardPersonalizationService);

  constructor() {
    // Angular reuses this page when Collection/Store only change query params.
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => {
      this.activeView.set(params.get('vista') === 'tienda' ? 'STORE'
        : params.get('vista') === 'niveles' ? 'LEVELS' : 'COLLECTION');
    });
  }

  changeView(view: VaultView): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { vista: view === 'STORE' ? 'tienda' : view === 'LEVELS' ? 'niveles' : null },
      queryParamsHandling: 'merge',
    });
  }

  readonly library = computed(() => {
    const library = this.rewards.library();
    if (!library) return null;
    const total = library.definitions.length;
    const unlocked = library.unlocked.length;
    return {
      total,
      unlocked,
      percent: total ? Math.round((unlocked / total) * 100) : 0,
    };
  });
}
