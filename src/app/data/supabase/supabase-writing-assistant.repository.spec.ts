import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SupabaseWritingAssistantRepository } from './supabase-writing-assistant.repository';
import type { WritingAssistantRequest } from '../../domains/assistant/writing-assistant.models';

const mocks = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('../../core/services', () => ({ supabase: { functions: { invoke: mocks.invoke } } }));
const request = { action: 'IMPROVE', requestKey: 'request-12345678' } as WritingAssistantRequest;
beforeEach(() => vi.clearAllMocks());

describe('La Musa frontend/server error boundary', () => {
  it('consults status without sending the manuscript and rejects incomplete counters', async () => {
    mocks.invoke.mockResolvedValue({ data: { providers: [] }, error: null });
    await expect(new SupabaseWritingAssistantRepository().providerStatus()).rejects.toThrow('comprobar la capacidad');
    expect(mocks.invoke).toHaveBeenCalledWith('writing-assistant', { body: { operation: 'PROVIDER_STATUS' } });
  });
  it.each([
    ['PROVIDER_CONFIG', 'proveedor habilitado'], ['FEATURE_DISABLED', 'pausada'],
    ['UNAUTHORIZED', 'Inicia sesión'], ['AI_UNITS_LIMIT', 'capacidad'],
    ['MINUTE_LIMIT', 'Espera'], ['DAILY_LIMIT', 'límite diario'], ['DUPLICATE', 'procesada'],
    ['IN_FLIGHT', 'propuesta en curso'], ['USAGE_STATE', 'comprobar la capacidad'],
  ])('shows a safe actionable message for %s from FunctionsHttpError', async (code, expected) => {
    const context = Response.json({ error: { code, message: 'secret-provider-response' } }, { status: 503 });
    mocks.invoke.mockResolvedValue({ data: null, error: { context } });
    await expect(new SupabaseWritingAssistantRepository().assist(request)).rejects.toThrow(expected);
    expect(context.bodyUsed).toBe(false);
  });
  it('never displays an unrecognized backend/provider message', async () => {
    mocks.invoke.mockResolvedValue({ data: { error: { code: 'UNKNOWN', message: 'secret manuscript' } }, error: null });
    await expect(new SupabaseWritingAssistantRepository().assist(request)).rejects.toThrow('Tu texto no se modificó');
  });
  it('handles non-JSON proxy errors and offline', async () => {
    mocks.invoke.mockResolvedValue({ data: null, error: { context: new Response('<html>Proxy error</html>') } });
    await expect(new SupabaseWritingAssistantRepository().assist(request)).rejects.toThrow('no está disponible');
    mocks.invoke.mockResolvedValue({ data: null, error: new Error('Failed to fetch') });
    await expect(new SupabaseWritingAssistantRepository().assist(request)).rejects.toThrow('necesita conexión');
  });
  it('uses the existing function and preserves the provider identity on success', async () => {
    mocks.invoke.mockResolvedValue({ error: null, data: { requestId: 'r', action: 'IMPROVE', title: 'Propuesta',
      content: 'Texto', notes: [], model: 'openai/gpt-oss-20b', provider: 'GROQ', fallback: true, remainingRequests: 3 } });
    expect(await new SupabaseWritingAssistantRepository().assist(request)).toMatchObject({ provider: 'GROQ', fallback: true });
    expect(mocks.invoke).toHaveBeenCalledWith('writing-assistant', { body: request });
  });
});
