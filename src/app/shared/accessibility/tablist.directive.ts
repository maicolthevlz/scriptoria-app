import {AfterViewInit,Directive,ElementRef,HostListener,OnDestroy,inject} from '@angular/core';

/** Automatic activation for the existing local, immediate tab panels. */
@Directive({selector:'[scrTablist]',standalone:true})
export class AccessibleTablistDirective implements AfterViewInit,OnDestroy {
  private readonly host:HTMLElement = inject(ElementRef).nativeElement;
  private observer?: MutationObserver;
  ngAfterViewInit(): void {
    this.update();
    this.observer = new MutationObserver(()=>this.update());
    this.observer.observe(this.host,{subtree:true,childList:true,attributes:true,attributeFilter:['aria-selected','disabled']});
  }
  ngOnDestroy(): void { this.observer?.disconnect(); }
  @HostListener('keydown',['$event']) onKeydown(event:KeyboardEvent):void {
    const tabs=this.tabs(),index=tabs.indexOf(event.target as HTMLElement);
    if(index<0||!['ArrowRight','ArrowLeft','Home','End'].includes(event.key))return;
    event.preventDefault();
    const rtl=getComputedStyle(this.host).direction==='rtl';
    const delta=(event.key==='ArrowRight'?1:-1)*(rtl?-1:1);
    const next=event.key==='Home'?0:event.key==='End'?tabs.length-1:(index+delta+tabs.length)%tabs.length;
    tabs[next].focus(); tabs[next].click(); this.update();
  }
  private tabs():HTMLElement[]{return Array.from(this.host.querySelectorAll<HTMLElement>('[role="tab"]')).filter(t=>!t.matches(':disabled,[aria-disabled="true"]'));}
  private update():void{const tabs=this.tabs(),selected=tabs.find(t=>t.getAttribute('aria-selected')==='true')??tabs[0];for(const t of tabs)t.tabIndex=t===selected?0:-1;}
}
