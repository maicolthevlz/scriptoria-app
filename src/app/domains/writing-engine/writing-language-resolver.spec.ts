import { describe, expect, it } from 'vitest';

import { WritingLanguageResolverService } from './writing-language-resolver.service';

describe('WritingLanguageResolverService', () => {
  const resolver = new WritingLanguageResolverService();

  it('never routes English or Portuguese manuscripts into Spanish local rules', () => {
    expect(resolver.resolve('es-MX')).toMatchObject({ analyzerPack: 'es', localAnalyzerAvailable: true });
    expect(resolver.resolve('en-US')).toMatchObject({ analyzerPack: 'en', localAnalyzerAvailable: false, status: 'unavailable' });
    expect(resolver.resolve('pt-BR')).toMatchObject({ analyzerPack: 'pt', localAnalyzerAvailable: false, status: 'unavailable' });
  });

  it('reports unsupported locales explicitly', () => {
    expect(resolver.resolve('ja-JP')).toMatchObject({ analyzerPack: null, status: 'unavailable' });
  });
});
