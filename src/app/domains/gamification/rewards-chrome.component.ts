import { ChangeDetectionStrategy, Component, ViewEncapsulation } from '@angular/core';

/** Route-owned chrome overrides. Lazy with the vault, never the app startup.
 * Selectors require the mounted route marker, so other pages retain their UI. */
@Component({
  selector: 'app-rewards-chrome', standalone: true, template: '',
  encapsulation: ViewEncapsulation.None, changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    app-rewards-chrome{display:none}
    body:has(app-rewards-chrome) .sidebar{background:linear-gradient(180deg,var(--scr-panel-strong),var(--scr-bg-sunken));border-right-color:var(--scr-violet-strong);color:var(--scr-text-secondary)}
    body:has(app-rewards-chrome) .sidebar .nav-group-label{color:var(--scr-text-muted)}body:has(app-rewards-chrome) .sidebar .nav-link{color:var(--scr-text-secondary)}
    body:has(app-rewards-chrome) .sidebar .nav-link.is-active{border:1px solid var(--scr-violet-strong);color:var(--scr-text-on-accent);background:linear-gradient(120deg,color-mix(in srgb,var(--scr-accent) 60%,transparent),color-mix(in srgb,var(--scr-accent) 44%,transparent));box-shadow:inset 0 0 16px color-mix(in srgb,var(--scr-gold) 13%,transparent),0 0 14px color-mix(in srgb,var(--scr-gold) 8%,transparent)}
    body:has(app-rewards-chrome) .sidebar .nav-link.is-active app-theme-icon{color:var(--scr-accent-quiet)}
    body:has(app-rewards-chrome) .bottom-nav{background:var(--scr-bg-sunken);border-top-color:var(--scr-violet-strong);color:var(--scr-text-secondary);backdrop-filter:none}
    body:has(app-rewards-chrome) .bottom-nav .tab{color:var(--scr-text-muted)}body:has(app-rewards-chrome) .bottom-nav .tab.is-active{color:var(--scr-accent-quiet);background:linear-gradient(180deg,var(--scr-violet-soft),var(--scr-bg-sunken))}body:has(app-rewards-chrome) .bottom-nav .tab.is-active::after{background:var(--scr-accent-quiet)}
    body:has(app-rewards-chrome) .mobile-topbar{background:var(--scr-panel-inset);border-bottom-color:var(--scr-violet-glow);color:var(--scr-text-primary)}
  `],
})
export class RewardsChromeComponent {}
