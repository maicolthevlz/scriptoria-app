import {afterEach,beforeAll,describe,expect,it} from 'vitest';
import {configureUiLocale,deviceDisplayPreferences,formatUiCurrency,formatUiDate,formatUiNumber,loadUiCatalog,localizedNumberFormat,uiText} from './ui-locale';
import {systemModuleDisplayName} from './system-copy';
import {LocalizedDatePipe,LocalizedNumberPipe} from './localized-format.pipe';
import {CHARACTER_PROFILE_SECTIONS} from '../../domains/characters/character-profile.catalog';

beforeAll(()=>loadUiCatalog());
afterEach(()=>configureUiLocale('es-CO','es-CO','America/Bogota'));
describe('bilingual application copy',()=>{
 it('repairs exact legacy public labels without touching interpolated private names',()=>{configureUiLocale('es-CO','es-CO','UTC');expect(uiText('ColecciÃ³n Supporter')).toBe('Colección Supporter');configureUiLocale('en-US','en-US','UTC');expect(uiText('ColecciÃ³n Supporter')).toBe('Supporter collection');expect(uiText('Sin confirmar: {p0}',{p0:'ColecciÃ³n Supporter'})).toBe('Unconfirmed: ColecciÃ³n Supporter');});
 it('switches live in both directions, including already-created metadata',()=>{
  configureUiLocale('en-US','en-US','UTC');expect(uiText('Guardar')).toBe('Save');expect(CHARACTER_PROFILE_SECTIONS[0].title).toBe('Identity');
  configureUiLocale('es-CO','es-CO','UTC');expect(uiText('Guardar')).toBe('Guardar');expect(CHARACTER_PROFILE_SECTIONS[0].title).toBe('Identidad');
 });
 it('keeps private names and excerpts opaque, even when they equal a UI key',()=>{
  configureUiLocale('en-US','en-US','UTC');const privateName='Guardar',excerpt='Personajes: La Musa vive en Pergamino. <em>Inicio</em>';
  expect(uiText('Copia comprobada: {p0}',{p0:privateName})).toBe('Verified backup: Guardar');
  expect(uiText('Sin confirmar: {p0}',{p0:excerpt})).toBe('Unconfirmed: '+excerpt);
 });
 it('uses a readable source-language fallback without logging content',()=>{configureUiLocale('en-US','en-US','UTC');expect(uiText('Una clave nueva todavía sin traducir')).toBe('Una clave nueva todavía sin traducir');});
 it('localizes only canonical default module labels',()=>{
  configureUiLocale('en-US','en-US','UTC');expect(systemModuleDisplayName({key:'CHARACTERS',name:'Personajes',isCustom:false})).toBe('Characters');
  expect(systemModuleDisplayName({key:'CHARACTERS',name:'Guardar',isCustom:false})).toBe('Guardar');
  expect(systemModuleDisplayName({key:'CHARACTERS',name:'Personajes',isCustom:true})).toBe('Personajes');
 });
 it('localizes dynamic system messages while retaining their parameters',()=>{
  configureUiLocale('en-US','en-US','UTC');expect(uiText('Nivel 17 requerido')).toBe('Level 17 required');
  expect(uiText('Se restauraron 3 compras acreditadas. No se descontó Tinta.')).toBe('Restored 3 verified purchases. No Tinta was charged.');
 });
 it('can re-render a previously translated error after switching back',()=>{configureUiLocale('en-US','en-US','UTC');const message=uiText('Correo o contraseña incorrectos.');configureUiLocale('es-CO','es-CO','UTC');expect(uiText(message)).toBe('Correo o contraseña incorrectos.');});
});
describe('regional presentation',()=>{
 it('detects a supported OS language independently of manuscript language',()=>{
  expect(deviceDisplayPreferences(['ja-JP','en-GB']).interfaceLocale).toBe('en-US');expect(deviceDisplayPreferences(['en-GB']).regionLocale).toBe('en-GB');expect(deviceDisplayPreferences(['es-MX']).interfaceLocale).toBe('es-CO');expect(deviceDisplayPreferences(['invalid!','ja-JP']).interfaceLocale).toBe('es-CO');
 });
 it('updates cached formatters and pipes without changing underlying values',()=>{
  const formatter=localizedNumberFormat({minimumFractionDigits:2}),pipe=new LocalizedNumberPipe();
  configureUiLocale('en-US','en-US','UTC');expect(formatter.format(1234.5)).toBe('1,234.50');expect(pipe.transform(1234.5,'1.2-2')).toBe('1,234.50');
  configureUiLocale('es-CO','es-CO','UTC');expect(formatter.format(1234.5)).toBe('1.234,50');expect(pipe.transform(1234.5,'1.2-2')).toBe('1.234,50');
 });
 it('uses the selected time zone and keeps canonical timestamps untouched',()=>{
  const timestamp='2026-01-02T01:00:00Z';configureUiLocale('en-US','en-US','America/Bogota');expect(formatUiDate(timestamp,{day:'numeric'})).toBe('1');expect(new LocalizedDatePipe().transform(timestamp,'dd MMM','UTC')).toContain('2');expect(timestamp).toBe('2026-01-02T01:00:00Z');
 });
 it('formats currencies by their real currency code, not by UI language',()=>{configureUiLocale('en-US','en-US','UTC');expect(formatUiCurrency(12,'USD')).toContain('12.00');expect(formatUiNumber(5000)).toBe('5,000');expect(new LocalizedDatePipe().transform('not-a-date')).toBe('');});
});
