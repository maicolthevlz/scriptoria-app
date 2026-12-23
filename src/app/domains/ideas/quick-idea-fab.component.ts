import {AccessibleDialogDirective} from '../../shared/accessibility/dialog.directive';
import {uiText} from '../../shared/i18n/ui-locale';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, Injectable, OnDestroy, computed, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { LucideDynamicIcon, LucideLightbulb } from '@lucide/angular';
import { filter, Subscription } from 'rxjs';
import { humanError } from '../../core/services';
import { MediaRepository } from '../../data/repositories/media.repository';
import { QuickIdeaRepository } from '../../data/repositories/quick-idea.repository';
import { MediaValidationError } from '../media/media.models';
import { OfflineMediaUploadQueued } from '../offline/offline.models';
import { QuickIdeaType } from './quick-idea.models';

@Injectable({ providedIn: 'root' })
export class QuickIdeaActivityService {
  readonly revision = signal(0);
  notify(): void {
    this.revision.update((value) => value + 1);
  }
}
@Injectable({ providedIn: 'root' })
export class QuickIdeaComposerService {
  readonly open = signal(false);
  readonly requestedProjectId = signal('');
  show(projectId: string): void {
    this.requestedProjectId.set(projectId);
    this.open.set(true);
  }
  close(): void {
    this.open.set(false);
    this.requestedProjectId.set('');
  }
}
const IDEA_TYPES: readonly { value: QuickIdeaType; label: string }[] = [
  { value: 'GENERAL', get label(){return uiText("Texto");} },
  { value: 'VISUAL', get label(){return uiText("Imagen");} },
  { value: 'DIALOGUE', get label(){return uiText("Diálogo");} },
  { value: 'CHARACTER', get label(){return uiText("Personaje");} },
  { value: 'SCENE', get label(){return uiText("Escena");} },
  { value: 'PLACE', get label(){return uiText("Lugar");} },
  { value: 'POWER', get label(){return uiText("Poder");} },
  { value: 'OBJECT', get label(){return uiText("Objeto");} },
  { value: 'QUESTION', get label(){return uiText("Pregunta");} },
  { value: 'REMINDER', get label(){return uiText("Recordatorio");} },
  { value: 'PLOT', get label(){return uiText("Trama");} },
];
@Component({
  selector: 'app-quick-idea-fab',
  standalone: true,
  imports: [AccessibleDialogDirective, CommonModule, ReactiveFormsModule, RouterLink, LucideDynamicIcon],
  template: `<button *ngIf="projectId() && !open()" type="button" class="idea-fab" (click)="open.set(true)" [attr.aria-label]="tr('Capturar idea rápida')">
      <svg [lucideIcon]="quickIdeaIcon" [size]="26" [strokeWidth]="1.9" />
    </button>
    <div class="idea-backdrop" *ngIf="open()" (click)="close()">
      <section class="idea-sheet" role="dialog" aria-modal="true" scrDialog (scrDialogDismiss)="close()" [scrDialogBusy]="saving()" aria-labelledby="quick-idea-title" (click)="$event.stopPropagation()">
        <header>
          <div>
            <p class="eyebrow">{{ tr('Captura global') }}</p>
            <h2 id="quick-idea-title">{{ tr('Idea rápida') }}</h2>
          </div>
          <button type="button" (click)="close()">{{ tr('Cerrar') }}</button>
        </header>
        <form [formGroup]="form" (ngSubmit)="save()">
          <label
            >{{ tr('Tipo') }}<select formControlName="ideaType">
              <option *ngFor="let type of types" [value]="type.value">
                {{ type.label }}
              </option>
            </select></label
          ><label>{{ tr('Título opcional') }}<input formControlName="title" maxlength="160" /></label><label>{{ tr('Idea') }}<textarea formControlName="content" rows="5" maxlength="10000" [placeholder]="tr('Escribe antes de que se escape…')"></textarea></label><label>{{ tr('Imagen opcional') }}<input type="file" accept="image/jpeg,image/png,image/webp" (change)="selectFile($event)" /></label><small *ngIf="file()">{{ file()!.name }}</small>
          <p class="error" *ngIf="error()">{{ tr(error()) }}</p>
          <p class="muted" role="status" *ngIf="status()">{{ tr(status()) }}</p>
          <button class="primary" [disabled]="form.invalid || saving()">
            {{ saving() ? tr('Guardando…') : tr('Guardar idea') }}</button
          ><a [routerLink]="['/projects', projectId(), 'ideas']" (click)="close()">{{ tr('Ver todas las ideas') }}</a>
        </form>
      </section>
    </div>`,
  styles: [
    `
      :host {
        position: relative;
      }
      .idea-fab {
        position: fixed;
        right: 20px;
        bottom: calc(20px + env(safe-area-inset-bottom));
        z-index: 45;
        width: 58px;
        height: 58px; /* Phones put a 60px fixed navigation at the bottom with a higher z-index, so a FAB anchored to the viewport edge is painted over. This component renders outside app-shell, so --scr-shell-nav-offset is not inherited and the clearance is rebuilt from the same tokens. */
        border: 0;
        border-radius: 50%;
        /* Del acento de la paleta, no un amarillo ajeno a ella. */
        background: var(--scr-accent);
        color: var(--scr-text-on-accent);
        font-size: 1.7rem;
        box-shadow: 0 10px 24px -8px color-mix(in srgb, var(--scr-accent) 55%, #000), 0 2px 6px rgba(0,0,0,.35), inset 0 1px 0 rgba(255,255,255,.18);
        transition: transform var(--scr-duration-fast, 160ms) var(--scr-ease, ease-out), box-shadow var(--scr-duration-fast, 160ms) var(--scr-ease, ease-out);
        display: grid;
        place-items: center;
      }
      .idea-fab:hover { transform: translateY(-2px); }
      .idea-fab:active { transform: translateY(0) scale(.97); }
      .idea-backdrop {
        position: fixed;
        inset: 0;
        z-index: 120;
        background: rgba(20, 15, 28, 0.55);
        display: grid;
        align-items: end;
      }
      .idea-sheet{width:min(100%,720px);max-height:calc(90dvh - var(--scr-keyboard-inset, 0px));overflow:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;margin:auto;padding:22px 20px max(22px,env(safe-area-inset-bottom));border-radius:24px 24px 0 0;background:var(--ion-background-color)}
      .idea-sheet header {
        margin-bottom: 8px;
      }
      .idea-sheet header h2 {
        margin: 0.2rem 0;
      }
      .idea-sheet header button {
        border: 0;
        background: transparent;
        color: var(--scr-primary-dark);
        font-weight: var(--scr-weight-bold);
      }
      .idea-sheet select {
        width: 100%;
        min-height: 50px;
        border: 1px solid var(--scr-border);
        border-radius: var(--scr-radius-lg);
        padding: 12px;
        background: var(--scr-surface);
        color: var(--ion-text-color);
      }
      @media (max-width: 767px){.idea-fab{bottom:calc(var(--scr-bottom-nav-height) + var(--scr-safe-bottom) + var(--scr-ad-banner-height, 0px) + var(--scr-space-3))}}
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuickIdeaFabComponent implements OnDestroy {
  readonly tr = uiText;

  readonly quickIdeaIcon = LucideLightbulb;
  readonly types = IDEA_TYPES;
  readonly routeProjectId = signal('');
  readonly projectId = computed(() => this.composer.requestedProjectId() || this.routeProjectId());
  readonly open = this.composer.open;
  readonly saving = signal(false);
  readonly file = signal<File | null>(null);
  readonly error = signal('');
  readonly status = signal('');
  readonly form;
  private subscription: Subscription;
  constructor(
    fb: FormBuilder,
    private readonly router: Router,
    private readonly ideas: QuickIdeaRepository,
    private readonly media: MediaRepository,
    private readonly activity: QuickIdeaActivityService,
    private readonly composer: QuickIdeaComposerService,
  ) {
    this.form = fb.nonNullable.group({
      ideaType: ['GENERAL' as QuickIdeaType],
      title: ['', Validators.maxLength(160)],
      content: ['', [Validators.required, Validators.maxLength(10000)]],
    });
    this.readUrl();
    this.subscription = this.router.events.pipe(filter((event) => event instanceof NavigationEnd)).subscribe(() => this.readUrl());
  }
  ngOnDestroy(): void {
    this.subscription.unsubscribe();
  }
  close(): void {
    if (!this.saving()) {
      this.composer.close();
      this.error.set('');
      this.status.set('');
    }
  }
  selectFile(event: Event): void {
    this.file.set((event.target as HTMLInputElement).files?.item(0) ?? null);
  }
  async save(): Promise<void> {
    const projectId = this.projectId();
    if (!projectId || this.form.invalid || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    this.status.set('');
    try {
      const value = this.form.getRawValue();
      const idea = await this.ideas.create({
        projectId,
        title: value.title,
        content: value.content,
        ideaType: value.ideaType,
      });
      const file = this.file();
      if (file) {
        try {
          const asset = await this.media.upload({
            projectId,
            contextId: idea.id,
            file,
            title: value.title || 'Imagen de idea',
            category: 'REFERENCE',
            altText: value.content.slice(0, 300),
            metadata: { quickIdeaId: idea.id },
          });
          await this.ideas.attachMedia(projectId, idea.id, asset.id);
        } catch (error) {
          this.activity.notify();
          this.form.reset({ ideaType: 'GENERAL', title: '', content: '' });
          this.file.set(null);
          if (error instanceof OfflineMediaUploadQueued) {
            this.status.set(uiText("La idea quedó guardada. {p0}", {p0: (error.message)}));
          } else {
            this.error.set(uiText("La idea quedó guardada, pero la imagen no: {p0}", {p0: (error instanceof MediaValidationError ? error.message : humanError(error))}));
          }
          return;
        }
      }
      this.form.reset({ ideaType: 'GENERAL', title: '', content: '' });
      this.file.set(null);
      this.activity.notify();
      this.open.set(false);
    } catch (error) {
      this.error.set(error instanceof MediaValidationError ? error.message : humanError(error));
    } finally {
      this.saving.set(false);
    }
  }
  private readUrl(): void {
    const match = this.router.url.match(/^\/projects\/([0-9a-f-]{36})(?:\/|$)/i);
    this.routeProjectId.set(match?.[1] ?? '');
    if (!match) this.composer.close();
  }
}
