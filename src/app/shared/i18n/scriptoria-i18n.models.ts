/**
 * Locale contracts are intentionally independent from both UI copy and a
 * project's manuscript. A person can use Scriptoria in English while writing
 * a novel in Portuguese, for example.
 */
export const INTERFACE_LOCALES = ['es-CO', 'en-US', 'pt-BR'] as const;
export type InterfaceLocale = typeof INTERFACE_LOCALES[number];
export const INTERFACE_LANGUAGE_OPTIONS = [
  { value: 'es-CO', label: 'Español (Colombia)' },
  { value: 'en-US', label: 'English (United States)' },
] as const;

export const WRITING_LANGUAGE_OPTIONS = [
  { value: 'es-CO', label: 'Español (Colombia)' },
  { value: 'en-US', label: 'English (United States)' },
  { value: 'pt-BR', label: 'Português (Brasil)' },
  { value: 'ja-JP', label: '日本語' },
] as const;

/** A canonical BCP-47 tag. It is open so projects can retain any valid locale. */
export type WritingLocale = string;
export type TextDirection = 'ltr' | 'rtl';

export const DEFAULT_INTERFACE_LOCALE: InterfaceLocale = 'es-CO';
export const DEFAULT_REGION_LOCALE = 'es-CO';
export const DEFAULT_WRITING_LOCALE: WritingLocale = 'es-CO';
export const DEFAULT_TIMEZONE = 'America/Bogota';

const RTL_LANGUAGES = new Set(['ar', 'arc', 'ckb', 'dv', 'fa', 'he', 'nqo', 'ps', 'sd', 'ug', 'ur', 'yi']);

export function canonicalizeLocale(value: unknown, fallback: string): string {
  if (typeof value !== 'string' || !value.trim()) return fallback;
  try {
    return Intl.getCanonicalLocales(value.trim())[0] ?? fallback;
  } catch {
    return fallback;
  }
}

export function normalizeInterfaceLocale(value: unknown): InterfaceLocale {
  const locale = canonicalizeLocale(value, DEFAULT_INTERFACE_LOCALE);
  if ((INTERFACE_LOCALES as readonly string[]).includes(locale)) return locale as InterfaceLocale;
  const language = locale.split('-')[0];
  return INTERFACE_LOCALES.find(candidate => candidate.startsWith(`${language}-`)) ?? DEFAULT_INTERFACE_LOCALE;
}

export function normalizeRegionLocale(value: unknown): string {
  return canonicalizeLocale(value, DEFAULT_REGION_LOCALE);
}

export function normalizeWritingLocale(value: unknown): WritingLocale {
  return canonicalizeLocale(value, DEFAULT_WRITING_LOCALE);
}

export function normalizeTimeZone(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) return DEFAULT_TIMEZONE;
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: value.trim() }).resolvedOptions().timeZone;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

export function writingLocaleForInterface(value: unknown): WritingLocale {
  return normalizeInterfaceLocale(value);
}

export function localeDirection(locale: string): TextDirection {
  return RTL_LANGUAGES.has(locale.toLowerCase().split('-')[0]) ? 'rtl' : 'ltr';
}

/**
 * System stacks only: no font files are introduced by localization. The first
 * suitable installed font wins, then the platform's generic family takes over.
 */
export function localeFontStack(locale: string, family: 'ui' | 'editor' = 'ui'): string {
  const language = locale.toLowerCase().split('-')[0];
  if (language === 'ja' || language === 'zh' || language === 'ko') {
    return family === 'editor'
      ? '"Yu Mincho", "Hiragino Mincho ProN", "Noto Serif CJK", serif'
      : 'system-ui, "Yu Gothic", "Hiragino Kaku Gothic ProN", "Noto Sans CJK", sans-serif';
  }
  if (localeDirection(locale) === 'rtl') {
    return family === 'editor'
      ? '"Noto Naskh Arabic", "Geeza Pro", serif'
      : 'system-ui, "Noto Sans Arabic", "Geeza Pro", sans-serif';
  }
  return family === 'editor'
    ? 'Georgia, Cambria, "Times New Roman", serif'
    : 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
}

export function languageDisplayName(locale: WritingLocale, displayLocale = DEFAULT_INTERFACE_LOCALE): string {
  try {
    return new Intl.DisplayNames([displayLocale], { type: 'language' }).of(locale) ?? locale;
  } catch {
    return locale;
  }
}

/** A detected region must remain selectable even if it is outside the short list. */
export function regionalFormatOptions(displayLocale:string,currentRegion:string):readonly {value:string;label:string}[]{
  const values=[...new Set(['es-CO','es-ES','es-MX','en-US','en-GB','en-CA','en-AU',normalizeRegionLocale(currentRegion)])];
  return values.map(value=>({value,label:languageDisplayName(value,normalizeInterfaceLocale(displayLocale))}));
}

export function pseudoLocalize(value: string): string {
  const glyphs: Record<string, string> = {
    a: 'à', e: 'ë', i: 'ï', o: 'ô', u: 'ü', A: 'À', E: 'Ë', I: 'Ï', O: 'Ô', U: 'Ü',
    c: 'ç', C: 'Ç', n: 'ñ', N: 'Ñ', y: 'ÿ', Y: 'Ÿ',
  };
  const transformed = value.replace(/[aeiouAEIOUcCnNyY]/gu, char => glyphs[char] ?? char);
  return `［${transformed}］`;
}
