import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

import { isPublicLegalUrl, publicLegalLinkTarget } from './public-legal-layout.models';

describe('public legal layout route boundary', () => {
  it('reads legal documents inside native apps instead of opening their internal origin in Chrome', () => {
    expect(publicLegalLinkTarget(true)).toBe('_self');
    expect(publicLegalLinkTarget(false)).toBe('_blank');
    const source = readFileSync('src/app/features/pages.ts', 'utf8');
    expect(source.match(/\[target\]="legalLinkTarget"/gu)).toHaveLength(2);
    expect(source).toContain('publicLegalLinkTarget(Capacitor.isNativePlatform())');
  });
  it('recognises legal documents with query parameters', () => {
    expect(isPublicLegalUrl('/legal/privacidad')).toBe(true);
    expect(isPublicLegalUrl('/legal/terms?from=play')).toBe(true);
  });

  it('does not classify private or similarly named routes as legal', () => {
    expect(isPublicLegalUrl('/home')).toBe(false);
    expect(isPublicLegalUrl('/settings/legal')).toBe(false);
    expect(isPublicLegalUrl('/legalistic')).toBe(false);
  });

  it('declares one projection slot shared by public and private branches', () => {
    const source = readFileSync('src/app/shared/shell/app-shell.component.ts', 'utf8');
    expect(source.match(/<ng-content\b/gu)).toHaveLength(1);
    expect(source).toContain('<ng-template #routeContent>');
    expect(source.match(/\[ngTemplateOutlet\]="routeContent"/gu)).toHaveLength(2);
  });

  it('keeps the router marker out of flow so the real document fits the viewport', () => {
    const source = readFileSync('src/app/shared/layout/public-legal-layout.component.ts', 'utf8');
    expect(source).toMatch(/\.public-legal-content > router-outlet\s*\{[^}]*display:\s*none/u);
    expect(source).toContain('--scr-text: #f1e9de');
    expect(source).toContain('--scr-muted: #c8b8a9');
  });
});
