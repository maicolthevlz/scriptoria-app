import '@angular/compiler';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LEGAL_DOCUMENTS_BY_SLUG } from './legal-document.page';
import { TERMS_OF_SERVICE } from './terms-of-service.content';
import { PRIVACY_POLICY } from './privacy-policy.content';

describe('public legal document routing regressions', () => {
  it.each(['condiciones', 'terminos', 'terms'])('%s opens the existing terms, never the privacy fallback', slug => {
    expect(LEGAL_DOCUMENTS_BY_SLUG[slug]).toBe(TERMS_OF_SERVICE);
  });
  it.each(['privacidad', 'privacy'])('%s opens the existing privacy document', slug => {
    expect(LEGAL_DOCUMENTS_BY_SLUG[slug]).toBe(PRIVACY_POLICY);
  });
  it('reacts to route parameter changes and resets its own reading position', () => {
    const source = readFileSync('src/app/domains/legal/legal-document.page.ts', 'utf8');
    expect(source).toContain('toSignal(this.route.paramMap');
    expect(source).toContain("this.params().get('slug')");
    expect(source).toContain('scrollTo({ top: 0, left: 0 })');
  });
});
