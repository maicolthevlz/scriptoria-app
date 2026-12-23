import {uiText} from '../../shared/i18n/ui-locale';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { SessionService } from '../../core/services';

import { WritingAssistantRepository } from '../../data/repositories/writing-assistant.repository';
import { PerformanceTelemetryService } from '../../core/performance-telemetry.service';
import {
  WritingAssistantRequest,
  WritingAssistantResponse,
  normalizeAssistantRequest,
} from './writing-assistant.models';
import { validateAssistantProposal } from './assistant-response-validation';
import { type AssistantProviderPreference, type AssistantProviderStatus } from './assistant-provider-status';

@Injectable({ providedIn: 'root' })
export class WritingAssistantService {
  private readonly repository = inject(WritingAssistantRepository);
  private readonly telemetry = inject(PerformanceTelemetryService);
  private readonly sessions = inject(SessionService);
  private requestRevision = 0;
  private statusRevision = 0;
  private statusLoadedAt = 0;
  private statusOwner: string | null = null;
  private requestAbort?: AbortController;
  private requestDeadline?: ReturnType<typeof setTimeout>;

  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly result = signal<WritingAssistantResponse | null>(null);
  readonly resultRequestKey = signal<string | null>(null);
  readonly providerPreference = signal<AssistantProviderPreference>('AUTO');
  readonly providerStatus = signal<AssistantProviderStatus | null>(null);
  readonly statusLoading = signal(false);
  readonly statusError = signal<string | null>(null);

  constructor() {
    const unsubscribe = this.sessions.onUserChange(user => {
      if ((user?.id ?? null) === this.statusOwner) return;
      this.statusOwner = user?.id ?? null;
      this.statusRevision++;
      this.statusLoadedAt = 0;
      this.providerStatus.set(null);
      this.statusLoading.set(false);
      this.statusError.set(null);
      this.providerPreference.set('AUTO');
      this.reset();
    });
    inject(DestroyRef).onDestroy(unsubscribe);
  }

  /** Lazy, short-lived quota projection. Never poll during writing. */
  async refreshProviderStatus(force = false): Promise<void> {
    const userId = this.sessions.user()?.id;
    if (!userId || this.statusLoading()) return;
    if (assistantRequiresNetwork(typeof navigator === 'undefined' ? true : navigator.onLine)) {
      this.statusRevision++;
      this.providerStatus.set(null);
      this.statusLoadedAt = 0;
      this.statusError.set(uiText("Sin conexión: no se pueden verificar las cuotas."));
      return;
    }
    if (!force && this.providerStatus() && Date.now() - this.statusLoadedAt < 15_000) return;
    const revision = ++this.statusRevision;
    this.statusLoading.set(true);
    this.statusError.set(null);
    // Do not present a previous snapshot as authoritative while refreshing.
    this.providerStatus.set(null);
    try {
      const status = await this.repository.providerStatus();
      if (revision !== this.statusRevision || this.sessions.user()?.id !== userId) return;
      this.providerStatus.set(status);
      this.statusLoadedAt = Date.now();
    } catch (error) {
      if (revision !== this.statusRevision || this.sessions.user()?.id !== userId) return;
      this.statusError.set(error instanceof Error ? error.message : 'No se pudieron verificar las cuotas.');
    } finally {
      if (revision === this.statusRevision) this.statusLoading.set(false);
    }
  }

  async assist(request: WritingAssistantRequest): Promise<WritingAssistantResponse | null> {
    if (this.loading()) return null;
    if (assistantRequiresNetwork(typeof navigator === 'undefined' ? true : navigator.onLine)) {
      this.result.set(null);
      this.error.set(uiText("La Musa necesita conexión. El editor y Story Compiler siguen funcionando sin internet."));
      return null;
    }
    const revision = ++this.requestRevision;
    const controller = new AbortController();
    this.requestAbort = controller;
    this.requestDeadline = setTimeout(() => controller.abort(), 45_000);
    const userId = this.sessions.user()?.id;
    this.loading.set(true);
    this.error.set(null);
    this.result.set(null);
    this.resultRequestKey.set(null);
    const startedAt = performance.now();
    try {
      const normalized = normalizeAssistantRequest(request);
      const response = await this.repository.assist(normalized, controller.signal);
      const result = { ...response, validation: validateAssistantProposal(response.content, normalized.narrativeContext) };
      if (revision !== this.requestRevision || this.sessions.user()?.id !== userId) return null;
      this.result.set(result);
      this.resultRequestKey.set(normalized.requestKey);
      this.telemetry.record({
        metric: 'MUSA_REQUEST', context: 'EDITOR',
        durationMs: performance.now() - startedAt, numericValue: 1,
      });
      return result;
    } catch (error) {
      if (revision !== this.requestRevision || this.sessions.user()?.id !== userId) return null;
      this.error.set(error instanceof Error ? error.message : 'El asistente no está disponible ahora.');
      this.telemetry.record({
        metric: 'MUSA_REQUEST', context: 'EDITOR',
        durationMs: performance.now() - startedAt, numericValue: 0,
      });
      return null;
    } finally {
      if (revision === this.requestRevision) {
        clearTimeout(this.requestDeadline);
        this.requestDeadline = undefined;
        this.requestAbort = undefined;
        this.loading.set(false);
        // Invalidates an in-flight read from before this request, too.
        this.statusRevision++;
        this.statusLoading.set(false);
        this.statusLoadedAt = 0;
        void this.refreshProviderStatus(true);
      }
    }
  }

  reset(): void {
    this.requestRevision++;
    this.requestAbort?.abort();
    this.requestAbort = undefined;
    clearTimeout(this.requestDeadline);
    this.requestDeadline = undefined;
    this.loading.set(false);
    this.error.set(null);
    this.result.set(null);
    this.resultRequestKey.set(null);
  }

  async reportResponse(requestId: string, reason: string, detail: string): Promise<void> {
    if (!this.sessions.user()?.id || this.result()?.requestId !== requestId) throw new Error(uiText('La respuesta ya no está disponible.'));
    await this.repository.reportResponse(requestId, reason, detail.trim().slice(0, 2000));
  }
}

export function assistantRequiresNetwork(online: boolean): boolean {
  return !online;
}
