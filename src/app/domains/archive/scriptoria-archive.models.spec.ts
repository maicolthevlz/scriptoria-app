import { describe, expect, it } from 'vitest';

import {
  ArchiveMigration,
  MAX_ARCHIVE_DOCUMENT_TEXT_CHARS,
  SCRIPTORIA_ARCHIVE_VERSION,
  archiveFileName,
  isForbiddenArchiveKey,
  migrateArchiveBody,
  readArchiveEnvelope,
  sanitizeArchiveValue,
} from './scriptoria-archive.models';

function validArchive(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    manifest: {
      format: 'scriptoria',
      formatVersion: SCRIPTORIA_ARCHIVE_VERSION,
      createdAt: '2026-01-01T00:00:00.000Z',
      appVersion: '0.1.0',
      projectType: 'BOOK',
      writingLocale: 'es-CO',
    },
    project: { identity: { title: 'La obra' } },
    ...overrides,
  };
}

describe('scriptoria archive envelope', () => {
  it('accepts a current-version archive', () => {
    const result = readArchiveEnvelope(validArchive());

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.migrated).toBe(false);
    expect(result.manifest.projectType).toBe('BOOK');
  });

  it('accepts a JSON string as well as a parsed object', () => {
    expect(readArchiveEnvelope(JSON.stringify(validArchive())).ok).toBe(true);
  });

  it('rejects text that is not JSON', () => {
    const result = readArchiveEnvelope('no soy un respaldo');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe('NOT_JSON');
  });

  it('rejects a foreign file that happens to be valid JSON', () => {
    const result = readArchiveEnvelope({ format: 'something-else', data: [] });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe('NOT_AN_ARCHIVE');
  });

  it('rejects an archive written by a newer build instead of dropping fields', () => {
    const archive = validArchive();
    (archive['manifest'] as Record<string, unknown>)['formatVersion'] = SCRIPTORIA_ARCHIVE_VERSION + 1;

    const result = readArchiveEnvelope(archive);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe('UNSUPPORTED_VERSION');
  });

  it('rejects an archive with no project body', () => {
    const archive = validArchive();
    delete archive['project'];

    const result = readArchiveEnvelope(archive);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe('MISSING_PROJECT');
  });

  it('rejects an old archive when no migration path exists', () => {
    const archive = validArchive();
    (archive['manifest'] as Record<string, unknown>)['formatVersion'] = 0.5;

    // 0.5 is not a valid integer version, so it never reaches migration.
    expect(readArchiveEnvelope(archive).ok).toBe(false);
  });

  it('rejects oversized manuscript text instead of truncating it', () => {
    const result = readArchiveEnvelope(validArchive({
      project: {
        identity: { title: 'La obra' },
        manuscript: [{ key: 'd1', text: 'x'.repeat(MAX_ARCHIVE_DOCUMENT_TEXT_CHARS + 1) }],
      },
    }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe('ARCHIVE_LIMIT_EXCEEDED');
  });
});

describe('archive sanitization', () => {
  it('flags credential-shaped and authority-shaped keys', () => {
    for (const key of ['access_token', 'password', 'entitlements', 'user_id', 'storage_path']) {
      expect(isForbiddenArchiveKey(key)).toBe(true);
    }
    for (const key of ['title', 'text', 'themes', 'wordCount']) {
      expect(isForbiddenArchiveKey(key)).toBe(false);
    }
  });

  it('strips forbidden keys at every depth without discarding the work', () => {
    const sanitized = sanitizeArchiveValue({
      project: {
        identity: { title: 'La obra', owner_id: 'someone-else' },
        manuscript: [{
          title: 'Capítulo 1',
          text: 'Texto',
          refresh_token: 'leak',
          metadata: { role: 'PROTAGONIST', secret: 'narrative' },
        }],
      },
    }) as Record<string, Record<string, never>>;

    const project = sanitized['project'] as unknown as {
      identity: Record<string, unknown>;
      manuscript: Record<string, unknown>[];
    };

    expect(project.identity['title']).toBe('La obra');
    expect(project.identity['owner_id']).toBeUndefined();
    expect(project.manuscript[0]['text']).toBe('Texto');
    expect(project.manuscript[0]['refresh_token']).toBeUndefined();
    expect(project.manuscript[0]['metadata']).toEqual({ role: 'PROTAGONIST', secret: 'narrative' });
  });

  it('drops ownership claims before they can reach the importer', () => {
    const result = readArchiveEnvelope(
      validArchive({ project: { identity: { title: 'X' }, user_id: 'victim' } }),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect((result.body['project'] as Record<string, unknown>)['user_id']).toBeUndefined();
  });
});

describe('archive migration chain', () => {
  const migrations: readonly ArchiveMigration[] = [
    {
      from: 1,
      to: 2,
      migrate: body => ({ ...body, migratedFromV1: true }),
    },
  ];

  it('is a no-op when the body is already current', () => {
    const body = { project: {} };
    expect(migrateArchiveBody(body, SCRIPTORIA_ARCHIVE_VERSION, migrations)).toBe(body);
  });

  it('throws when a version has no upgrade step', () => {
    expect(() => migrateArchiveBody({ project: {} }, -1, migrations)).toThrow(/migración/u);
  });
});

describe('archiveFileName', () => {
  it('produces a safe, accent-free file name', () => {
    expect(archiveFileName('La Corona de Ceniza')).toBe('La-Corona-de-Ceniza.scriptoria.json');
  });

  it('falls back when a title has no usable characters', () => {
    expect(archiveFileName('///')).toBe('proyecto-scriptoria.scriptoria.json');
  });

  it('termina en .json, que es lo que evita el aviso de archivo peligroso', () => {
    // Windows y los navegadores deciden si un archivo da miedo mirando su
    // extensión. Con una que no conocen —`.scriptoria` a secas— al escritor le
    // salía una advertencia de virus justo al respaldar su novela. Es una
    // afirmación sobre el sufijo, no sobre el nombre entero: mover el `.json`
    // a otro sitio devolvería el aviso.
    expect(archiveFileName('Cualquier obra').endsWith('.json')).toBe(true);
  });
});
