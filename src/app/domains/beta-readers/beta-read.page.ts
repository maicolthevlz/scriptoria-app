import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { IonContent } from '@ionic/angular/standalone';

import { SupabaseBetaReaderRepository } from '../../data/supabase/supabase-beta-reader.repository';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { BETA_REACTIONS, BetaChapter, BetaReactionKind, readerKey } from './beta-reader.models';

/**
 * What a beta reader sees. The only route in Scriptoria served without a
 * session.
 *
 * Everything here is deliberately small: no account, no install, no app. A
 * friend opens a link on their phone, reads a chapter, and taps how it landed.
 * Asking for anything more is how a beta reader becomes a non-reader.
 */
@Component({
  selector: 'app-beta-read-page',
  standalone: true,
  imports: [IonContent, ScriptoriaIconComponent],
  template: `
    <ion-content [fullscreen]="true">
      <div class="scr-page reader">
        @if (loading()) {
          <p class="state">{{ tr('Abriendo el capítulo…') }}</p>
        } @else if (!chapter()?.found) {
          <div class="gone">
            <app-icon name="lock" size="28" />
            <h1>{{ tr('Este enlace ya no está disponible') }}</h1>
            <p>
              
              {{ tr('Puede que haya caducado o que quien lo compartió lo haya retirado. Pídele uno nuevo.') }}
            </p>
          </div>
        } @else if (chapter(); as work) {
          <header class="head">
            <span class="scr-eyebrow">{{ work.projectTitle }}</span>
            <h1>{{ work.chapterTitle }}</h1>
            @if (work.label) { <p class="label">{{ work.label }}</p> }
          </header>

          @if (!work.paragraphs.length) {
            <!-- Un capítulo se puede compartir antes de escribirlo. Sin esto,
                 el lector ve una cabecera y un vacío, y cree que falló él. -->
            <p class="pending">
              
              {{ tr('Este capítulo todavía está en blanco. Vuelve cuando quien te lo compartió haya escrito algo.') }}
            </p>
          }

          <article>
            @for (paragraph of work.paragraphs; track $index) {
              <section class="para" [attr.data-index]="$index">
                <p>{{ paragraph }}</p>
                <div class="reactions" role="group" [attr.aria-label]="tr('Cómo te llegó el párrafo {p0}', {p0: (($index + 1))})">
                  @for (reaction of reactions; track reaction.kind) {
                    <button
                      type="button"
                      [class.chosen]="chosen($index, reaction.kind)"
                      [attr.aria-pressed]="chosen($index, reaction.kind)"
                      (click)="react($index, reaction.kind)"
                    >
                      <app-icon [name]="reaction.icon" size="14" />
                      <span>{{ reaction.label }}</span>
                    </button>
                  }
                </div>
              </section>
            }
          </article>

          <footer>
            <p>
              
              {{ tr('Estás leyendo un borrador compartido con') }}
              <strong>Scriptoria</strong>{{ tr('. Lo que marques le llega a quien lo escribe, sin tu nombre.') }}
            </p>
          </footer>
        }
      </div>
    </ion-content>
  `,
  styles: [`
    ion-content { flex: 1 1 auto; width: 100%; min-height: 0; }
    .reader { max-width: 34rem; margin-inline: auto; display: grid; gap: var(--scr-space-6); }
    .state { color: var(--scr-text-muted); }
    .pending { margin: 0; padding: var(--scr-space-5); border: 1px dashed var(--scr-border-subtle); border-radius: var(--scr-radius-lg); color: var(--scr-text-muted); font-size: var(--scr-type-small); line-height: var(--scr-leading-normal); }

    .gone { display: grid; justify-items: center; gap: var(--scr-space-3); padding: var(--scr-space-10) 0; text-align: center; color: var(--scr-text-secondary); }
    .gone h1 { margin: 0; font-size: var(--scr-type-title); color: var(--scr-text-primary); }
    .gone p { margin: 0; font-size: var(--scr-type-small); }

    .head h1 { margin: 4px 0 0; font-family: var(--scr-font-editorial); font-size: var(--scr-type-display); }
    .label { margin: 6px 0 0; color: var(--scr-text-muted); font-size: var(--scr-type-micro); }

    article { display: grid; gap: var(--scr-space-6); }
    .para p {
      margin: 0;
      font-family: var(--scr-font-writing);
      font-size: 1.06rem;
      line-height: var(--scr-leading-reading);
    }

    /* The reactions sit quiet until the paragraph is being considered, so the
       reading is not a form to fill in. */
    .reactions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: var(--scr-space-3); opacity: .45; transition: opacity .18s; }
    .para:hover .reactions, .para:focus-within .reactions, .reactions:has(.chosen) { opacity: 1; }
    .reactions button {
      display: inline-flex; align-items: center; gap: 5px;
      min-height: var(--scr-touch-target);
      padding: 6px 11px;
      border: 1px solid var(--scr-border-subtle); border-radius: var(--scr-radius-pill);
      background: transparent; color: var(--scr-text-muted);
      font-size: var(--scr-type-micro);
    }
    .reactions button.chosen {
      border-color: var(--scr-accent);
      background: var(--scr-violet-soft);
      color: var(--scr-accent-contrast);
    }

    footer p { margin: 0; padding-top: var(--scr-space-5); border-top: 1px solid var(--scr-border-subtle); color: var(--scr-text-muted); font-size: var(--scr-type-micro); line-height: var(--scr-leading-normal); }

    @media (pointer: coarse) { .reactions { opacity: 1; } }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BetaReadPage implements OnInit, OnDestroy {
  readonly tr = uiText;

  private readonly route = inject(ActivatedRoute);
  private readonly repository = inject(SupabaseBetaReaderRepository);

  private readonly token = this.route.snapshot.paramMap.get('token') ?? '';
  private reader = '';
  private observer: IntersectionObserver | null = null;
  private furthest = 0;
  private pending = false;

  readonly reactions = BETA_REACTIONS;
  readonly chapter = signal<BetaChapter | null>(null);
  readonly loading = signal(true);
  private readonly marks = signal<ReadonlySet<string>>(new Set());

  async ngOnInit(): Promise<void> {
    if (typeof localStorage !== 'undefined') this.reader = readerKey(localStorage);
    try {
      this.chapter.set(await this.repository.readChapter(this.token));
    } catch {
      this.chapter.set(null);
    } finally {
      this.loading.set(false);
    }
    queueMicrotask(() => this.watchProgress());
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
    // One last write on the way out: the furthest paragraph is the whole
    // measurement, and a reader who closes the tab is exactly the case that
    // matters most.
    void this.flushProgress();
  }

  chosen(paragraph: number, kind: BetaReactionKind): boolean {
    return this.marks().has(`${paragraph}:${kind}`);
  }

  async react(paragraph: number, kind: BetaReactionKind): Promise<void> {
    const key = `${paragraph}:${kind}`;
    if (this.marks().has(key)) return;
    // Marked immediately. A reaction that waits for the network feels broken,
    // and the server de-duplicates anyway.
    this.marks.set(new Set([...this.marks(), key]));
    await this.repository.react(this.token, paragraph, kind, this.reader);
  }

  /**
   * Records the furthest paragraph actually brought into view.
   *
   * Scroll position would over-report — a fast flick to the bottom is not
   * reading — so this counts a paragraph only once it has been on screen.
   */
  private watchProgress(): void {
    if (typeof IntersectionObserver === 'undefined') return;
    const paragraphs = Array.from(document.querySelectorAll<HTMLElement>('.para'));
    if (!paragraphs.length) return;

    this.observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const index = Number((entry.target as HTMLElement).dataset['index'] ?? 0);
        if (index > this.furthest) {
          this.furthest = index;
          this.schedule();
        }
      }
    }, { threshold: 0.6 });

    for (const paragraph of paragraphs) this.observer.observe(paragraph);
  }

  /** Batched: a reader scrolling past twenty paragraphs is one write, not twenty. */
  private schedule(): void {
    if (this.pending) return;
    this.pending = true;
    setTimeout(() => { this.pending = false; void this.flushProgress(); }, 4000);
  }

  private async flushProgress(): Promise<void> {
    const total = this.chapter()?.paragraphs.length ?? 0;
    if (!total || !this.reader) return;
    await this.repository.recordProgress(this.token, this.furthest, total, this.reader);
  }
}
