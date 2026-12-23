import {uiText} from '../../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { SessionService } from '../../../core/services';
import { ScriptoriaBrandComponent } from '../../../shared/components/scriptoria-brand.component';
import { VisualAssetComponent } from '../../../shared/components/visual-asset.component';

@Component({
  standalone: true,
  selector: 'app-splash',
  imports: [ScriptoriaBrandComponent, VisualAssetComponent],
  templateUrl: './splash.page.html',
  styleUrls: ['./splash.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SplashPage implements OnInit {
  readonly tr = uiText;

  constructor(
    private readonly sessions: SessionService,
    private readonly router: Router
  ) {}

  async ngOnInit(): Promise<void> {
    await this.sessions.restore();
    await (this.sessions.isAuthenticated()
      ? this.router.navigate(['/home'], { replaceUrl: true })
      : this.router.navigate(['/welcome'], { replaceUrl: true }));
  }
}
