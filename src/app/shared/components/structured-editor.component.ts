import {uiText} from '../i18n/ui-locale';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
  signal,
} from '@angular/core';
import { Editor, JSONContent } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import {closeHistory} from '@tiptap/pm/history';
import {prepareRichReplacement,selectedReplacementRanges,type ReplaceRequest,type RichReplacePreview} from '../../domains/documents/rich-replace-preview';

import { StructuredContent } from '../../domains/documents/document.models';
import { PerformanceTelemetryService } from '../../core/performance-telemetry.service';
import {
  EntityReferenceNode,
  NarrativeReferenceMark,
  ProjectTagNode,
} from '../../domains/writing-surface/writing-surface.nodes';
import { TextChunk, findTextRanges } from '../../domains/writing-surface/text-ranges';
import {mapAnnotationAnchors,type AnnotationAnchor} from '../../domains/writing-surface/annotation-anchors';
import {createSmartMentionExtension,smartMentionKey,type SmartMentionActivation} from '../../domains/writing-surface/smart-mention.plugin';
import type {ReferenceCandidate} from '../../domains/writing-surface/writing-surface.models';
import {
  SuggestionState,
  createSuggestionExtension,
  dismissSuggestion,
} from '../../domains/writing-surface/suggestion.plugin';

export interface StructuredEditorChange {
  contentJson: StructuredContent;
  plainText: string;
}

export interface StructuredEditorSelection {
  from: number;
  to: number;
  quotedText: string;
}

@Component({
  selector: 'app-structured-editor',
  standalone: true,
  template: `
    <section
      class="editor-shell"
      [class.minimal]="minimal"
      [class.typewriter]="typewriterMode"
      [class.editor-focused]="focused()"
    >
      @if (!minimal) {
        <div class="toolbar" (keydown)="toolbarKeydown($event)" role="toolbar" [attr.aria-label]="tr('Formato del manuscrito')">
          <button type="button" [title]="tr('Negrita')" [attr.aria-label]="tr('Negrita')" tabindex="0" [disabled]="readOnly" [attr.aria-pressed]="active('bold')" [class.active]="active('bold')" (click)="command('bold')"><strong>N</strong></button>
          <button type="button" [title]="tr('Cursiva')" [attr.aria-label]="tr('Cursiva')" tabindex="-1" [disabled]="readOnly" [attr.aria-pressed]="active('italic')" [class.active]="active('italic')" (click)="command('italic')"><em>C</em></button>
          <button type="button" [title]="tr('Subrayado')" [attr.aria-label]="tr('Subrayado')" tabindex="-1" [disabled]="readOnly" [attr.aria-pressed]="active('underline')" [class.active]="active('underline')" (click)="command('underline')"><u>S</u></button>
          <button type="button" [title]="tr('Título 1')" [attr.aria-label]="tr('Título 1')" tabindex="-1" [disabled]="readOnly" [attr.aria-pressed]="active('heading', {level: 1})" [class.active]="active('heading', { level: 1 })" (click)="command('h1')">T1</button>
          <button type="button" [title]="tr('Título 2')" [attr.aria-label]="tr('Título 2')" tabindex="-1" [disabled]="readOnly" [attr.aria-pressed]="active('heading', {level: 2})" [class.active]="active('heading', { level: 2 })" (click)="command('h2')">T2</button>
          <button type="button" [title]="tr('Lista')" [attr.aria-label]="tr('Lista')" tabindex="-1" [disabled]="readOnly" [attr.aria-pressed]="active('bulletList')" [class.active]="active('bulletList')" (click)="command('bullet')">{{ tr('• Lista') }}</button>
          <button type="button" [title]="tr('Lista numerada')" [attr.aria-label]="tr('Lista numerada')" tabindex="-1" [disabled]="readOnly" [attr.aria-pressed]="active('orderedList')" [class.active]="active('orderedList')" (click)="command('ordered')">{{ tr('1. Lista') }}</button>
          <button type="button" [title]="tr('Cita')" [attr.aria-label]="tr('Cita')" tabindex="-1" [disabled]="readOnly" [attr.aria-pressed]="active('blockquote')" [class.active]="active('blockquote')" (click)="command('quote')">{{ tr('“ Cita') }}</button>
          <button type="button" [title]="tr('Separador')" [attr.aria-label]="tr('Separador')" tabindex="-1" [disabled]="readOnly" (click)="command('rule')">—</button>
          <button type="button" [title]="tr('Enlace')" [attr.aria-label]="tr('Enlace')" tabindex="-1" [disabled]="readOnly" [attr.aria-pressed]="active('link')" [class.active]="active('link')" (click)="setLink()">{{ tr('Enlace') }}</button>
          <button type="button" [title]="tr('Deshacer')" [attr.aria-label]="tr('Deshacer')" tabindex="-1" [disabled]="readOnly || !canHistory('undo')" (click)="command('undo')">↶</button>
          <button type="button" [title]="tr('Rehacer')" [attr.aria-label]="tr('Rehacer')" tabindex="-1" [disabled]="readOnly || !canHistory('redo')" (click)="command('redo')">↷</button>
        </div>
      }
      <div #editorHost class="editor-host"></div>
    </section>
  `,
  styles: [`
    /* ═══════════════════════════════════════════════════════════════
       The manuscript surface. This is the quietest thing in Scriptoria:
       no card, no border, no shadow — the page IS the background, so
       nothing frames the prose. Source Serif 4 and a comfortable
       measure do the work; the chrome only appears when asked for.
       ═══════════════════════════════════════════════════════════════ */

    :host {
      display: block;
      --manuscript-edge: color-mix(in srgb, var(--scr-border-subtle) 78%, transparent);
      --manuscript-bloom: color-mix(in srgb, var(--scr-accent) 8%, transparent);
    }

    .editor-shell {
      position: relative;
      isolation: isolate;
      background: transparent;
    }

    .editor-shell::before {
      content: '';
      position: absolute;
      z-index: -1;
      top: 0;
      bottom: 0;
      left: 50%;
      display: none;
      width: min(100%, calc(var(--scr-reading-width) + 72px));
      border-inline: 1px solid var(--manuscript-edge);
      background:
        linear-gradient(90deg, color-mix(in srgb, var(--scr-panel-bg) 52%, transparent), transparent 10% 90%, color-mix(in srgb, var(--scr-panel-bg) 52%, transparent)),
        color-mix(in srgb, var(--scr-panel-bg) 14%, transparent);
      box-shadow:
        0 34px 88px color-mix(in srgb, var(--scr-app-bg) 54%, transparent),
        0 0 76px var(--manuscript-bloom);
      opacity: .74;
      transform: translateX(-50%);
      transition:
        opacity 420ms var(--scr-ease),
        box-shadow 420ms var(--scr-ease),
        width 420ms var(--scr-ease);
    }

    :host-context(.writer-mode) .editor-shell::before {
      display: block;
      animation: manuscript-page-enter 680ms 150ms cubic-bezier(.18, .76, .22, 1) both;
    }

    :host-context(.writer-mode) .editor-shell.editor-focused::before {
      opacity: .92;
      box-shadow:
        0 42px 110px color-mix(in srgb, var(--scr-app-bg) 62%, transparent),
        0 0 96px color-mix(in srgb, var(--scr-accent) 11%, transparent);
    }

    :host-context(.focus-mode) .editor-shell::before {
      width: min(100%, calc(var(--scr-reading-width) + 104px));
      opacity: .58;
      border-inline-color: color-mix(in srgb, var(--scr-border-subtle) 44%, transparent);
      box-shadow: 0 40px 120px color-mix(in srgb, var(--scr-app-bg) 58%, transparent);
    }

    /* Format bar: sticky, hairline, no filled surface competing with the page. */
    .toolbar {
      position: sticky;
      top: 0;
      z-index: 5;
      display: flex;
      gap: 2px;
      width: min(100%, var(--scr-reading-width));
      margin-inline: auto;
      padding: var(--scr-space-2) 0;
      border-bottom: 1px solid var(--scr-divider);
      background: var(--scr-topbar-bg);
      backdrop-filter: var(--scr-glass-blur);
      overflow-x: auto;
      scrollbar-width: none;
      transition:
        opacity var(--scr-duration-normal) var(--scr-ease),
        transform var(--scr-duration-normal) var(--scr-ease),
        border-color var(--scr-duration-normal) var(--scr-ease);
    }

    :host-context(.writer-mode) .toolbar {
      top: 54px;
      z-index: 7;
      border-bottom-color: color-mix(in srgb, var(--scr-accent) 18%, var(--scr-divider));
      background: color-mix(in srgb, var(--scr-topbar-bg) 82%, transparent);
      box-shadow: 0 14px 28px color-mix(in srgb, var(--scr-app-bg) 34%, transparent);
      opacity: .48;
      transform: translateY(-3px);
    }

    :host-context(.writer-mode) .editor-shell:hover .toolbar,
    :host-context(.writer-mode) .editor-shell:focus-within .toolbar {
      opacity: 1;
      transform: none;
    }

    .toolbar::-webkit-scrollbar { display: none; }

    .toolbar button {
      flex: none;
      min-height: 34px;
      padding: 5px 10px;
      border: 1px solid transparent;
      border-radius: var(--scr-radius-xs);
      background: transparent;
      color: var(--scr-text-muted);
      font-family: var(--scr-font-body);
      font-size: var(--scr-type-micro);
      font-weight: var(--scr-weight-semibold);
      white-space: nowrap;
      transition:
        color var(--scr-duration-fast) var(--scr-ease),
        background var(--scr-duration-fast) var(--scr-ease),
        transform var(--scr-duration-fast) var(--scr-ease);
    }

    .toolbar button:hover {
      background: var(--scr-panel-hover);
      color: var(--scr-text-primary);
      transform: translateY(-1px);
    }

    .toolbar button.active {
      background: var(--scr-violet-soft);
      color: var(--scr-accent-contrast);
    }

    .editor-host {
      position: relative;
      z-index: 1;
      min-height: 52dvh;
    }

    /* ── The page itself ──────────────────────────────────────────── */

    :host ::ng-deep .tiptap {
      width: min(100%, var(--scr-reading-width));
      min-height: 52dvh;
      margin-inline: auto;
      padding: clamp(24px, 5dvh, 56px) clamp(4px, 2vw, 16px);
      outline: none;
      caret-color: var(--scr-accent);
      color: var(--scr-text-primary);
      font-family: var(--scr-editor-font);
      font-size: 1.06rem;
      line-height: var(--scr-editor-line-height);
      /* Ligatures and old-style figures — this is a manuscript, not a form. */
      font-variant-numeric: oldstyle-nums;
      hanging-punctuation: first last;
      text-rendering: optimizeLegibility;
      transition:
        color var(--scr-duration-normal) var(--scr-ease),
        opacity var(--scr-duration-normal) var(--scr-ease);
    }

    :host-context(.writer-mode) ::ng-deep .tiptap {
      min-height: 62dvh;
      padding-block: clamp(40px, 7dvh, 76px) clamp(96px, 18dvh, 190px);
    }

    :host-context(.writer-mode) ::ng-deep .tiptap:not(:focus) {
      opacity: .92;
    }

    :host-context(.writer-mode) ::ng-deep .tiptap:focus {
      opacity: 1;
    }

    :host ::ng-deep .tiptap > * + * { margin-top: .9em; }

    /* References and tags read as part of the prose, not as widgets. A writer
       should see a coloured word, not a chip that interrupts the line. */
    :host ::ng-deep .scr-reference,
    :host ::ng-deep .scr-tag {
      display: inline;
      padding: .05em .18em;
      margin: 0 -.02em;
      border-radius: .28em;
      cursor: pointer;
      white-space: nowrap;
      transition: background-color .12s ease;
    }
    :host ::ng-deep .scr-reference {
      color: var(--scr-accent, #7257B8);
      background: color-mix(in srgb, var(--scr-accent, #7257B8) 10%, transparent);
      font-weight: 500;
    }
    :host ::ng-deep .scr-tag {
      color: var(--scr-info);
      background: color-mix(in srgb, var(--scr-info) 12%, transparent);
      font-size: .94em;
    }
    :host ::ng-deep .scr-reference:hover,
    :host ::ng-deep .scr-tag:hover {
      background: color-mix(in srgb, currentColor 20%, transparent);
    }
    :host ::ng-deep .scr-reference.ProseMirror-selectednode,
    :host ::ng-deep .scr-tag.ProseMirror-selectednode {
      outline: 2px solid currentColor;
      outline-offset: 1px;
    }

    /* Focus mode: more air above and below, nothing else changes. */
    :host ::ng-deep .minimal .tiptap {
      min-height: 74dvh;
      padding-block: 10dvh;
    }

    /* Typewriter: room below so the active line can sit centred. */
    :host ::ng-deep .typewriter .tiptap { padding-bottom: 42dvh; }

    :host-context(.writer-mode) ::ng-deep .typewriter .tiptap {
      padding-bottom: 48dvh;
      scroll-margin-block: 36dvh;
    }

    :host-context(.focus-mode) ::ng-deep .minimal .tiptap {
      min-height: 80dvh;
      padding-top: 13dvh;
      font-size: clamp(1.08rem, 1.2vw, 1.18rem);
      line-height: max(var(--scr-editor-line-height), 1.82);
    }

    :host ::ng-deep .tiptap h1,
    :host ::ng-deep .tiptap h2,
    :host ::ng-deep .tiptap h3 {
      margin-top: 1.9em;
      font-family: var(--scr-font-display);
      font-weight: var(--scr-weight-semibold);
      line-height: 1.22;
      letter-spacing: var(--scr-tracking-display);
      text-wrap: balance;
    }

    :host ::ng-deep .tiptap h1 { font-size: 1.85rem; }
    :host ::ng-deep .tiptap h2 { font-size: 1.45rem; }
    :host ::ng-deep .tiptap h3 { font-size: 1.16rem; }

    :host ::ng-deep .tiptap p:empty::after {
      content: '';
      display: inline-block;
    }

    :host ::ng-deep .tiptap blockquote {
      margin: 1.5em 0;
      padding-left: 1.15em;
      border-left: 2px solid var(--scr-violet-strong);
      color: var(--scr-text-secondary);
      font-style: italic;
    }

    :host ::ng-deep .tiptap ul,
    :host ::ng-deep .tiptap ol { padding-left: 1.4em; }
    :host ::ng-deep .tiptap li + li { margin-top: .35em; }

    /* Scene break, set as an ornament rather than a rule across the page. */
    :host ::ng-deep .tiptap hr {
      position: relative;
      height: 0;
      margin: 2.6em auto;
      border: 0;
    }

    :host ::ng-deep .tiptap hr::after {
      content: '❖';
      display: block;
      color: var(--scr-text-muted);
      font-size: .8rem;
      text-align: center;
    }

    :host ::ng-deep .tiptap a {
      color: var(--scr-accent-contrast);
      text-decoration-color: var(--scr-violet-strong);
      text-underline-offset: 3px;
    }

    :host ::ng-deep .tiptap strong { font-weight: var(--scr-weight-semibold); }

    :host-context(.writer-mode) ::ng-deep .tiptap p,
    :host-context(.writer-mode) ::ng-deep .tiptap li,
    :host-context(.writer-mode) ::ng-deep .tiptap blockquote {
      transition:
        color 320ms var(--scr-ease),
        opacity 320ms var(--scr-ease);
    }

    :host-context(.writer-mode) .editor-shell.editor-focused {
      --manuscript-edge: color-mix(in srgb, var(--scr-accent) 20%, transparent);
      --manuscript-bloom: color-mix(in srgb, var(--scr-accent) 12%, transparent);
    }

    :host ::ng-deep .tiptap::selection,
    :host ::ng-deep .tiptap ::selection {
      background: var(--scr-violet-soft-hover);
    }

    @media (max-width: 680px) {
      :host-context(.writer-mode) .toolbar {
        top: 82px;
        width: calc(100% + 4px);
        margin-left: -2px;
        padding-inline: 2px;
        opacity: .76;
      }

      :host-context(.writer-mode) .editor-shell::before {
        width: calc(100% + 6px);
        border-inline-color: color-mix(in srgb, var(--scr-border-subtle) 46%, transparent);
        box-shadow: 0 24px 60px color-mix(in srgb, var(--scr-app-bg) 42%, transparent);
      }

      :host ::ng-deep .tiptap {
        font-size: 1.02rem;
        padding-block: clamp(16px, 3dvh, 28px);
      }

      :host ::ng-deep .minimal .tiptap { padding-block: 6dvh; }

      :host-context(.writer-mode) ::ng-deep .tiptap {
        min-height: 66dvh;
        padding: clamp(30px, 5dvh, 48px) 8px 32dvh;
      }

      :host-context(.focus-mode) ::ng-deep .minimal .tiptap {
        min-height: 84dvh;
        padding: 10dvh 6px 38dvh;
      }
    }

    @keyframes manuscript-page-enter {
      from { opacity: 0; transform: translateX(-50%) translateY(18px) scale(.985); }
      to { opacity: .74; transform: translateX(-50%); }
    }

    @media (prefers-reduced-motion: reduce) {
      .editor-shell,
      .editor-shell::before,
      .toolbar,
      .toolbar button,
      :host ::ng-deep .tiptap,
      :host ::ng-deep .tiptap * {
        scroll-behavior: auto !important;
        animation: none !important;
        transition-duration: .01ms !important;
        transition-delay: 0ms !important;
      }
    }

    :host-context(html[data-reduce-motion='true']) .editor-shell,
    :host-context(html[data-reduce-motion='true']) .editor-shell::before,
    :host-context(html[data-reduce-motion='true']) .toolbar,
    :host-context(html[data-reduce-motion='true']) .toolbar button,
    :host-context(html[data-reduce-motion='true']) ::ng-deep .tiptap,
    :host-context(html[data-reduce-motion='true']) ::ng-deep .tiptap * {
      scroll-behavior: auto !important;
      animation: none !important;
      transition-duration: .01ms !important;
      transition-delay: 0ms !important;
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StructuredEditorComponent implements AfterViewInit, OnChanges, OnDestroy {
  readonly tr = uiText;

  @ViewChild('editorHost', { static: true }) host!: ElementRef<HTMLElement>;
  @Input() content: StructuredContent = { type: 'doc', content: [{ type: 'paragraph' }] };
  @Input() minimal = false;
  @Input() readOnly = false;
  @Input() typewriterMode = false;
  @Input() smartCandidates:readonly ReferenceCandidate[]=[];
  @Input() smartReferencesEnabled=false;
  @Input() universeAutocomplete=false;
  @Input() ignoredSmartForms:readonly string[]=[];
  @Output() readonly mentionActivated=new EventEmitter<SmartMentionActivation>();
  @Output() readonly selectionChanged=new EventEmitter<StructuredEditorSelection|null>();
  @Output() readonly contentChange = new EventEmitter<StructuredEditorChange>();
  @Output() readonly activity = new EventEmitter<void>();
  /** Null when no `@` / `/` / `#` query is open. */
  @Output() readonly suggestionChange = new EventEmitter<SuggestionState | null>();
  /**
   * Navigation keys while the menu is open. The host answers `true` when it
   * consumed the key, which stops the editor from also acting on it.
   */
  @Output() readonly suggestionKey = new EventEmitter<{
    event: KeyboardEvent;
    handled: { value: boolean };
  }>();

  readonly revision = signal(0);
  readonly focused = signal(false);

  private editor?: Editor;
  private viewReady = false;
  private animationFrameId?: number;
  private snapshotTimer?: ReturnType<typeof setTimeout>;
  @Input() anchoredAnnotations:readonly AnnotationAnchor[]=[];
  @Output() readonly annotationsMapped=new EventEmitter<readonly AnnotationAnchor[]>();
  private annotationInput:readonly AnnotationAnchor[]|undefined;
  private mappedAnnotations:AnnotationAnchor[]=[];
  private replacingInputContent=false;

  constructor(private readonly telemetry: PerformanceTelemetryService) {}

  ngAfterViewInit(): void {
    this.editor = new Editor({
      editable: !this.readOnly,
      editorProps: {attributes: {role: 'textbox', 'aria-label': uiText('Manuscrito'), 'aria-multiline': 'true', 'aria-readonly': String(this.readOnly), tabindex: '0'}},
      element: this.host.nativeElement,
      extensions: [
        StarterKit.configure({
          heading: { levels: [1, 2, 3] },
          link: { openOnClick: false, autolink: true },
        }),
        EntityReferenceNode,
        NarrativeReferenceMark,
        ProjectTagNode,
        createSmartMentionExtension({enabled:()=>this.smartReferencesEnabled,candidates:()=>this.smartCandidates,ignored:()=>this.ignoredSmartForms,activate:mention=>this.mentionActivated.emit(mention)}),
        createSuggestionExtension({
          allowPlainCompletion:()=>this.universeAutocomplete,
          onUpdate: state => this.suggestionChange.emit(state),
          onKeyDown: event => {
            const handled = { value: false };
            this.suggestionKey.emit({ event, handled });
            return handled.value;
          },
        }),
      ],
      content: this.content as JSONContent,
      onTransaction:({transaction})=>{
        if(!transaction.docChanged||this.replacingInputContent)return;
        if(this.anchoredAnnotations!==this.annotationInput){this.annotationInput=this.anchoredAnnotations;this.mappedAnnotations=[...this.anchoredAnnotations];}
        if(!this.mappedAnnotations.length)return;
        this.mappedAnnotations=mapAnnotationAnchors(this.mappedAnnotations,transaction);this.annotationsMapped.emit(this.mappedAnnotations);
      },
      onUpdate: ({ editor }) => {
        this.revision.update(value => value + 1);
        this.activity.emit();
        this.scheduleSnapshot(editor);
        this.centerSelection();
      },
      onSelectionUpdate: () => {
        this.revision.update(value => value + 1);
        this.activity.emit();
        this.centerSelection();
        this.selectionChanged.emit(this.selectionExcerpt());
      },
      onFocus: () => this.focused.set(true),
      onBlur: () => {
        this.flushPendingChange();
        this.focused.set(false);
      },
    });
    this.viewReady = true;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['readOnly']) {
      this.editor?.setEditable(!this.readOnly, false);
      this.editor?.view?.dom.setAttribute('aria-readonly', String(this.readOnly));
    }
    if (this.viewReady && changes['content'] && !changes['content'].firstChange) {
      this.replacingInputContent=true;
      try{this.editor?.commands.setContent(this.content as JSONContent, { emitUpdate: false });}finally{this.replacingInputContent=false;}
    }
    if(this.viewReady&&(changes['smartCandidates']||changes['smartReferencesEnabled']||changes['ignoredSmartForms']))this.editor?.view.dispatch(this.editor.state.tr.setMeta(smartMentionKey,'refresh').setMeta('addToHistory',false));
  }

  ngOnDestroy(): void {
    this.flushPendingChange();
    clearTimeout(this.snapshotTimer);
    if (this.animationFrameId !== undefined) cancelAnimationFrame(this.animationFrameId);
    this.editor?.destroy();
    this.editor = undefined;
  }

  active(name: string, attributes?: Record<string, unknown>): boolean {
    this.revision();
    return this.editor?.isActive(name, attributes) ?? false;
  }

  toolbarKeydown(event: KeyboardEvent): void {
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
    const toolbar=(event.currentTarget as HTMLElement),buttons=Array.from(toolbar.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
    const index=buttons.indexOf(event.target as HTMLButtonElement);if(index<0)return;
    event.preventDefault();const direction=getComputedStyle(toolbar).direction==='rtl'?-1:1;
    const next=event.key==='Home'?0:event.key==='End'?buttons.length-1:(index+(event.key==='ArrowRight'?direction:-direction)+buttons.length)%buttons.length;
    buttons.forEach((button,i)=>button.tabIndex=i===next?0:-1);buttons[next].focus();
  }

  canHistory(action:'undo'|'redo'):boolean {
    this.revision();return this.editor?.can()[action]()??false;
  }

  command(name: string): void {
    if (this.readOnly) return;
    const editor = this.editor;
    if (!editor) return;
    const chain = editor.chain().focus();
    if (name === 'bold') chain.toggleBold().run();
    else if (name === 'italic') chain.toggleItalic().run();
    else if (name === 'underline') chain.toggleUnderline().run();
    else if (name === 'h1') chain.toggleHeading({ level: 1 }).run();
    else if (name === 'h2') chain.toggleHeading({ level: 2 }).run();
    else if (name === 'bullet') chain.toggleBulletList().run();
    else if (name === 'ordered') chain.toggleOrderedList().run();
    else if (name === 'quote') chain.toggleBlockquote().run();
    else if (name === 'rule') chain.setHorizontalRule().run();
    else if (name === 'undo') chain.undo().run();
    else if (name === 'redo') chain.redo().run();
    this.revision.update(value => value + 1);
  }

  setLink(): void {
    if (this.readOnly) return;
    const editor = this.editor;
    if (!editor) return;
    const previous = editor.getAttributes('link')['href'] as string | undefined;
    const href = prompt(uiText("Dirección del enlace"), previous ?? 'https://');
    if (href === null) return;
    if (!href.trim()) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      return;
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href: href.trim() }).run();
  }

  /**
   * Inserta prosa dictada en el cursor, con sus referencias ya resueltas.
   *
   * Todo va en una sola cadena por el mismo motivo que `insertReference`: una
   * frase dictada es un gesto, y deshacerla debe costar un `Ctrl+Z`, no
   * catorce. Sin esto, cada palabra sería un paso del historial.
   */
  insertDictated(
    segments: readonly { text: string; reference?: { entityId: string; typeKey: string } }[],
  ): void {
    if (this.readOnly) return;
    const editor = this.editor;
    if (!editor || !segments.length) return;

    // Anotado a mano: `flatMap` infiere la union de ambas ramas y TipTap
    // espera un unico tipo de nodo.
    const content: Record<string, unknown>[] = [];
    for (const segment of segments) {
      if (segment.reference) {
        content.push({
          type: 'entityReference',
          attrs: {
            entityId: segment.reference.entityId,
            typeKey: segment.reference.typeKey,
            label: segment.text,
          },
        });
      } else if (segment.text) {
        content.push({ type: 'text', text: segment.text });
      }
    }
    if (!content.length) return;

    // Un espacio final, igual que en `insertReference`: si la frase termina en
    // referencia, el cursor queda pegado al átomo y la siguiente pulsación
    // abriría el menú de `@`.
    if (segments.at(-1)?.reference) content.push({ type: 'text', text: ' ' });

    editor.chain().focus().insertContent(content).run();
  }

  /**
   * Convierte en referencia cada aparición de esas formas en el documento.
   *
   * De atrás hacia delante, y ese detalle es el que lo hace correcto: cada
   * sustitución cambia las posiciones de todo lo que viene después, así que
   * recorrer en orden natural dejaría las siguientes apuntando a un sitio
   * equivocado. Yendo del final al principio, lo ya procesado queda detrás.
   *
   * Todo en una transacción: enlazar doce menciones es un gesto del escritor y
   * deshacerlo debe costarle un `Ctrl+Z`.
   */
  linkAllOccurrences(
    forms: readonly string[],
    attrs: { entityId: string; typeKey: string; label: string },
  ): void {
    if (this.readOnly) return;
    const editor = this.editor;
    if (!editor || !forms.length) return;

    // Las posiciones las calcula `text-ranges.ts`, que es donde se puede
    // probar sin un documento delante: un desplazamiento mal sumado no da un
    // error, parte una palabra por la mitad.
    const chunks: TextChunk[] = [];
    editor.state.doc.descendants((node, position) => {
      if (node.isText && node.text) chunks.push({ at: position, text: node.text });
      return true;
    });

    const hits = findTextRanges(chunks, forms);
    if (!hits.length) return;

    const chain = editor.chain().focus();
    for (const hit of hits) {
      chain.insertContentAt({ from: hit.from, to: hit.to }, [{ type: 'entityReference', attrs }]);
    }
    chain.run();
  }

  selectionExcerpt(): StructuredEditorSelection | null {
    const editor = this.editor;
    if (!editor) return null;
    const { from, to } = editor.state.selection;
    if (from === to) return null;
    const quotedText = editor.state.doc.textBetween(from, to, ' ').trim();
    return quotedText
      ? { from, to, quotedText: quotedText.slice(0, 1000) }
      : null;
  }

  focusEditor(): void {
    this.editor?.commands.focus();
  }
  findNarrativeReference(entityId:string,literal:string):{from:number;to:number;matched:string;typeKey:string;rect:{left:number;top:number;bottom:number}}|null {
    const editor=this.editor;if(!editor)return null;let result:{from:number;to:number;matched:string;typeKey:string}|null=null;
    editor.state.doc.descendants((node,pos)=>{if(result)return false;const mark=node.marks.find(item=>item.type.name==='narrativeReference'&&item.attrs['entityId']===entityId);if(mark&&node.text===literal)result={from:pos,to:pos+node.nodeSize,matched:literal,typeKey:String(mark.attrs['typeKey']??'OBJECT')};if(node.type.name==='entityReference'&&node.attrs['entityId']===entityId&&node.attrs['label']===literal)result={from:pos,to:pos+node.nodeSize,matched:'@'+literal,typeKey:String(node.attrs['typeKey']??'OBJECT')};return !result;});
    const found=result as {from:number;to:number;matched:string;typeKey:string}|null;if(!found)return null;editor.chain().focus().setTextSelection(found).scrollIntoView().run();const rect=editor.view.coordsAtPos(found.from);return {...found,rect:{left:rect.left,top:rect.top,bottom:rect.bottom}};
  }
  reorderNarrativeBlocks(expectedJson:string,order:readonly number[]):boolean {
    if(this.readOnly)return false;
    const editor=this.editor;if(!editor||expectedJson.length>200_000)return false;
    this.flushPendingChange();const current=editor.getJSON(),blocks=current.content;
    if(JSON.stringify(current)!==expectedJson||!blocks||blocks.length<2||blocks.length>60||order.length!==blocks.length||new Set(order).size!==blocks.length||!order.every(index=>Number.isInteger(index)&&index>=0&&index<blocks.length))return false;
    const next={...current,content:order.map(index=>blocks[index])};
    // One ordinary editor transaction: undo, autosave, references and versions
    // follow the established path. Never flatten rich blocks to plain text.
    return editor.commands.setContent(next,{emitUpdate:true});
  }
  linkNarrativeRange(range:{from:number;to:number},attrs:{entityId:string;typeKey:string}):boolean {
    if(this.readOnly)return false;
    const editor=this.editor;if(!editor||range.from<0||range.to>editor.state.doc.content.size||range.to<=range.from)return false;
    return editor.chain().focus().setTextSelection(range).setMark('narrativeReference',attrs).run();
  }
  autocompleteNarrativeRange(range:{from:number;to:number},attrs:{entityId:string;typeKey:string;label:string}):void {
    if(this.readOnly)return;
    this.editor?.chain().focus().insertContentAt(range,[{type:'text',text:attrs.label,marks:[{type:'narrativeReference',attrs:{entityId:attrs.entityId,typeKey:attrs.typeKey}}]},{type:'text',text:' '}]).run();
  }
  unlinkNarrativeRange(range:{from:number;to:number}):void {
    if(this.readOnly)return;
    const editor=this.editor;if(!editor)return;
    const node=editor.state.doc.nodeAt(range.from);
    if(node?.type.name==='entityReference'){this.replaceRange(range.from,range.from+node.nodeSize,`@${node.attrs['label']??''}`);return;}
    editor.chain().focus().setTextSelection(range).unsetMark('narrativeReference').run();
  }
  textInRange(range:{from:number;to:number}):string {
    const doc=this.editor?.state.doc;if(!doc||range.from<0||range.to>doc.content.size||range.to<range.from)return '';
    return doc.textBetween(range.from,range.to,'\n','\ufffc');
  }
  jumpToAnnotation(note:{from:number;to:number;quote:string;detached?:boolean}):boolean {
    const editor=this.editor;if(!editor)return false;
    if(!note.detached&&this.textInRange(note)===note.quote){editor.chain().focus().setTextSelection(note).scrollIntoView().run();return true;}
    const chunks:TextChunk[]=[];editor.state.doc.descendants((node,pos)=>{if(node.isText&&node.text)chunks.push({text:node.text,at:pos});});
    const matches=findTextRanges(chunks,[note.quote]);
    if(matches.length!==1)return false;
    editor.chain().focus().setTextSelection(matches[0]).scrollIntoView().run();return true;
  }

  /**
   * Makes an explicit save observe the final keystroke even when the regular
   * snapshot is still inside its short coalescing window.
   */
  flushPendingChange(): void {
    if (this.snapshotTimer === undefined) return;
    clearTimeout(this.snapshotTimer);
    this.snapshotTimer = undefined;
    this.emitSnapshot();
  }

  /**
   * Swaps the `@…` the writer typed for a real reference node.
   *
   * The trailing space matters: without it the caret stays glued to an atom
   * and the next keystroke re-opens the menu. `insertContentAt` with an
   * explicit range also keeps this a single undo step.
   */
  insertReference(range: { from: number; to: number }, attrs: {
    entityId: string;
    typeKey: string;
    label: string;
  }): void {
    if(this.readOnly)return;
    const editor = this.editor;
    if (!editor) return;
    editor.chain().focus().insertContentAt(range, [
      { type: 'entityReference', attrs },
      { type: 'text', text: ' ' },
    ]).run();
    this.revision.update(value => value + 1);
  }

  insertTag(range: { from: number; to: number }, attrs: { slug: string; label: string }): void {
    if(this.readOnly)return;
    const editor = this.editor;
    if (!editor) return;
    editor.chain().focus().insertContentAt(range, [
      { type: 'projectTag', attrs },
      { type: 'text', text: ' ' },
    ]).run();
    this.revision.update(value => value + 1);
  }

  /** Removes the `/query` the writer typed, before running the command. */
  clearRange(range: { from: number; to: number }): void {
    if(this.readOnly)return;
    const editor = this.editor;
    if (!editor) return;
    editor.chain().focus().deleteRange(range).run();
    this.revision.update(value => value + 1);
  }

  insertDivider(range: { from: number; to: number }): void {
    if(this.readOnly)return;
    const editor = this.editor;
    if (!editor) return;
    editor.chain().focus().deleteRange(range).setHorizontalRule().run();
    this.revision.update(value => value + 1);
  }

  /** Closes the menu without waiting for the next document change. */
  dismissSuggestions(): void {
    if (this.editor) dismissSuggestion(this.editor.view);
  }

  replaceRange(from: number, to: number, replacement: string): void {
    if(this.readOnly)return;
    const editor = this.editor;
    if (!editor || !Number.isFinite(from) || !Number.isFinite(to) || to < from) return;
    // External suggestions are plain prose, never trusted HTML. A transaction
    // text node keeps model output such as `<em>` literal instead of letting it
    // become markup inside the manuscript.
    editor.view.dispatch(editor.state.tr.insertText(replacement, from, to));
    editor.commands.focus();
    this.revision.update(value => value + 1);
  }

  /** One undoable rich-text transaction. Atom references and node structure survive. */
  previewReplacement(request:ReplaceRequest):RichReplacePreview|null {
    return this.editor?prepareRichReplacement(this.editor.state.doc,request):null;
  }
  applyReplacementPreview(preview:RichReplacePreview,indices:readonly number[]):number|null {
    if(this.readOnly||!this.editor)return null;
    const ranges=selectedReplacementRanges(preview,this.editor.state.doc,indices);if(!ranges)return null;
    const transaction=closeHistory(this.editor.state.tr);
    for(const range of ranges)transaction.insertText(preview.request.replacement,range.from,range.to);
    this.editor.view.dispatch(transaction);
    this.editor.view.dispatch(closeHistory(this.editor.state.tr));
    this.revision.update(value=>value+1);return ranges.length;
  }
  replaceLiteral(query:string,replacement:string,sensitive:boolean):number|null {
    if(this.readOnly)return null;
    if(!this.editor||!query||query.length>500||replacement.length>2000)return 0;
    const preview=this.previewReplacement({query,replacement,sensitive});if(!preview||preview.error)return null;
    return preview.rows.length?this.applyReplacementPreview(preview,preview.rows.map((_,index)=>index)):0;
  }

  /** Inserts explicit assistant output at the current cursor without replacing text. */
  insertText(text: string): void {
    if(this.readOnly)return;
    const replacement = text.trim();
    if (!this.editor || !replacement) return;
    const { from, to } = this.editor.state.selection;
    this.editor.view.dispatch(this.editor.state.tr.insertText(replacement, from, to));
    this.editor.commands.focus();
    this.revision.update(value => value + 1);
  }

  private centerSelection(): void {
    if (!this.typewriterMode || !this.editor) return;
    if (this.animationFrameId !== undefined) cancelAnimationFrame(this.animationFrameId);
    this.animationFrameId = requestAnimationFrame(() => {
      this.animationFrameId = undefined;
      const editor = this.editor;
      if (!editor) return;
      const target = editor.view.domAtPos(editor.state.selection.head).node;
      const element = target instanceof HTMLElement ? target : target.parentElement;
      // Smooth scrolling on every keystroke keeps the compositor busy and
      // queues animations faster than Android can paint them.
      element?.scrollIntoView({ block: 'center', behavior: 'auto' });
    });
  }

  private scheduleSnapshot(editor: Editor): void {
    // A trailing debounce can postpone the only recoverable snapshot forever
    // during continuous typing. Bound coalescing from the FIRST change instead;
    // serialize the latest editor state once when this timer fires.
    if (this.snapshotTimer !== undefined) return;
    this.snapshotTimer = setTimeout(() => {
      this.snapshotTimer = undefined;
      if (this.editor === editor) this.emitSnapshot();
    }, 120);
  }

  private emitSnapshot(): void {
    const editor = this.editor;
    if (!editor) return;
    const startedAt = performance.now();
    const contentJson = editor.getJSON() as StructuredContent;
    const plainText = editor.getText({ blockSeparator: '\n\n' });
    this.telemetry.record({
      metric: 'EDITOR_SNAPSHOT',
      context: 'EDITOR',
      durationMs: performance.now() - startedAt,
      numericValue: plainText.length,
    });
    this.contentChange.emit({
      contentJson,
      plainText,
    });
  }
}
