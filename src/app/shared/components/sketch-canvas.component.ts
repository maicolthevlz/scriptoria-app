import {uiText} from '../i18n/ui-locale';
import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, HostListener, OnDestroy, ViewChild, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { IonContent } from '@ionic/angular/standalone';
import { ScriptoriaIconComponent } from './scriptoria-icon.component';
import { SessionService } from '../../core/services';
import { SketchDraftStore } from './sketch-draft.store';
import { MediaRepository } from '../../data/repositories/media.repository';
import { SketchOperation, SketchPoint, SketchStroke, hasVisibleContent, pointerToCanvas, visibleStrokes } from './sketch-history';

type Tool = 'pencil' | 'eraser';

const DEFAULT_WIDTH = 3;
const PAPER = '#ffffff';
const INK = '#1a1a1a';

@Component({
  selector: 'app-sketch-canvas',
  standalone: true,
  imports: [CommonModule, RouterLink, IonContent, ScriptoriaIconComponent],
  template: `
    <ion-content [fullscreen]="true">
      <div class="sketch-shell">
        <header class="sketch-toolbar">
          <a [routerLink]="backLink()" class="back-link" (click)="releaseFocus()">
            <app-icon name="chevron-left" size="19" />  {{ tr('Volver') }}
          </a>
          <div class="sketch-tools" role="toolbar" [attr.aria-label]="tr('Herramientas de dibujo')">
            <button type="button" [class.active]="activeTool() === 'pencil'" (click)="setTool('pencil')" [attr.aria-label]="tr('Lápiz')" [attr.aria-pressed]="activeTool() === 'pencil'" [title]="tr('Lápiz')">
              <app-icon name="pen" size="18" />
            </button>
            <button type="button" [class.active]="activeTool() === 'eraser'" (click)="setTool('eraser')" [attr.aria-label]="tr('Borrador')" [attr.aria-pressed]="activeTool() === 'eraser'" [title]="tr('Borrador')">
              <app-icon name="scr-eraser" size="18" />
            </button>
            <label class="thickness-label">
              <input type="range" min="1" max="20" [value]="lineWidth()" (input)="setThickness($event)" [attr.aria-label]="tr('Grosor')" [title]="tr('Grosor')" />
            </label>
            <button type="button" (click)="undo()" [disabled]="!canUndo()" [attr.aria-label]="tr('Deshacer')" [title]="tr('Deshacer')">
              <app-icon name="undo-2" size="18" />
            </button>
            <button type="button" (click)="redo()" [disabled]="!canRedo()" [attr.aria-label]="tr('Rehacer')" [title]="tr('Rehacer')">
              <app-icon name="undo-2" size="18" style="transform: scaleX(-1)" />
            </button>
            <button type="button" (click)="clearCanvas()" [disabled]="!hasContent()" [attr.aria-label]="tr('Limpiar')" [title]="tr('Limpiar')">
              <app-icon name="trash-2" size="18" />
            </button>
          </div>
          <div class="sketch-actions">
            @if (projectId()) {
              <button type="button" class="primary compact" (click)="saveToGallery()" [disabled]="!hasContent() || galleryState() === 'saving'" [title]="tr('Guardar en la galería del proyecto')">
                <app-icon name="image-plus" size="17" />  {{ galleryState() === 'saving' ? tr('Guardando…') : tr('Guardar en la galería') }}
              </button>
            }
            <button type="button" class="secondary compact" (click)="downloadImage()" [attr.aria-label]="tr('Exportar imagen')" [title]="tr('Exportar')">
              <app-icon name="download" size="17" />  {{ tr('Exportar') }}
            </button>
          </div>
        </header>

        <section class="sketch-templates" *ngIf="templatePickerOpen()">
          <button type="button" *ngFor="let tpl of templates" [class.selected]="selectedTemplate() === tpl.id" (click)="selectTemplate(tpl.id)">
            <span class="template-thumb" [innerHTML]="tpl.preview"></span>
            <strong>{{ tpl.label }}</strong>
          </button>
        </section>

        <p class="gallery-status" role="status" aria-live="polite">{{ galleryMessage() }}</p>

        <section class="sketch-area" [class.show-grid]="showGrid()">
          <canvas #sketchCanvas class="sketch-canvas" [attr.aria-label]="tr('Lienzo de boceto')" role="img"></canvas>
        </section>
      </div>
    </ion-content>
  `,
  styles: [`
    .sketch-shell{display:grid;grid-template-rows:auto auto 1fr;height:100%;background:var(--scr-app-bg)}
    .gallery-status{margin:0;padding:0 12px;font-size:.8rem;color:var(--scr-text-secondary);min-height:0}
    .sketch-toolbar{display:flex;align-items:center;gap:8px;padding:8px 12px;background:var(--scr-surface);border-bottom:1px solid var(--scr-border)}
    .back-link{display:inline-flex;align-items:center;gap:6px;min-height:44px;padding:6px 10px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-md);color:var(--ion-text-color);text-decoration:none;font-size:.82rem;font-weight: var(--scr-weight-bold)}
    .sketch-tools{flex:1;display:flex;align-items:center;gap:4px;justify-content:center;flex-wrap:wrap}
    .sketch-tools button{min-height:44px;min-width:44px;display:grid;place-items:center;border:1px solid var(--scr-border);border-radius: var(--scr-radius-sm);background:var(--scr-surface-soft);color:var(--ion-text-color);cursor:pointer;font-size:.82rem}
    .sketch-tools button.active{border-color:var(--scr-primary);background:color-mix(in srgb,var(--scr-primary) 14%,var(--scr-surface));color:var(--scr-primary)}
    .sketch-tools button:disabled{opacity:.35}
    .thickness-label{display:grid;place-items:center;padding:0 4px;min-height:44px}
    .thickness-label input{width:60px;accent-color:var(--scr-primary)}
    .sketch-actions{display:flex;gap:6px}
    .sketch-actions button{min-height:44px;padding:6px 12px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-sm);background:var(--scr-surface-soft);color:var(--ion-text-color);cursor:pointer}
    .sketch-templates{display:flex;gap:8px;overflow-x:auto;padding:10px 12px;background:var(--scr-surface-soft)}
    .sketch-templates button{display:grid;gap:4px;place-items:center;min-width:80px;padding:8px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-md);background:var(--scr-surface);color:var(--ion-text-color);cursor:pointer}
    .sketch-templates button.selected{border-color:var(--scr-primary)}
    .template-thumb{width:60px;height:40px;border-radius: var(--scr-radius-xs);background:white;display:grid;place-items:center}
    .sketch-area{flex:1;display:grid;place-items:center;overflow:hidden;background:radial-gradient(120% 90% at 50% 0%, color-mix(in srgb, var(--scr-accent) 10%, var(--scr-bg-elevated)), var(--scr-bg-sunken));touch-action:none;position:relative}
    .sketch-area.show-grid{background-image:linear-gradient(rgba(0,0,0,.04) 1px,transparent 1px),linear-gradient(90deg,rgba(0,0,0,.04) 1px,transparent 1px);background-size:30px 30px}
    .sketch-canvas{display:block;background:white;border-radius: var(--scr-radius-xs);box-shadow:0 2px 4px rgba(0,0,0,.3),0 24px 60px -20px rgba(0,0,0,.7);touch-action:none;cursor:crosshair}
    @media(max-width:640px){
      .sketch-toolbar{flex-wrap:wrap;gap:6px;padding:6px 8px}
      .sketch-tools{gap:3px}
      .thickness-label input{width:44px}
      .sketch-actions button{font-size:var(--scr-type-eyebrow);padding:4px 8px}
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SketchCanvasComponent implements AfterViewInit, OnDestroy {
  readonly tr = uiText;

  private readonly route = inject(ActivatedRoute);
  private readonly session = inject(SessionService);
  private readonly drafts = inject(SketchDraftStore);
  private readonly media = inject(MediaRepository);

  /** Subir a la galería saca el boceto del dispositivo: queda en la cuenta y se sincroniza. */
  readonly galleryState = signal<'idle' | 'saving' | 'saved' | 'error'>('idle');
  readonly galleryMessage = signal('');

  @ViewChild('sketchCanvas') private canvasRef?: ElementRef<HTMLCanvasElement>;

  readonly backLink = signal<string>('/home');
  readonly projectId = signal<string | null>(null);

  readonly activeTool = signal<Tool>('pencil');
  readonly lineWidth = signal(DEFAULT_WIDTH);
  readonly showGrid = signal(false);
  readonly templatePickerOpen = signal(false);

  readonly selectedTemplate = signal<string>('blank');

  readonly canUndo = signal(false);
  readonly canRedo = signal(false);
  readonly hasContent = signal(false);

  readonly templates = [
    { id: 'blank', get label(){return uiText("Hoja vacía");}, preview: '' },
    { id: 'manga', get label(){return uiText("Página manga");}, preview: '<svg viewBox="0 0 60 40" width="60" height="40"><rect x="4" y="4" width="52" height="32" fill="none" stroke="#ccc" stroke-width=".5"/><rect x="8" y="8" width="44" height="24" fill="none" stroke="#ddd" stroke-width=".3"/></svg>' },
    { id: 'comic', get label(){return uiText("Página cómic");}, preview: '<svg viewBox="0 0 60 40" width="60" height="40"><rect x="3" y="3" width="54" height="34" fill="none" stroke="#ccc" stroke-width=".5"/><line x1="3" y1="13" x2="57" y2="13" stroke="#ddd" stroke-width=".3"/><line x1="3" y1="23" x2="57" y2="23" stroke="#ddd" stroke-width=".3"/><line x1="3" y1="33" x2="57" y2="33" stroke="#ddd" stroke-width=".3"/></svg>' },
    { id: 'storyboard', get label(){return uiText("Storyboard");}, preview: '<svg viewBox="0 0 60 40" width="60" height="40"><rect x="2" y="2" width="17" height="17" fill="none" stroke="#ccc" stroke-width=".5"/><rect x="21" y="2" width="17" height="17" fill="none" stroke="#ccc" stroke-width=".5"/><rect x="40" y="2" width="17" height="17" fill="none" stroke="#ccc" stroke-width=".5"/><rect x="2" y="21" width="17" height="17" fill="none" stroke="#ccc" stroke-width=".5"/><rect x="21" y="21" width="17" height="17" fill="none" stroke="#ccc" stroke-width=".5"/><rect x="40" y="21" width="17" height="17" fill="none" stroke="#ccc" stroke-width=".5"/></svg>' },
  ];

  private canvas!: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;
  private drawing = false;
  private currentPoints: SketchPoint[] = [];
  private rect!: DOMRect;
  private cssWidth = 0;
  private cssHeight = 0;
  private draftKey = '';
  private loaded = false;

  /** El dibujo completo: trazos y limpiezas aplicados, en orden. */
  private operations: SketchOperation[] = [];
  private redoStack: SketchOperation[] = [];

  private resizeObserver?: ResizeObserver;

  ngAfterViewInit(): void {
    if (!this.canvasRef) return;
    this.canvas = this.canvasRef.nativeElement;
    this.ctx = this.canvas.getContext('2d')!;
    const projectId = this.route.snapshot.paramMap.get('projectId');
    this.projectId.set(projectId);
    if (projectId) this.backLink.set(`/projects/${projectId}`);
    this.drafts.active.set(true);
    this.resizeCanvas();
    this.resizeObserver = new ResizeObserver(() => this.resizeCanvas());
    this.resizeObserver.observe(this.canvas.parentElement!);
    void this.restore(projectId);
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    this.drafts.active.set(false);
  }

  releaseFocus(): void {
    const active = document.activeElement;
    if (active instanceof HTMLElement) active.blur();
  }

  setTool(tool: Tool): void {
    this.activeTool.set(tool);
  }

  setThickness(event: Event): void {
    this.lineWidth.set(Number((event.target as HTMLInputElement).value));
  }

  selectTemplate(id: string): void {
    this.selectedTemplate.set(id);
    this.templatePickerOpen.set(false);
    this.apply({ kind: 'clear' });
  }

  /** Limpiar es una operación más del historial: Deshacer la revierte (QA-03). */
  clearCanvas(): void {
    if (!hasVisibleContent(this.operations)) return;
    this.apply({ kind: 'clear' });
  }

  undo(): void {
    const last = this.operations.pop();
    if (!last) return;
    this.redoStack.push(last);
    this.commit();
  }

  redo(): void {
    const next = this.redoStack.pop();
    if (!next) return;
    this.operations.push(next);
    this.commit();
  }

  async saveToGallery(): Promise<void> {
    const projectId = this.projectId();
    if (!projectId || this.galleryState() === 'saving' || !hasVisibleContent(this.operations)) return;
    this.galleryState.set('saving');
    this.galleryMessage.set('');
    try {
      const file = await this.toFile();
      if (!file) throw new Error('empty');
      const stamp = new Date().toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
      await this.media.upload({
        projectId,
        file,
        category: 'SKETCH',
        title: uiText('Boceto · {p0}', { p0: stamp }),
        altText: uiText('Boceto dibujado a mano en Scriptoria'),
      });
      this.galleryState.set('saved');
      this.galleryMessage.set(uiText('Boceto guardado en la galería del proyecto. Se sincroniza con tu cuenta.'));
    } catch {
      this.galleryState.set('error');
      this.galleryMessage.set(uiText('No se pudo guardar en la galería. Tu boceto sigue guardado en este dispositivo; inténtalo de nuevo.'));
    }
  }

  async downloadImage(): Promise<void> {
    const blob = await this.canvasToBlob();
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `boceto-${Date.now()}.webp`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async canvasToBlob(): Promise<Blob | null> {
    return new Promise(resolve => {
      this.canvas.toBlob(result => resolve(result), 'image/webp', 0.92);
    });
  }

  async toFile(filename = `boceto-${Date.now()}.webp`): Promise<File | null> {
    const blob = await this.canvasToBlob();
    if (!blob) return null;
    return new File([blob], filename, { type: 'image/webp' });
  }

  // ─── Pointer events ───────

  @HostListener('pointerdown', ['$event'])
  onPointerDown(event: PointerEvent): void {
    const target = event.target as HTMLElement;
    if (target !== this.canvas) return;
    event.preventDefault();
    this.canvas.setPointerCapture(event.pointerId);
    this.rect = this.canvas.getBoundingClientRect();
    this.drawing = true;
    const pos = pointerToCanvas(event.clientX, event.clientY, this.rect);
    this.currentPoints = [pos];
    this.ctx.beginPath();
    this.ctx.moveTo(pos.x, pos.y);
  }

  @HostListener('pointermove', ['$event'])
  onPointerMove(event: PointerEvent): void {
    if (!this.drawing) return;
    event.preventDefault();
    const pos = pointerToCanvas(event.clientX, event.clientY, this.rect);
    this.currentPoints.push(pos);
    const eraser = this.activeTool() === 'eraser';
    this.ctx.lineWidth = eraser ? this.lineWidth() * 3 : this.lineWidth();
    this.ctx.strokeStyle = eraser ? PAPER : INK;
    this.ctx.lineCap = 'round';
    this.ctx.lineJoin = 'round';
    this.ctx.lineTo(pos.x, pos.y);
    this.ctx.stroke();
    this.ctx.beginPath();
    this.ctx.moveTo(pos.x, pos.y);
  }

  @HostListener('pointerup')
  onPointerUp(): void {
    if (!this.drawing) return;
    this.drawing = false;
    this.ctx.beginPath();
    if (this.currentPoints.length < 2) return;
    const eraser = this.activeTool() === 'eraser';
    const stroke: SketchStroke = {
      kind: 'stroke',
      points: [...this.currentPoints],
      color: eraser ? PAPER : INK,
      width: eraser ? this.lineWidth() * 3 : this.lineWidth(),
      isEraser: eraser,
    };
    this.currentPoints = [];
    this.apply(stroke, false);
  }

  @HostListener('pointercancel')
  onPointerCancel(): void {
    // Un gesto interrumpido conserva lo dibujado hasta ese momento.
    this.onPointerUp();
  }

  // ─── Private ───────

  private async restore(projectId: string | null): Promise<void> {
    if (!projectId) { this.loaded = true; return; }
    this.draftKey = this.drafts.key(this.session.user()?.id, projectId);
    const draft = await this.drafts.load(this.draftKey);
    // Lo dibujado mientras se leía la copia local va después de lo restaurado.
    const drawnMeanwhile = this.operations;
    if (draft) {
      this.selectedTemplate.set(draft.template);
      this.operations = [...draft.operations, ...drawnMeanwhile];
    }
    this.loaded = true;
    this.commit(drawnMeanwhile.length > 0);
  }

  private apply(operation: SketchOperation, redraw = true): void {
    this.operations.push(operation);
    this.redoStack = [];
    if (redraw) this.redrawAll();
    this.commit(true, !redraw);
  }

  /** Publica el estado de los botones y guarda la copia local. */
  private commit(persist = true, alreadyDrawn = false): void {
    if (!alreadyDrawn) this.redrawAll();
    this.canUndo.set(this.operations.length > 0);
    this.canRedo.set(this.redoStack.length > 0);
    this.hasContent.set(hasVisibleContent(this.operations));
    if (persist && this.loaded && this.draftKey) {
      void this.drafts.save(this.draftKey, {
        version: 1,
        template: this.selectedTemplate(),
        operations: this.operations,
        updatedAt: new Date().toISOString(),
      });
    }
  }

  private resizeCanvas(): void {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const maxW = Math.min(parent.clientWidth - 4, 800);
    const maxH = Math.min(parent.clientHeight - 4, 1100);
    const ratio = 1 / Math.SQRT2;
    let w = maxW;
    let h = w / ratio;
    if (h > maxH) { h = maxH; w = h * ratio; }
    this.cssWidth = Math.max(1, Math.floor(w));
    this.cssHeight = Math.max(1, Math.floor(h));
    const dpr = Math.min(Math.max(globalThis.devicePixelRatio || 1, 1), 3);
    this.canvas.style.width = `${this.cssWidth}px`;
    this.canvas.style.height = `${this.cssHeight}px`;
    this.canvas.width = Math.floor(this.cssWidth * dpr);
    this.canvas.height = Math.floor(this.cssHeight * dpr);
    // setTransform y no scale(): cambiar el tamaño ya reinicia la matriz, pero
    // así ninguna llamada repetida puede acumular escala.
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.redrawAll();
  }

  private drawTemplate(id: string): void {
    const w = this.cssWidth;
    const h = this.cssHeight;
    this.ctx.strokeStyle = '#d0d0d0';
    this.ctx.lineWidth = 0.5;
    if (id === 'manga') {
      this.ctx.strokeRect(8, 8, w - 16, h - 16);
      this.ctx.strokeRect(14, 14, w - 28, h - 28);
    } else if (id === 'comic') {
      this.ctx.strokeRect(6, 6, w - 12, h - 12);
      const rowH = (h - 12) / 3;
      for (let i = 1; i < 3; i++) {
        this.ctx.beginPath();
        this.ctx.moveTo(6, 6 + i * rowH);
        this.ctx.lineTo(w - 6, 6 + i * rowH);
        this.ctx.stroke();
      }
    } else if (id === 'storyboard') {
      const cols = 3, rows = 2;
      const cellW = (w - 8) / cols;
      const cellH = (h - 8) / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          this.ctx.strokeRect(4 + c * cellW, 4 + r * cellH, cellW - 2, cellH - 2);
        }
      }
    }
  }

  private redrawAll(): void {
    this.ctx.fillStyle = PAPER;
    this.ctx.fillRect(0, 0, this.cssWidth, this.cssHeight);
    for (const stroke of visibleStrokes(this.operations)) {
      this.ctx.beginPath();
      this.ctx.strokeStyle = stroke.color;
      this.ctx.lineWidth = stroke.width;
      this.ctx.lineCap = 'round';
      this.ctx.lineJoin = 'round';
      this.ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
      for (let i = 1; i < stroke.points.length; i++) {
        this.ctx.lineTo(stroke.points[i].x, stroke.points[i].y);
      }
      this.ctx.stroke();
    }
    this.drawTemplate(this.selectedTemplate());
  }
}
