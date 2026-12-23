import {DOCUMENT} from '@angular/common';
import {AfterViewInit,Directive,ElementRef,EventEmitter,Injectable,Input,OnChanges,OnDestroy,Output,inject} from '@angular/core';
import {Platform} from '@ionic/angular/standalone';
import {DialogFocusManager,visibleElement} from './dialog-focus';

@Injectable({providedIn:'root'})
export class DialogAccessibility {
  readonly focus = new DialogFocusManager(inject(DOCUMENT));
}

/** Real modal isolation; dismissal delegates to the existing domain action. */
@Directive({selector:'[scrDialog]',standalone:true})
export class AccessibleDialogDirective implements AfterViewInit,OnChanges,OnDestroy {
  @Input() scrDialogEnabled = true;
  @Input() scrDialogNative = false;
  @Input() scrDialogBusy = false;
  @Output() readonly scrDialogDismiss = new EventEmitter<void>();
  private readonly element:HTMLElement = inject(ElementRef).nativeElement;
  private readonly manager = inject(DialogAccessibility).focus;
  private readonly platform = inject(Platform);
  private release?: () => void;
  private observer?: MutationObserver;
  private back?: {unsubscribe():void};
  private destroyed = false;
  private viewReady = false;

  ngAfterViewInit(): void {
    this.viewReady = true;
    this.refresh();
    // Ionic caches route components. Release a hidden route's dialog, and
    // reactivate it when the writer returns; never trap focus in cached DOM.
    const page = this.element.closest('.ion-page');
    if (page) {
      this.observer = new MutationObserver(() => this.refresh());
      this.observer.observe(page,{attributes:true,attributeFilter:['class','hidden','aria-hidden']});
    }
    this.back = this.platform.backButton.subscribeWithPriority(200, next => {
      const active=this.scrDialogNative ? (this.element as HTMLDialogElement).open : this.manager.isTop(this.element);
      if (active) { if (!this.scrDialogBusy) this.scrDialogDismiss.emit(); }
      else next();
    });
  }
  ngOnChanges(): void { if (this.viewReady) this.refresh(); }
  ngOnDestroy(): void {
    this.destroyed = true; this.observer?.disconnect(); this.back?.unsubscribe();
    this.release?.(); this.release = undefined;
  }
  private refresh(): void {
    if (this.destroyed) return;
    // showModal() already provides native isolation/focus restoration. Only
    // bridge Ionic's Android Back; preserve the audio editor caret contract.
    if(this.scrDialogNative)return;
    // Inert may belong to a nested dialog, so only inspect route visibility here.
    const hidden = this.element.closest('.ion-page-hidden,[hidden]');
    if (!this.scrDialogEnabled || hidden) { this.release?.(); this.release = undefined; return; }
    if (!this.release && visibleElement(this.element)) this.release = this.manager.open(
      this.element,()=>this.scrDialogDismiss.emit(),()=>this.scrDialogBusy);
  }
}
