import {ChangeDetectionStrategy,Component,inject} from '@angular/core';
import {AppUpdateService} from './app-update.service';
import {uiText} from '../shared/i18n/ui-locale';

/** Optional update UI loads after first paint; reload still requires a gesture. */
@Component({selector:'app-update-banner',standalone:true,changeDetection:ChangeDetectionStrategy.OnPush,template:`
      @if (updates.ready() || updates.broken()) {
        <div class="app-update" role="status">
          @if (updates.broken()) {
            <span>{{ tr('Scriptoria se quedó a medias al actualizarse. Recarga para arreglarlo.') }}</span>
            <button type="button" (click)="updates.apply()">{{ tr('Recargar') }}</button>
          } @else {
            <span>{{ tr('Hay una versión nueva de Scriptoria.') }}</span>
            <button type="button" (click)="updates.apply()">{{ tr('Actualizar') }}</button>
            <button type="button" class="later" (click)="updates.dismiss()">{{ tr('Luego') }}</button>
          }
        </div>
      }
`,styles:[`
    /* Abajo y estrecha: es un aviso, no un diálogo. Deja seguir escribiendo. */
    .app-update {
      position: fixed;
      left: 50%;
      bottom: max(16px, env(safe-area-inset-bottom));
      z-index: 950;
      transform: translateX(-50%);
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--scr-space-3, 12px);
      max-width: min(92vw, 520px);
      padding: 10px 14px;
      border: 1px solid var(--scr-border-subtle, rgba(255, 255, 255, .18));
      border-radius: var(--scr-radius-pill, 999px);
      background: var(--scr-surface-glass-strong, rgba(20, 18, 15, .94));
      color: var(--scr-text-primary, #ede7dd);
      font-size: var(--scr-type-micro, .8rem);
      box-shadow: var(--scr-shadow-soft, 0 10px 30px rgba(0, 0, 0, .35));
    }

    .app-update button {
      min-height: 44px;
      padding: 0 12px;
      border: 1px solid var(--scr-accent, #7c5cff);
      border-radius: var(--scr-radius-pill, 999px);
      background: color-mix(in srgb, var(--scr-accent, #7c5cff) 20%, transparent);
      color: inherit;
      font-size: inherit;
      white-space: nowrap;
    }

    .app-update button.later {
      border-color: transparent;
      background: transparent;
      color: var(--scr-text-muted, #9a96b4);
    }

` ]})
export class AppUpdateBannerComponent {
 readonly updates=inject(AppUpdateService);
 readonly tr=uiText;
}
