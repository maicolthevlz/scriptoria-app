import {LocalizedDatePipe} from '../shared/i18n/localized-format.pipe';
import {uiText} from '../shared/i18n/ui-locale';
import { AdvancedSectionComponent } from '../shared/components/advanced-section.component';
import { LegalRepository } from '../data/repositories/legal.repository';
import { Capacitor } from '@capacitor/core';
import { publicLegalLinkTarget } from '../shared/layout/public-legal-layout.models';
import { CURRENT_LEGAL_VERSIONS, LEGAL_DOCUMENTS } from '../domains/legal/legal.models';
import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  FormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import {
  ActivatedRoute,
  NavigationEnd,
  Router,
  RouterLink,
} from '@angular/router';
import { IonContent, IonSpinner } from '@ionic/angular/standalone';
import { Subscription, filter } from 'rxjs';

import {
  AuthService,
  ProjectDraftStore,
  ProjectRepository,
  SessionService,
  humanError,
} from '../core/services';
import { ScriptoriaIconComponent } from '../shared/components/scriptoria-icon.component';
import { ScriptoriaBrandComponent } from '../shared/components/scriptoria-brand.component';
import { AuthCaptchaComponent } from '../domains/auth/auth-captcha.component';
import { safeAuthError } from '../domains/auth/auth-policy';
import { AuthSecurityService } from '../core/auth-security.service';
import { AuthCodeComponent } from '../domains/auth/auth-code.component';
import { VisualAssetComponent } from '../shared/components/visual-asset.component';
import { ArchiveImportComponent } from '../domains/archive/archive-import.component';
import { MODULE_TEMPLATES, ModuleTemplateKey } from '../domains/projects/module-template.catalog';
import { defaultProjectTemplateForType, templateForFormatKey } from '../domains/projects/project-template.catalog';
import {
  FORMAT_BY_KEY,
  FORMAT_CATEGORIES,
  FORMAT_DEFINITIONS,
  FormatCategory,
  FormatKey,
  FormatScope,
  GENRES,
  PROJECT_TYPES,
  Project,
  ProjectModule,
  ProjectType,
  TemplateMode,
  WorkStage,
  WorkStyle,
  modulesFor,
  typeTitle,
  formatTitle,
  formatCategoryName,
} from '../shared/models';
import {
  EditorExperienceConfig,
  EditorExperienceKey,
  editorExperienceFor,
  editorExperienceSelectionForFormat,
  resolveEditorExperience,
} from '../domains/writing-engine/editor-experience.models';
import { GlobalSettingsService } from '../domains/settings/global-settings.service';
import { WRITING_LANGUAGE_OPTIONS } from '../shared/i18n/scriptoria-i18n.models';

@Component({
  standalone: true,
  imports: [IonContent, IonSpinner],
  template: `
    <ion-content [fullscreen]="true">
      <div class="center splash">
        <div class="logo">S</div>
        <h1>Scriptoria</h1>
        <ion-spinner
          name="crescent"
          [attr.aria-label]="tr('Comprobando sesión')"
        />
      </div>
    </ion-content>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SplashPage implements OnInit {
  readonly tr = uiText;

  constructor(
    private readonly sessions: SessionService,
    private readonly router: Router,
  ) {}

  async ngOnInit(): Promise<void> {
    await this.sessions.restore();

    await this.router.navigateByUrl(
      this.sessions.isAuthenticated() ? '/home' : '/auth/login',
      { replaceUrl: true },
    );
  }
}

abstract class FormPage {
  readonly busy = signal(false);
  readonly error = signal('');
  protected errorMessage(error:unknown):string{return humanError(error);}

  protected async run(task: () => Promise<void>): Promise<void> {
    if (this.busy()) {
      return;
    }

    this.busy.set(true);
    this.error.set('');

    try {
      await task();
    } catch (error) {
      this.error.set(this.errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}

@Component({
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    RouterLink,
    IonContent,
    ScriptoriaBrandComponent,
  ],
  template: `
    <ion-content [fullscreen]="true">
      <div class="auth-shell">
        <header class="auth-navigation">
          <a class="brand" routerLink="/welcome" [attr.aria-label]="tr('Ir a la bienvenida')">
            <app-scriptoria-brand variant="horizontal" [size]="38" />
          </a>
        </header>

        <section>
          <p class="eyebrow">{{ tr('Tu estudio narrativo') }}</p>
          <h1>{{ tr('Bienvenido a Scriptoria') }}</h1>
          <p class="muted">
            
            {{ tr('Tus historias, personajes y mundos en un solo lugar.') }}
          </p>

          <form [formGroup]="form" (ngSubmit)="submit()">
            <label>
              
              {{ tr('Correo electrónico') }}
              <input
                formControlName="email"
                type="email"
                autocomplete="email"
                inputmode="email"
              />
            </label>

            <small *ngIf="invalid('email')">
              
              {{ tr('Escribe un correo válido.') }}
            </small>

            <label>
              
              {{ tr('Contraseña') }}

              <div class="password">
                <input
                  formControlName="password"
                  [type]="visible() ? 'text' : 'password'"
                  autocomplete="current-password"
                />

                <button
                  type="button"
                  class="icon-button"
                  (click)="visible.set(!visible())"
                  [attr.aria-label]="
                    visible()
                      ? tr('Ocultar contraseña')
                      : tr('Mostrar contraseña')
                  "
                >
                  {{ visible() ? tr('Ocultar') : tr('Mostrar') }}
                </button>
              </div>
            </label>

            <small *ngIf="invalid('password')">
              
              {{ tr('Usa al menos 8 caracteres.') }}
            </small>

            <p class="error" role="alert" *ngIf="error()">
              {{ tr(error()) }}
            </p>

            <button
              class="primary"
              [disabled]="form.invalid || busy()"
            >
              {{ busy() ? tr('Ingresando…') : tr('Iniciar sesión') }}
            </button>
          </form>

          <!-- A standalone action, not a link inside a sentence: it earns a
               full touch target on phones (see global.scss §6). -->
          <a class="auth-alt-action" routerLink="/auth/forgot-password">
            
            {{ tr('¿Olvidaste tu contraseña?') }}
          </a>

          <div class="divider">o</div>

          <a
            class="secondary button"
            routerLink="/auth/register"
          >
            
            {{ tr('Crear una cuenta') }}
          </a>
        </section>
      </div>
    </ion-content>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginPage extends FormPage {
  readonly tr = uiText;

  readonly visible = signal(false);
  readonly form;

  constructor(
    fb: FormBuilder,
    private readonly auth: AuthService,
    private readonly router: Router,
  ) {
    super();

    this.form = fb.nonNullable.group({
      email: [
        '',
        [Validators.required, Validators.email],
      ],
      password: [
        '',
        [Validators.required, Validators.minLength(8)],
      ],
    });
  }

  invalid(name: string): boolean {
    const control = this.form.get(name);

    return Boolean(control?.touched && control.invalid);
  }

  submit(): void {
    this.form.markAllAsTouched();

    if (this.form.invalid) {
      return;
    }

    void this.run(async () => {
      const value = this.form.getRawValue();

      await this.auth.signIn(
        value.email,
        value.password,
      );

      await this.router.navigateByUrl('/home', {
        replaceUrl: true,
      });
    });
  }
}

function passwordsMatch(
  control: AbstractControl,
): ValidationErrors | null {
  return control.get('password')?.value ===
    control.get('confirm')?.value
    ? null
    : { mismatch: true };
}

@Component({
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    RouterLink,
    IonContent,
    ScriptoriaBrandComponent,
    AuthCaptchaComponent,
    AuthCodeComponent,
  ],
  template: `
    <ion-content [fullscreen]="true">
      <div class="auth-shell">
        <header class="auth-navigation">
          <a class="brand" routerLink="/welcome" [attr.aria-label]="tr('Ir a la bienvenida')">
            <app-scriptoria-brand variant="horizontal" [size]="38" />
          </a>
          <a routerLink="/auth/login">{{ tr('← Volver') }}</a>
        </header>

        <section>
          <p class="eyebrow">{{ tr('Un lugar para tus ideas') }}</p>
          <h1>{{ tr('Crea tu cuenta') }}</h1>

          <app-auth-captcha (tokenChange)="captchaToken.set($event)" />

          <form [formGroup]="form" (ngSubmit)="submit()">
            @if(!confirmation()) {
            <label>
              
              {{ tr('Nombre visible') }}
              <input
                formControlName="name"
                autocomplete="name"
                maxlength="60"
                [attr.aria-invalid]="invalid('name')"
              />
            </label>
            <small class="error-text" role="alert" *ngIf="invalid('name')">
              
              {{ tr('Escribe un nombre de hasta 60 caracteres.') }}
            </small>

            <label>
              
              {{ tr('Correo electrónico') }}
              <input
                formControlName="email"
                type="email"
                autocomplete="email"
                inputmode="email"
                [attr.aria-invalid]="invalid('email')"
              />
            </label>
            <small class="error-text" role="alert" *ngIf="invalid('email')">
              
              {{ tr('Escribe un correo válido.') }}
            </small>

            <label>
              
              {{ tr('Contraseña') }}
              <input
                formControlName="password"
                type="password"
                autocomplete="new-password"
                [attr.aria-invalid]="invalid('password')"
              />
            </label>
            <small class="error-text" role="alert" *ngIf="invalid('password')">
              
              {{ tr('Usa al menos 8 caracteres.') }}
            </small>

            <label>
              
              {{ tr('Confirmar contraseña') }}
              <input
                formControlName="confirm"
                type="password"
                autocomplete="new-password"
                [attr.aria-invalid]="invalid('confirm') || (form.touched && form.hasError('mismatch'))"
              />
            </label>

            <small
              *ngIf="
                form.touched &&
                form.hasError('mismatch')
              "
            >
              
              {{ tr('Las contraseñas no coinciden.') }}
            </small>

            <label class="check">
              <input
                formControlName="terms"
                type="checkbox"
              />
              
              {{ tr('Acepto las') }}
              <a routerLink="/legal/condiciones" [target]="legalLinkTarget" rel="noopener">{{ tr('condiciones') }}</a>
              
              {{ tr('y la') }}
              <a routerLink="/legal/privacidad" [target]="legalLinkTarget" rel="noopener">{{ tr('política de privacidad') }}</a>.
            </label>
            <small class="error-text" role="alert" *ngIf="invalid('terms')">
              
              {{ tr('Debes aceptar los términos y la política de privacidad.') }}
            </small>
            <label class="checkbox"><input type="checkbox" formControlName="minimumAge"><span>{{tr('Confirmo que tengo 16 años o más.')}}</span></label>
            <small class="error-text" role="alert" *ngIf="invalid('minimumAge')">{{tr('Debes tener al menos 16 años para crear una cuenta.')}}</small>
            }

            <p class="error" role="alert" *ngIf="error()">
              {{ tr(error()) }}
            </p>

            <p class="success" *ngIf="confirmation()">
              
              {{ tr('Introduce el código de seis dígitos enviado al correo de registro. El servidor comprueba su validez y expiración.') }}
            </p>
            @if(confirmation()) {
              <app-auth-code [label]="tr('Código para confirmar tu cuenta')" [value]="confirmationCode()" (valueChange)="confirmationCode.set($event)" [disabled]="busy()" />
              <button type="button" class="primary" [disabled]="busy()||confirmationCode().length!==6" (click)="verifyConfirmation()">{{ tr('Confirmar mi cuenta') }}</button>
              <button type="button" class="secondary" [disabled]="busy()||resendCooldown()>0" (click)="resendConfirmation()">{{resendCooldown()>0?'Reenviar en '+resendCooldown()+' s':tr('Reenviar confirmación')}}</button>
              <button type="button" class="secondary" [disabled]="busy()" (click)="confirmation.set(false);confirmationCode.set('')">{{ tr('Volver al registro') }}</button>
            }

            @if(!confirmation()) {
            <button
              class="primary"
              [disabled]="form.invalid || busy() || confirmation()"
            >
              {{
                busy()
                  ? tr('Creando…')
                  : tr('Crear mi cuenta')
              }}
            </button>
            <button type="button" class="secondary" [disabled]="busy()||form.controls.email.invalid" (click)="resumeConfirmation()">{{ tr('Ya tengo un código de confirmación') }}</button>
            }
          </form>
        </section>
      </div>
    </ion-content>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegisterPage extends FormPage implements OnDestroy {
  readonly tr = uiText;

  readonly legalLinkTarget = publicLegalLinkTarget(Capacitor.isNativePlatform());
  private readonly security=inject(AuthSecurityService);
  readonly resendCooldown=signal(0);
  private resendTimer?:ReturnType<typeof setInterval>;
  private confirmationEmail='';
  readonly confirmationCode=signal('');
  ngOnDestroy(){clearInterval(this.resendTimer);this.confirmationCode.set('');}
  resumeConfirmation():void{if(this.form.controls.email.invalid||this.busy())return;this.confirmationEmail=this.form.getRawValue().email.trim();this.confirmationCode.set('');this.error.set('');this.confirmation.set(true);this.watchResendCooldown();}
  verifyConfirmation():void{
    if(this.busy()||!this.confirmation()||this.confirmationCode().length!==6)return;
    void this.run(async()=>{
      await this.security.verifySignupCode(this.confirmationEmail,this.confirmationCode());
      // Resume-after-reload does not assert a new terms acceptance. The
      // existing legal gate remains responsible for unrecorded consent.
      if(this.form.controls.terms.value)for(const document of LEGAL_DOCUMENTS){try{await this.legal.recordAcceptance(document,CURRENT_LEGAL_VERSIONS[document]);}catch{/* Ask again through the existing gate. */}}
      await this.router.navigateByUrl(this.security.sessions.mfaRequired()?'/auth/mfa':'/home',{replaceUrl:true});
    }).finally(()=>this.confirmationCode.set(''));
  }
  private startResendCooldown():void{
    this.security.sendAvailableAt.set(Date.now()+60_000);
    this.watchResendCooldown();
  }
  private watchResendCooldown():void{
    this.resendCooldown.set(Math.max(0,Math.ceil((this.security.sendAvailableAt()-Date.now())/1000)));clearInterval(this.resendTimer);
    this.resendTimer=setInterval(()=>{this.resendCooldown.set(Math.max(0,Math.ceil((this.security.sendAvailableAt()-Date.now())/1000)));if(this.resendCooldown()===0)clearInterval(this.resendTimer);},1000);
  }
  resendConfirmation():void{
    if(!this.confirmation()||this.resendCooldown()>0||this.busy())return;
    void this.run(async()=>{await this.security.resendConfirmation(this.confirmationEmail,this.captchaToken()||undefined);this.confirmationCode.set('');this.startResendCooldown();}).finally(()=>{this.captcha?.reset();this.watchResendCooldown();});
  }
  protected override errorMessage(error:unknown):string{return safeAuthError(error);}
  @ViewChild(AuthCaptchaComponent) captcha?:AuthCaptchaComponent;
  readonly captchaToken=signal('');
  readonly confirmation = signal(false);
  readonly form;

  constructor(
    fb: FormBuilder,
    private readonly auth: AuthService,
    private readonly router: Router,
    private readonly legal: LegalRepository,
  ) {
    super();

    this.form = fb.nonNullable.group(
      {
        name: [
          '',
          [
            Validators.required,
            Validators.maxLength(60),
          ],
        ],
        email: [
          '',
          [
            Validators.required,
            Validators.email,
          ],
        ],
        password: [
          '',
          [
            Validators.required,
            Validators.minLength(8),
          ],
        ],
        confirm: ['', Validators.required],
        terms: [false, Validators.requiredTrue],
        minimumAge: [false, Validators.requiredTrue],
      },
      {
        validators: passwordsMatch,
      },
    );
  }

  invalid(name: string): boolean {
    const control = this.form.get(name);
    return Boolean(control?.touched && control.invalid);
  }

  submit(): void {
    if(this.confirmation()){this.verifyConfirmation();return;}
    this.form.markAllAsTouched();

    if (this.form.invalid || this.confirmation()) {
      return;
    }

    void this.run(async () => {
      const value = this.form.getRawValue();

      await this.auth.signUp(
        value.name,
        value.email,
        value.password,
        this.captchaToken()||undefined,
      );

      // No authenticated work (including legal acceptance) before native OTP.
      this.confirmationEmail=value.email.trim();
      this.confirmationCode.set('');
      this.confirmation.set(true);
      this.startResendCooldown();
    }).finally(()=>{this.captcha?.reset();this.form.controls.password.setValue('');this.form.controls.confirm.setValue('');});
  }
}

@Component({
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    RouterLink,
    IonContent,
    ScriptoriaBrandComponent,
    AuthCaptchaComponent,
    AuthCodeComponent,
  ],
  template: `
    <ion-content [fullscreen]="true">
      <div class="auth-shell">
        <header class="auth-navigation">
          <a class="brand" routerLink="/welcome" [attr.aria-label]="tr('Ir a la bienvenida')">
            <app-scriptoria-brand variant="horizontal" [size]="38" />
          </a>
          <a routerLink="/auth/login">{{ tr('← Volver') }}</a>
        </header>

        <section>
          <h1>{{ tr('Recupera el acceso') }}</h1>

          <app-auth-captcha (tokenChange)="captchaToken.set($event)" />

          <p class="muted">
            
            {{ tr('Solicita un código de seis dígitos para restablecer tu contraseña.') }}
          </p>

          <form [formGroup]="form" (ngSubmit)="submit()">
            <label>
              
              {{ tr('Correo electrónico') }}
              <input
                formControlName="email"
                type="email"
                autocomplete="email"
                inputmode="email"
                [readOnly]="sent()"
                [attr.aria-invalid]="invalid('email')"
              />
            </label>
            <small class="error-text" role="alert" *ngIf="invalid('email')">
              
              {{ tr('Escribe un correo válido.') }}
            </small>

            <p class="error" role="alert" *ngIf="error()">
              {{ tr(error()) }}
            </p>

            <p class="success" *ngIf="sent()">
              
              {{ tr('Si existe una cuenta con ese correo, recibirás un código de un solo uso. Su validez la comprueba el servidor.') }}
            </p>

            @if(sent()) {
              <app-auth-code [label]="tr('Código de recuperación')" [value]="code()" (valueChange)="code.set($event)" [disabled]="busy()" />
              <button type="button" class="primary" [disabled]="busy()||code().length!==6" (click)="verify()">{{ tr('Verificar recuperación') }}</button>
              <button type="button" class="secondary" [disabled]="busy()||cooldown()>0" (click)="resend()">{{cooldown()>0?'Reenviar en '+cooldown()+' s':tr('Reenviar código')}}</button>
              <button type="button" class="secondary" [disabled]="busy()" (click)="sent.set(false);code.set('')">{{ tr('Cambiar correo') }}</button>
            }
            @if(!sent()) {
            <button
              class="primary"
              [disabled]="form.invalid || busy() || sent()"
            >
              {{ busy() ? tr('Enviando…') : tr('Enviar código de recuperación') }}
            </button>
            <button type="button" class="secondary" [disabled]="busy()||form.invalid" (click)="resume()">{{ tr('Ya tengo un código de recuperación') }}</button>
            }
          </form>
        </section>
      </div>
    </ion-content>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ForgotPasswordPage extends FormPage implements OnDestroy {
  readonly tr = uiText;

  private readonly security=inject(AuthSecurityService);
  private readonly recoveryRouter=inject(Router);
  readonly code=signal('');readonly cooldown=signal(0);
  private recoveryEmail='';private resendAt=0;private timer?:ReturnType<typeof setInterval>;
  ngOnDestroy(){clearInterval(this.timer);this.code.set('');}
  resume():void{if(this.busy()||this.form.invalid)return;this.recoveryEmail=this.form.getRawValue().email;this.code.set('');this.sent.set(true);}
  private startCooldown():void{this.resendAt=Date.now()+60_000;this.cooldown.set(60);clearInterval(this.timer);this.timer=setInterval(()=>{this.cooldown.set(Math.max(0,Math.ceil((this.resendAt-Date.now())/1000)));if(this.cooldown()===0)clearInterval(this.timer);},1000);}
  verify():void{if(this.busy()||!this.sent()||this.code().length!==6)return;void this.run(async()=>{
    await this.security.verifyRecoveryCode(this.recoveryEmail,this.code());
    await this.recoveryRouter.navigateByUrl(this.security.sessions.mfaRequired()?'/auth/mfa':'/auth/update-password',{replaceUrl:true});
  }).finally(()=>this.code.set(''));}
  resend():void{if(this.busy()||!this.sent()||this.cooldown()>0)return;void this.run(async()=>{
    await this.auth.resetPassword(this.recoveryEmail,this.captchaToken()||undefined);this.code.set('');this.startCooldown();
  }).finally(()=>this.captcha?.reset());}
  protected override errorMessage(error:unknown):string{return safeAuthError(error);}
  @ViewChild(AuthCaptchaComponent) captcha?:AuthCaptchaComponent;
  readonly captchaToken=signal('');
  readonly sent = signal(false);
  readonly form;

  constructor(
    fb: FormBuilder,
    private readonly auth: AuthService,
  ) {
    super();

    this.form = fb.nonNullable.group({
      email: [
        '',
        [Validators.required, Validators.email],
      ],
    });
  }

  invalid(name: string): boolean {
    const control = this.form.get(name);
    return Boolean(control?.touched && control.invalid);
  }

  submit(): void {
    this.form.markAllAsTouched();

    if (this.form.invalid || this.sent() || this.cooldown()>0 || this.busy()) {
      return;
    }

    void this.run(async () => {
      const email=this.form.getRawValue().email;
      await this.auth.resetPassword(
        email,
        this.captchaToken()||undefined,
      );

      this.recoveryEmail=email;
      this.sent.set(true);this.startCooldown();
    }).finally(()=>this.captcha?.reset());
  }
}

@Component({
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    RouterLink,
    IonContent,
    ScriptoriaBrandComponent,
  ],
  template: `
    <ion-content [fullscreen]="true">
      <div class="auth-shell">
        <header class="auth-navigation">
          <a class="brand" routerLink="/welcome" [attr.aria-label]="tr('Ir a la bienvenida')">
            <app-scriptoria-brand variant="horizontal" [size]="38" />
          </a>
        </header>

        <section>
          <p class="eyebrow">{{ tr('Recuperación segura') }}</p>
          <h1>{{ tr('Elige una nueva contraseña') }}</h1>
          <p class="muted">
            
            {{ tr('Usa al menos ocho caracteres.') }}
          </p>

          <form [formGroup]="form" (ngSubmit)="submit()">
            <label>
              
              {{ tr('Nueva contraseña') }}
              <input
                formControlName="password"
                type="password"
                autocomplete="new-password"
                [attr.aria-invalid]="invalid('password')"
              />
            </label>
            <small class="error-text" role="alert" *ngIf="invalid('password')">
              
              {{ tr('Usa al menos 8 caracteres.') }}
            </small>

            <label>
              
              {{ tr('Confirmar contraseña') }}
              <input
                formControlName="confirm"
                type="password"
                autocomplete="new-password"
                [attr.aria-invalid]="invalid('confirm') || (form.touched && form.hasError('mismatch'))"
              />
            </label>
            <small class="error-text" role="alert" *ngIf="invalid('confirm')">
              
              {{ tr('Confirma tu nueva contraseña.') }}
            </small>

            <small
              *ngIf="
                form.touched &&
                form.hasError('mismatch')
              "
            >
              
              {{ tr('Las contraseñas no coinciden.') }}
            </small>

            <p class="error" role="alert" *ngIf="error()">
              {{ tr(error()) }}
            </p>

            <p class="success" *ngIf="done()">
              
              {{ tr('Tu contraseña fue actualizada correctamente.') }}
            </p>

            <button
              class="primary"
              [disabled]="
                form.invalid ||
                busy() ||
                done()
              "
            >
              {{
                busy()
                  ? tr('Actualizando…')
                  : tr('Guardar nueva contraseña')
              }}
            </button>

            <a
              *ngIf="done()"
              class="secondary button"
              routerLink="/home"
            >
              
              {{ tr('Continuar a Scriptoria') }}
            </a>
          </form>
        </section>
      </div>
    </ion-content>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UpdatePasswordPage extends FormPage implements OnInit {
  readonly tr = uiText;

  private readonly recoverySession=inject(SessionService);
  private readonly recoveryRouter=inject(Router);
  async ngOnInit():Promise<void>{await this.recoverySession.restore();if(this.recoverySession.mfaRequired())await this.recoveryRouter.navigateByUrl('/auth/mfa',{replaceUrl:true});else if(!this.recoverySession.recoveryMode())await this.recoveryRouter.navigateByUrl(this.recoverySession.user()?'/settings/security':'/auth/login',{replaceUrl:true});}
  readonly done = signal(false);
  readonly form;

  constructor(
    fb: FormBuilder,
    private readonly auth: AuthService,
  ) {
    super();

    this.form = fb.nonNullable.group(
      {
        password: [
          '',
          [
            Validators.required,
            Validators.minLength(8),
          ],
        ],
        confirm: ['', Validators.required],
      },
      {
        validators: passwordsMatch,
      },
    );
  }

  invalid(name: string): boolean {
    const control = this.form.get(name);
    return Boolean(control?.touched && control.invalid);
  }

  submit(): void {
    this.form.markAllAsTouched();

    if (this.form.invalid) {
      return;
    }

    void this.run(async () => {
      await this.auth.updatePassword(
        this.form.getRawValue().password,
      );

      this.done.set(true);
    });
  }
}

@Component({
  standalone: true,
  imports: [LocalizedDatePipe, CommonModule, RouterLink, IonContent, IonSpinner],
  template: `
    <ion-content [fullscreen]="true">
      <div class="page">
        <header>
          <div>
            <span class="brand">Scriptoria</span>
            <p class="muted">
              {{ greeting() }}, {{ name() }}
            </p>
          </div>

          <button
            class="text-button"
            (click)="logout()"
          >
            
            {{ tr('Cerrar sesión') }}
          </button>
        </header>

        <section
          *ngIf="state() === 'loading'"
          class="center"
        >
          <ion-spinner />
        </section>

        <section
          *ngIf="state() === 'error'"
          class="empty"
        >
          <h2>{{ tr('No pudimos cargar tus proyectos') }}</h2>
          <p>{{ tr(error()) }}</p>

          <button
            class="secondary"
            (click)="load()"
          >
            
            {{ tr('Reintentar') }}
          </button>
        </section>

        <section
          *ngIf="state() === 'empty'"
          class="empty"
        >
          <p class="eyebrow">
            
            {{ tr('Tu próximo universo empieza aquí') }}
          </p>

          <h1>
            
            {{ tr('Cada gran historia comienza con una idea.') }}
          </h1>

          <a
            class="create-orb"
            routerLink="/projects/new/obra"
            [attr.aria-label]="tr('Crear el primer proyecto')"
          >
            ＋
          </a>

          <h2>{{ tr('Crea tu primer proyecto') }}</h2>

          <p class="muted">
            
            {{ tr('Libro, manga, cómic, guion o un mundo completamente tuyo.') }}
          </p>

          <small>{{ tr('Te guiaremos paso a paso.') }}</small>
        </section>

        <section *ngIf="state() === 'ready'">
          <h1>{{ tr('Tus proyectos') }}</h1>

          <div class="project-list">
            <a
              class="project-card"
              *ngFor="let project of projects()"
              [routerLink]="[
                '/projects',
                project.id
              ]"
            >
              <span
                class="cover"
                [style.background]="
                  project.coverConfig?.['color'] ||
                  '#b85c34'
                "
              >
                {{ project.title.charAt(0) }}
              </span>

              <span>
                <strong>{{ project.title }}</strong>

                <small>
                  {{ typeTitle(project.projectType) }}
                  ·
                  {{ project.primaryGenre }}
                </small>

                <small>
                  {{ tr('Editado {p0}', {p0: (project.updatedAt
                      | scrDate: 'mediumDate')}) }}</small>
              </span>
            </a>
          </div>

          <a
            class="fab"
            routerLink="/projects/new/obra"
            [attr.aria-label]="tr('Crear proyecto')"
          >
            ＋
          </a>
        </section>
      </div>
    </ion-content>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomePage implements OnInit {
  readonly tr = uiText;

  readonly projects = signal<Project[]>([]);

  readonly state = signal<
    'loading' | 'empty' | 'ready' | 'error'
  >('loading');

  readonly error = signal('');

  readonly name = computed(
    () =>
      (this.sessions.user()?.user_metadata?.[
        'display_name'
      ] as string) || 'escritor',
  );

  readonly typeTitle = typeTitle;

  constructor(
    private readonly repo: ProjectRepository,
    private readonly sessions: SessionService,
    private readonly auth: AuthService,
    private readonly router: Router,
  ) {}

  ngOnInit(): void {
    void this.load();
  }

  greeting(): string {
    const hour = new Date().getHours();

    if (hour < 12) {
      return 'Buenos días';
    }

    if (hour < 19) {
      return 'Buenas tardes';
    }

    return 'Buenas noches';
  }

  async load(): Promise<void> {
    this.state.set('loading');

    try {
      const items = await this.repo.list();

      this.projects.set(items);

      this.state.set(
        items.length ? 'ready' : 'empty',
      );
    } catch (error) {
      this.error.set(humanError(error));
      this.state.set('error');
    }
  }

  async logout(): Promise<void> {
    await this.auth.signOut();

    await this.router.navigateByUrl(
      '/auth/login',
      { replaceUrl: true },
    );
  }
}

@Component({
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    IonContent,
    IonSpinner,
    ScriptoriaIconComponent,
    VisualAssetComponent,
    ArchiveImportComponent,
    AdvancedSectionComponent,
    FormsModule,
  ],
  template: `
    <ion-content [fullscreen]="true" class="wizard-content">
      <div class="wizard-studio">
        <header class="wizard-topbar">
          <button
            type="button"
            class="topbar-action back-action"
            (click)="back()"
          >
            <span aria-hidden="true">←</span>
            
            {{ tr('Atrás') }}
          </button>

          <a class="wizard-brand" routerLink="/home">
            <span class="wizard-brand-mark">
              <app-icon name="sparkles" size="21" />
            </span>
            <span>
              <strong>Scriptoria</strong>
              <small>{{ tr('Nuevo proyecto') }}</small>
            </span>
          </a>

          <button
            type="button"
            class="topbar-action cancel-action"
            (click)="cancel()"
          >
            
            {{ tr('Cancelar') }}
          </button>
        </header>

        <section class="wizard-progress" [attr.aria-label]="tr('Progreso de creación')">
          <div class="progress-heading">
            <span>{{ stepLabel() }}</span>
            <strong>{{ stepHeading() }}</strong>
          </div>

          <div class="progress-bar" aria-hidden="true">
            <span [style.width.%]="progressPercent()"></span>
          </div>

          <nav class="progress-steps" [attr.aria-label]="tr('Pasos del asistente')">
            <button
              type="button"
              *ngFor="let item of progressSteps; let index = index"
              [class.is-active]="item.key === step()"
              [class.is-complete]="isStepComplete(item.key)"
              [disabled]="!canJumpTo(item.key)"
              (click)="jumpTo(item.key)"
            >
              <span>{{ index + 1 }}</span>
              <small>{{ item.label }}</small>
            </button>
          </nav>
        </section>

        <div class="wizard-layout">
          <section class="wizard-stage">
            <header class="stage-heading">
              <p class="stage-eyebrow">{{ stepEyebrow() }}</p>
              <h1>{{ stepTitle() }}</h1>
              <p>{{ stepDescription() }}</p>
            </header>

              <label *ngIf="step() === 'obra'" class="field-card"><span>{{ tr('¿Cómo quieres trabajar?') }}</span>
                <select [value]="draft().experienceMode ?? 'SIMPLE'" (change)="store.patch({experienceMode: $any($event.target).value})">
                  <option value="SIMPLE">{{ tr('Simple — recomendado') }}</option><option value="ADVANCED">{{ tr('Avanzado') }}</option>
                </select>
                <small>{{ tr('Simple muestra lo esencial. Avanzado añade controles y herramientas. Puedes cambiar después sin perder contenido.') }}</small>
              </label>
            <section *ngIf="step() === 'obra'" class="step-content">
              <!-- Quien ya tiene la obra escrita no viene a elegir formato:
                   viene a recuperarla. Va lo primero, antes del catálogo, para
                   que no tenga que rellenar cinco pasos y luego descubrir que
                   había un atajo. -->
              <div class="wizard-import">
                <div class="wizard-import-copy">
                  <strong>{{ tr('¿Ya tienes un respaldo?') }}</strong>
                  <small>{{ tr('Trae un archivo .scriptoria y recupera la obra entera: capítulos, fichas, relaciones y notas.') }}</small>
                </div>
                <app-archive-import />
              </div>

              <div class="category-tabs">
                <button
                  *ngFor="let cat of formatCategories"
                  type="button"
                  class="category-tab"
                  [class.is-active]="activeCategory() === cat.key"
                  (click)="activeCategory.set(cat.key)"
                >
                  {{ cat.name }}
                </button>
              </div>

              <div class="type-grid">
                <button
                  *ngFor="let item of formatsByCategory(activeCategory())"
                  type="button"
                  class="type-card"
                  [class.is-selected]="draft().formatKey === item.key"
                  (click)="selectFormat(item.key)"
                >
                  <span class="type-icon">
                    <app-icon [name]="item.icon" size="25" />
                  </span>

                  <span class="type-copy">
                    <span class="type-topline">
                      <small>{{ item.badge }}</small>
                      <span
                        class="selection-mark"
                        [class.is-visible]="draft().formatKey === item.key"
                        aria-hidden="true"
                      >
                        ✓
                      </span>
                    </span>

                    <strong>{{ item.name }}</strong>
                    <p>{{ item.description }}</p>
                    <small class="editor-association">{{ tr('Editor: {p0}', {p0: tr(editorLabelForFormat(item.key))}) }}</small>

                    <span class="feature-list">
                      <span *ngFor="let feature of item.features">
                        {{ feature }}
                      </span>
                    </span>
                  </span>
                </button>
              </div>

              <div class="step-note">
                <app-icon name="sparkles" size="18" />
                <span>
                  
                  {{ tr('Esta selección configura las herramientas iniciales. Después podrás añadir o quitar módulos desde el proyecto.') }}
                </span>
              </div>
            </section>

            <section *ngIf="step() === 'direccion'" class="step-content">
              <div class="selection-context">
                <span class="context-icon">
                  <app-icon [name]="currentFormatIcon()" size="21" />
                </span>
                <span>
                  <small>{{ tr('Formato seleccionado') }}</small>
                  <strong>{{ selectedFormatTitle() }}</strong>
                </span>
              </div>

              <div class="subsection">
                <p class="stage-eyebrow">{{ tr('Género literario') }}</p>
                <div class="genre-grid">
                  <button
                    *ngFor="let genre of genres"
                    type="button"
                    class="genre-chip"
                    [class.is-selected]="draft().primaryGenre === genre"
                    (click)="selectGenre(genre)"
                  >
                    <span>{{ tr(genre) }}</span>
                    <small *ngIf="draft().primaryGenre === genre">{{ tr('Seleccionado') }}</small>
                  </button>

                  <button
                    *ngIf="allowUndefined()"
                    type="button"
                    class="genre-chip"
                    [class.is-selected]="
                      draft().primaryGenre === 'Todavía no lo he definido'
                    "
                    (click)="selectGenre('Todavía no lo he definido')"
                  >
                    <span>{{ tr('Todavía no lo he definido') }}</span>
                    <small>{{ tr('Decidir después') }}</small>
                  </button>
                </div>

                <label
                  *ngIf="draft().primaryGenre === 'Otro'"
                  class="field-card"
                >
                  <span>{{ tr('Tu género') }}</span>
                  <input
                    [value]="draft().customGenre"
                    (input)="setCustom($event)"
                    maxlength="40"
                    [placeholder]="tr('Escribe el género principal')"
                    autofocus
                  />
                  <small>{{ draft().customGenre.length }} / 40</small>
                </label>
              </div>

              <div class="subsection">
                <p class="stage-eyebrow">{{ tr('Etapa actual') }}</p>
                <div class="scope-grid">
                  <button
                    *ngFor="let opt of stageOptions"
                    type="button"
                    class="scope-chip"
                    [class.is-selected]="draft().workStage === opt.value"
                    (click)="selectWorkStage(opt.value)"
                  >
                    <strong>{{ opt.label }}</strong>
                  </button>
                </div>
              </div>

              <div class="subsection">
                <p class="stage-eyebrow">{{ tr('Forma de trabajo') }}</p>
                <div class="scope-grid">
                  <button
                    *ngFor="let opt of workStyleOptions"
                    type="button"
                    class="scope-chip"
                    [class.is-selected]="draft().workStyle === opt.value"
                    (click)="selectWorkStyle(opt.value)"
                  >
                    <strong>{{ opt.label }}</strong>
                    <small>{{ opt.description }}</small>
                  </button>
                </div>
              </div>

              <div class="step-note">
                <app-icon name="book-open" size="18" />
                <span>{{ genreHint() }}</span>
              </div>
            </section>

            <section *ngIf="step() === 'organizacion'" class="step-content">
              <div class="scope-selector">
                <p class="scope-label">{{ tr('Alcance del proyecto · independiente del formato') }}</p>
                <div class="scope-grid">
                  <button *ngFor="let opt of scopeOptions" type="button" class="scope-chip"
                    [class.is-selected]="draft().scope === opt.value" [attr.aria-pressed]="draft().scope === opt.value" (click)="selectScope(opt.value)">
                    <strong>{{ opt.label }}</strong><small>{{ opt.description }}</small>
                  </button>
                </div>
              </div>
              <div *ngIf="selectedEditorExperience() as editor" class="editor-selection">
                <div class="editor-selection-copy">
                  <small>{{ tr('Recomendado: {p0}', {p0: (editorLabelForFormat(draft().formatKey!))}) }}</small>
                  <strong>{{ editor.label }}</strong><span *ngIf="readingDirectionLabel(editor)">{{ readingDirectionLabel(editor) }}</span>
                </div>
                <label>{{ tr('Personalizar editor') }}<select [ngModel]="editor.key" [ngModelOptions]="{standalone: true}" (ngModelChange)="selectEditorExperience($event)">
                  <option *ngFor="let option of allowedEditorExperiences()" [value]="option.key">{{ option.label }}</option>
                </select></label>
              </div>
              <div class="selection-context">
                <span class="context-icon">
                  <app-icon [name]="currentFormatIcon()" size="21" />
                </span>
                <span>
                  <small>{{ tr('Formato seleccionado') }}</small>
                  <strong>{{ selectedFormatTitle() }}</strong>
                </span>
              </div>

              <div class="structure-card">
                <p class="stage-eyebrow">{{ tr('Estructura sugerida para {p0}', {p0: (selectedFormatTitle())}) }}</p>
                <div class="module-preview structure-modules">
                  <span *ngFor="let module of moduleNamesList()">
                    {{ module }}
                  </span>
                </div>
                <p class="structure-desc">
                  
                  {{ tr('Estas son las secciones que Scriptoria preparará para tu formato. Puedes aceptarlas o personalizarlas después desde la configuración del proyecto.') }}
                </p>
              </div>

              <!-- Una a una, no en bloque. Alguien que escribe canciones no
                   necesita Personajes ni Cronología, y descubrirlo después de
                   crear el proyecto es descubrirlo tarde. -->
              <details><summary>{{ tr('Personalizar herramientas · {p0} disponibles', {p0: (moduleChoices().length)}) }}</summary>
              <fieldset class="module-picker">
                <legend>{{ tr('Personalizar herramientas · recomendado para este tipo de proyecto') }}</legend>
                <button
                  *ngFor="let item of moduleChoices()"
                  type="button"
                  class="module-choice"
                  [class.is-selected]="item.selected"
                  [attr.aria-pressed]="item.selected"
                  (click)="toggleModule(item.key)"
                >
                  <span class="module-choice-icon">
                    <app-icon [name]="item.icon" size="18" />
                  </span>
                  <span class="module-choice-copy">
                    <strong>
                      {{ item.name }}
                      <small *ngIf="item.recommended">{{ tr('Recomendado') }}</small>
                    </strong>
                    <small>{{ item.description }}</small>
                  </span>
                  <span class="selection-mark" [class.is-visible]="item.selected" aria-hidden="true">✓</span>
                </button>
              </fieldset>
              <button type="button" class="secondary" (click)="restoreModuleRecommendations()">{{ tr('Restaurar recomendaciones del formato') }}</button>
              </details>

              <p class="structure-desc">
                {{ tr('{p0} de {p1} seleccionadas. Podrás añadir y quitar más adelante desde los módulos del proyecto.', {p0: (chosenModuleCount()), p1: (moduleChoices().length)}) }}</p>
            </section>

            <section *ngIf="step() === 'estudio'" class="step-content">
              <div class="template-grid">
                <button
                  type="button"
                  class="template-card"
                  [class.is-selected]="
                    draft().templateMode === 'RECOMMENDED_TEMPLATE'
                  "
                  (click)="chooseTemplate('RECOMMENDED_TEMPLATE')"
                >
                  <span class="template-icon">
                    <app-icon name="layout-grid" size="25" />
                  </span>

                  <span class="template-copy">
                    <span class="template-kicker">{{ tr('Recomendado') }}</span>
                    <strong>{{ tr('Comenzar con estructura') }}</strong>
                    <p>
                      
                      {{ tr('Scriptoria prepara los espacios esenciales según el tipo de proyecto elegido.') }}
                    </p>

                    <span class="module-preview">
                      <span *ngFor="let module of moduleNamesList()">
                        {{ module }}
                      </span>
                    </span>
                  </span>

                  <span
                    class="selection-mark"
                    [class.is-visible]="
                      draft().templateMode === 'RECOMMENDED_TEMPLATE'
                    "
                    aria-hidden="true"
                  >
                    ✓
                  </span>
                </button>

                <button
                  type="button"
                  class="template-card"
                  [class.is-selected]="
                    draft().templateMode === 'EMPTY_PROJECT'
                  "
                  (click)="chooseTemplate('EMPTY_PROJECT')"
                >
                  <span class="template-icon">
                    <app-icon name="sparkles" size="25" />
                  </span>

                  <span class="template-copy">
                    <span class="template-kicker">{{ tr('Flexible') }}</span>
                    <strong>{{ tr('Empezar desde cero') }}</strong>
                    <p>
                      
                      {{ tr('Crea un espacio limpio y añade únicamente los módulos que realmente necesites.') }}
                    </p>

                    <span class="module-preview">
                      <span>{{ tr('Resumen') }}</span>
                      <span>{{ tr('Ideas') }}</span>
                    </span>
                  </span>

                  <span
                    class="selection-mark"
                    [class.is-visible]="draft().templateMode === 'EMPTY_PROJECT'"
                    aria-hidden="true"
                  >
                    ✓
                  </span>
                </button>
              </div>

              <div class="template-explainer">
                <div>
                  <p class="stage-eyebrow">{{ tr('Tu configuración') }}</p>
                  <h2>{{ templateLabel() }}</h2>
                  <p>{{ templateDescription() }}</p>
                </div>

                <span class="template-count">
                  <strong>{{ moduleNamesList().length }}</strong>
                  <small>{{ tr('secciones iniciales') }}</small>
                </span>
              </div>

              <div class="subsection">
                <p class="stage-eyebrow">{{ tr('Objetivo principal') }}</p>
                <div class="scope-grid">
                  <button
                    *ngFor="let opt of objectiveOptions()"
                    type="button"
                    class="scope-chip"
                    [class.is-selected]="draft().objectiveType === opt.value"
                    (click)="setObjectiveType(opt.value)"
                  >
                    <strong>{{ opt.label }}</strong>
                  </button>
                </div>
              </div>

              <div *ngIf="draft().objectiveType" class="subsection goal-fields">
                <p class="stage-eyebrow">{{ tr('Meta') }}</p>
                <div class="goal-grid">
                    <label class="goal-field" *ngIf="showWordGoal()">
                      <span>{{ tr('Palabras objetivo') }}</span>
                      <input
                        type="number"
                        min="0"
                        [value]="draft().wordGoal ?? ''"
                        (input)="setFromEvent('wordGoal', $event)"
                        [placeholder]="tr('Ej: 80000')"
                      />
                    </label>

                    <label class="goal-field" *ngIf="showChapterGoal()">
                      <span>{{ tr('Capítulos objetivo') }}</span>
                      <input
                        type="number"
                        min="0"
                        [value]="draft().chapterGoal ?? ''"
                        (input)="setFromEvent('chapterGoal', $event)"
                        [placeholder]="tr('Ej: 30')"
                      />
                    </label>

                    <label class="goal-field" *ngIf="showDeadline()">
                      <span>{{ tr('Fecha objetivo') }}</span>
                      <input
                        type="date"
                        [value]="draft().deadline"
                        (input)="setFromEvent('deadline', $event)"
                      />
                    </label>
                </div>
              </div>
            </section>

            <section *ngIf="step() === 'identidad'" class="step-content">

              <div class="details-layout">
                <div class="details-form">
                  <label class="field-card">
                    <span>{{ tr('Nombre del proyecto') }}</span>
                    <input
                      id="wizard-project-title"
                      [value]="draft().title"
                      (input)="setText('title', $event)"
                      maxlength="100"
                      required
                      [attr.aria-invalid]="titleError() ? 'true' : null"
                      [attr.aria-describedby]="titleError() ? 'wizard-title-error' : null"
                      [placeholder]="tr('Ejemplo: El mundo de los caídos')"
                      autocomplete="off"
                    />
                    <small>{{ draft().title.length }} / 100</small>
                    <small id="wizard-title-error" class="wizard-error" *ngIf="titleError()">{{ tr(titleError()) }}</small>
                  </label>

                  <scr-advanced-section [label]="tr('Lema del proyecto')" [mode]="draft().experienceMode"><label class="field-card">
                    <span>{{ tr('Lema o tagline') }}</span>
                    <input
                      [value]="draft().tagline"
                      (input)="setFromEvent('tagline', $event)"
                      maxlength="120"
                      [placeholder]="tr('Una frase que capture la esencia del proyecto')"
                      autocomplete="off"
                    />
                    <small>{{ draft().tagline.length }} / 120</small>
                  </label></scr-advanced-section>

                  <label class="field-card textarea-field">
                    <span>{{ tr('Descripción o sinopsis') }}</span>
                    <textarea
                      [value]="draft().description"
                      (input)="setText('description', $event)"
                      maxlength="500"
                      rows="7"
                      [placeholder]="tr('Describe tu historia o idea en pocas palabras.')"
                    ></textarea>
                    <small>{{ draft().description.length }} / 500</small>
                  </label>

                  <label class="field-card">
                    <span>{{ tr('Idioma de escritura') }}</span>
                    <select
                      [value]="draft().writingLocale ?? preferences.settings().interfaceLocale"
                      (change)="setFromEvent('writingLocale', $event)"
                    >
                      <option *ngFor="let language of writingLanguages" [value]="language.value">{{ language.label }}</option>
                    </select>
                    <small>{{ tr('Este idioma guía el conteo y las herramientas de escritura; no cambia la interfaz.') }}</small>
                  </label>

                  <scr-advanced-section [label]="tr('Personalizar portada')" [mode]="draft().experienceMode"><div class="color-field">
                    <div>
                      <span>{{ tr('Color de portada') }}</span>
                      <small>{{ tr('Podrás cambiar la portada más adelante.') }}</small>
                    </div>

                    <div class="color-options">
                      <button
                        *ngFor="let color of colorPresets"
                        type="button"
                        [style.background]="color"
                        [class.is-selected]="draft().coverColor === color"
                        (click)="selectColor(color)"
                        [attr.aria-label]="tr('Usar color {p0}', {p0: (color)})"
                      ></button>

                      <label class="custom-color" [title]="tr('Elegir otro color')">
                        <input
                          type="color"
                          [value]="draft().coverColor"
                          (input)="setText('coverColor', $event)"
                        />
                        <span>+</span>
                      </label>
                    </div>
                  </div></scr-advanced-section>

                  <div class="privacy-card">
                    <span class="privacy-icon">◇</span>
                    <span>
                      <strong>{{ tr('Privado por defecto') }}</strong>
                      <small>
                        
                        {{ tr('Nadie puede ver este proyecto hasta que decidas compartirlo.') }}
                      </small>
                    </span>
                  </div>

                  <article class="review-card final-review-card">
                    <header>
                      <span>
                        <small>{{ tr('Resumen') }}</small>
                        <strong>{{ tr('Antes de crear') }}</strong>
                      </span>
                    </header>
                    <dl>
                      <div>
                        <dt>{{ tr('Formato') }}</dt>
                        <dd>{{ selectedFormatTitle() }}</dd>
                      </div>
                      <div>
                        <dt>{{ tr('Editor') }}</dt>
                        <dd>{{ selectedEditorExperience()?.label ?? tr('Sin seleccionar') }}</dd>
                      </div>
                      <div *ngIf="selectedEditorExperience() as editor">
                        <dt>{{ tr('Lectura') }}</dt>
                        <dd>{{ readingDirectionLabel(editor) || tr('Estándar') }}</dd>
                      </div>
                      <div>
                        <dt>{{ tr('Alcance') }}</dt>
                        <dd>{{ displayScope() }}</dd>
                      </div>
                      <div>
                        <dt>{{ tr('Género literario') }}</dt>
                        <dd>{{ displayGenre() }}</dd>
                      </div>
                      <div>
                        <dt>{{ tr('Etapa') }}</dt>
                        <dd>{{ displayStage() }}</dd>
                      </div>
                      <div>
                        <dt>{{ tr('Estilo') }}</dt>
                        <dd>{{ displayWorkStyle() }}</dd>
                      </div>
                      <div>
                        <dt>{{ tr('Inicio') }}</dt>
                        <dd>{{ templateLabel() }}</dd>
                      </div>
                      <div>
                        <dt>{{ tr('Escritura') }}</dt>
                        <dd>{{ writingLanguageLabel() }}</dd>
                      </div>
                      <div>
                        <dt>{{ tr('Módulos iniciales') }}</dt>
                        <dd>{{ moduleNames() || tr('Proyecto vacío') }}</dd>
                      </div>
                    </dl>
                  </article>

                  <p class="wizard-error" role="alert" *ngIf="error()">
                    {{ tr(error()) }}
                  </p>

                  <button
                    type="button"
                    class="create-project-button"
                    [disabled]="busy()"
                    (click)="create()"
                  >
                    <ion-spinner *ngIf="busy()" name="crescent" />
                    <span>
                      {{ busy() ? tr('Creando proyecto…') : tr('Crear proyecto') }}
                    </span>
                    <span *ngIf="!busy()" aria-hidden="true">→</span>
                  </button>
                </div>

                <article
                  class="cover-preview"
                  [style.--preview-color]="draft().coverColor"
                >
                  <app-visual-asset
                    assetKey="wizardCover"
                    [priority]="true"
                  />
                  <span class="cover-glow"></span>
                  <span class="cover-logo">
                    <app-icon name="sparkles" size="22" />
                  </span>
                  <span class="cover-type">{{ selectedFormatTitle() }}</span>
                  <strong>{{ draft().title || tr('Tu nueva historia') }}</strong>
                  <p>
                    {{
                      draft().description ||
                      tr('La descripción del proyecto aparecerá aquí.')
                    }}
                  </p>
                  <span class="cover-genre">{{ displayGenre() }}</span>
                </article>
              </div>
            </section>
          </section>

          <aside class="wizard-summary" tabindex="0" [attr.aria-label]="tr('Resumen del proyecto')">
            <div class="summary-card">
              <p class="stage-eyebrow">{{ tr('Vista general') }}</p>

              <div
                class="summary-cover"
                [style.--preview-color]="draft().coverColor"
              >
                <span>{{ projectInitial() }}</span>
              </div>

              <h2>{{ draft().title || tr('Proyecto sin nombre') }}</h2>
              <p>{{ summaryDescription() }}</p>

              <dl class="summary-list">
                <div>
                  <dt>{{ tr('Tipo') }}</dt>
                  <dd>{{ selectedTypeTitle() }}</dd>
                </div>
                <div>
                  <dt>{{ tr('Género literario') }}</dt>
                  <dd>{{ displayGenre() }}</dd>
                </div>
                <div>
                  <dt>{{ tr('Inicio') }}</dt>
                  <dd>{{ templateLabel() }}</dd>
                </div>
                <div>
                  <dt>{{ tr('Secciones') }}</dt>
                  <dd>{{ moduleNamesList().length }}</dd>
                </div>
              </dl>
            </div>

            <div class="guide-card">
              <span class="guide-icon">
                <app-icon name="sparkles" size="20" />
              </span>
              <div>
                <strong>{{ guideTitle() }}</strong>
                <p>{{ guideMessage() }}</p>
              </div>
            </div>
          </aside>
        </div>

        <footer *ngIf="step() !== 'identidad'" class="wizard-footer">
          <div>
            <small>{{ stepLabel() }}</small>
            <strong>{{ footerHint() }}</strong>
          </div>

          <button
            type="button"
            class="continue-button"
            [disabled]="!valid()"
            (click)="next()"
          >
            
            {{ tr('Continuar') }}
            <span aria-hidden="true">→</span>
          </button>
        </footer>
      </div>
    </ion-content>
  `,
  styles: [`
    :host {
      --wizard-bg: var(--scr-app-bg, #141218);
      --wizard-panel: var(--scr-panel-bg, #211e28);
      --wizard-panel-soft: var(--scr-panel-soft, #2a2632);
      --wizard-panel-strong: var(--scr-panel-strong, #19161f);
      --wizard-text: var(--scr-text-primary, #f5f0fa);
      --wizard-muted: var(--scr-text-secondary, #aaa2b3);
      --wizard-border: var(--scr-border-soft, #3c3547);
      --wizard-accent: var(--scr-primary, #7c5cff);
      --wizard-accent-soft: var(--scr-primary-dark, #b5a3ff);
      --wizard-danger: var(--scr-danger, #e06275);

      display: flex;
      flex-direction: column;
      width: 100%;
      height: 100%;
      min-height: 0;
      overflow: hidden;
      color: var(--wizard-text);
    }

    :host.ion-page {
      flex-direction: column !important;
    }

    ion-content.wizard-content {
      flex: 1 1 auto;
      width: 100%;
      height: 100%;
      min-height: 0;
      --background: var(--wizard-bg);
    }

    button,
    input,
    textarea {
      font: inherit;
    }

    button,
    a {
      -webkit-tap-highlight-color: transparent;
    }

    button:focus-visible,
    a:focus-visible,
    input:focus-visible,
    textarea:focus-visible {
      outline: 2px solid var(--wizard-accent-soft);
      outline-offset: 3px;
    }

    .wizard-studio {
      width: min(100%, 1460px);
      min-height: 100%;
      display: flex;
      flex-direction: column;
      margin: 0 auto;
      padding:
        max(22px, env(safe-area-inset-top))
        clamp(18px, 4vw, 58px)
        max(24px, env(safe-area-inset-bottom));
      background:
        radial-gradient(circle at 78% 0%, color-mix(in srgb, var(--scr-accent) 8%, transparent), transparent 28%),
        var(--wizard-bg);
    }

    .wizard-topbar {
      display: grid;
      grid-template-columns: 1fr auto 1fr;
      align-items: center;
      gap: 18px;
      min-height: 52px;
    }

    .topbar-action {
      min-height: 42px;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 0 13px;
      border: 1px solid transparent;
      border-radius: var(--scr-radius-md);
      background: transparent;
      color: var(--wizard-accent-soft);
      font-weight: 750;
      cursor: pointer;
    }

    .back-action {
      justify-self: start;
    }

    .cancel-action {
      justify-self: end;
    }

    .topbar-action:hover {
      border-color: var(--wizard-border);
      background: color-mix(in srgb, var(--scr-accent) 6%, transparent);
    }

    .wizard-brand {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      color: var(--wizard-text);
      text-decoration: none;
    }

    .wizard-brand-mark {
      width: 39px;
      height: 39px;
      display: grid;
      place-items: center;
      border: 1px solid color-mix(in srgb, var(--scr-accent) 32%, transparent);
      border-radius: var(--scr-radius-md);
      background: color-mix(in srgb, var(--scr-accent) 10%, transparent);
      color: var(--wizard-accent-soft);
      box-shadow: 0 0 22px color-mix(in srgb, var(--scr-accent) 12%, transparent);
    }

    .wizard-brand > span:last-child {
      display: grid;
      gap: 2px;
    }

    .wizard-brand strong {
      font-family: var(--scr-font-editorial);
      font-size: var(--scr-type-heading);
      font-weight: var(--scr-weight-medium);
      letter-spacing: .04em;
    }

    .wizard-brand small {
      color: var(--wizard-muted);
      font-size: var(--scr-type-nano);
      text-transform: uppercase;
      letter-spacing: .1em;
    }

    .wizard-progress {
      margin-top: 20px;
      padding: 17px 19px;
      border: 1px solid var(--wizard-border);
      border-radius: var(--scr-radius-lg);
      background: var(--wizard-panel); /* panel del theme: la surface gris fija dejaba un bloque negro pegado en temas claros */
      backdrop-filter: var(--scr-glass-blur);
    }

    .progress-heading {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      color: var(--wizard-muted);
      font-size: var(--scr-type-micro);
    }

    .progress-heading strong {
      color: var(--wizard-text);
      font-weight: 750;
    }

    .progress-bar {
      height: 5px;
      overflow: hidden;
      margin-top: 12px;
      border-radius: 999px;
      background: var(--wizard-panel-soft);
    }

    .progress-bar span {
      display: block;
      height: 100%;
      border-radius: inherit;
      background: linear-gradient(90deg, var(--wizard-accent), var(--scr-accent-quiet));
      box-shadow: 0 0 18px color-mix(in srgb, var(--scr-accent) 35%, transparent);
      transition: width 220ms ease;
    }

    .progress-steps {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      gap: 7px;
      margin-top: 13px;
    }

    .progress-steps button {
      min-width: 0;
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      align-items: center;
      gap: 8px;
      padding: 8px;
      border: 1px solid transparent;
      border-radius: var(--scr-radius-sm);
      background: transparent;
      color: var(--wizard-muted);
      text-align: left;
      cursor: pointer;
    }

    .progress-steps button > span {
      width: 25px;
      height: 25px;
      display: grid;
      place-items: center;
      border: 1px solid var(--wizard-border);
      border-radius: 50%;
      background: var(--wizard-panel-soft);
      font-size: var(--scr-type-nano);
    }

    .progress-steps button small {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .progress-steps button.is-active,
    .progress-steps button.is-complete {
      color: var(--wizard-text);
    }

    .progress-steps button.is-active {
      border-color: color-mix(in srgb, var(--scr-accent) 35%, transparent);
      background: color-mix(in srgb, var(--scr-accent) 8%, transparent);
    }

    .progress-steps button.is-active > span,
    .progress-steps button.is-complete > span {
      border-color: var(--wizard-accent);
      background: color-mix(in srgb, var(--scr-accent) 15%, transparent);
      color: var(--wizard-accent-soft);
    }

    .progress-steps button:disabled {
      cursor: default;
      opacity: .48;
    }

    .wizard-layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 318px;
      align-items: start;
      gap: 17px;
      margin-top: 17px;
    }

    .wizard-stage,
    .summary-card,
    .guide-card {
      border: 1px solid var(--wizard-border);
      border-radius: var(--scr-radius-xl);
      background: var(--wizard-panel);
      box-shadow: 0 22px 52px rgba(0, 0, 0, .14);
    }

    .wizard-stage {
      min-width: 0;
      overflow: hidden;
      padding: clamp(22px, 4vw, 42px);
    }

    .stage-heading {
      display: block;
      max-width: 820px;
      margin-bottom: 28px;
    }

    .stage-eyebrow {
      margin: 0;
      color: var(--wizard-accent-soft);
      font-size: var(--scr-type-eyebrow);
      font-weight: var(--scr-weight-bold);
      letter-spacing: .17em;
      text-transform: uppercase;
    }

    .stage-heading h1 {
      margin: 8px 0 10px;
      font-family: var(--scr-font-editorial);
      font-size: clamp(2.45rem, 5vw, 4.8rem);
      font-weight: var(--scr-weight-medium);
      line-height: .98;
      letter-spacing: -.05em;
    }

    .stage-heading > p:last-child {
      max-width: 700px;
      margin: 0;
      color: var(--wizard-muted);
      font-size: var(--scr-type-body);
      line-height: var(--scr-leading-relaxed);
    }

    .step-content {
      display: grid;
      gap: 18px;
    }

    /* Presente pero discreto: la mayoría empieza de cero y no debe sentir
       que se le pide un archivo para poder continuar. */
    .wizard-import {
      display: grid;
      gap: 10px;
      padding: 14px;
      border: 1px dashed var(--scr-border);
      border-radius: var(--scr-radius-lg, 14px);
      background: color-mix(in srgb, var(--scr-surface-soft) 60%, transparent);
    }

    .wizard-import-copy {
      display: grid;
      gap: 3px;
    }

    .wizard-import-copy small {
      color: var(--scr-muted);
    }

    /* Una rejilla de interruptores, no una lista: hay veinte módulos y hay
       que poder barrerlos de un vistazo. */
    .module-picker {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
      gap: 10px;
      border: 0;
      padding: 0;
      margin: 0;
    }

    .module-picker legend {
      grid-column: 1 / -1;
      margin-bottom: 6px;
      font-size: .82rem;
      font-weight: var(--scr-weight-bold, 700);
    }

    .module-choice {
      display: grid;
      grid-template-columns: 34px 1fr 18px;
      align-items: center;
      gap: 10px;
      padding: 11px 12px;
      text-align: left;
      border: 1px solid var(--scr-border);
      border-radius: var(--scr-radius-lg, 14px);
      background: var(--scr-surface-soft);
      color: inherit;
      cursor: pointer;
    }

    .module-choice.is-selected {
      border-color: var(--scr-primary);
      background: color-mix(in srgb, var(--scr-primary) 10%, transparent);
    }

    .module-choice-icon {
      display: grid;
      place-items: center;
      width: 34px;
      height: 34px;
      border-radius: 50%;
      background: color-mix(in srgb, var(--scr-primary) 14%, transparent);
    }

    .module-choice-copy {
      display: grid;
      gap: 2px;
      min-width: 0;
    }

    .module-choice-copy strong {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .module-choice-copy strong small {
      padding: 1px 7px;
      border-radius: var(--scr-radius-pill, 999px);
      background: color-mix(in srgb, var(--scr-primary) 18%, transparent);
      font-size: var(--scr-type-nano);
      text-transform: uppercase;
      letter-spacing: .04em;
    }

    .module-choice-copy > small {
      color: var(--scr-muted);
      overflow: hidden;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
    }

    .type-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }

    .type-card,
    .template-card {
      position: relative;
      min-width: 0;
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      align-items: start;
      gap: 14px;
      padding: 17px;
      border: 1px solid var(--wizard-border);
      border-radius: var(--scr-radius-lg);
      background: var(--wizard-panel-soft);
      color: var(--wizard-text);
      text-align: left;
      cursor: pointer;
      transition:
        transform 150ms ease,
        border-color 150ms ease,
        background 150ms ease,
        box-shadow 150ms ease;
    }

    .type-card:hover,
    .template-card:hover {
      transform: translateY(-2px);
      border-color: color-mix(in srgb, var(--scr-accent) 48%, transparent);
      background: color-mix(in srgb, var(--wizard-panel-soft) 92%, var(--wizard-accent) 8%);
    }

    .type-card.is-selected,
    .template-card.is-selected {
      border-color: var(--wizard-accent);
      background:
        linear-gradient(135deg, color-mix(in srgb, var(--scr-accent) 14%, transparent), transparent 55%),
        var(--wizard-panel-soft);
      box-shadow:
        inset 0 0 0 1px color-mix(in srgb, var(--scr-accent) 13%, transparent),
        0 14px 30px rgba(0, 0, 0, .12);
    }

    .type-icon,
    .template-icon,
    .context-icon {
      display: grid;
      place-items: center;
      flex: none;
      border: 1px solid color-mix(in srgb, var(--scr-accent) 27%, transparent);
      background: color-mix(in srgb, var(--scr-accent) 10%, transparent);
      color: var(--wizard-accent-soft);
    }

    .type-icon,
    .template-icon {
      width: 51px;
      height: 51px;
      border-radius: var(--scr-radius-lg);
    }

    .type-copy,
    .template-copy {
      min-width: 0;
      display: grid;
      gap: 7px;
    }

    .type-topline {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .type-topline > small,
    .template-kicker {
      color: var(--wizard-accent-soft);
      font-size: var(--scr-type-nano);
      font-weight: var(--scr-weight-bold);
      letter-spacing: .08em;
      text-transform: uppercase;
    }

    .type-card strong,
    .template-card strong {
      font-size: var(--scr-type-body);
    }

    .type-card p,
    .template-card p {
      margin: 0;
      color: var(--wizard-muted);
      font-size: var(--scr-type-eyebrow);
      line-height: var(--scr-leading-normal);
    }

    .editor-association {
      color: var(--wizard-accent-soft);
      font-size: var(--scr-type-nano);
      font-weight: var(--scr-weight-semibold);
    }

    .selection-mark {
      width: 22px;
      height: 22px;
      display: grid;
      place-items: center;
      border: 1px solid var(--wizard-border);
      border-radius: 50%;
      color: transparent;
      font-size: var(--scr-type-micro);
    }

    .selection-mark.is-visible {
      border-color: var(--wizard-accent);
      background: var(--wizard-accent);
      color: #fff;
    }

    .feature-list,
    .module-preview,
    .review-tags {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
    }

    .feature-list span,
    .module-preview span,
    .review-tags span {
      padding: 5px 7px;
      border: 1px solid var(--wizard-border);
      border-radius: 999px;
      background: rgba(255, 255, 255, .018);
      color: var(--wizard-muted);
      font-size: var(--scr-type-nano);
    }

    .step-note,
    .selection-context,
    .privacy-card,
    .template-explainer {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 14px;
      border: 1px solid var(--wizard-border);
      border-radius: var(--scr-radius-md);
      background: color-mix(in srgb, var(--scr-accent) 4.5%, transparent);
    }

    .step-note {
      align-items: flex-start;
      color: var(--wizard-muted);
      font-size: var(--scr-type-eyebrow);
      line-height: var(--scr-leading-normal);
    }

    .step-note app-icon {
      flex: none;
      color: var(--wizard-accent-soft);
    }

    .selection-context {
      width: fit-content;
      min-width: min(100%, 300px);
    }

    .context-icon {
      width: 43px;
      height: 43px;
      border-radius: var(--scr-radius-md);
    }

    .selection-context > span:last-child {
      display: grid;
      gap: 3px;
    }

    .selection-context small,
    .privacy-card small,
    .color-field small {
      color: var(--wizard-muted);
      font-size: var(--scr-type-nano);
    }

    .genre-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(155px, 1fr));
      gap: 9px;
    }

    .genre-chip {
      min-height: 65px;
      display: grid;
      align-content: center;
      gap: 3px;
      padding: 10px 12px;
      border: 1px solid var(--wizard-border);
      border-radius: var(--scr-radius-md);
      background: var(--wizard-panel-soft);
      color: var(--wizard-text);
      text-align: left;
      cursor: pointer;
    }

    .genre-chip:hover,
    .genre-chip.is-selected {
      border-color: var(--wizard-accent);
      background: color-mix(in srgb, var(--scr-accent) 10%, transparent);
    }

    .genre-chip span {
      font-size: var(--scr-type-micro);
      font-weight: 750;
    }

    .genre-chip small {
      color: var(--wizard-accent-soft);
      font-size: var(--scr-type-nano);
    }

    .field-card {
      position: relative;
      display: grid;
      gap: 8px;
      padding: 15px;
      border: 1px solid var(--wizard-border);
      border-radius: var(--scr-radius-md);
      background: var(--wizard-panel-soft);
      color: var(--wizard-text);
      font-size: var(--scr-type-micro);
      font-weight: 750;
    }

    .field-card input,
    .field-card textarea {
      width: 100%;
      min-height: 48px;
      padding: 12px 13px;
      border: 1px solid var(--wizard-border);
      border-radius: var(--scr-radius-sm);
      outline: 0;
      background: var(--wizard-panel-strong);
      color: var(--wizard-text);
      resize: vertical;
    }

    .field-card textarea {
      min-height: 150px;
      padding-bottom: 26px;
    }

    .field-card input:focus,
    .field-card textarea:focus {
      border-color: color-mix(in srgb, var(--scr-accent) 65%, transparent);
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--scr-accent) 8%, transparent);
    }

    .field-card > small {
      justify-self: end;
      color: var(--wizard-muted);
      font-size: var(--scr-type-nano);
      font-weight: var(--scr-weight-medium);
    }

    .template-grid {
      display: grid;
      gap: 12px;
    }

    .template-card {
      grid-template-columns: auto minmax(0, 1fr) auto;
      min-height: 165px;
      align-items: center;
    }

    .template-copy strong {
      font-family: var(--scr-font-editorial);
      font-size: 1.35rem;
      font-weight: var(--scr-weight-medium);
    }

    .template-copy p {
      max-width: 640px;
      font-size: var(--scr-type-micro);
    }

    .template-explainer {
      justify-content: space-between;
      background: var(--wizard-panel-soft);
    }

    .template-explainer h2 {
      margin: 5px 0;
      font-family: var(--scr-font-editorial);
      font-size: 1.35rem;
      font-weight: var(--scr-weight-medium);
    }

    .template-explainer p:last-child {
      margin: 0;
      color: var(--wizard-muted);
      font-size: var(--scr-type-eyebrow);
      line-height: var(--scr-leading-normal);
    }

    .template-count {
      min-width: 95px;
      display: grid;
      justify-items: end;
    }

    .template-count strong {
      font-family: var(--scr-font-editorial);
      font-size: 2rem;
      font-weight: var(--scr-weight-medium);
    }

    .template-count small {
      color: var(--wizard-muted);
      font-size: var(--scr-type-nano);
      text-transform: uppercase;
      letter-spacing: .08em;
    }

    .details-layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(240px, 320px);
      align-items: start;
      gap: 15px;
    }

    .details-form {
      display: grid;
      gap: 12px;
    }

    .color-field {
      display: grid;
      gap: 12px;
      padding: 15px;
      border: 1px solid var(--wizard-border);
      border-radius: var(--scr-radius-md);
      background: var(--wizard-panel-soft);
    }

    .color-field > div:first-child {
      display: grid;
      gap: 3px;
    }

    .color-field > div:first-child > span {
      font-size: var(--scr-type-micro);
      font-weight: 750;
    }

    .color-options {
      display: flex;
      flex-wrap: wrap;
      gap: 9px;
    }

    .color-options > button,
    .custom-color {
      width: 39px;
      height: 39px;
      display: grid;
      place-items: center;
      border: 2px solid transparent;
      border-radius: var(--scr-radius-md);
      cursor: pointer;
    }

    .color-options > button.is-selected {
      border-color: #fff;
      box-shadow: 0 0 0 2px var(--wizard-accent);
    }

    .custom-color {
      position: relative;
      overflow: hidden;
      border: 1px dashed var(--wizard-border);
      background: var(--wizard-panel-strong);
      color: var(--wizard-muted);
    }

    .custom-color input {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      opacity: 0;
      cursor: pointer;
    }

    .privacy-icon {
      width: 36px;
      height: 36px;
      display: grid;
      place-items: center;
      flex: none;
      border-radius: var(--scr-radius-md);
      background: color-mix(in srgb, var(--scr-accent) 10%, transparent);
      color: var(--wizard-accent-soft);
    }

    .privacy-card > span:last-child {
      display: grid;
      gap: 3px;
    }

    .cover-preview,
    .review-cover,
    .summary-cover {
      position: relative;
      overflow: hidden;
      background:
        radial-gradient(circle at 50% 20%, color-mix(in srgb, var(--preview-color) 52%, transparent), transparent 42%),
        linear-gradient(155deg, color-mix(in srgb, var(--preview-color) 35%, #19161f), #17141d 70%);
    }

    .cover-preview app-visual-asset,
    .review-cover app-visual-asset {
      opacity: .42;
      filter: saturate(.72) contrast(.95);
    }

    .cover-preview {
      min-height: 420px;
      display: flex;
      flex-direction: column;
      justify-content: flex-end;
      gap: 10px;
      padding: 24px;
      border: 1px solid color-mix(in srgb, var(--preview-color) 60%, var(--wizard-border));
      border-radius: var(--scr-radius-xl);
      box-shadow: 0 22px 45px rgba(0, 0, 0, .24);
    }

    .cover-glow {
      position: absolute;
      inset: -30% -30% auto;
      height: 70%;
      background: radial-gradient(circle, color-mix(in srgb, var(--preview-color) 55%, transparent), transparent 65%);
      filter: blur(24px);
      pointer-events: none;
    }

    .cover-logo {
      position: absolute;
      top: 21px;
      left: 21px;
      width: 43px;
      height: 43px;
      display: grid;
      place-items: center;
      border: 1px solid rgba(255, 255, 255, .16);
      border-radius: var(--scr-radius-md);
      background: rgba(10, 8, 13, .3);
      color: #fff;
      backdrop-filter: var(--scr-glass-blur-soft);
    }

    .cover-type,
    .cover-genre {
      position: relative;
      z-index: 1;
      width: fit-content;
      padding: 5px 8px;
      border: 1px solid rgba(255, 255, 255, .14);
      border-radius: 999px;
      background: rgba(10, 8, 13, .28);
      color: rgba(255, 255, 255, .78);
      font-size: var(--scr-type-nano);
      text-transform: uppercase;
      letter-spacing: .08em;
      backdrop-filter: var(--scr-glass-blur-soft);
    }

    .cover-preview > strong {
      position: relative;
      z-index: 1;
      color: #f5f0fa; /* texto sobre canvas oscuro (capa de medios); el resto del wizard usa tokens del theme */
      font-family: var(--scr-font-editorial);
      font-size: 2rem;
      font-weight: var(--scr-weight-medium);
      line-height: 1.05;
    }

    .cover-preview > p {
      position: relative;
      z-index: 1;
      display: -webkit-box;
      overflow: hidden;
      margin: 0;
      color: rgba(255, 255, 255, .69);
      font-size: var(--scr-type-eyebrow);
      line-height: var(--scr-leading-normal);
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 4;
    }

    .review-step {
      gap: 15px;
    }

    .review-hero {
      display: grid;
      grid-template-columns: 150px minmax(0, 1fr);
      align-items: center;
      gap: 20px;
      padding: 17px;
      border: 1px solid var(--wizard-border);
      border-radius: var(--scr-radius-lg);
      background: var(--wizard-panel-soft);
    }

    .review-cover {
      min-height: 195px;
      display: flex;
      flex-direction: column;
      justify-content: flex-end;
      padding: 16px;
      border: 1px solid color-mix(in srgb, var(--preview-color) 55%, var(--wizard-border));
      border-radius: var(--scr-radius-lg);
    }

    .review-initial {
      position: relative;
      z-index: 1;
      font-family: var(--scr-font-editorial);
      font-size: 4.8rem;
      line-height: .9;
    }

    .review-cover small {
      position: relative;
      z-index: 1;
      margin-top: 10px;
      color: rgba(255, 255, 255, .7);
      font-size: var(--scr-type-nano);
      text-transform: uppercase;
      letter-spacing: .08em;
    }

    .review-intro h2 {
      margin: 7px 0 8px;
      font-family: var(--scr-font-editorial);
      font-size: clamp(2rem, 4vw, 3.3rem);
      font-weight: var(--scr-weight-medium);
      line-height: 1;
    }

    .review-intro > p:not(.stage-eyebrow) {
      margin: 0;
      color: var(--wizard-muted);
      font-size: var(--scr-type-micro);
      line-height: var(--scr-leading-relaxed);
    }

    .review-tags {
      margin-top: 14px;
    }

    .review-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 11px;
    }

    .review-card {
      padding: 16px;
      border: 1px solid var(--wizard-border);
      border-radius: var(--scr-radius-md);
      background: var(--wizard-panel-soft);
    }

    .review-card header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding-bottom: 12px;
      border-bottom: 1px solid var(--wizard-border);
    }

    .review-card header > span {
      display: grid;
      gap: 2px;
    }

    .review-card header small {
      color: var(--wizard-accent-soft);
      font-size: var(--scr-type-nano);
    }

    .review-card header button {
      min-height: 32px;
      padding: 0 9px;
      border: 1px solid var(--wizard-border);
      border-radius: var(--scr-radius-sm);
      background: transparent;
      color: var(--wizard-accent-soft);
      font-size: var(--scr-type-nano);
      cursor: pointer;
    }

    .review-card dl {
      display: grid;
      gap: 4px;
      margin: 8px 0 0;
    }

    .review-card dl > div {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      min-width: 0;
      min-height: 37px;
    }

    .review-card dt {
      color: var(--wizard-muted);
      font-size: var(--scr-type-nano);
    }

    .review-card dd {
      margin: 0;
      min-width: 0;
      overflow-wrap: anywhere;
      font-size: var(--scr-type-eyebrow);
      font-weight: 750;
      text-align: right;
    }

    .review-card > p {
      margin: 13px 0;
      color: var(--wizard-muted);
      font-size: var(--scr-type-eyebrow);
      line-height: var(--scr-leading-normal);
    }

    .wizard-error {
      margin: 0;
      padding: 11px;
      border: 1px solid rgba(224, 98, 117, .32);
      border-radius: var(--scr-radius-sm);
      background: rgba(224, 98, 117, .08);
      color: var(--wizard-danger);
      font-size: var(--scr-type-eyebrow);
    }

    .create-project-button,
    .continue-button {
      min-height: 50px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
      border: 1px solid color-mix(in srgb, var(--scr-text-on-accent) 16%, transparent);
      border-radius: var(--scr-radius-md);
      background: linear-gradient(135deg, var(--scr-accent), var(--scr-accent-hover));
      color: var(--scr-text-on-accent);
      font-weight: var(--scr-weight-bold);
      cursor: pointer;
      box-shadow: 0 14px 30px color-mix(in srgb, var(--scr-accent) 24%, transparent);
    }

    .create-project-button:hover:not(:disabled),
    .continue-button:hover:not(:disabled) {
      background: var(--scr-accent-hover);
    }

    .create-project-button {
      width: 100%;
      margin-top: 2px;
    }

    .create-project-button ion-spinner {
      width: 18px;
      height: 18px;
      color: var(--scr-text-on-accent);
    }

    .wizard-summary {
      position: sticky;
      top: 18px;
      display: grid;
      gap: 12px;
    }

    .summary-card {
      padding: 18px;
    }

    .summary-cover {
      width: 92px;
      height: 126px;
      display: grid;
      place-items: center;
      margin: 15px 0;
      border: 1px solid color-mix(in srgb, var(--preview-color) 55%, var(--wizard-border));
      border-radius: var(--scr-radius-md);
      box-shadow: 0 15px 28px rgba(0, 0, 0, .24);
    }

    .summary-cover span {
      position: relative;
      z-index: 1;
      font-family: var(--scr-font-editorial);
      font-size: 3rem;
    }

    .summary-card h2 {
      overflow: hidden;
      margin: 0 0 7px;
      font-family: var(--scr-font-editorial);
      font-size: 1.4rem;
      font-weight: var(--scr-weight-medium);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .summary-card > p:not(.stage-eyebrow) {
      display: -webkit-box;
      overflow: hidden;
      margin: 0;
      color: var(--wizard-muted);
      font-size: var(--scr-type-eyebrow);
      line-height: var(--scr-leading-normal);
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 3;
    }

    .summary-list {
      display: grid;
      gap: 4px;
      margin: 16px 0 0;
    }

    .summary-list > div {
      min-height: 42px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      border-top: 1px solid var(--wizard-border);
    }

    .summary-list dt {
      color: var(--wizard-muted);
      font-size: var(--scr-type-nano);
    }

    .summary-list dd {
      margin: 0;
      min-width: 0;
      overflow-wrap: anywhere;
      font-size: var(--scr-type-nano);
      font-weight: 750;
      text-align: right;
    }

    .guide-card {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      gap: 11px;
      padding: 15px;
      background:
        radial-gradient(circle at 100% 0%, color-mix(in srgb, var(--scr-accent) 13%, transparent), transparent 38%),
        var(--wizard-panel);
    }

    .guide-icon {
      width: 42px;
      height: 42px;
      display: grid;
      place-items: center;
      border: 1px solid color-mix(in srgb, var(--scr-accent) 27%, transparent);
      border-radius: var(--scr-radius-md);
      background: color-mix(in srgb, var(--scr-accent) 10%, transparent);
      color: var(--wizard-accent-soft);
    }

    .guide-card > div {
      display: grid;
      gap: 5px;
    }

    .guide-card strong {
      font-size: var(--scr-type-micro);
    }

    .guide-card p {
      margin: 0;
      color: var(--wizard-muted);
      font-size: var(--scr-type-nano);
      line-height: var(--scr-leading-normal);
    }

    .wizard-footer {
      position: sticky;
      bottom: 0;
      z-index: 15;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 18px;
      margin-top: 16px;
      padding: 13px 15px;
      border: 1px solid var(--wizard-border);
      border-radius: var(--scr-radius-lg);
      background: color-mix(in srgb, var(--wizard-panel) 92%, transparent);
      box-shadow: 0 -12px 30px rgba(0, 0, 0, .14);
      backdrop-filter: var(--scr-glass-blur);
    }

    .wizard-footer > div {
      display: grid;
      gap: 3px;
    }

    .wizard-footer small {
      color: var(--wizard-accent-soft);
      font-size: var(--scr-type-nano);
      font-weight: var(--scr-weight-bold);
      text-transform: uppercase;
      letter-spacing: .08em;
    }

    .wizard-footer strong {
      color: var(--wizard-muted);
      font-size: var(--scr-type-eyebrow);
      font-weight: var(--scr-weight-semibold);
    }

    .continue-button {
      min-width: 180px;
      padding: 0 20px;
    }

    .continue-button:disabled,
    .create-project-button:disabled {
      opacity: .46;
      cursor: not-allowed;
      box-shadow: none;
    }

    @media (max-width: 1040px) {
      .wizard-layout {
        grid-template-columns: 1fr;
      }

      .wizard-summary {
        position: static;
        grid-template-columns: 1fr 1fr;
      }

      .summary-card {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr);
        align-items: start;
        column-gap: 17px;
      }

      .summary-card > .stage-eyebrow {
        grid-column: 1 / -1;
      }

      .summary-cover {
        grid-row: 2 / 5;
      }

      .summary-list {
        grid-column: 2;
      }
    }

    @media (max-width: 760px) {
      .wizard-topbar {
        grid-template-columns: 1fr auto;
      }

      .wizard-brand {
        display: none;
      }

      .progress-steps small {
        display: none;
      }

      .progress-steps button {
        grid-template-columns: 1fr;
        justify-items: center;
      }

      .type-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }

      .review-grid {
        grid-template-columns: 1fr;
      }

      .details-layout {
        grid-template-columns: 1fr;
      }

      .cover-preview {
        min-height: 300px;
      }

      .wizard-summary {
        grid-template-columns: none;
        grid-auto-flow: column;
        grid-auto-columns: minmax(270px, 70%);
        overflow-x: auto;
        overscroll-behavior-inline: contain;
        scroll-snap-type: x mandatory;
        scrollbar-width: none;
      }

      .wizard-summary::-webkit-scrollbar {
        display: none;
      }

      .wizard-summary > * {
        scroll-snap-align: start;
      }

      .summary-card {
        display: block;
      }

      .summary-cover {
        width: 78px;
        height: 104px;
      }

      .review-hero {
        grid-template-columns: 115px minmax(0, 1fr);
      }

      .review-cover {
        min-height: 160px;
      }

      .review-initial {
        font-size: 3.7rem;
      }
    }

    @media (max-width: 520px) {
      .wizard-studio {
        padding-inline: 13px;
      }

      .wizard-progress {
        padding-inline: 12px;
      }

      .progress-heading strong {
        display: none;
      }

      .wizard-stage {
        padding: 20px 15px;
        border-radius: var(--scr-radius-lg);
      }

      .stage-heading h1 {
        font-size: 2.5rem;
      }

      .type-card {
        grid-template-columns: auto minmax(0, 1fr);
        padding: 14px;
      }

      .feature-list {
        display: none;
      }

      .template-card {
        grid-template-columns: auto minmax(0, 1fr);
      }

      .template-card > .selection-mark {
        position: absolute;
        top: 12px;
        right: 12px;
      }

      .template-explainer {
        align-items: stretch;
        flex-direction: column;
      }

      .template-count {
        justify-items: start;
      }

      .review-hero {
        grid-template-columns: 1fr;
      }

      .review-cover {
        min-height: 190px;
      }

      .wizard-footer {
        display: grid;
      }
    }

    .category-tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 7px;
      margin-bottom: 4px;
    }

    .category-tab {
      min-height: 36px;
      padding: 7px 14px;
      border: 1px solid var(--wizard-border);
      border-radius: var(--scr-radius-sm);
      background: var(--wizard-panel-soft);
      color: var(--wizard-muted);
      font-size: var(--scr-type-eyebrow);
      font-weight: 750;
      cursor: pointer;
      white-space: nowrap;
    }

    .category-tab:hover {
      border-color: color-mix(in srgb, var(--scr-accent) 35%, transparent);
    }

    .category-tab.is-active {
      border-color: var(--wizard-accent);
      background: color-mix(in srgb, var(--scr-accent) 12%, transparent);
      color: var(--wizard-accent-soft);
    }

    .editor-selection {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      padding: 12px 16px;
      border: 1px solid color-mix(in srgb, var(--wizard-accent) 42%, var(--wizard-border));
      border-radius: var(--scr-radius-lg);
      background: color-mix(in srgb, var(--wizard-panel-soft) 92%, var(--wizard-accent) 8%);
    }

    .editor-selection-copy {
      display: grid;
      gap: 2px;
    }

    .editor-selection-copy small,
    .editor-selection-copy span {
      color: var(--wizard-muted);
      font-size: var(--scr-type-nano);
    }

    .editor-selection-copy strong {
      color: var(--wizard-text);
      font-size: var(--scr-type-eyebrow);
    }

    .editor-options {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 8px;
      width: min(100%, 460px);
    }

    .scope-selector {
      display: grid;
      gap: 10px;
      padding: 16px;
      border: 1px solid var(--wizard-border);
      border-radius: var(--scr-radius-lg);
      background: color-mix(in srgb, var(--wizard-panel-soft) 96%, var(--wizard-accent) 4%);
    }

    .scope-label {
      margin: 0;
      color: var(--wizard-text);
      font-size: var(--scr-type-micro);
      font-weight: 750;
    }

    .scope-grid,
    .goal-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 9px;
    }

    .scope-chip {
      min-height: 60px;
      display: grid;
      align-content: center;
      gap: 4px;
      padding: 10px 13px;
      border: 1px solid var(--wizard-border);
      border-radius: var(--scr-radius-md);
      background: var(--wizard-panel-strong);
      color: var(--wizard-text);
      text-align: left;
      cursor: pointer;
    }

    .scope-chip:hover,
    .scope-chip.is-selected {
      border-color: var(--wizard-accent);
      background: color-mix(in srgb, var(--scr-accent) 10%, transparent);
    }

    .scope-chip strong {
      font-size: var(--scr-type-micro);
    }

    .scope-chip small {
      color: var(--wizard-muted);
      font-size: var(--scr-type-nano);
      line-height: var(--scr-leading-snug);
    }

    .subsection {
      display: grid;
      gap: 10px;
    }

    .subsection > .stage-eyebrow {
      margin: 0;
    }

    .structure-card {
      padding: 18px;
      border: 1px solid var(--wizard-border);
      border-radius: var(--scr-radius-lg);
      background: var(--wizard-panel-soft);
    }

    .structure-card .stage-eyebrow {
      margin: 0 0 10px;
    }

    .structure-modules {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-bottom: 10px;
    }

    .structure-modules span {
      padding: 6px 10px;
      border: 1px solid var(--wizard-border);
      border-radius: 999px;
      background: color-mix(in srgb, var(--scr-accent) 8%, transparent);
      color: var(--wizard-accent-soft);
      font-size: var(--scr-type-nano);
    }

    .structure-desc {
      margin: 0;
      color: var(--wizard-muted);
      font-size: var(--scr-type-eyebrow);
      line-height: var(--scr-leading-normal);
    }

    .goal-fields {
      padding: 16px;
      border: 1px solid var(--wizard-border);
      border-radius: var(--scr-radius-lg);
      background: var(--wizard-panel-soft);
    }

    .goal-field {
      display: grid;
      gap: 6px;
      padding: 12px;
      border: 1px solid var(--wizard-border);
      border-radius: var(--scr-radius-md);
      background: var(--wizard-panel-strong);
    }

    .goal-field span {
      font-size: var(--scr-type-nano);
      font-weight: 750;
      color: var(--wizard-muted);
    }

    .goal-field input {
      padding: 9px 11px;
      border: 1px solid var(--wizard-border);
      border-radius: var(--scr-radius-sm);
      background: var(--wizard-panel);
      color: var(--wizard-text);
      font: inherit;
      font-size: var(--scr-type-micro);
    }

    .goal-field input:focus {
      border-color: color-mix(in srgb, var(--scr-accent) 65%, transparent);
      outline: 0;
    }

    .final-review-card {
      margin-top: 8px;
    }

    .final-review-card dl {
      display: grid;
      gap: 4px;
    }

    .final-review-card dl > div {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      min-width: 0;
      min-height: 38px;
      border-top: 1px solid var(--wizard-border);
    }

    .final-review-card dt {
      color: var(--wizard-muted);
      font-size: var(--scr-type-nano);
    }

    .final-review-card dd {
      margin: 0;
      min-width: 0;
      flex-shrink: 1;
      max-width: 62%;
      font-size: var(--scr-type-eyebrow);
      font-weight: 750;
      text-align: right;
      overflow-wrap: anywhere;
    }

    @media (max-width: 1040px) {
      .goal-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }

    @media (max-width: 520px) {
      .category-tabs {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }

      .category-tab {
        flex: none;
        min-height: 44px;
        white-space: normal;
      }

      .type-card {
        min-height: 154px;
        grid-template-columns: 1fr;
        align-content: start;
        gap: 9px;
        padding: 12px;
      }

      .type-icon {
        width: 42px;
        height: 42px;
      }

      .type-copy {
        gap: 5px;
      }

      .editor-selection {
        align-items: start;
        flex-direction: column;
      }

      .editor-options {
        width: 100%;
      }

      .type-card p {
        display: -webkit-box;
        overflow: hidden;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
      }

      .scope-grid,
      .goal-grid,
      .module-picker {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }

      .scope-chip {
        min-height: 72px;
        padding: 9px 10px;
      }

      .scope-chip small {
        display: -webkit-box;
        overflow: hidden;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
      }

      .module-choice {
        min-height: 58px;
        grid-template-columns: 30px minmax(0, 1fr) 16px;
        gap: 7px;
        padding: 8px;
      }

      .module-choice-icon {
        width: 30px;
        height: 30px;
      }

      .module-choice-copy > small,
      .module-choice-copy strong small {
        display: none;
      }

      .wizard-summary {
        grid-auto-columns: minmax(245px, 84%);
      }

      .summary-card {
        display: grid;
        grid-template-columns: 60px minmax(0, 1fr);
        align-items: start;
        column-gap: 12px;
        padding: 14px;
      }

      .summary-card > .stage-eyebrow {
        grid-column: 1 / -1;
      }

      .summary-cover {
        grid-row: 2 / 5;
        width: 60px;
        height: 78px;
        margin: 10px 0 0;
      }

      .summary-list {
        grid-column: 2;
        margin-top: 8px;
      }

      .summary-list > div {
        min-height: 34px;
      }

      .wizard-footer {
        grid-template-columns: minmax(0, 1fr) auto;
        align-items: center;
        gap: 10px;
        padding: 10px;
      }

      .wizard-footer strong {
        display: -webkit-box;
        overflow: hidden;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
      }

      .continue-button {
        width: auto;
        min-width: 132px;
        padding-inline: 14px;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      *,
      *::before,
      *::after {
        scroll-behavior: auto !important;
        animation-duration: .01ms !important;
        animation-iteration-count: 1 !important;
        transition-duration: .01ms !important;
      }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WizardPage implements OnInit, OnDestroy {
  readonly tr = uiText;

  readonly formats = FORMAT_DEFINITIONS;
  readonly formatCategories = FORMAT_CATEGORIES;
  readonly genres = GENRES;
  readonly draft = this.store.draft;
  readonly step = signal('obra');
  readonly busy = signal(false);
  readonly error = signal('');
  readonly titleError = signal('');
  readonly typeTitle = typeTitle;
  readonly formatTitle = formatTitle;
  readonly formatCategoryName = formatCategoryName;
  readonly FORMAT_BY_KEY = FORMAT_BY_KEY;

  readonly allProgressSteps = [
    { key: 'obra', get label(){return uiText("Obra");} },
    { key: 'direccion', get label(){return uiText("Dirección");} },
    { key: 'organizacion', get label(){return uiText("Organización");} },
    { key: 'estudio', get label(){return uiText("Estudio");} },
    { key: 'identidad', get label(){return uiText("Identidad");} },
  ] as const;

  get progressSteps(): ReadonlyArray<{readonly key:string;readonly label:string}> { return this.draft().experienceMode === 'SIMPLE' ? this.allProgressSteps.filter(step => step.key === 'obra' || step.key === 'identidad') : this.allProgressSteps; }
  private navigationOrder(): readonly string[] { return this.draft().experienceMode === 'SIMPLE' ? ['obra','identidad'] : this.order; }

  readonly colorPresets = [
    '#b85c34',
    '#7c5cff',
    '#506dff',
    '#2f9f84',
    '#c46b85',
    '#bd7b35',
    '#7c4f98',
    '#33435f',
  ];

  readonly scopeOptions: { value: FormatScope; label: string; description: string }[] = [
    { value: 'INDIVIDUAL', get label(){return uiText("Obra individual");}, get description(){return uiText("Un solo proyecto independiente.");} },
    { value: 'COLLECTION', get label(){return uiText("Colección");}, get description(){return uiText("Varias obras agrupadas.");} },
    { value: 'SERIES', get label(){return uiText("Serie");}, get description(){return uiText("Varias obras conectadas.");} },
    { value: 'INSTALLMENTS', get label(){return uiText("Por entregas");}, get description(){return uiText("Publicación seriada.");} },
    { value: 'UNIVERSE', get label(){return uiText("Universo");}, get description(){return uiText("Múltiples obras en un mismo mundo.");} },
  ];

  readonly stageOptions: { value: WorkStage; label: string }[] = [
    { value: 'IDEA', get label(){return uiText("Idea o concepto");} },
    { value: 'PLANNING', get label(){return uiText("Planificación");} },
    { value: 'DRAFT', get label(){return uiText("Escritura");} },
    { value: 'REVISION', get label(){return uiText("Revisión");} },
    { value: 'PUBLISHING', get label(){return uiText("Publicación");} },
    { value: 'UNDEFINED', get label(){return uiText("Prefiero no decirlo");} },
  ];

  readonly workStyleOptions: { value: WorkStyle; label: string; description: string }[] = [
    { value: 'PLANNER', get label(){return uiText("Planificador");}, get description(){return uiText("Primero estructura, después escribe.");} },
    { value: 'DISCOVERY', get label(){return uiText("Descubridor");}, get description(){return uiText("Escribe y descubre la historia sobre la marcha.");} },
    { value: 'HYBRID', get label(){return uiText("Híbrido");}, get description(){return uiText("Planea lo esencial pero deja espacio a la improvisación.");} },
    { value: 'UNDEFINED', get label(){return uiText("Sin definir");}, get description(){return uiText("Aún no sabes cómo trabajas.");} },
  ];

  readonly activeCategory = signal<FormatCategory>('NARRATIVE');
  readonly writingLanguages = WRITING_LANGUAGE_OPTIONS;

  private readonly order = [
    'obra',
    'direccion',
    'organizacion',
    'estudio',
    'identidad',
  ];

  private readonly STEP_ALIASES: Record<string, string> = {
    type: 'obra',
    genre: 'direccion',
    template: 'organizacion',
    details: 'identidad',
    review: 'identidad',
  };

  private subscription?: Subscription;

  constructor(
    public readonly store: ProjectDraftStore,
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly sessions: SessionService,
    private readonly repo: ProjectRepository,
    readonly preferences: GlobalSettingsService,
  ) {}

  ngOnInit(): void {
    this.store.useUser(this.sessions.user()?.id ?? 'anonymous');
    if (!this.draft().experienceMode) this.store.patch({ experienceMode: this.preferences.settings().defaultExperienceMode });
    if (!this.draft().writingLocale) {
      this.store.patch({ writingLocale: this.preferences.settings().interfaceLocale });
    }
    this.readStep();
    if (this.step() === 'organizacion') this.seedModuleSelection();

    this.subscription = this.router.events
      .pipe(
        filter(
          (event) =>
            event instanceof NavigationEnd,
        ),
      )
      .subscribe(() => {
        this.readStep();
      });
  }

  ngOnDestroy(): void {
    this.subscription?.unsubscribe();
  }

  private readStep(): void {
    this.store.useUser(this.sessions.user()?.id ?? 'anonymous');
    const requested =
      this.route.snapshot.paramMap.get('step') ?? 'obra';
    const aliased = this.STEP_ALIASES[requested] ?? requested;

    this.step.set(
      this.order.includes(aliased)
        ? aliased
        : 'obra',
    );
  }

  stepNumber(): number {
    const value = this.step();

    if (value === 'identidad' || value === 'review') {
      return 5;
    }

    return Math.max(
      1,
      Math.min(this.order.indexOf(value) + 1, 5),
    );
  }

  stepLabel(): string {
    if (this.draft().experienceMode === 'SIMPLE') return uiText(this.step() === 'obra' ? 'Paso 1 de 2' : 'Paso 2 de 2');
    const value = this.step();
    return uiText((value === 'identidad' || value === 'review')
      ? 'Paso 5 de 5'
      : `Paso ${this.stepNumber()} de 5`);
  }

  progressPercent(): number {
    if (this.draft().experienceMode === 'SIMPLE') return this.step() === 'obra' ? 50 : 100;
    const progress: Record<string, number> = {
      obra: 20,
      direccion: 40,
      organizacion: 60,
      estudio: 80,
      identidad: 100,
    };

    return progress[this.step()] ?? 20;
  }

  stepHeading(): string {
    const headings: Record<string, string> = {
      obra: 'Define el formato creativo',
      direccion: 'Ubica la historia',
      organizacion: 'Organiza la estructura',
      estudio: 'Prepara tu espacio de trabajo',
      identidad: 'Dale una identidad',
      review: 'Comprueba la configuración',
    };

    return uiText(headings[this.step()] ?? headings['obra']);
  }

  stepEyebrow(): string {
    const labels: Record<string, string> = {
      obra: 'Punto de partida',
      direccion: 'Dirección narrativa',
      organizacion: 'Arquitectura del proyecto',
      estudio: 'Configuración del espacio',
      identidad: 'Identidad visual',
      review: 'Última revisión',
    };

    return uiText(labels[this.step()] ?? labels['obra']);
  }

  stepTitle(): string {
    const titles: Record<string, string> = {
      obra: '¿Qué quieres crear?',
      direccion: '¿Cuál es el género principal?',
      organizacion: '¿Cómo se organiza tu obra?',
      estudio: '¿Cómo comienzas?',
      identidad: 'Dale identidad a tu proyecto',
      review: 'Todo listo para comenzar',
    };

    return uiText(titles[this.step()] ?? titles['obra']);
  }

  stepDescription(): string {
    const descriptions: Record<string, string> = {
      obra:
        'Elegiremos las herramientas iniciales según el formato que tengas en mente.',
      direccion:
        'Ayúdanos a contextualizar tu proyecto.',
      organizacion:
        'Revisa la estructura sugerida para tu formato.',
      estudio:
        'Decide si prefieres una base preparada o un lienzo limpio, y define tus objetivos.',
      identidad:
        'Elige un nombre, una sinopsis, un color y los detalles finales.',
      review:
        'Revisa cada decisión antes de crear el espacio definitivo de trabajo.',
    };

    return uiText(descriptions[this.step()] ?? descriptions['obra']);
  }

  valid(): boolean {
    return this.store.valid(this.stepNumber());
  }

  allowUndefined(): boolean {
    return [
      'OC_COLLECTION',
      'CUSTOM',
    ].includes(this.draft().projectType ?? '');
  }

  formatsByCategory(cat: FormatCategory): typeof FORMAT_DEFINITIONS {
    return FORMAT_DEFINITIONS.filter(f => f.category === cat);
  }

  selectFormat(key: FormatKey): void {
    const fmt = FORMAT_BY_KEY[key];
    if (!fmt) return;
    const editor = resolveEditorExperience({ formatKey: key, projectType: fmt.projectType,
      editorExperience: this.draft().editorSelectionCustomized ? this.draft().editorExperience : null });
    this.store.patch({
      formatKey: key,
      projectType: fmt.projectType,
      writingProfile: editor.writingProfile,
      editorExperience: editor.key,
      ...(!this.draft().moduleSelectionCustomized ? { selectedOptionalModules: [] } : {}),
    });
  }

  allowedEditorExperiences(): readonly EditorExperienceConfig[] {
    const selection = editorExperienceSelectionForFormat(this.draft().formatKey);
    return selection?.allowedEditorExperiences.map(editorExperienceFor) ?? [];
  }

  editorLabelForFormat(key: FormatKey): string {
    return resolveEditorExperience({ formatKey: key, projectType: FORMAT_BY_KEY[key].projectType }).label;
  }

  selectedEditorExperience(): EditorExperienceConfig | null {
    const draft = this.draft();
    if (!draft.formatKey || !draft.projectType) return null;
    return resolveEditorExperience({
      formatKey: draft.formatKey,
      projectType: draft.projectType,
      writingProfile: draft.writingProfile,
      editorExperience: draft.editorExperience,
    });
  }

  selectEditorExperience(key: EditorExperienceKey): void {
    const selection = editorExperienceSelectionForFormat(this.draft().formatKey);
    if (!selection?.allowedEditorExperiences.includes(key)) return;
    this.store.patch({ editorExperience: key, writingProfile: editorExperienceFor(key).writingProfile, editorSelectionCustomized: true });
  }

  readingDirectionLabel(editor: EditorExperienceConfig): string {
    return editor.readingDirection === 'RTL' ? 'Lectura: derecha a izquierda'
      : editor.readingDirection === 'LTR' ? 'Lectura: izquierda a derecha'
        : editor.readingDirection === 'VERTICAL' ? 'Lectura: vertical'
          : '';
  }

  selectScope(value: FormatScope): void {
    this.store.patch({ scope: value });
  }

  selectWorkStage(value: WorkStage): void {
    this.store.patch({ workStage: value });
  }

  selectWorkStyle(value: WorkStyle): void {
    this.store.patch({ workStyle: value });
  }

  selectGenre(value: string): void {
    this.store.patch({
      primaryGenre: value,
    });
  }

  chooseTemplate(value: TemplateMode): void {
    this.store.patch({
      templateMode: value,
      selectedOptionalModules: value === 'EMPTY_PROJECT' ? [] : [...this.recommendedModuleKeys()],
      moduleSelectionCustomized: value === 'EMPTY_PROJECT',
    });
  }

  selectColor(value: string): void {
    this.store.patch({
      coverColor: value,
    });
  }

  /* ── Selección de módulos ─────────────────────────────────────── */

  /**
   * Los módulos que la creación puede sembrar de verdad.
   *
   * Se leen del mismo catálogo que siembra la creación del proyecto, no de la
   * lista de etiquetas del asistente: enseñar una cosa y crear otra es peor
   * que no enseñar nada.
   */
  readonly moduleChoices = computed(() => {
    const elegidos = this.chosenModuleKeys();
    const recomendados = new Set(this.recommendedModuleKeys());
    return MODULE_TEMPLATES
      .filter(template => template.key !== 'CUSTOM_EMPTY')
      .map(template => ({
        key: template.key,
        name: template.name,
        description: template.description,
        icon: template.icon,
        recommended: recomendados.has(template.key),
        selected: elegidos.has(template.key),
      }))
      // Lo recomendado primero: es lo que la mayoría va a querer y lo que
      // explica el formato que acaban de elegir.
      .sort((left, right) => Number(right.recommended) - Number(left.recommended));
  });

  readonly chosenModuleCount = computed(() => this.chosenModuleKeys().size);

  /** Lo que el formato propone. Es el punto de partida, no una imposición. */
  private recommendedModuleKeys(): readonly ModuleTemplateKey[] {
    const draft = this.draft();
    const template = draft.formatKey
      ? templateForFormatKey(draft.formatKey)
      : defaultProjectTemplateForType(draft.projectType ?? 'CUSTOM');
    return template.modules.map(module => module.key);
  }

  /**
   * Lo elegido, o lo recomendado si todavía no se ha tocado nada.
   *
   * La lista vacía en el borrador significa «no he entrado a elegir», no «no
   * quiero ninguno»: al entrar en el paso se siembra con lo recomendado, y a
   * partir de ahí lo que diga la lista va a misa —incluido quedarse sin
   * ninguno, que es un proyecto en blanco y es una respuesta legítima.
   */
  private chosenModuleKeys(): ReadonlySet<string> {
    const guardados = this.draft().selectedOptionalModules;
    return new Set(this.draft().moduleSelectionCustomized || guardados.length ? guardados : this.recommendedModuleKeys());
  }

  toggleModule(key: string): void {
    const siguiente = new Set(this.chosenModuleKeys());
    if (siguiente.has(key)) siguiente.delete(key);
    else siguiente.add(key);
    this.store.patch({
      selectedOptionalModules: [...siguiente],
      acceptedStructure: siguiente.size > 0,
      moduleSelectionCustomized: true,
    });
  }

  restoreModuleRecommendations(): void {
    this.store.patch({selectedOptionalModules:[...this.recommendedModuleKeys()],moduleSelectionCustomized:true,acceptedStructure:true});
  }

  /** Al entrar en el paso se fija lo recomendado para poder quitar de ahí. */
  private seedModuleSelection(): void {
    if (this.draft().moduleSelectionCustomized || this.draft().selectedOptionalModules.length) return;
    this.store.patch({ selectedOptionalModules: [...this.recommendedModuleKeys()] });
  }

  acceptStructure(value: boolean): void {
    this.store.patch({ acceptedStructure: value });
  }

  setCustom(event: Event): void {
    this.store.patch({
      customGenre: (
        event.target as HTMLInputElement
      ).value,
    });
  }

  setText(
    key: 'title' | 'description' | 'coverColor',
    event: Event,
  ): void {
    const value = (event.target as HTMLInputElement).value;
    this.store.patch({ [key]: value });
    if (key === 'title' && value.trim()) {
      this.titleError.set('');
      if (this.error() === 'Falta el nombre del proyecto.') this.error.set('');
    }
  }

  setTextValue(key: string, value: string): void {
    this.store.patch({ [key]: value } as Partial<import('../shared/models').ProjectDraft>);
  }

  setFromEvent(key: string, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.store.patch({ [key]: value } as Partial<import('../shared/models').ProjectDraft>);
  }

  setObjectiveType(value: string): void {
    this.store.patch({ objectiveType: value });
  }

  moduleNames(): string {
    return this.moduleNamesList().join(', ');
  }

  moduleNamesList(): string[] {
    return this.moduleChoices().filter(item => item.selected).map(item => item.name);
  }

  selectedFormatTitle(): string {
    const key = this.draft().formatKey;
    return key ? formatTitle(key) : uiText('Sin seleccionar');
  }

  selectedTypeTitle(): string {
    const selected = this.draft().projectType;
    return selected
      ? typeTitle(selected)
      : 'Sin seleccionar';
  }

  displayGenre(): string {
    if (this.draft().primaryGenre === 'Otro') {
      return this.draft().customGenre.trim() || 'Otro género';
    }
    return this.draft().primaryGenre || 'Sin definir';
  }

  templateLabel(): string {
    return this.draft().templateMode === 'EMPTY_PROJECT'
      ? 'Proyecto vacío'
      : 'Plantilla recomendada';
  }

  templateDescription(): string {
    return this.draft().templateMode === 'EMPTY_PROJECT'
      ? 'Comenzarás con un espacio mínimo y podrás añadir módulos cuando los necesites.'
      : 'Scriptoria creará las secciones iniciales adecuadas para el formato seleccionado.';
  }

  formatBadge(key: FormatKey): string {
    return FORMAT_BY_KEY[key]?.badge ?? '';
  }

  formatFeatures(key: FormatKey): readonly string[] {
    return FORMAT_BY_KEY[key]?.features ?? [];
  }

  currentFormatIcon(): string {
    const key = this.draft().formatKey;
    if (!key) return 'sparkles';
    const fmt = FORMAT_BY_KEY[key];
    return fmt?.icon ?? 'sparkles';
  }

  genreHint(): string {
    const genre = this.displayGenre();

    if (genre === 'Sin definir') {
      return uiText("Puedes definir el género ahora o volver a cambiarlo desde la configuración del proyecto.");
    }

    return uiText("Usaremos “{p0}” como referencia inicial para organizar el proyecto.", {p0: (genre)});
  }

  projectInitial(): string {
    return (
      this.draft().title.trim().charAt(0) ||
      this.selectedTypeTitle().charAt(0) ||
      'S'
    ).toUpperCase();
  }

  summaryDescription(): string {
    return this.draft().description.trim() ||
      uiText('La descripción aparecerá aquí cuando completes la identidad del proyecto.');
  }

  displayScope(): string {
    const scope = this.draft().scope;
    const option = this.scopeOptions.find(o => o.value === scope);
    return option?.label ?? uiText('Sin definir');
  }

  displayStage(): string {
    const stage = this.draft().workStage;
    const option = this.stageOptions.find(o => o.value === stage);
    return option?.label ?? uiText('Sin definir');
  }

  displayWorkStyle(): string {
    const style = this.draft().workStyle;
    const option = this.workStyleOptions.find(o => o.value === style);
    return option?.label ?? uiText('Sin definir');
  }

  writingLanguageLabel(): string {
    const locale = this.draft().writingLocale ?? this.preferences.settings().interfaceLocale;
    return this.writingLanguages.find(language => language.value === locale)?.label ?? locale;
  }

  guideTitle(): string {
    const titles: Record<string, string> = {
      obra: 'El formato define las herramientas',
      direccion: 'No tiene que ser definitivo',
      organizacion: 'Puedes ajustarlo después',
      estudio: 'Nada queda bloqueado',
      identidad: 'Hazlo reconocible',
      review: 'Todo puede editarse después',
    };

    return uiText(titles[this.step()] ?? titles['obra']);
  }

  guideMessage(): string {
    const messages: Record<string, string> = {
      obra:
        'Selecciona la opción más cercana a tu objetivo. Los módulos pueden personalizarse más adelante.',
      direccion:
        'El género y la etapa nos ayudan a ofrecerte recomendaciones más precisas.',
      organizacion:
        'La estructura sugerida puede ajustarse después desde la configuración del proyecto.',
      estudio:
        'Tanto la plantilla como el proyecto vacío permiten añadir nuevas secciones después.',
      identidad:
        'Un nombre claro y una sinopsis breve te ayudarán a reconocer el proyecto rápidamente.',
      review:
        'Al crear el proyecto entrarás directamente a su Hub para comenzar a trabajar.',
    };

    return uiText(messages[this.step()] ?? messages['obra']);
  }

  footerHint(): string {
    const hints: Record<string, string> = {
      obra: 'Selecciona el formato de tu proyecto.',
      direccion: 'Define el género y tu forma de trabajar.',
      organizacion: 'Confirma o ajusta la estructura sugerida.',
      estudio: 'Selecciona cómo debe construirse el espacio inicial.',
      identidad: 'Añade al menos un nombre para continuar.',
    };

    return uiText(hints[this.step()] ?? '');
  }

  isPoetryOrLyrics(): boolean {
    const key = this.draft().formatKey;
    return key === 'POEM' || key === 'POETRY_COLLECTION' || key === 'SONG_LYRICS';
  }

  isFanfiction(): boolean {
    return this.draft().formatKey === 'FANFICTION';
  }

  isWebnovel(): boolean {
    return this.draft().formatKey === 'WEBNOVEL';
  }

  isScriptOrPlay(): boolean {
    const key = this.draft().formatKey;
    return key === 'SCRIPT' || key === 'STAGE_PLAY';
  }

  isPodcast(): boolean {
    return this.draft().formatKey === 'PODCAST';
  }

  isChildrensBook(): boolean {
    return this.draft().formatKey === 'CHILDRENS_BOOK';
  }

  isNonFiction(): boolean {
    const key = this.draft().formatKey;
    return key === 'NON_FICTION' || key === 'ESSAYS' || key === 'MEMOIR';
  }

  formatHasChapters(): boolean {
    const key = this.draft().formatKey;
    if (!key) return true;
    const noChapters: readonly FormatKey[] = ['POEM', 'SONG_LYRICS', 'SHORT_STORY'];
    return !noChapters.includes(key);
  }

  formatHasScenes(): boolean {
    const key = this.draft().formatKey;
    if (!key) return true;
    const noScenes: readonly FormatKey[] = ['POEM', 'POETRY_COLLECTION', 'SONG_LYRICS', 'NON_FICTION', 'ESSAYS'];
    return !noScenes.includes(key);
  }

  objectiveOptions(): { value: string; label: string }[] {
    const key = this.draft().formatKey;
    if (key === 'POEM' || key === 'SONG_LYRICS') {
      return [
        { value: 'COMPLETE', get label(){return uiText("Completar la pieza");} },
        { value: 'REVISE', get label(){return uiText("Revisar y pulir");} },
        { value: 'PUBLISH', get label(){return uiText("Publicar");} },
      ];
    }
    if (key === 'POETRY_COLLECTION') {
      return [
        { value: 'COMPLETE', get label(){return uiText("Completar todos los poemas");} },
        { value: 'ORGANIZE', get label(){return uiText("Organizar la colección");} },
        { value: 'PUBLISH', get label(){return uiText("Publicar");} },
      ];
    }
    if (key === 'SHORT_STORY') {
      return [
        { value: 'COMPLETE', get label(){return uiText("Terminar el relato");} },
        { value: 'REVISE', get label(){return uiText("Revisar y editar");} },
        { value: 'SUBMIT', get label(){return uiText("Enviar a publicación");} },
      ];
    }
    if (key === 'NON_FICTION' || key === 'ESSAYS') {
      return [
        { value: 'RESEARCH', get label(){return uiText("Completar investigación");} },
        { value: 'WRITE', get label(){return uiText("Escribir manuscrito");} },
        { value: 'PUBLISH', get label(){return uiText("Publicar");} },
      ];
    }
    if (key === 'FANFICTION') {
      return [
        { value: 'WRITE', get label(){return uiText("Escribir capítulos");} },
        { value: 'COMPLETE', get label(){return uiText("Completar la historia");} },
        { value: 'SHARE', get label(){return uiText("Compartir con la comunidad");} },
      ];
    }
    if (key === 'PODCAST') {
      return [
        { value: 'RECORD', get label(){return uiText("Grabar episodios");} },
        { value: 'EDIT', get label(){return uiText("Editar y producir");} },
        { value: 'PUBLISH', get label(){return uiText("Publicar");} },
      ];
    }
    return [
      { value: 'WRITE', get label(){return uiText("Escribir");} },
      { value: 'COMPLETE', get label(){return uiText("Completar");} },
      { value: 'REVISE', get label(){return uiText("Revisar");} },
      { value: 'PUBLISH', get label(){return uiText("Publicar");} },
    ];
  }

  showWordGoal(): boolean {
    const key = this.draft().formatKey;
    if (!key) return true;
    return key === 'NOVEL' || key === 'NOVELETTE' || key === 'FANFICTION' || key === 'WEBNOVEL' || key === 'NON_FICTION' || key === 'MEMOIR';
  }

  showChapterGoal(): boolean {
    const key = this.draft().formatKey;
    if (!key) return true;
    const hasChapters: readonly FormatKey[] = ['NOVEL', 'NOVELETTE', 'FANFICTION', 'WEBNOVEL', 'NON_FICTION', 'MEMOIR', 'ESSAYS'];
    return hasChapters.includes(key);
  }

  showDeadline(): boolean {
    const key = this.draft().formatKey;
    return key !== 'POEM' && key !== 'SONG_LYRICS';
  }

  isStepComplete(key: string): boolean {
    const current = this.order.indexOf(this.step());
    const target = this.order.indexOf(key);

    return current > target;
  }

  canJumpTo(key: string): boolean {
    const current = this.order.indexOf(this.step());
    const target = this.order.indexOf(key);

    return target <= current;
  }

  jumpTo(key: string): void {
    if (!this.order.includes(key)) {
      return;
    }

    void this.router.navigate([
      '/projects/new',
      key,
    ]);
  }

  next(): void {
    const order = this.navigationOrder();
    if (this.draft().experienceMode === 'SIMPLE') {
      if (!this.draft().scope) this.store.patch({scope:'INDIVIDUAL'});
      if (!this.draft().templateMode) this.chooseTemplate('RECOMMENDED_TEMPLATE');
    }
    const index = order.indexOf(this.step());
    const nextStep = order[index + 1];

    if (!nextStep) {
      return;
    }

    void this.router.navigate([
      '/projects/new',
      nextStep,
    ]);
  }

  back(): void {
    const order = this.navigationOrder();
    const index = order.indexOf(this.step());

    void this.router.navigate(
      index <= 0
        ? ['/home']
        : [
            '/projects/new',
            order[index - 1],
          ],
    );
  }

  cancel(): void {
    if (
      !this.store.hasProgress() ||
      confirm(
        uiText("¿Descartar el progreso de este proyecto?"),
      )
    ) {
      this.store.reset();
      void this.router.navigateByUrl('/home');
    }
  }

  async create(): Promise<void> {
    if (this.busy()) return;

    // Antes el click no hacía nada y no decía por qué (QA-08).
    if (!this.draft().title.trim()) {
      this.titleError.set('Escribe un nombre para tu proyecto. No puede quedar vacío ni tener solo espacios.');
      this.error.set('Falta el nombre del proyecto.');
      document.getElementById('wizard-project-title')?.focus();
      return;
    }
    this.titleError.set('');
    if (!this.store.valid(5)) {
      this.error.set('El nombre admite hasta 100 caracteres y la descripción hasta 500.');
      return;
    }
    if (!this.sessions.user()) {
      this.error.set('Tu sesión expiró. Vuelve a iniciar sesión para crear el proyecto; el borrador se conserva.');
      return;
    }

    this.busy.set(true);
    this.error.set('');

    try {
      const userId = this.sessions.user()!.id;

      const id = await this.repo.create(
        userId,
        this.draft(),
      );

      this.store.reset();

      await this.router.navigate(
        ['/projects', id],
        { replaceUrl: true },
      );
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.busy.set(false);
    }
  }
}

@Component({
  standalone: true,
  imports: [CommonModule, RouterLink, IonContent, IonSpinner],
  template: `
    <ion-content [fullscreen]="true">
      <div class="page">
        <header>
          <a routerLink="/home">{{ tr('← Proyectos') }}</a>
        </header>

        <section
          *ngIf="loading()"
          class="center"
        >
          <ion-spinner />
        </section>

        <section
          *ngIf="error()"
          class="empty"
        >
          <h1>{{ tr('No pudimos abrir este proyecto') }}</h1>
          <p>{{ tr(error()) }}</p>
        </section>

        <ng-container *ngIf="project() as item">
          <section
            class="hero"
            [style.background]="
              item.coverConfig?.['color'] ||
              '#b85c34'
            "
          >
            <p>
              {{ typeTitle(item.projectType) }}
              ·
              {{ item.primaryGenre }}
            </p>

            <h1>{{ item.title }}</h1>

            <p *ngIf="item.description">
              {{ item.description }}
            </p>
          </section>

          <section>
            <h2>{{ tr('Tu espacio creativo') }}</h2>

            <div class="module-grid">
              <ng-container
                *ngFor="let module of modules()"
              >
                <a
                  class="module-card-link"
                  *ngIf="
                    module.key === 'CHARACTERS'
                  "
                  [routerLink]="[
                    '/projects',
                    item.id,
                    'characters'
                  ]"
                >
                  <span>✦</span>
                  <strong>{{ module.name }}</strong>
                  <small>
                    
                    {{ tr('Crear y desarrollar personajes') }}
                  </small>
                </a>

                <article
                  *ngIf="
                    module.key !== 'CHARACTERS'
                  "
                >
                  <span>✦</span>
                  <strong>{{ module.name }}</strong>
                  <small>{{ tr('Listo para tus ideas') }}</small>
                </article>
              </ng-container>
            </div>
          </section>
        </ng-container>
      </div>
    </ion-content>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectPage implements OnInit {
  readonly tr = uiText;

  readonly loading = signal(true);
  readonly error = signal('');
  readonly project = signal<Project | null>(null);
  readonly modules = signal<ProjectModule[]>([]);
  readonly typeTitle = typeTitle;

  constructor(
    private readonly route: ActivatedRoute,
    private readonly repo: ProjectRepository,
  ) {}

  async ngOnInit(): Promise<void> {
    try {
      const projectId =
        this.route.snapshot.paramMap.get(
          'projectId',
        );

      if (!projectId) {
        throw new Error(
          'No se encontró el proyecto solicitado.',
        );
      }

      const result = await this.repo.get(
        projectId,
      );

      this.project.set(result.project);
      this.modules.set(result.modules);
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.loading.set(false);
    }
  }
}
