import {LocalizedDatePipe} from '../../shared/i18n/localized-format.pipe';
import {uiText} from '../../shared/i18n/ui-locale';
import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';

import { DocumentVersion } from './document.models';
import { DocumentVersionComparison, MAX_REPORTED_PATHS, compareDocumentVersions } from './document-version-comparison';
import { MAX_DIFF_PARAGRAPHS } from '../offline/conflict-diff';

const CURRENT_VERSION_KEY = '__current_persisted_document__';
const INITIAL_DIFF_ROWS = 60;

/**
 * Persisted manuscript history and comparison. Draft branches and recovery
 * copies deliberately remain distinct inputs/surfaces: neither is a complete
 * document_versions snapshot.
 */
@Component({
  selector: 'app-writer-history-panel',
  standalone: true,
  imports: [LocalizedDatePipe, DatePipe],
  template: `
    <details class="history" (toggle)="toggled.emit($event)">
      <summary>
        <span>
          <strong>{{ tr('Historial y comparación') }}</strong>
          <small>{{ tr('Versiones persistidas del documento; compara antes de restaurar.') }}</small>
        </span>
      </summary>

      <div class="history-body">
        <div class="history-heading">
          <p>{{ tr('Las versiones son snapshots con texto, formato y metadata guardados.') }}</p>
          <button type="button" class="quiet" (click)="refresh.emit()" [disabled]="loading()" [attr.aria-label]="tr('Actualizar versiones')">
            {{ loading() ? tr('Cargando…') : tr('Actualizar') }}
          </button>
        </div>

        @if (currentVersion(); as current) {
          <p class="source-note" role="status">{{ currentSource() }}</p>
        }
        @if (error()) { <p class="error" role="alert">{{ tr(error()) }}</p> }
        @if (loading() && !loaded()) { <p class="muted" role="status">{{ tr('Cargando historial guardado…') }}</p> }
        @if (loaded() && !versions().length) {
          <p class="muted">{{ tr('No hay snapshots anteriores disponibles. Las variantes y copias de recuperación no se cuentan como versiones.') }}</p>
        }

        @if (options().length >= 2) {
          <section class="compare" aria-labelledby="compare-title">
            <h3 id="compare-title">{{ tr('Comparar dos snapshots') }}</h3>
            <div class="selectors">
              <label>{{ tr('Versión A') }}
                <select [value]="leftSelection()" (change)="selectLeft($event)">
                  @for (option of options(); track option.key) { <option [value]="option.key">{{ option.label }}</option> }
                </select>
              </label>
              <label>{{ tr('Versión B') }}
                <select [value]="rightSelection()" (change)="selectRight($event)">
                  @for (option of options(); track option.key) { <option [value]="option.key">{{ option.label }}</option> }
                </select>
              </label>
            </div>

            @if (comparison(); as diff) {
              @if (usesUnconfirmedCurrent()) {
                <p class="caution" role="status">{{ tr('La comparación incluye la última copia local cargada, pero el editor tiene cambios pendientes o no confirma sincronización. No se considera autoritativa y no permite restaurar.') }}</p>
              }
              <div class="summary-grid" [attr.aria-label]="tr('Resumen de diferencias')">
                @if (diff.textState === 'READY') {
                  <span><strong>+{{ diff.addedParagraphs }}</strong>  {{ tr('párrafos añadidos') }}</span>
                  <span><strong>−{{ diff.removedParagraphs }}</strong>  {{ tr('párrafos eliminados') }}</span>
                  <span><strong>{{ diff.replacedParagraphPairs }}</strong>  {{ tr('pares reemplazados según alineación') }}</span>
                } @else {
                  <span><strong>{{ diff.leftParagraphs }} / {{ diff.rightParagraphs }}</strong>  {{ tr('párrafos') }}</span>
                }
                <span><strong>{{ diff.titleChanged ? tr('Sí') : tr('No') }}</strong>  {{ tr('cambió el título') }}</span>
              </div>

              @if (diff.textState === 'TOO_LARGE') {
                <p class="caution" role="status">
                  {{ tr('No se ejecutó el diff de texto: el límite existente es {p0} párrafos por snapshot. Los originales no se truncaron ni modificaron. Puedes comparar estructura y metadata abajo.', {p0: (maxParagraphs)}) }}</p>
              } @else if (!diff.addedParagraphs && !diff.removedParagraphs) {
                <p class="muted">{{ tr('El texto es idéntico tras normalizar los saltos entre párrafos.') }}</p>
              } @else {
                <div class="text-diff" [attr.aria-label]="tr('Diferencias de texto')">
                  @for (part of visibleParts(); track $index) {
                    <p [class.same]="part.kind === 'SAME'" [class.added]="part.kind === 'REMOTE'" [class.removed]="part.kind === 'LOCAL'">
                      <span class="change-mark" aria-hidden="true">{{ part.kind === 'REMOTE' ? '+' : part.kind === 'LOCAL' ? '−' : ' ' }}</span>
                      <span>{{ part.text }}</span>
                    </p>
                  }
                </div>
                @if (hasMoreParts()) {
                  <button class="quiet" type="button" (click)="showMore()">{{ tr('Mostrar los siguientes {p0} bloques', {p0: (remainingParts())}) }}</button>
                }
              }

              <section class="detail-changes" [attr.aria-label]="tr('Cambios de documento')">
                @if (diff.titleChanged) { <p><strong>{{ tr('Título') }}</strong><span>{{ diff.left.title }} → {{ diff.right.title }}</span></p> }
                @if (diff.summaryChanged) { <p><strong>{{ tr('Resumen') }}</strong><span>{{ diff.left.summary || tr('Vacío') }} → {{ diff.right.summary || tr('Vacío') }}</span></p> }
                @if (diff.statusChanged) { <p><strong>{{ tr('Estado') }}</strong><span>{{ diff.left.status }} / {{ diff.left.writingStatus }} → {{ diff.right.status }} / {{ diff.right.writingStatus }}</span></p> }
                <div>
                  <strong>{{ tr('Formato y estructura') }}</strong>
                  @if (diff.richContentState === 'UNAVAILABLE') { <p class="muted">{{ tr('Uno de los snapshots no incluye content_json; esa parte no puede compararse.') }}</p> }
                  @else if (diff.richContentState === 'MATCH') { <p class="muted">{{ tr('Sin cambios detectables en estructura, marcas, atributos o nodos no textuales.') }}</p> }
                  @else {
                    <p>{{ tr('Rutas estructurales/formato modificadas (los valores de texto se muestran en el diff de arriba):') }}</p>
                    <ul>@for (change of diff.richContentChanges; track change.path) { <li><code>{{ change.path }}</code><span>{{ change.before }} → {{ change.after }}</span></li> }</ul>
                    @if (diff.richContentChangesLimited) { <small>{{ tr('Lista limitada a {p0} rutas; el snapshot completo no se modificó.', {p0: (maxPaths)}) }}</small> }
                  }
                </div>
                <div>
                  <strong>{{ tr('Metadata') }}</strong>
                  @if (!diff.metadataChanges.length) { <p class="muted">{{ tr('Sin cambios.') }}</p> }
                  @else {
                    <ul>@for (change of diff.metadataChanges; track change.path) { <li><code>{{ change.path }}</code><span>{{ change.before }} → {{ change.after }}</span></li> }</ul>
                    @if (diff.metadataChangesLimited) { <small>{{ tr('Lista limitada a {p0} rutas.', {p0: (maxPaths)}) }}</small> }
                  }
                </div>
              </section>

              @if (restoreCandidate(); as candidate) {
                <div class="restore-row">
                  @if (restoreAllowed() && !usesUnconfirmedCurrent()) {
                    <button type="button" class="restore" (click)="restore.emit(candidate)">{{ tr('Restaurar versión {p0}…', {p0: (candidate.version)}) }}</button>
                    <small>{{ tr('Se guardará como una revisión nueva; no se borra el historial.') }}</small>
                  } @else {
                    <p class="caution">{{ tr('Para restaurar, sincroniza primero el borrador y vuelve a estar online. Comparar no altera el documento.') }}</p>
                  }
                </div>
              }
            }
          </section>
        } @else if (loaded() && versions().length) {
          <p class="muted">{{ tr('Se necesitan dos snapshots distintos para comparar.') }}</p>
        }

        @if (versions().length) {
          <ul class="saved-versions" [attr.aria-label]="tr('Versiones guardadas')">
            @for (version of versions(); track version.id) {
              <li>
                <span><strong>{{ tr('Versión {p0}', {p0: (version.version)}) }}</strong><small>{{ tr('{p0} · {p1} palabras', {p0: (version.createdAt | scrDate: 'medium'), p1: (version.wordCount)}) }}</small></span>
                <button type="button" class="quiet" (click)="compareWith(version)">{{ tr('Comparar') }}</button>
              </li>
            }
          </ul>
          <small class="muted">{{ tr('El historial remoto carga hasta 30 snapshots por documento.') }}</small>
        }
      </div>
    </details>
  `,
  styles: [`
    :host { display: contents; }
    .history-body { display:grid; gap:12px; padding:0 14px 14px; }
    .history-heading,.saved-versions li,.restore-row { display:flex; align-items:center; justify-content:space-between; gap:10px; }
    p,h3 { margin:0; }
    p,.muted,small { color:var(--scr-text-muted, #9b9baa); font-size:.88rem; line-height:1.45; }
    .source-note,.caution { padding:9px 11px; border:1px solid var(--scr-border-subtle, #343442); border-radius:10px; background:var(--scr-surface, #161620); }
    .caution { color:var(--scr-warning, #d6b76c); }
    .error { color:var(--scr-danger, #e07474); }
    .compare { display:grid; gap:12px; min-width:0; padding:12px; border:1px solid var(--scr-border-subtle, #343442); border-radius:12px; background:var(--scr-surface-raised, #1b1b27); }
    .compare h3 { font-size:1rem; }
    .selectors,.summary-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:9px; }
    label { display:grid; gap:5px; min-width:0; color:var(--scr-text-secondary, #c3c3ce); font-size:.84rem; }
    select,button { min-height:42px; max-width:100%; border:1px solid var(--scr-border-subtle, #454554); border-radius:9px; padding:8px 10px; background:var(--scr-surface, #161620); color:var(--scr-text-primary, #f2f1f5); font:inherit; }
    button { cursor:pointer; }
    button:disabled { cursor:not-allowed; opacity:.58; }
    .summary-grid span { padding:8px; border-radius:8px; background:var(--scr-surface, #161620); font-size:.82rem; }
    .text-diff { display:grid; gap:5px; max-height:min(55vh,560px); overflow:auto; overscroll-behavior:contain; padding:7px; border:1px solid var(--scr-border-subtle, #343442); border-radius:9px; }
    .text-diff p { display:grid; grid-template-columns:18px minmax(0,1fr); gap:6px; padding:6px 8px; white-space:pre-wrap; overflow-wrap:anywhere; color:var(--scr-text-primary, #f2f1f5); }
    .text-diff .added { background:color-mix(in srgb, #3a9b69 18%, transparent); }
    .text-diff .removed { background:color-mix(in srgb, #d65f65 16%, transparent); }
    .text-diff .same { opacity:.78; }
    .change-mark { font-weight:700; }
    .added .change-mark { color:#5ed095; }
    .removed .change-mark { color:#f08383; }
    .detail-changes { display:grid; gap:8px; }
    .detail-changes > p,.detail-changes > div { display:grid; gap:5px; padding:8px; border-radius:8px; background:var(--scr-surface, #161620); overflow-wrap:anywhere; }
    .detail-changes ul { max-height:180px; overflow:auto; margin:0; padding-inline-start:18px; }
    .detail-changes li { margin:4px 0; overflow-wrap:anywhere; }
    code { font-size:.8rem; }
    .restore-row { flex-wrap:wrap; justify-content:flex-start; }
    .restore { border-color:var(--scr-accent, #9b7ce8); background:color-mix(in srgb, var(--scr-accent, #9b7ce8) 20%, var(--scr-surface, #161620)); }
    .saved-versions { display:grid; gap:6px; max-height:260px; overflow:auto; margin:0; padding:0; list-style:none; }
    .saved-versions li { min-width:0; padding:8px; border:1px solid var(--scr-border-subtle, #343442); border-radius:9px; }
    .saved-versions li > span { display:grid; min-width:0; gap:3px; }
    @media (max-width:520px) { .selectors { grid-template-columns:1fr; } .history-heading { align-items:flex-start; } .summary-grid { grid-template-columns:repeat(2,minmax(0,1fr)); } }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WriterHistoryPanelComponent {
  readonly tr = uiText;

  readonly versions = input.required<readonly DocumentVersion[]>();
  readonly currentVersion = input<DocumentVersion | null>(null);
  readonly currentSource = input('Versión actual cargada');
  readonly restoreAllowed = input(false);
  readonly loading = input(false);
  readonly loaded = input(false);
  readonly error = input('');

  readonly toggled = output<Event>();
  readonly restore = output<DocumentVersion>();
  readonly refresh = output<void>();

  readonly maxParagraphs = MAX_DIFF_PARAGRAPHS;
  readonly maxPaths = MAX_REPORTED_PATHS;
  readonly leftKey = signal(CURRENT_VERSION_KEY);
  readonly rightKey = signal('');
  readonly visibleLimit = signal(INITIAL_DIFF_ROWS);

  readonly options = computed(() => {
    const current = this.currentVersion();
    const persisted = this.versions().filter(version =>
      !current || version.documentId !== current.documentId || version.version !== current.version);
    return [
      ...(current ? [{ key: CURRENT_VERSION_KEY, version: current, label: `Actual · versión ${current.version}` }] : []),
      ...persisted.map(version => ({ key: version.id, version, label: `Versión ${version.version} · ${version.createdAt.toLocaleString()}` })),
    ];
  });

  readonly rightSelection = computed(() => {
    const options = this.options();
    const selected = this.rightKey();
    if (options.some(option => option.key === selected)) return selected;
    return options.find(option => option.key !== this.leftSelection())?.key ?? options[1]?.key ?? options[0]?.key ?? '';
  });

  readonly leftSelection = computed(() => {
    const options = this.options();
    return options.some(option => option.key === this.leftKey()) ? this.leftKey() : options[0]?.key ?? '';
  });
  readonly leftVersion = computed(() => this.options().find(option => option.key === this.leftSelection())?.version ?? null);
  readonly rightVersion = computed(() => this.options().find(option => option.key === this.rightSelection())?.version ?? null);
  readonly comparison = computed<DocumentVersionComparison | null>(() => {
    const left = this.leftVersion();
    const right = this.rightVersion();
    return left && right ? compareDocumentVersions(left, right) : null;
  });

  readonly currentIsUnconfirmed = computed(() => this.options().some(option =>
    option.key === CURRENT_VERSION_KEY && (this.currentSource().includes('pendiente') || this.currentSource().includes('offline'))));
  readonly usesUnconfirmedCurrent = computed(() => this.currentIsUnconfirmed()
    && (this.leftSelection() === CURRENT_VERSION_KEY || this.rightSelection() === CURRENT_VERSION_KEY));

  readonly restoreCandidate = computed(() => {
    if (this.leftSelection() === CURRENT_VERSION_KEY && this.rightSelection() !== CURRENT_VERSION_KEY) return this.rightVersion();
    if (this.rightSelection() === CURRENT_VERSION_KEY && this.leftSelection() !== CURRENT_VERSION_KEY) return this.leftVersion();
    return null;
  });

  readonly visibleParts = computed(() => (this.comparison()?.textParts ?? []).slice(0, this.visibleLimit()));
  readonly hasMoreParts = computed(() => (this.comparison()?.textParts.length ?? 0) > this.visibleLimit());
  readonly remainingParts = computed(() => Math.max(0, (this.comparison()?.textParts.length ?? 0) - this.visibleLimit()));

  selectLeft(event: Event): void {
    this.leftKey.set((event.target as HTMLSelectElement).value);
    this.visibleLimit.set(INITIAL_DIFF_ROWS);
  }

  selectRight(event: Event): void {
    this.rightKey.set((event.target as HTMLSelectElement).value);
    this.visibleLimit.set(INITIAL_DIFF_ROWS);
  }

  compareWith(version: DocumentVersion): void {
    this.leftKey.set(CURRENT_VERSION_KEY);
    this.rightKey.set(version.id);
    this.visibleLimit.set(INITIAL_DIFF_ROWS);
  }

  showMore(): void { this.visibleLimit.update(limit => limit + INITIAL_DIFF_ROWS); }
}
