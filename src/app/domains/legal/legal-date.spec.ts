import '@angular/compiler';
import {afterEach,describe,expect,it} from 'vitest';
import {configureUiLocale} from '../../shared/i18n/ui-locale';
import {formatLegalEffectiveDate} from './legal-document.page';
afterEach(()=>configureUiLocale('es-CO','es-CO','America/Bogota'));
describe('legal civil dates',()=>{
  it.each(['America/Bogota','America/Los_Angeles','Pacific/Kiritimati'])('never shifts the effective day in %s',zone=>{
    configureUiLocale('es-CO','es-CO',zone);
    expect(formatLegalEffectiveDate('2026-10-27')).toBe('27 de octubre de 2026');
  });
  it('localizes the wording without changing the legal date',()=>{
    configureUiLocale('en-US','en-US','America/Los_Angeles');
    expect(formatLegalEffectiveDate('2026-10-27')).toBe('October 27, 2026');
  });
});
