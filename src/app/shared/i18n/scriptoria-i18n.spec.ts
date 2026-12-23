import { describe, expect, it } from 'vitest';

import {
  localeDirection,
  normalizeInterfaceLocale,
  normalizeWritingLocale,
  pseudoLocalize,
  regionalFormatOptions,
  writingLocaleForInterface,
} from './scriptoria-i18n.models';

describe('Scriptoria locale foundation', () => {
  it('retains detected regional formats outside the short interface language list',()=>{const values=regionalFormatOptions('en-US','en-NZ');expect(values.some(option=>option.value==='en-NZ')).toBe(true);expect(values.find(option=>option.value==='en-GB')?.label).toContain('English');expect(regionalFormatOptions('es-CO','es-AR').some(option=>option.value==='es-AR')).toBe(true);});
  it('keeps UI locales constrained while preserving a project writing locale', () => {
    expect(normalizeInterfaceLocale('en-GB')).toBe('en-US');
    expect(normalizeInterfaceLocale('invalid locale')).toBe('es-CO');
    expect(normalizeWritingLocale('ja-jp')).toBe('ja-JP');
    expect(writingLocaleForInterface('pt-PT')).toBe('pt-BR');
  });

  it('has a future-proof RTL direction contract', () => {
    expect(localeDirection('ar-EG')).toBe('rtl');
    expect(localeDirection('es-CO')).toBe('ltr');
  });

  it('pseudo-localizes without treating it as a real locale', () => {
    expect(pseudoLocalize('Create project')).toBe('［Çrëàtë prôjëçt］');
  });
});
