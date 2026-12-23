import { Injectable } from '@angular/core';

import { WritingLocale, normalizeWritingLocale } from '../../shared/i18n/scriptoria-i18n.models';

export type WritingAnalyzerPack = 'es' | 'en' | 'pt';
export type WritingIntelligenceStatus = 'available' | 'unavailable';

export interface WritingLanguageResolution {
  readonly writingLocale: WritingLocale;
  readonly analyzerPack: WritingAnalyzerPack | null;
  readonly localAnalyzerAvailable: boolean;
  readonly status: WritingIntelligenceStatus;
  readonly reason: string | null;
}

/**
 * A single authority for mapping BCP-47 manuscript locales to writing tools.
 * Registering a language here does not silently opt it into Spanish rules:
 * each pack must explicitly declare a local implementation.
 */
@Injectable({ providedIn: 'root' })
export class WritingLanguageResolverService {
  resolve(locale: unknown): WritingLanguageResolution {
    const writingLocale = normalizeWritingLocale(locale);
    const language = writingLocale.toLowerCase().split('-')[0];
    const analyzerPack = language === 'es' || language === 'en' || language === 'pt'
      ? language
      : null;
    // The current local analyzer has Spanish lexical rules. English and
    // Portuguese are registered packs but remain unavailable until their own
    // rule sets land; this protects writers from cross-language false advice.
    const localAnalyzerAvailable = analyzerPack === 'es';
    return {
      writingLocale,
      analyzerPack,
      localAnalyzerAvailable,
      status: localAnalyzerAvailable ? 'available' : 'unavailable',
      reason: localAnalyzerAvailable
        ? null
        : analyzerPack
          ? `El paquete local para ${writingLocale} todavía está en preparación.`
          : `No hay un paquete de análisis para ${writingLocale}.`,
    };
  }
}
