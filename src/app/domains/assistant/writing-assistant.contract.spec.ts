import { describe, expect, it } from 'vitest';
import { parseWritingAssistantResponse } from './writing-assistant.contract';
const response = { requestId: 'fixture', action: 'CONTINUE', title: 'Propuesta', content: 'Sin aplicar', model: 'fixture', remainingRequests: 1 };
describe('assistant source coverage response contract', () => {
  it('rejects a forged grounding badge without a complete evidence envelope',()=>{
    expect(parseWritingAssistantResponse({...response,grounding:{status:'CITATIONS_VALIDATED',claims:[]}},'CONTINUE')).toBeNull();
  });
  it.each(['PARTIAL','UNAVAILABLE'] as const)('retains real server coverage %s', contextStatus => {
    expect(parseWritingAssistantResponse({ ...response, contextStatus }, 'CONTINUE')?.contextStatus).toBe(contextStatus);
  });
  it.each([undefined,'COMPLETE','SERVER_VERIFIED',true,{}])('does not invent authority from invalid/legacy status %j', contextStatus => {
    expect(parseWritingAssistantResponse({ ...response, contextStatus }, 'CONTINUE')?.contextStatus).toBeUndefined();
  });
});
