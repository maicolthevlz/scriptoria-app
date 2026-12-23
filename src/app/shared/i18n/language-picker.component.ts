import {uiText} from './ui-locale';
import {ChangeDetectionStrategy,Component,inject} from '@angular/core';
import {ScriptoriaI18nService} from './scriptoria-i18n.service';
@Component({selector:'app-language-picker',standalone:true,changeDetection:ChangeDetectionStrategy.OnPush,
 template:`<label>{{i18n.t('settings.language.interface')}}<select [value]="i18n.interfaceLocale()" (change)="select($event)" [attr.aria-label]="tr('Language / Idioma')"><option value="es-CO">{{ tr('Español') }}</option><option value="en-US">{{ tr('English') }}</option></select></label>`,
 styles:[`:host{display:block}label{display:flex;align-items:center;flex-wrap:wrap;gap:10px;font-size:.8rem;color:var(--scr-text-secondary)}select{min-height:44px;max-width:100%;padding:8px 32px 8px 12px;color:var(--scr-text-primary);background:var(--scr-surface);border:1px solid var(--scr-border);border-radius:8px}select:focus-visible{outline:2px solid var(--scr-primary);outline-offset:2px}`]})
export class LanguagePickerComponent{
  readonly tr = uiText;

 readonly i18n=inject(ScriptoriaI18nService);
 select(event:Event):void{this.i18n.selectInterfaceLocale((event.target as HTMLSelectElement).value);}
}
