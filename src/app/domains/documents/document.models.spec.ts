import { describe, expect, it, vi } from 'vitest';

import { countWords, documentMetrics } from './document.models';

describe('document metrics', () => {
  it('segments alphabetic writing without relying on whitespace-only splitting', () => {
    expect(countWords('Hello, world! This is Scriptoria.', 'en-US')).toBe(5);
    expect(countWords('Olá, mundo!')).toBe(2);
  });

  it('counts Japanese writing through Unicode segmentation', () => {
    expect(countWords('これは日本語の文章です。次の文です。', 'ja-JP')).toBeGreaterThan(1);
    expect(documentMetrics('これは日本語の文章です。', 'ja-JP').wordCount).toBeGreaterThan(0);
  });

  it.each(['es-CO', 'en-US', 'ja-JP', 'zh-CN', 'th-TH', 'ko-KR', 'ar', 'hi', 'el', 'tr'])('preserves full ICU word counts at hard boundaries in %s', locale => {
    const alphabet = ['Árboles y luz; l’amour, co-operar 42.', 'これは日本語です中文测试', 'ภาษาไทยทดสอบ', '안녕하세요 세계', 'مرحبا بالعالم', 'नमस्ते दुनिया', 'ΟΣ ΟΣΑ', 'İstanbul Işık', 'cafe\u0301 👩🏽‍💻'];
    for (const separator of ['\n', '\r', '\r\n', '\u2028', '\u2029', '\n\n']) {
      const text = alphabet.join(separator).repeat(3);
      const expected = [...new Intl.Segmenter(locale, {granularity:'word'}).segment(text)].filter(s => s.isWordLike).length;
      expect(countWords(text, locale)).toBe(expected);
    }
  });

  it('does not truncate a long single paragraph or a long manuscript', () => {
    expect(countWords('La luz y el bosque. '.repeat(10000))).toBe(50000);
    expect(countWords('La luz y el bosque.\n'.repeat(10000))).toBe(50000);
  });

  it('retains the fallback with unavailable segmenter and invalid legacy locale', () => {
    expect(countWords('Árbol luz', 'not_a_locale')).toBe(2);
    vi.stubGlobal('Intl', {...Intl, Segmenter:undefined});
    try { expect(countWords('café luz 中文')).toBe(4); }
    finally { vi.unstubAllGlobals(); }
  });
});
