import { describe, expect, it } from 'vitest';

import { MAX_ALIASES, formatAliases, parseAliases } from './entity.models';

/**
 * Lo que se guarde aquí decide qué nombres reconoce el emparejador. Un alias
 * basura no ensucia una ficha: mete menciones falsas en el grafo, y la
 * revisión de continuidad razonará sobre ellas.
 */

describe('de texto a lista', () => {
  it('separa por comas y limpia los bordes', () => {
    expect(parseAliases('Roiz,  la capitana ,el comandante'))
      .toEqual(['Roiz', 'la capitana', 'el comandante']);
  });

  it('aguanta comas de más sin quejarse', () => {
    // Devolverle un error de restricción por una coma sobrante sería absurdo.
    expect(parseAliases('Roiz,,, la capitana,')).toEqual(['Roiz', 'la capitana']);
  });

  it('descarta lo que la base rechazaría', () => {
    expect(parseAliases('a, ok, ' + 'x'.repeat(61))).toEqual(['ok']);
  });

  it('no guarda el mismo alias dos veces', () => {
    // Distinguir mayúsculas solo gastaría uno de los doce sitios.
    expect(parseAliases('Roiz, roiz, ROIZ')).toEqual(['Roiz']);
  });

  it('respeta el tope de la columna', () => {
    const muchos = Array.from({ length: 30 }, (_, i) => `alias${i}`).join(', ');
    expect(parseAliases(muchos)).toHaveLength(MAX_ALIASES);
  });

  it('colapsa los espacios interiores', () => {
    expect(parseAliases('la    capitana')).toEqual(['la capitana']);
  });

  it('devuelve nada cuando no hay nada', () => {
    expect(parseAliases('')).toEqual([]);
    expect(parseAliases('   ,  , ')).toEqual([]);
  });
});

describe('de lista a texto', () => {
  it('vuelve a como se escribe', () => {
    expect(formatAliases(['Roiz', 'la capitana'])).toBe('Roiz, la capitana');
  });

  it('aguanta ausencia de alias', () => {
    expect(formatAliases([])).toBe('');
    expect(formatAliases(null)).toBe('');
    expect(formatAliases(undefined)).toBe('');
  });

  it('da la vuelta completa sin perder nada', () => {
    const original = 'Roiz, la capitana, el comandante';
    expect(formatAliases(parseAliases(original))).toBe(original);
  });
});
