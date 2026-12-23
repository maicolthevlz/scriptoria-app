import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { normalizeAuthCode } from './auth-policy';
@Component({selector:'app-auth-code',standalone:true,changeDetection:ChangeDetectionStrategy.OnPush,
 template:`<label class="code-label">{{label()}}<span class="code-control"><span class="code-cells" aria-hidden="true">@for(i of positions;track i){<span>{{value()[i]||'·'}}</span>}</span><input type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="12" pattern="[0-9]{6}" [value]="value()" [disabled]="disabled()" (input)="change($event)" (paste)="paste($event)" [attr.aria-label]="label()"></span></label>`,
 styles:[`.code-label{display:grid;gap:10px}.code-control{position:relative;display:block;max-width:360px}.code-cells{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px}.code-cells>span{display:grid;place-items:center;height:52px;border:1px solid var(--scr-border,rgba(185,167,255,.11));border-radius:8px;background:var(--scr-surface-raised,#171128);font:1.6rem monospace;color:var(--scr-text-primary,#f3efff)}input{position:absolute;inset:0;width:100%;height:100%;opacity:.01;font-size:16px;cursor:text}.code-control:focus-within .code-cells>span{border-color:var(--scr-primary,#8d72ff)}@media(max-width:400px){.code-cells{gap:5px}.code-cells>span{height:46px}}`]})
export class AuthCodeComponent {
 readonly label=input('Código de seis dígitos');readonly value=input('');readonly disabled=input(false);readonly valueChange=output<string>();readonly positions=[0,1,2,3,4,5];
 change(event:Event){const el=event.target as HTMLInputElement;el.value=normalizeAuthCode(el.value);this.valueChange.emit(el.value);}
 paste(event:ClipboardEvent){event.preventDefault();const value=normalizeAuthCode(event.clipboardData?.getData('text')??'');(event.target as HTMLInputElement).value=value;this.valueChange.emit(value);}
}
