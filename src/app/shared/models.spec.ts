import { describe, expect, it } from 'vitest';
import { EMPTY_DRAFT, EMPTY_MODULES, FORMAT_DEFINITIONS, PROJECT_TYPES, TEMPLATE_MODULES, modulesFor } from './models';
import { humanError } from '../core/services';
describe('catalogue', () => {
  it('defines seven db-level types and templates', () => { expect(PROJECT_TYPES).toHaveLength(7); expect(Object.keys(TEMPLATE_MODULES)).toHaveLength(7); });
  it('defines twenty-three format presets', () => { expect(FORMAT_DEFINITIONS).toHaveLength(23); });
  it('uses minimal empty modules', () => expect(modulesFor({ ...EMPTY_DRAFT, projectType:'BOOK', templateMode:'EMPTY_PROJECT' })).toEqual(EMPTY_MODULES));
  it('builds book modules', () => expect(modulesFor({ ...EMPTY_DRAFT, projectType:'BOOK', templateMode:'RECOMMENDED_TEMPLATE' }).map(m => m.key)).toEqual(['SUMMARY','CHAPTERS','SCENES','CHARACTERS','LOCATIONS','IDEAS']));
  it('has all unique format keys', () => { const keys = FORMAT_DEFINITIONS.map(f => f.key); expect(new Set(keys).size).toBe(keys.length); });
  it('maps every format to an existing project type', () => { for (const fmt of FORMAT_DEFINITIONS) expect(PROJECT_TYPES.find(p => p.id === fmt.projectType)).toBeTruthy(); });
});
describe('humanError', () => {
  it('hides technical login errors', () => expect(humanError(new Error('Invalid login credentials'))).toBe('Correo o contraseña incorrectos.'));
  it('maps network errors', () => expect(humanError(new Error('Failed to fetch'))).toContain('conexión'));
});
