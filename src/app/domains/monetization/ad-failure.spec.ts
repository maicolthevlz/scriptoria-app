import {describe,it,expect} from 'vitest';
import {adFailureMessage} from './ad-failure';
describe('bounded ad failure explanations',()=>{
 it.each([
  [{status:401},'RESERVATION','sesión'],
  [{status:429},'RESERVATION','límite'],
  [{code:3},'LOAD','AdMob no tiene'],
  [{code:2},'LOAD','conectar'],
  [Error('Publisher misconfiguration'),'CONSENT','configuración'],
  [null,'CONSENT','consentimiento'],
  [null,'SHOW','cerró'],
 ] as const)('explains %j at %s',(error,phase,expected)=>expect(adFailureMessage(error,phase)).toContain(expected));
 it('never exposes raw SDK responses, tokens or server payloads',()=>{
  const secret='private prose bearer secret-token';
  for(const phase of ['CONSENT','SDK','RESERVATION','LOAD','SHOW'] as const)expect(adFailureMessage({message:secret},phase)).not.toContain(secret);
 });
});
