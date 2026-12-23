import { describe, expect, it, vi } from 'vitest';
import { SupabaseMutationNotAppliedError } from './supabase-mutation';
import { workspaceConflict } from '../domains/offline/workspace-mutation';
import {
  extractSupabaseErrorDetails,
  humanError,
  logSupabaseError,
  projectCardImageUrl,
  resolveLegacyProjectCoverUrl,
  sensitiveReauthenticationCredentials,
} from './services';

describe('Supabase error handling', () => {
  it('does not promise durable storage after an unconfirmed offline operation',()=>{
    vi.stubGlobal('navigator',{onLine:false});
    try{
      const message=humanError(new Error('SQLite disk full'));
      expect(message).toContain('No se pudo completar');expect(message).toContain('guardado local');
      expect(message).not.toContain('se guarda en este dispositivo');
    }finally{vi.unstubAllGlobals();}
  });
  it('explains workspace conflicts without calling them manuscript conflicts',()=>{
    expect(humanError(workspaceConflict('Compara estos ajustes.'))).toBe('Compara estos ajustes.');
  });
  it('logs bounded codes without private rows, signed URLs or tokens', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      logSupabaseError('documents.save', { code: '23505', status: 409,
        message: 'private prose', details: 'bearer secret', hint: 'https://r2.test/?signature=secret' });
      expect(log).toHaveBeenLastCalledWith('[documents.save]', { code: '23505', status: 409 });
      logSupabaseError('documents.save', { code: 'secret-token', status: Infinity });
      expect(log).toHaveBeenLastCalledWith('[documents.save]', { code: null, status: null });
    } finally { log.mockRestore(); }
  });
  it('explains a missing public API key without exposing credentials', () => {
    expect(humanError({ message: 'No API key found in request' }))
      .toContain('clave pública válida');
  });

  it('distinguishes an expired session from a network failure', () => {
    expect(humanError({ message: 'JWT expired' })).toContain('sesión expiró');
    expect(humanError(new TypeError('Failed to fetch'))).toContain('conectarnos');
  });

  it('maps RLS denials to an actionable permission message', () => {
    expect(humanError({ code: '42501', message: 'permission denied for table entities' }))
      .toContain('No tienes permiso');
  });

  it('keeps the precise message when a mutation matched no visible row', () => {
    expect(humanError(new SupabaseMutationNotAppliedError('La entidad no se restauró.')))
      .toBe('La entidad no se restauró.');
  });

  it('extracts nested PostgREST details for diagnostics', () => {
    expect(extractSupabaseErrorDetails({
      error: {
        code: '42501',
        message: 'permission denied',
        details: 'RLS',
        hint: 'authenticate',
      },
      status: 403,
    })).toEqual({
      code: '42501',
      message: 'permission denied',
      details: 'RLS',
      hint: 'authenticate',
      status: 403,
    });
  });
});

describe('project card artwork', () => {
  it('prioritizes the representative image over the project cover', () => {
    expect(projectCardImageUrl({
      representativeImageUrl: 'https://cdn.example.test/representative.webp',
      coverUrl: 'https://cdn.example.test/cover.webp',
    })).toBe('https://cdn.example.test/representative.webp');
  });

  it('falls back to cover artwork and then to the component default', () => {
    expect(projectCardImageUrl({
      representativeImageUrl: null,
      coverUrl: 'https://cdn.example.test/cover.webp',
    })).toBe('https://cdn.example.test/cover.webp');
    expect(projectCardImageUrl({ representativeImageUrl: null, coverUrl: null })).toBeNull();
  });

  it('accepts valid legacy covers but rejects unsafe or temporary URLs', () => {
    expect(resolveLegacyProjectCoverUrl('/assets/project-cover.webp')).toBe('/assets/project-cover.webp');
    expect(resolveLegacyProjectCoverUrl('https://legacy.example.test/cover.jpg'))
      .toBe('https://legacy.example.test/cover.jpg');
    expect(resolveLegacyProjectCoverUrl('blob:http://localhost/temporary')).toBeNull();
    expect(resolveLegacyProjectCoverUrl('javascript:alert(1)')).toBeNull();
  });
});

describe('sensitive account reauthentication', () => {
  it('builds credentials only for the current account', () => {
    expect(sensitiveReauthenticationCredentials(
      { email: ' writer@example.test ' },
      'current-password',
    )).toEqual({ email: 'writer@example.test', password: 'current-password' });
  });

  it('fails before any Auth call when email or password is absent', () => {
    expect(() => sensitiveReauthenticationCredentials({ email: 'writer@example.test' }, ''))
      .toThrow(/contraseña actual/u);
    expect(() => sensitiveReauthenticationCredentials(null, 'password'))
      .toThrow(/contraseña actual/u);
  });
});
