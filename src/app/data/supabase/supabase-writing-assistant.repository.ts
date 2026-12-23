import {uiText} from '../../shared/i18n/ui-locale';
import { Injectable } from '@angular/core';

import { supabase } from '../../core/services';
import {
  WritingAssistantRequest,
  WritingAssistantResponse,
} from '../../domains/assistant/writing-assistant.models';
import { WritingAssistantRepository } from '../repositories/writing-assistant.repository';
import { parseAssistantProviderStatus, type AssistantProviderStatus } from '../../domains/assistant/assistant-provider-status';

interface AssistantEnvelope extends Partial<WritingAssistantResponse> {
  readonly error?: { readonly code?: string; readonly message?: string };
}

@Injectable({ providedIn: 'root' })
export class SupabaseWritingAssistantRepository extends WritingAssistantRepository {
  override async reportResponse(requestId: string, reason: string, detail: string): Promise<void> {
    const {data, error} = await supabase.rpc('report_my_ai_response', {target_request_id: requestId, reason, detail});
    if (error || data !== true) throw new Error(uiText('No se pudo enviar la denuncia. Inténtalo de nuevo.'));
  }
  override async providerStatus(): Promise<AssistantProviderStatus> {
    const { data, error } = await supabase.functions.invoke('writing-assistant', { body: { operation: 'PROVIDER_STATUS' } });
    if (error || data?.error) throw new Error(await readableFunctionError(error, data));
    const status = parseAssistantProviderStatus(data);
    if (!status) throw new Error('No pudimos comprobar la capacidad de La Musa.');
    return status;
  }
  override async assist(request: WritingAssistantRequest, signal?: AbortSignal): Promise<WritingAssistantResponse> {
    const { data, error } = await supabase.functions.invoke('writing-assistant', { body: request, ...(signal ? { signal } : {}) });
    const envelope = data as AssistantEnvelope | null;
    if (error || envelope?.error) {
      // functions.invoke returns data=null for non-2xx responses; the server's
      // safe error code lives in FunctionsHttpError.context, not error.message.
      throw new Error(await readableFunctionError(error, envelope));
    }
    const {parseWritingAssistantResponse} = await import('../../domains/assistant/writing-assistant.contract');
    const parsed = parseWritingAssistantResponse(envelope, request.action);
    if (!parsed) {
      throw new Error('El asistente devolvió una respuesta incompleta. Inténtalo de nuevo.');
    }
    return parsed;
  }
}

// Error copy is loaded only after a failed request, keeping startup light.
async function readableFunctionError(error:unknown,envelope:AssistantEnvelope|null):Promise<string>{
 try{const formatter=await import('./writing-assistant-errors');return formatter.readableFunctionError(error,envelope);}
 catch{return uiText('El asistente no está disponible ahora. Tu texto no se modificó.');}
}
