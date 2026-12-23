import { describe, expect, it } from 'vitest';

import { isLocalId, newLocalId } from './local-id';

/**
 * El id lo pone el cliente. Es la llave de crear sin conexión, así que lo que
 * se fija aquí es que tenga la forma que la base acepta y que no se repita.
 */

describe('el identificador', () => {
  it('tiene la forma de un UUID versión 4', () => {
    for (let i = 0; i < 50; i++) {
      const id = newLocalId();
      expect(isLocalId(id)).toBe(true);
      expect(id).toHaveLength(36);
    }
  });

  it('no se repite', () => {
    const many = new Set(Array.from({ length: 5000 }, () => newLocalId()));
    expect(many.size).toBe(5000);
  });

  it('rechaza lo que no es un identificador', () => {
    expect(isLocalId('')).toBe(false);
    expect(isLocalId('capitulo-7')).toBe(false);
    expect(isLocalId(null)).toBe(false);
    expect(isLocalId(123)).toBe(false);
    // Un UUID de otra versión tampoco: la base espera este formato.
    expect(isLocalId('00000000-0000-0000-0000-000000000000')).toBe(false);
  });
});
