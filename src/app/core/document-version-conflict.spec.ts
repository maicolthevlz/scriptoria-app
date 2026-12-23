import { describe, expect, it } from 'vitest';
import { isDocumentVersionConflict } from './document-version-conflict';

describe('document version conflict contract', () => {
  it('recognizes the actual PostgREST plain error without HTTP status', () => {
    expect(isDocumentVersionConflict({ code: 'PT409', message: 'Document version conflict', details: null })).toBe(true);
  });
  it('supports only the known legacy business conflict', () => {
    expect(isDocumentVersionConflict({ code: '40001', message: 'Document version conflict' })).toBe(true);
    expect(isDocumentVersionConflict({ code: '40001', message: 'could not serialize access due to concurrent update' })).toBe(false);
  });
  it('does not misclassify permissions, network errors or malformed values', () => {
    for (const error of [null, undefined, 'Document version conflict', {}, { code: '42501' }, new TypeError('Failed to fetch')]) {
      expect(isDocumentVersionConflict(error)).toBe(false);
    }
  });
});
