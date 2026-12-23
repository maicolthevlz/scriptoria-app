import {uiText} from '../../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { Router } from '@angular/router';
import { IonContent } from '@ionic/angular/standalone';
import { ScriptoriaBrandComponent } from '../../../shared/components/scriptoria-brand.component';
import { VisualAssetComponent } from '../../../shared/components/visual-asset.component';
import { ScriptoriaI18nService } from '../../../shared/i18n/scriptoria-i18n.service';
import {LanguagePickerComponent} from '../../../shared/i18n/language-picker.component';

@Component({
  standalone: true,
  selector: 'app-welcome',
  imports: [IonContent, ScriptoriaBrandComponent, VisualAssetComponent,LanguagePickerComponent],
  templateUrl: './welcome.page.html',
  styleUrls: ['./welcome.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WelcomePage {
  readonly tr = uiText;

  readonly suggestedLocale: string;

  constructor(private readonly router: Router, readonly i18n: ScriptoriaI18nService) {
    this.suggestedLocale = this.i18n.suggestedInterfaceLocale();
  }

  register(): void {
    this.router.navigate(['/auth/register'], { replaceUrl: true });
  }

  login(): void {
    this.router.navigate(['/auth/login'], { replaceUrl: true });
  }
}
