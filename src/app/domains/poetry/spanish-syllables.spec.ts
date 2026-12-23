import { describe, expect, it } from 'vitest';

import { formsDiphthong, isUnstressedWord, scanWord, syllabify } from './spanish-syllables';

/**
 * El silabeo castellano está fijado desde hace siglos, así que aquí no hay
 * nada que opinar: o coincide con lo que enseña la RAE o está mal. Los casos
 * elegidos son los que de verdad separan una implementación seria de una que
 * parte por vocales y espera acertar.
 */

const parte = (palabra: string) => syllabify(palabra).join('-');

describe('el silabeo', () => {
  it('reparte una consonante a la sílaba siguiente', () => {
    expect(parte('casa')).toBe('ca-sa');
    expect(parte('ventana')).toBe('ven-ta-na');
  });

  it('separa dos consonantes normales', () => {
    expect(parte('canto')).toBe('can-to');
    expect(parte('isla')).toBe('is-la');
  });

  it('no rompe los grupos inseparables', () => {
    // «a-brir», nunca «ab-rir».
    expect(parte('abrir')).toBe('a-brir');
    expect(parte('padre')).toBe('pa-dre');
    expect(parte('reflejo')).toBe('re-fle-jo');
    expect(parte('siglo')).toBe('si-glo');
  });

  it('trata los dígrafos como una sola letra', () => {
    expect(parte('muchacho')).toBe('mu-cha-cho');
    expect(parte('caballo')).toBe('ca-ba-llo');
    expect(parte('perro')).toBe('pe-rro');
  });

  it('reparte tres consonantes según formen grupo o no', () => {
    expect(parte('explicar')).toBe('ex-pli-car');
    expect(parte('instante')).toBe('ins-tan-te');
  });

  it('reparte cuatro consonantes dos y dos', () => {
    expect(parte('abstracto')).toBe('abs-trac-to');
  });
});

describe('diptongos e hiatos', () => {
  it('mantiene junto el diptongo', () => {
    expect(parte('vien-to'.replace('-', ''))).toBe('vien-to');
    expect(parte('cuadro')).toBe('cua-dro');
    expect(parte('ciudad')).toBe('ciu-dad');
  });

  it('separa dos vocales fuertes', () => {
    // «po-e-ta», que es justo lo que un contador de palabras nunca ve.
    expect(parte('poeta')).toBe('po-e-ta');
    expect(parte('caos')).toBe('ca-os');
  });

  it('rompe el diptongo cuando la débil lleva tilde', () => {
    expect(parte('río')).toBe('rí-o');
    expect(parte('había')).toBe('ha-bí-a');
    expect(parte('baúl')).toBe('ba-úl');
  });

  it('no separa dos débiles distintas', () => {
    expect(formsDiphthong('i', 'u')).toBe(true);
    expect(formsDiphthong('u', 'i')).toBe(true);
  });

  it('sí separa la misma débil repetida', () => {
    // «chi-i-ta»: dos íes no caben en una sílaba.
    expect(formsDiphthong('i', 'i')).toBe(false);
  });

  it('la fuerte con tilde sigue siendo fuerte', () => {
    // «tam-bién» es una sola sílaba en «bién», la tilde no rompe nada aquí.
    expect(parte('también')).toBe('tam-bién');
  });
});

describe('el acento', () => {
  it('manda la tilde por encima de todo', () => {
    expect(scanWord('canción').stress).toBe('AGUDA');
    expect(scanWord('árbol').stress).toBe('LLANA');
    expect(scanWord('pájaro').stress).toBe('ESDRUJULA');
  });

  it('sin tilde, acabada en vocal, n o s es llana', () => {
    expect(scanWord('casa').stress).toBe('LLANA');
    expect(scanWord('cantan').stress).toBe('LLANA');
    expect(scanWord('lunes').stress).toBe('LLANA');
  });

  it('sin tilde, acabada en otra consonante es aguda', () => {
    expect(scanWord('cantar').stress).toBe('AGUDA');
    expect(scanWord('feliz').stress).toBe('AGUDA');
  });

  it('la y final no cuenta como vocal', () => {
    // «ma-mey» es aguda; si la y contara, saldría llana.
    expect(scanWord('mamey').stress).toBe('AGUDA');
  });

  it('una palabra de una sílaba se acentúa a sí misma', () => {
    const scan = scanWord('sol');
    expect(scan.stressIndex).toBe(0);
    expect(scan.stress).toBe('AGUDA');
  });

  it('señala qué sílaba es la tónica, no solo cómo se llama', () => {
    const scan = scanWord('ventana');
    expect(scan.syllables).toEqual(['ven', 'ta', 'na']);
    expect(scan.stressIndex).toBe(1);
  });
});

describe('las palabras átonas', () => {
  it('reconoce artículos y preposiciones', () => {
    expect(isUnstressedWord('la')).toBe(true);
    expect(isUnstressedWord('de')).toBe(true);
    expect(isUnstressedWord('Por')).toBe(true);
  });

  it('no confunde una tónica con una átona', () => {
    // «él» con tilde es pronombre tónico; «el» sin tilde es artículo.
    expect(isUnstressedWord('mar')).toBe(false);
    expect(isUnstressedWord('él')).toBe(false);
  });
});

describe('casos que no deben romper nada', () => {
  it('devuelve vacío con texto sin letras', () => {
    expect(syllabify('  ,,, ')).toEqual([]);
    expect(syllabify('')).toEqual([]);
  });

  it('no pierde letras por el camino', () => {
    // Invariante: silabear y volver a juntar devuelve la misma palabra.
    for (const palabra of ['abstracto', 'murciélago', 'guitarra', 'aéreo', 'cigüeña', 'transporte']) {
      expect(syllabify(palabra).join('')).toBe(palabra);
    }
  });
});
