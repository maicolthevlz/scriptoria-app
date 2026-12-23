import {AccessibleDialogDirective} from '../../shared/accessibility/dialog.directive';
import {uiText} from '../../shared/i18n/ui-locale';
import {OmnisContextComponent}from '../story-compiler/omnis/omnis-context.component';
import type {OmnisScope}from '../story-compiler/omnis/omnis.models';
import { AdvancedSectionComponent } from '../../shared/components/advanced-section.component';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import type { WritingLocale } from '../../shared/i18n/scriptoria-i18n.models';
import {
  WRITING_ASSISTANT_ACTIONS,
  WritingAssistantAction,
  WritingAssistantSelection,
  newAssistantRequestKey,
} from './writing-assistant.models';
import { WritingAssistantService } from './writing-assistant.service';
import { RewardPersonalizationService } from '../gamification/reward-personalization.service';
import { MascotAvatarComponent } from '../mascots/mascot-avatar.component';
import { MascotService } from '../mascots/mascot.service';
import type { MascotVisualVariant } from '../mascots/mascot-visuals.catalog';
import type { NarrativeContext } from './narrative-context.models';
import { profileForAction, selectProfileContext } from './narrative-context-profiles';
import { toolsForAction } from './assistant-tools';
import { environment } from '../../../environments/environment';
import { AssistantMemoryService } from './assistant-memory.service';
import { inspectContext } from './narrative-context-budget';
import { SessionService } from '../../core/services';
import { ASSISTANT_PROVIDERS, providerCapacityLabel, quotaBarValue, quotaRemaining, type AssistantProviderPreference } from './assistant-provider-status';

export interface AssistantApplyEvent {
  readonly mode: 'INSERT' | 'REPLACE';
  readonly text: string;
  readonly selection: WritingAssistantSelection | null;
  readonly projectId: string;
  readonly documentId: string;
  readonly sourceText: string;
  readonly requestKey: string;
}

@Component({
  selector: 'app-writing-assistant-panel',
  standalone: true,
  imports: [OmnisContextComponent, AccessibleDialogDirective, AdvancedSectionComponent, RouterLink, ScriptoriaIconComponent, MascotAvatarComponent],
  template: `
    @if (open()) {
      <div class="assistant-backdrop" (click)="close()"></div>
      <aside class="assistant-panel" role="dialog" aria-modal="true" scrDialog (scrDialogDismiss)="close()" [scrDialogBusy]="assistant.loading()" aria-labelledby="assistant-title">
        <header>
          <div class="companion-mark" aria-hidden="true">
            <app-mascot-avatar
              mascot="LUMA"
              [state]="mascots.luma()?.state ?? 'EGG'"
              [variant]="lumaVariant()"
              [accessoryTokens]="lumaAccessoryTokens()"
            />
          </div>
          <div>
            <span class="eyebrow">{{ tr('{p0} · Taller IA', {p0: (lumaLabel())}) }}</span>
            <h2 id="assistant-title">{{ tr('Asistente de escritura') }}</h2>
          </div>
          <button type="button" class="close" (click)="close()" [attr.aria-label]="tr('Cerrar asistente')">×</button>
        </header>

        <p class="privacy">{{ tr('La Musa genera propuestas con IA externa. Enviaremos tu indicación, fragmento y contexto recuperado del proyecto (capítulos, personajes, relaciones y canon) al proveedor elegido. Automático puede usar Gemini, Groq o Cloudflare AI. No incluyas datos sensibles. Puedes seguir escribiendo sin usar IA.') }}</p>
        <scr-omnis-context [projectId]="projectId()" [scope]="knowledgeScope()" [universeId]="universeId()" [disabled]="assistant.loading()" (scopeChanged)="setKnowledgeScope($event)" (universeChanged)="setUniverse($event)"/>
        <label class="sharing-permission">
          <input type="checkbox" [checked]="sharingAccepted()" [disabled]="assistant.loading()" (change)="sharingAccepted.set($any($event.target).checked)" />
          <span>{{ tr('Autorizo el envío a {providers} para esta propuesta.', {providers: sharingProviderLabel()}) }}</span>
        </label>
        <a class="privacy" routerLink="/legal/privacidad">{{ tr('Consultar la política de privacidad') }}</a>

        <scr-advanced-section [label]="tr('Contexto y opciones de La Musa')"><section class="provider-controls" [attr.aria-label]="tr('IA y cuota personal de La Musa')">
          <label for="musa-provider">{{ tr('Proveedor') }}
            <select id="musa-provider" [value]="assistant.providerPreference()" [disabled]="assistant.loading()" (change)="setProvider($event)">
              <option value="AUTO">{{ tr('Automático (recomendado)') }}</option>
              @for (provider of providers; track provider.id) { <option [value]="provider.id" [disabled]="providerLocked(provider.id)">{{ provider.label }}{{ providerLocked(provider.id) ? tr('· Nivel 40') : '' }}</option> }
            </select>
          </label>
          <p class="provider-note">{{ tr('Automático usa alternativas si falla un proveedor. La selección manual usa únicamente el elegido.') }}</p>
          <div class="capacity-heading"><span>{{ tr('Tu saldo de La Musa') }}</span>
            <button type="button" [disabled]="assistant.statusLoading() || assistant.loading()" (click)="assistant.refreshProviderStatus(true)">{{ tr('Actualizar') }}</button>
          </div>
          @if (assistant.statusLoading()) { <p class="provider-note" role="status">{{ tr('Consultando tu cuota…') }}</p> }
          @if (assistant.statusError(); as error) { <p class="provider-note" role="status">{{ tr('{p0} No se muestra un saldo estimado.', {p0: (error)}) }}</p> }
          @if (assistant.providerStatus(); as status) {
            @if (!status.enabled) { <p class="provider-note" role="status">{{ tr('La Musa está temporalmente pausada.') }}</p> }
            <p class="provider-note">{{ tr('{p0} Esta acción cuesta {p1} unidad(es).', {p0: (status.plan === 'FREE' ? tr('Cuota gratuita independiente para cada IA.') : tr('Tu saldo Premium se comparte entre las IA.')), p1: (status.actionCosts[selectedAction()])}) }}</p>
            @for (capacity of status.providers; track capacity.provider) {
              <div class="provider-capacity" [class.selected]="assistant.providerPreference() === capacity.provider">
                <div><strong>{{ providerName(capacity.provider) }}</strong><span>{{ tr('{p0} / {p1} unidades tuyas hoy', {p0: (remaining(capacity.daily)), p1: (capacity.daily.limit)}) }}</span></div>
                <progress [max]="capacity.daily.limit" [value]="remaining(capacity.daily)" [attr.aria-label]="tr('{p0}: {p1} de {p2} unidades personales disponibles hoy', {p0: (providerName(capacity.provider)), p1: (remaining(capacity.daily)), p2: (capacity.daily.limit)})"></progress>
                <small>{{ tr('{p0} · {p1} / {p2} este mes', {p0: (capacityLabel(capacity)), p1: (remaining(capacity.monthly)), p2: (capacity.monthly.limit)}) }}</small>
              </div>
            }
            @if (status.plan === 'PREMIUM') { <div class="personal-capacity">
              <strong>{{ tr('Tu cuota {p0}', {p0: (status.plan === 'PREMIUM' ? 'Premium' : tr('gratuita'))}) }}</strong>
              <span>{{ tr('{p0}/{p1} unidades hoy · {p2}/{p3} este mes', {p0: (remaining(status.userDaily)), p1: (status.userDaily.limit), p2: (remaining(status.userMonthly)), p3: (status.userMonthly.limit)}) }}</span>
              <progress [max]="status.userDaily.limit" [value]="barValue(status.userDaily)" [attr.aria-label]="tr('Unidades personales consumidas hoy')"></progress>
              <small>{{ tr('{p0}/{p1} solicitudes hoy · {p2}/min · {p3}/hora', {p0: (remaining(status.userRequests)), p1: (status.userRequests.limit), p2: (status.userMinute.limit), p3: (status.userHour.limit)}) }}</small>
              <small>{{ tr('Esta acción consume {p0} unidad(es).', {p0: (status.actionCosts[selectedAction()])}) }}</small>
            </div> }
            <p class="provider-note">{{ tr('El saldo diario se renueva a las 00:00 UTC y el mensual el día 1. En el plan gratuito, una propuesta fallida libera las unidades reservadas de esa IA. Automático elige una IA disponible; no combina sus saldos. La disponibilidad puede variar.') }}</p>
          }
        </section>

        @if (knowledgeScope()==='SCENE') { @if (requestContext(); as context) {
          <details class="context-inspector">
            <summary>{{ tr('Contexto usado · {p0} entidades · {p1} hallazgos', {p0: (context.story.entities.length), p1: (context.story.findings.length)}) }}</summary>
            <p>{{ tr('Perfil {p0} · {p1}.', {p0: (context.profile), p1: (context.provenance.join(' + '))}) }}</p>
            @if (contextView(); as view) {
              <p>{{ tr('POV {p0} · {p1} · ubicación {p2}.', {p0: (view.pov), p1: (view.mode), p2: (view.location)}) }}</p>
              <p>{{ tr('Personaje POV: {p0}. Punto narrativo: {p1} · {p2}.', {p0: (view.povCharacter), p1: (context.document.title), p2: (context.narrative.narrativeDate || tr('fecha sin confirmar'))}) }}</p>
              <p>{{ tr('Conocimiento del POV: {p0}. Las creencias no se presentan como verdad del mundo.', {p0: (view.knowledge)}) }}</p>
              @if (view.entities) { <p>{{ tr('Entidades: {p0}.', {p0: (view.entities)}) }}</p> }
              <p>{{ tr('{p0} eventos · {p1} reglas de canon · {p2} relaciones · {p3} memorias.', {p0: (view.events), p1: (view.canon), p2: (view.relationships), p3: (view.memories)}) }}</p>
            }
            @if (context.unknowns.length) { <p>{{ tr('Sin confirmar: {p0}', {p0: (context.unknowns.join(' · '))}) }}</p> }
          </details>

        } }

        </scr-advanced-section>@if (knowledgeScope()==='SCENE') { @if (selection(); as excerpt) {
          <blockquote><small>{{ tr('Fragmento seleccionado') }}</small>“{{ excerpt.quotedText }}”</blockquote>
        } @else {
          <p class="scope"><app-icon name="file-text" size="14" />  {{ tr('Se usará un extracto acotado del documento.') }}</p>
        } } @else {
          <p class="scope"><app-icon name="file-text" size="14" /> {{ knowledgeScope()==='WORK' ? tr('Obra completa · análisis del autor') : tr('Libros vinculados · análisis del autor') }}</p>
        }

        <div class="assistant-actions" role="group" [attr.aria-label]="tr('Acciones del asistente')">
          @for (action of actions(); track action.id) {
            <button
              type="button"
              [class.active]="selectedAction() === action.id"
              [attr.aria-pressed]="selectedAction() === action.id"
              (click)="selectedAction.set(action.id)"
            >{{ action.label }}</button>
          }
        </div>

        <p class="action-hint">{{ actionInfo().hint }}</p>
        <label>
          <span>{{ tr('Indicación opcional') }}</span>
          <textarea
            rows="2"
            maxlength="500"
            [value]="instruction()"
            (input)="setInstruction($event)"
            [placeholder]="tr('Ej.: conserva el tono melancólico y la primera persona')"
          ></textarea>
        </label>

        <button type="button" class="ask" [disabled]="assistant.loading() || contextRefreshing() || !sharingAccepted() || (knowledgeScope()==='UNIVERSE'&&!universeId())" (click)="run()">
          <app-icon name="sparkles" size="16" />
          {{ assistant.loading() ? tr('Luma está leyendo…') : contextRefreshing() ? tr('Actualizando contexto…') : tr('Crear propuesta') }}
        </button>

        @if (assistant.error(); as error) {
          <div class="assistant-error" role="alert">
            <strong>{{ tr('No se cambió tu texto') }}</strong><span>{{ error }}</span>
            <button type="button" [disabled]="contextRefreshing() || !sharingAccepted()" (click)="run()">{{ tr('Reintentar') }}</button>
            @if (selectedAction() === 'REVIEW') {
              <a [routerLink]="['/projects', projectId(), 'review']" (click)="close()">
                
                {{ tr('Abrir el centro de revisión de Scriptoria') }}
              </a>
            }
          </div>
        }

        @if (assistant.result(); as result) {
          <section class="assistant-result" aria-live="polite">
            @if(result.omnis;as memory){<p class="scope" role="status">{{tr('{p0} de {p1} documentos indexados; {p2} fuentes consultadas para esta respuesta.',{p0:memory.coverage.indexed,p1:memory.coverage.total,p2:memory.sources})}}</p>
            @if(memory.limitations.length){<p class="scope">{{tr('La recuperación tiene límites de evidencia o presupuesto. No prueba ausencia de hechos en el resto de la obra.')}}</p>}}
            <header><h3>{{ result.title }}</h3><small>{{ result.remainingUnits === undefined ? tr('Propuesta lista') : result.remainingUnits + ' unidades disponibles' }}{{ result.provider && result.plan === 'FREE' ? ' · ' + providerName(result.provider) : '' }}</small></header>
            @if (result.contextStatus) {
              <small class="scope" role="status">{{ result.contextStatus === 'PARTIAL'
                ? tr('Las fuentes consultadas cubren solo una parte del manuscrito; no prueban qué conoce cada personaje.')
                : tr('No se pudo consultar el contexto guardado. Esta propuesta usa el contexto local, sin verificar sus fuentes.') }}</small>
            }
            @if (result.provider) {
              <small class="scope">
                {{ tr('Propuesta de {p0}', {p0: (result.provider === 'GEMINI' ? 'Gemini' : result.provider === 'GROQ' ? 'Groq' : 'Cloudflare AI')}) }}@if (result.fallback) {  {{ tr('· proveedor alternativo') }} }
              </small>
            }
            @if (proposalIsStale()) {
              <div class="assistant-warning" role="status">
                
                {{ tr('El documento cambió desde que se generó esta propuesta. Puedes copiarla o generar otra; no reemplazará el texto nuevo.') }}
              </div>
            }
            @if (result.grounding; as grounding) {
              <aside class="proposal-warning" [attr.aria-label]="tr('Procedencia narrativa')">
                <strong>{{ grounding.contentKind === 'EVIDENCE_REPORT' ? tr('Análisis con evidencia · revisión del autor') : grounding.contentKind === 'EXTRACTIVE' ? tr('Resumen con citas textuales') : tr('Propuesta editorial: requiere tu revisión') }}</strong>
                <span>{{ tr('Contexto parcial. Las citas verifican texto de origen; no certifican la verdad del canon.') }}</span>
                <details><summary>{{ tr('Ver evidencia e inferencias') }}</summary>
                  @for (claim of grounding.claims; track $index) {
                    <p><strong>{{ claim.kind === 'SOURCE_QUOTE' ? tr('Cita textual') : claim.kind === 'INFERENCE' ? tr('Inferencia') : claim.kind === 'UNKNOWN' ? tr('Desconocido') : tr('Propuesta') }}</strong>: {{ claim.text }}</p>
                    @for (sourceId of claim.sourceIds; track sourceId) { <small>{{ tr('Fuente: {p0}', {p0: (sourceId)}) }}</small> }
                    @for (quote of claim.quotes; track $index) { <blockquote>{{ quote }}</blockquote> }
                  }
                  @for (source of grounding.sources; track source.id) {
                    <p><small>{{ tr('{p0} · {p1} · versión {p2}', {p0: (source.kind === 'LOCAL_DRAFT' ? tr('Borrador local sin confirmar en servidor') : source.kind === 'CANON_DECLARATION' ? tr('Regla declarada por el autor') : tr('Manuscrito guardado')), p1: (source.documentId ?? tr('Canon')), p2: (source.version ?? tr('local'))}) }}</small></p>
                    @if ((source.kind === 'MANUSCRIPT'||source.kind==='STRUCTURED_RECORD') && source.documentId) {
                      <a [routerLink]="['/projects', source.projectId ?? projectId(), 'documents', source.documentId]" (click)="close()">{{source.title || tr('Abrir documento de origen')}} · {{source.from}}–{{source.to}}</a>
                    }
                  }
                </details>
              </aside>
            }
            <div class="result-text">{{ result.content }}</div>
            @if (result.notes.length) {
              <ul>@for (note of result.notes; track note) { <li>{{ note }}</li> }</ul>
            }
            @if (result.validation?.status === 'WARNING') {
              <aside class="proposal-warning" role="status">
                <strong>{{ tr('Revisión recomendada') }}</strong>
                @for (warning of result.validation?.warnings ?? []; track warning) { <span>{{ warning }}</span> }
              </aside>
            }
            <div class="result-actions">
              @if (knowledgeScope()==='SCENE' && selection()) {
                <button type="button" class="primary" [disabled]="proposalIsStale() || contextRefreshing()" (click)="apply('REPLACE')">{{ tr('Reemplazar selección') }}</button>
              }
              @if(knowledgeScope()==='SCENE'){<button type="button" [disabled]="proposalIsStale() || contextRefreshing()" (click)="apply('INSERT')">{{ tr('Insertar en el cursor') }}</button>}
              <button type="button" (click)="copy()">{{ tr('Copiar') }}</button>
              @if (knowledgeScope()==='SCENE' && result.action === 'SUMMARIZE' && !generatedFromSelection()) {
                <button type="button" [disabled]="proposalIsStale() || contextRefreshing() || summarySaving()" (click)="saveChapterSummary()">{{ tr('Guardar resumen del capítulo') }}</button>
              }
              <button type="button" (click)="assistant.reset()">{{ tr('Descartar') }}</button>
            </div>
            @if (copyNotice()) { <small class="copy-notice" role="status">{{ copyNotice() }}</small> }
            <details class="report-response">
              <summary>{{ tr('Denunciar respuesta de IA') }}</summary>
              <p class="privacy">{{ tr('Se enviarán el identificador de la respuesta, el motivo y tu comentario. No adjuntamos automáticamente el manuscrito ni la respuesta. Describe el problema sin datos privados.') }}</p>
              <label>{{ tr('Motivo') }}<select [value]="reportReason()" (change)="reportReason.set($any($event.target).value)">
                <option value="UNSAFE">{{ tr('Contenido peligroso o ilegal') }}</option>
                <option value="CHILD_SAFETY">{{ tr('Seguridad de menores') }}</option>
                <option value="HATE">{{ tr('Odio o acoso') }}</option>
                <option value="PRIVACY">{{ tr('Privacidad') }}</option>
                <option value="OTHER">{{ tr('Otro problema') }}</option>
              </select></label>
              <label>{{ tr('Comentario opcional') }}<textarea rows="2" maxlength="2000" [value]="reportDetail()" (input)="reportDetail.set($any($event.target).value)"></textarea></label>
              <button type="button" [disabled]="reportSending() || reportedRequest() === result.requestId" (click)="reportResponse()">{{ tr('Enviar denuncia') }}</button>
              @if (reportNotice()) { <p role="status">{{ reportNotice() }}</p> }
            </details>
          </section>
        }
      </aside>
    }
  `,
  styles: [`
    .sharing-permission{display:flex;align-items:flex-start;gap:10px;font-weight:400;line-height:1.5}.sharing-permission input{flex:none;margin-top:4px;width:20px;height:20px}.report-response{font-size:var(--scr-type-micro);overflow-wrap:anywhere}.report-response summary{min-height:44px;cursor:pointer}.report-response select{max-width:100%;min-height:44px;background:var(--scr-input-bg);color:var(--ion-text-color)}.report-response button{min-height:44px;padding:8px 12px;background:transparent;border:1px solid var(--scr-border);color:var(--ion-text-color);border-radius:var(--scr-radius-sm)}
    .provider-controls{margin:12px 0;padding:10px;border:1px solid var(--scr-border);border-radius:var(--scr-radius-md)}.provider-controls label{margin:0}.provider-controls select{width:100%;min-height:44px;padding:8px;border:1px solid var(--scr-border);border-radius:var(--scr-radius-sm);background:var(--scr-input-bg,var(--scr-bg-sunken));color:var(--ion-text-color);font:inherit}.provider-note{margin:7px 0;color:var(--scr-text-secondary);font-size:var(--scr-type-nano);line-height:1.5}.capacity-heading{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:var(--scr-type-nano)}.capacity-heading button{min-height:40px;padding:5px 8px;border:1px solid var(--scr-border);border-radius:var(--scr-radius-sm);background:transparent;color:var(--ion-text-color)}.provider-capacity{padding:8px 0;border-bottom:1px solid var(--scr-border)}.provider-capacity.selected{border-left:2px solid var(--scr-primary);padding-left:8px}.provider-capacity>div{display:flex;justify-content:space-between;flex-wrap:wrap;gap:4px;font-size:var(--scr-type-nano)}.provider-capacity small,.personal-capacity small{display:block;margin-top:3px;color:var(--scr-text-secondary);font-size:var(--scr-type-nano);overflow-wrap:anywhere}.provider-capacity summary{min-height:36px;display:flex;align-items:center;cursor:pointer;font-size:var(--scr-type-nano);color:var(--scr-text-secondary)}.provider-controls progress{display:block;width:100%;height:6px;margin:6px 0;accent-color:var(--scr-primary);border:0;border-radius:8px;overflow:hidden;background:var(--scr-border)}.provider-controls progress::-webkit-progress-bar{background:var(--scr-border)}.provider-controls progress::-webkit-progress-value{background:var(--scr-primary)}.provider-controls progress::-moz-progress-bar{background:var(--scr-primary)}.personal-capacity{display:grid;gap:4px;padding-top:10px;font-size:var(--scr-type-nano)}
    :host{display:contents}.assistant-backdrop{position:fixed;inset:0;z-index:129;background:var(--scr-overlay);backdrop-filter:var(--scr-glass-blur-soft)}.assistant-panel{position:fixed;z-index:130;inset:0 0 0 auto;width:min(430px,100%);padding:18px;overflow:auto;overscroll-behavior:contain;background:var(--scr-panel-bg);border-left:1px solid color-mix(in srgb,var(--scr-primary) 40%,var(--scr-border));box-shadow:-20px 0 64px rgba(0,0,0,.35);color:var(--ion-text-color)}.assistant-panel>header{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:11px;align-items:center}.assistant-panel h2,.assistant-panel h3{margin:2px 0;font-family:var(--scr-heading-font)}.assistant-panel h2{font-size:1.2rem}.eyebrow{color:var(--scr-accent-contrast);font-size:var(--scr-type-nano);font-weight:700;letter-spacing:0;text-transform:uppercase}.companion-mark{position:relative;display:grid;place-items:center;width:48px;height:48px;border:1px solid color-mix(in srgb,var(--scr-primary) 48%,var(--scr-border));border-radius:var(--scr-radius-md);background:transparent;color:var(--scr-accent-contrast);box-shadow:none;overflow:visible}.companion-mark app-mascot-avatar{width:54px}.close{width:40px;height:40px;border:0;background:transparent;color:var(--scr-text-secondary);font-size:1.5rem}.privacy,.scope,.action-hint{color:var(--scr-text-secondary);font-size:var(--scr-type-micro);line-height:1.5}.scope{display:flex;align-items:center;gap:6px}.context-inspector{margin:9px 0;padding:8px 10px;border:1px solid var(--scr-border);border-radius:var(--scr-radius-md);color:var(--scr-text-secondary);font-size:var(--scr-type-nano)}.context-inspector p{margin:6px 0}.context-debugger{border-style:dashed}.assistant-panel blockquote{margin:12px 0;padding:11px 13px;max-height:110px;overflow:auto;border-left:2px solid var(--scr-primary);border-radius:0 10px 10px 0;background:color-mix(in srgb,var(--scr-primary) 7%,transparent);font:italic var(--scr-type-micro)/1.55 var(--scr-body-font)}.assistant-panel blockquote small{display:block;margin-bottom:5px;color:var(--scr-text-secondary);font-style:normal}.assistant-actions{display:flex;gap:6px;overflow-x:auto;padding:3px 0 7px;scrollbar-width:thin}.assistant-actions button{flex:none;min-height:36px;padding:7px 10px;border:1px solid var(--scr-border);border-radius:var(--scr-radius-sm);background:transparent;color:var(--scr-text-secondary);font-size:var(--scr-type-nano)}.assistant-actions button.active{border-color:var(--scr-primary);background:color-mix(in srgb,var(--scr-primary) 12%,transparent);color:var(--ion-text-color)}label{display:grid;gap:6px;margin-top:12px;font-size:var(--scr-type-micro);font-weight:650}textarea{width:100%;resize:vertical;padding:10px;border:1px solid var(--scr-border);border-radius:var(--scr-radius-md);background:var(--scr-input-bg,var(--scr-bg-sunken));color:var(--ion-text-color);font:inherit}.ask{display:flex;align-items:center;justify-content:center;gap:7px;width:100%;min-height:44px;margin-top:12px;border:0;border-radius:var(--scr-radius-md);background:var(--scr-primary);color:var(--scr-text-on-accent);font-weight:750}.ask:disabled{opacity:.65}.assistant-error{display:grid;gap:5px;margin-top:12px;padding:12px;border:1px solid color-mix(in srgb,var(--scr-danger) 40%,var(--scr-border));border-radius:var(--scr-radius-md);background:color-mix(in srgb,var(--scr-danger) 7%,transparent);font-size:var(--scr-type-micro)}.assistant-error button{justify-self:start;border:0;background:transparent;color:var(--scr-danger);font-weight:700}.assistant-result{display:grid;gap:10px;margin-top:14px;padding:16px 0;border:0;border-top:1px solid var(--scr-border-strong);border-radius:0;background:transparent}.assistant-result>header{display:flex;justify-content:space-between;gap:10px;align-items:start}.assistant-result h3{font-size:1rem}.assistant-result header small,.dev-result{color:var(--scr-text-secondary);font-size:var(--scr-type-nano);text-align:right}.result-text{white-space:pre-wrap;font:var(--scr-type-body)/1.65 var(--scr-writing-font,var(--scr-body-font))}.assistant-result ul{margin:0;padding-left:18px;color:var(--scr-text-secondary);font-size:var(--scr-type-micro)}.assistant-warning,.proposal-warning{display:grid;gap:4px;padding:9px 10px;border:1px solid color-mix(in srgb,var(--scr-warning,#d6a84f) 42%,var(--scr-border));border-radius:var(--scr-radius-md);background:color-mix(in srgb,var(--scr-warning,#d6a84f) 8%,transparent);font-size:var(--scr-type-nano)}.result-actions{display:flex;gap:6px;flex-wrap:wrap}.result-actions button{min-height:38px;padding:7px 10px;border:1px solid var(--scr-border);border-radius:var(--scr-radius-md);background:transparent;color:var(--ion-text-color);font-size:var(--scr-type-nano);font-weight:700}.result-actions .primary{border-color:var(--scr-primary);background:var(--scr-primary);color:var(--scr-text-on-accent)}.copy-notice{color:var(--scr-success)}@media(max-width:700px){.assistant-panel{inset:auto 0 0;width:100%;max-height:88dvh;border-left:0;border-top:1px solid color-mix(in srgb,var(--scr-primary) 40%,var(--scr-border));border-radius:8px 8px 0 0;padding-bottom:max(18px,env(safe-area-inset-bottom))}}@media(prefers-reduced-motion:reduce){.assistant-backdrop{backdrop-filter:none}}
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WritingAssistantPanelComponent {
  readonly tr = uiText;

  readonly assistant = inject(WritingAssistantService);
  readonly mascots = inject(MascotService);
  private readonly rewards = inject(RewardPersonalizationService);
  private readonly memory = inject(AssistantMemoryService);
  private readonly sessions = inject(SessionService);
  readonly providers = ASSISTANT_PROVIDERS;
  readonly remaining = quotaRemaining;
  readonly barValue = quotaBarValue;
  readonly capacityLabel = providerCapacityLabel;
  private companionRequested = false;
  readonly devMode = !environment.production;
  readonly open = input(false);
  readonly projectId = input.required<string>();
  readonly documentId = input.required<string>();
  readonly projectTitle = input('');
  readonly documentTitle = input('');
  readonly writingLocale = input.required<WritingLocale>();
  readonly documentText = input('');
  readonly selection = input<WritingAssistantSelection | null>(null);
  readonly characterNames = input<readonly string[]>([]);
  readonly locationNames = input<readonly string[]>([]);
  readonly chapterTitles = input<readonly string[]>([]);
  readonly narrativeContext = input<NarrativeContext | null>(null);
  readonly contextRefreshing = input(false);
  readonly preferredAction = input<WritingAssistantAction | null>(null);
  readonly closed = output<void>();
  readonly applied = output<AssistantApplyEvent>();

  readonly selectedAction = signal<WritingAssistantAction>('CONTINUE');
  readonly instruction = signal('');
  readonly knowledgeScope=signal<OmnisScope>('SCENE');
  readonly universeId=signal<string|null>(null);
  readonly sharingAccepted = signal(false);
  readonly sharingProviderLabel = computed(() => this.assistant.providerPreference() === 'AUTO' ? 'Gemini, Groq, Cloudflare AI' : this.providerName(this.assistant.providerPreference()));
  readonly reportReason = signal('UNSAFE');
  readonly reportDetail = signal('');
  readonly reportSending = signal(false);
  readonly reportNotice = signal('');
  readonly reportedRequest = signal<string | null>(null);
  readonly copyNotice = signal('');
  private readonly generatedFromDocument = signal<string | null>(null);
  private generatedSelection: WritingAssistantSelection | null = null;
  private generatedScope: { projectId: string; documentId: string; requestKey: string } | null = null;
  private generatedSource: { fingerprint: string | null; version: number | null; updatedAt: string | null; title: string } | null = null;
  private readonly generatedNarrativeSource = signal<string | null>(null);
  readonly generatedFromSelection = signal(false);
  readonly summarySaving = signal(false);
  readonly actions = computed(() => {
    const selectionActions: readonly WritingAssistantAction[] = ['IMPROVE', 'DIALOGUE', 'POETIC', 'SUMMARIZE', 'REVIEW'];
    const documentActions: readonly WritingAssistantAction[] = ['CONTINUE', 'IDEAS', 'UNBLOCK', 'NAMES', 'REVIEW'];
    const allowed = new Set(this.knowledgeScope()==='SCENE'?(this.selection() ? selectionActions : documentActions):['REVIEW','SUMMARIZE','IDEAS','UNBLOCK']);
    return WRITING_ASSISTANT_ACTIONS.filter(action => allowed.has(action.id));
  });
  readonly actionInfo = computed(() => this.actions().find(action => action.id === this.selectedAction()) ?? WRITING_ASSISTANT_ACTIONS[0]);
  readonly requestContext = computed(() => {
    const context = this.narrativeContext();
    return context ? selectProfileContext({ ...context, profile: profileForAction(this.selectedAction()) }) : null;
  });
  readonly contextDebug = computed(() => {
    const context = this.requestContext();
    if (!context) return null;
    const serializedChars = safeSerializedLength(context);
    return {
      serializedChars,
      profile: context.profile,
      items: inspectContext(context),
      estimatedTokens: Math.ceil(serializedChars / 4),
      toolCount: toolsForAction(this.selectedAction()).length,
      fingerprint: context.fingerprint.slice(0, 16),
      memoryCount: context.story.memories.length,
      unknownCount: context.unknowns.length,
    };
  });
  readonly contextView = computed(() => {
    const context = this.requestContext();
    if (!context) return null;
    const location = context.story.entities.find(entity => entity.id === context.narrative.locationEntityId)?.name;
    return {
      pov: context.narrative.pov === 'UNSET' ? 'sin confirmar' : context.narrative.pov,
      povCharacter: context.story.entities.find(entity => entity.id === context.narrative.povEntityId)?.name ?? 'sin confirmar',
      knowledge: !context.narrative.povEntityId || !context.narrative.currentEventId ? 'UNKNOWN'
        : context.story.knowledge?.assertions.some(assertion => assertion.status === 'CONFLICTING') ? 'CONFLICTING'
          : context.story.knowledge ? `${context.story.knowledge.assertions.filter(assertion => assertion.status === 'KNOWS').length} afirmaciones conocidas en la muestra` : 'UNAVAILABLE',
      mode: context.narrative.narrativeMode,
      location: location ?? (context.narrative.locationEntityId ? 'identificada' : 'sin confirmar'),
      entities: context.story.entities.slice(0, 6).map(entity => entity.name).join(', '),
      events: context.story.timeline.length,
      canon: context.story.canon.length,
      relationships: context.story.relationships.length,
      memories: context.story.memories.length,
    };
  });
  readonly proposalIsStale = computed(() => Boolean(
    this.assistant.result()
      && (this.generatedFromDocument() !== this.documentText()
        || this.generatedScope?.projectId !== this.projectId()
        || this.generatedScope?.documentId !== this.documentId()
        || this.generatedNarrativeSource() !== (this.requestContext()?.freshness.sourceFingerprint ?? null)
        || this.generatedScope?.requestKey !== this.assistant.resultRequestKey()),
  ));
  readonly lumaLabel = computed(() => this.mascots.luma()?.state === 'HATCHED' ? 'Luma' : 'Huevo de Chispa');
  readonly lumaVariant = computed<MascotVisualVariant>(() => {
    if (this.mascots.luma()?.state !== 'HATCHED') return 'egg-closed';
    if (this.assistant.error()) return 'concerned';
    if (this.assistant.result()) return 'happy';
    return 'thinking';
  });
  readonly lumaAccessoryTokens = computed(() =>
    this.mascots.equippedAccessoryTokens('LUMA', this.rewards.library()?.definitions));

  constructor() {
    effect(() => {
      this.sessions.user()?.id; this.projectId(); this.documentId(); this.open(); this.assistant.providerPreference();
      this.sharingAccepted.set(false);
      this.reportDetail.set(''); this.reportNotice.set(''); this.reportedRequest.set(null);
    });
    effect(() => {
      if (this.open() && this.sessions.user()?.id) {
        // Track scope changes but do not read status signals inside the effect.
        this.projectId();
        queueMicrotask(() => { if (this.open()) void this.assistant.refreshProviderStatus(); });
      }
    });
    // The editor itself remains light. Companion data is requested only when
    // the writer actually opens the assistant panel.
    effect(() => {
      if (!this.open() || this.companionRequested) return;
      this.companionRequested = true;
      queueMicrotask(() => {
        void Promise.all([this.mascots.initialize(), this.rewards.initialize()]);
      });
    });
    effect(() => {
      const actions = this.actions();
      if (actions.some(action => action.id === this.selectedAction())) return;
      this.selectedAction.set(actions[0]?.id ?? 'CONTINUE');
    }, { allowSignalWrites: true });
    effect(() => {
      const preferred = this.preferredAction();
      if (preferred && this.actions().some(action => action.id === preferred)) {
        this.selectedAction.set(preferred);
      }
    }, { allowSignalWrites: true });
  }

  async run(): Promise<void> {
    if (this.contextRefreshing() || this.assistant.loading() || !this.sharingAccepted()) return;
    const scope=this.knowledgeScope?.()??'SCENE',universe=scope==='UNIVERSE'?this.universeId():null;
    if(scope==='UNIVERSE'&&!universe)return;
    const preference = this.assistant.providerPreference();
    this.sharingAccepted.set(false);
    this.copyNotice.set('');
    this.generatedFromDocument.set(this.documentText());
    this.generatedSelection = this.selection();
    this.generatedFromSelection.set(Boolean(this.generatedSelection));
    this.generatedScope = { projectId: this.projectId(), documentId: this.documentId(), requestKey: newAssistantRequestKey() };
    const contextualized = this.requestContext();
    this.generatedNarrativeSource.set(contextualized?.freshness.sourceFingerprint ?? null);
    this.generatedSource = { fingerprint: contextualized?.document.sourceFingerprint ?? null,
      version: contextualized?.document.sourceVersion ?? null, updatedAt: contextualized?.document.sourceUpdatedAt ?? null, title: this.documentTitle() };
    await this.assistant.assist({
      knowledgeScope:scope,universeId:universe,
      aiSharing: {accepted: true, version: '2026-10-27', providers: preference === 'AUTO' ? ['GEMINI', 'GROQ', 'CLOUDFLARE_AI'] : [preference]},
      providerPreference: this.assistant.providerPreference(),
      requestKey: this.generatedScope.requestKey,
      action: this.selectedAction(),
      projectId: this.projectId(),
      documentId: this.documentId(),
      projectTitle: this.projectTitle(),
      documentTitle: this.documentTitle(),
      writingLocale: this.writingLocale(),
      documentText: scope==='SCENE'?this.documentText():'',
      selectedText: scope==='SCENE'?this.selection()?.quotedText ?? null:null,
      instruction: this.instruction(),
      characterNames: this.characterNames(),
      locationNames: this.locationNames(),
      chapterTitles: this.chapterTitles(),
      narrativeContext: contextualized,
      contextFingerprint: contextualized?.fingerprint ?? null,
      // The bounded, fingerprinted context already carries these read-only
      // projections. Sending a second copy as toolResults only duplicates the
      // manuscript-adjacent metadata in the Edge prompt.
      toolResults: [],
    });
  }

  close(): void {
    this.sharingAccepted.set(false);
    this.assistant.reset();
    this.closed.emit();
  }

  async reportResponse(): Promise<void> {
    const result = this.assistant.result(), owner = this.sessions.user()?.id;
    if (!result || !owner || this.reportSending() || this.reportedRequest() === result.requestId) return;
    this.reportSending.set(true);
    try {
      await this.assistant.reportResponse(result.requestId, this.reportReason(), this.reportDetail());
      if (this.sessions.user()?.id !== owner || this.assistant.result()?.requestId !== result.requestId) return;
      this.reportedRequest.set(result.requestId);
      this.reportNotice.set(this.tr('Denuncia recibida. Gracias por avisarnos.'));
      this.reportDetail.set('');
    } catch {
      if (this.sessions.user()?.id === owner && this.assistant.result()?.requestId === result.requestId)
        this.reportNotice.set(this.tr('No se pudo enviar la denuncia. Inténtalo de nuevo.'));
    } finally { this.reportSending.set(false); }
  }

  apply(mode: AssistantApplyEvent['mode']): void {
    if((this.knowledgeScope?.()??'SCENE')!=='SCENE')return;
    const result = this.assistant.result();
    if (!result || this.proposalIsStale() || this.contextRefreshing() || this.generatedFromDocument() === null || !this.generatedScope) return;
    this.applied.emit({ mode, text: result.content, selection: this.generatedSelection,
      ...this.generatedScope, sourceText: this.generatedFromDocument()! });
    this.assistant.reset();
    this.closed.emit();
  }

  async copy(): Promise<void> {
    const text = this.assistant.result()?.content;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      this.copyNotice.set(uiText("Propuesta copiada."));
    } catch {
      this.copyNotice.set(uiText("No se pudo copiar automáticamente; puedes seleccionar el texto."));
    }
  }

  async saveChapterSummary(): Promise<void> {
    if((this.knowledgeScope?.()??'SCENE')!=='SCENE')return;
    const result = this.assistant.result();
    const scope = this.generatedScope, source = this.generatedSource;
    if (!result || result.action !== 'SUMMARIZE' || this.proposalIsStale() || this.contextRefreshing() || this.summarySaving()
      || this.generatedSelection || !scope || !source || scope.projectId !== this.projectId() || scope.documentId !== this.documentId()
      || scope.requestKey !== this.assistant.resultRequestKey()) return;
    this.summarySaving.set(true);
    try {
      await this.memory.rememberChapterSummary(
        scope.projectId, scope.documentId, source.title, result.content,
        source.fingerprint, source.version, source.updatedAt,
      );
      this.copyNotice.set(uiText("Resumen guardado en la memoria privada del proyecto."));
    } catch {
      this.copyNotice.set(uiText("No se pudo guardar el resumen; la propuesta sigue disponible."));
    } finally {
      this.summarySaving.set(false);
    }
  }

  setInstruction(event: Event): void {
    this.instruction.set((event.target as HTMLTextAreaElement).value.slice(0, 500));
  }

  setKnowledgeScope(scope:OmnisScope):void{this.sharingAccepted.set(false);this.assistant.reset();this.knowledgeScope.set(scope);if(scope!=='SCENE')this.selectedAction.set('REVIEW');if(scope!=='UNIVERSE')this.universeId.set(null);}
  setUniverse(id:string|null):void{this.sharingAccepted.set(false);this.assistant.reset();this.universeId.set(id);}

  setProvider(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    if (this.providerLocked(value)) return;
    if (value === 'AUTO' || this.providers.some(provider => provider.id === value)) {
      this.assistant.providerPreference.set(value as AssistantProviderPreference);
    }
  }

  providerName(id: string): string { return this.providers.find(provider => provider.id === id)?.label ?? id; }
  providerLocked(id:string):boolean { return this.assistant.providerStatus()?.providers.find(item=>item.provider===id)?.progressionUnlocked===false; }
}

function safeSerializedLength(value: unknown): number {
  try {
    return JSON.stringify(value).length;
  } catch {
    return 0;
  }
}
