import { Injectable, computed, signal } from '@angular/core';

import { GlobalSettingsService } from '../../domains/settings/global-settings.service';
import {uiText,formatUiCurrency} from './ui-locale';
import {
  InterfaceLocale,
  INTERFACE_LANGUAGE_OPTIONS,
  TextDirection,
  WRITING_LANGUAGE_OPTIONS,
  languageDisplayName,
  localeDirection,
  normalizeInterfaceLocale,
  pseudoLocalize,
  regionalFormatOptions,
  writingLocaleForInterface,
} from './scriptoria-i18n.models';

type TranslationKey =
  | 'settings.language.title'
  | 'settings.language.interface'
  | 'settings.language.region'
  | 'settings.language.timezone'
  | 'settings.language.hint'
  | 'project.writingLanguage'
  | 'project.writingLanguageHint'
  | 'onboarding.languageSuggestion'
  | 'writing.intelligenceUnavailable';

const CATALOG: Readonly<Record<InterfaceLocale, Readonly<Record<TranslationKey, string>>>> = {
  'es-CO': {
    'settings.language.title': 'Idioma y región',
    'settings.language.interface': 'Idioma de Scriptoria',
    'settings.language.region': 'Formato regional',
    'settings.language.timezone': 'Zona horaria',
    'settings.language.hint': 'El idioma de la interfaz no cambia el idioma de tus proyectos.',
    'project.writingLanguage': 'Idioma de escritura',
    'project.writingLanguageHint': 'Define el idioma del manuscrito y de sus herramientas de escritura.',
    'onboarding.languageSuggestion': 'Idioma sugerido según tu dispositivo:',
    'writing.intelligenceUnavailable': 'La asistencia lingüística aún no está disponible para este idioma.',
  },
  'en-US': {
    'settings.language.title': 'Language and region',
    'settings.language.interface': 'Scriptoria language',
    'settings.language.region': 'Regional format',
    'settings.language.timezone': 'Time zone',
    'settings.language.hint': 'The interface language does not change your projects’ writing language.',
    'project.writingLanguage': 'Writing language',
    'project.writingLanguageHint': 'Sets the manuscript language and its writing tools.',
    'onboarding.languageSuggestion': 'Suggested from your device:',
    'writing.intelligenceUnavailable': 'Writing assistance is not available for this language yet.',
  },
  'pt-BR': {
    'settings.language.title': 'Idioma e região',
    'settings.language.interface': 'Idioma do Scriptoria',
    'settings.language.region': 'Formato regional',
    'settings.language.timezone': 'Fuso horário',
    'settings.language.hint': 'O idioma da interface não altera o idioma de escrita dos seus projetos.',
    'project.writingLanguage': 'Idioma de escrita',
    'project.writingLanguageHint': 'Define o idioma do manuscrito e das ferramentas de escrita.',
    'onboarding.languageSuggestion': 'Idioma sugerido pelo seu dispositivo:',
    'writing.intelligenceUnavailable': 'A assistência de escrita ainda não está disponível para este idioma.',
  },
};

@Injectable({ providedIn: 'root' })
export class ScriptoriaI18nService {
  /** Development-only diagnostic toggle; it is intentionally not a user setting. */
  readonly pseudoLocalization = signal(false);
  readonly interfaceLocale = computed(() => this.preferences.settings().interfaceLocale);
  readonly regionLocale = computed(() => this.preferences.settings().regionLocale);
  readonly timezone = computed(() => this.preferences.settings().timezone);
  readonly direction = computed<TextDirection>(() => localeDirection(this.interfaceLocale()));
  readonly writingLanguageOptions = WRITING_LANGUAGE_OPTIONS;
  readonly interfaceLanguageOptions = INTERFACE_LANGUAGE_OPTIONS;
  readonly regionalFormatOptions = computed(()=>regionalFormatOptions(this.interfaceLocale(),this.regionLocale()));

  constructor(private readonly preferences: GlobalSettingsService) {}

  t(key: TranslationKey): string {
    const locale = normalizeInterfaceLocale(this.interfaceLocale());
    const copy = CATALOG[locale][key] ?? CATALOG['es-CO'][key] ?? key;
    return this.pseudoLocalization() ? pseudoLocalize(copy) : copy;
  }

  text(source:string,parameters:Readonly<Record<string,string|number|null|undefined>>={}):string{return uiText(source,parameters);}
  formatCurrency(value:number,currency:string):string{return formatUiCurrency(value,currency);}
  selectInterfaceLocale(locale:string):void{this.preferences.update({interfaceLocale:normalizeInterfaceLocale(locale)});}

  formatDate(value: Date | string | number, options: Intl.DateTimeFormatOptions = {}): string {
    return new Intl.DateTimeFormat(this.regionLocale(), { timeZone: this.timezone(), ...options }).format(new Date(value));
  }

  formatNumber(value: number, options: Intl.NumberFormatOptions = {}): string {
    return new Intl.NumberFormat(this.regionLocale(), options).format(value);
  }

  formatRelativeTime(value: number, unit: Intl.RelativeTimeFormatUnit): string {
    return new Intl.RelativeTimeFormat(this.regionLocale(), { numeric: 'auto' }).format(value, unit);
  }

  formatList(values: readonly string[]): string {
    return new Intl.ListFormat(this.regionLocale(), { style: 'long', type: 'conjunction' }).format(values);
  }

  suggestedInterfaceLocale(languages: readonly string[] = this.browserLanguages()): InterfaceLocale {
    for (const language of languages) {
      const candidate = normalizeInterfaceLocale(language);
      if (candidate !== 'es-CO' || language.toLowerCase().startsWith('es')) return candidate;
    }
    return 'es-CO';
  }

  suggestedWritingLocale(languages?: readonly string[]): string {
    return writingLocaleForInterface(this.suggestedInterfaceLocale(languages));
  }

  displayWritingLanguage(locale: string): string {
    return languageDisplayName(locale, this.interfaceLocale());
  }

  private browserLanguages(): readonly string[] {
    return typeof navigator === 'undefined' ? [] : navigator.languages;
  }
}
