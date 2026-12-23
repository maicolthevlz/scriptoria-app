import { describe, expect, it } from 'vitest';

import {
  MentionCandidate,
  findEntityMentions,
  findUnlinkedMentions,
  foldWithIndex,
  foldName,
} from './entity-mentions';

/**
 * Este emparejador alimenta dos cosas a la vez: el dictado y las menciones sin
 * enlazar. La segunda es la que decide qué ve el motor de continuidad, así que
 * una coincidencia inventada aquí no es un detalle de interfaz — mete en el
 * grafo una arista que el escritor no puso, y la revisión razonará sobre ella
 * como si fuese cierta.
 */

const cast: MentionCandidate[] = [
  { entityId: 'e1', name: 'Elena', aliases: ['la hija del molinero'] },
  { entityId: 'e2', name: 'Marcus' },
  // Dos personajes que comparten apellido — pasa constantemente en una saga —
  // y el corto declarado ANTES que el largo. Si se dejase de ordenar por
  // longitud, «Vega» le robaría la coincidencia a «Comandante Vega» y la
  // mención acabaría atribuida al personaje equivocado.
  { entityId: 'e3', name: 'Vega' },
  { entityId: 'e4', name: 'Comandante Vega', aliases: ['la capitana'] },
];

const names = (text: string) => findEntityMentions(text, cast).map(m => m.name);

describe('fast folding preserves the previous Unicode/offset contract', () => {
  function original(value:string) {
    let folded=''; const map:number[]=[];
    for(let i=0;i<value.length;i++) for(const char of value[i]!.normalize('NFD').replace(/[\u0300-\u036f]/gu,'').toLowerCase()){folded+=char;map.push(i);}
    map.push(value.length);return {folded,map};
  }
  it.each(['Árbol — JOSÉ «Elena»', 'ΟΣ ΟΣΑ', 'İstanbul Işık', 'cafe\u0301', '한글 中文', '👩🏽‍💻 Elena', 'ﬃ Æ Ø ß'])('preserves text and exact offsets for %s', text => {
    expect(foldWithIndex(text)).toEqual(original(text));expect(foldName(text)).toBe(original(text).folded);
  });
  it('checks the entire fast alphabet and mixed non-Latin input', () => {
    const latin=Array.from({length:256},(_,i)=>String.fromCharCode(i)).join('')+Array.from({length:112},(_,i)=>String.fromCharCode(0x2000+i)).join('');
    for(const text of [latin,latin+'Σ',latin+'\u0301',latin.repeat(3)])expect(foldWithIndex(text)).toEqual(original(text));
  });
  it('keeps exact slices after punctuation, accents and emoji', () => {
    const text='👩🏽‍💻 — JOSÉ habló con Elena.';
    for(const mention of findEntityMentions(text,[{entityId:'j',name:'José'},...cast]))expect(text.slice(mention.start,mention.end)).toBe(mention.matched);
  });
});

describe('reconocer nombres', () => {
  it('encuentra un nombre en prosa corriente', () => {
    expect(names('elena cruzó el patio')).toEqual(['Elena']);
  });

  it('prefiere el nombre más largo al fragmento que contiene', () => {
    expect(names('el comandante vega ordenó la retirada')).toEqual(['Comandante Vega']);
  });

  it('no se salta un nombre corto cuando es el que aparece solo', () => {
    expect(names('vega bajó la mirada')).toEqual(['Vega']);
  });

  it('atribuye la mención al personaje correcto cuando comparten apellido', () => {
    // El fallo que esto vigila no es «no encuentra nada», es «encuentra al
    // otro»: una arista en el grafo apuntando a quien no era.
    const [mention] = findEntityMentions('el comandante vega ordenó la retirada', cast);
    expect(mention.entityId).toBe('e4');
    expect(mention.matched.toLowerCase()).toBe('comandante vega');
  });

  it('nunca dispara dentro de una palabra más larga', () => {
    expect(names('elenamar es otro lugar')).toEqual([]);
    expect(names('los elenas del pueblo')).toEqual([]);
  });
});

describe('alias', () => {
  it('reconoce a la entidad por cualquiera de sus formas', () => {
    expect(names('la capitana entró sin llamar')).toEqual(['Comandante Vega']);
    expect(names('la capitana no dijo nada')).toEqual(['Comandante Vega']);
  });

  it('devuelve siempre el nombre de la ficha, no lo que ponía el texto', () => {
    const [mention] = findEntityMentions('la capitana calló', cast);
    expect(mention.name).toBe('Comandante Vega');
    expect(mention.matched).toBe('la capitana');
  });

  it('ordena nombres y alias juntos por longitud', () => {
    // «la hija del molinero» es un alias largo de Elena; si alias y nombres se
    // ordenasen por separado, un nombre corto de otra entidad podría partirlo.
    const [mention] = findEntityMentions('vino la hija del molinero', cast);
    expect(mention.name).toBe('Elena');
    expect(mention.matched).toBe('la hija del molinero');
  });

  it('ignora un alias demasiado corto para distinguir nada', () => {
    const conAlias: MentionCandidate[] = [{ entityId: 'x', name: 'Nahia', aliases: ['a'] }];
    expect(findEntityMentions('a la orilla', conAlias)).toEqual([]);
  });
});

describe('menciones sin enlazar', () => {
  const texto = 'Elena cruzó el patio. Marcus la esperaba. Elena no dijo nada, y Elena siguió.';

  it('encuentra a quien se nombra pero no se enlaza', () => {
    const found = findUnlinkedMentions(texto, cast, []);
    expect(found.map(m => m.name)).toEqual(['Elena', 'Marcus']);
    expect(found[0].count).toBe(3);
  });

  it('calla sobre quien ya está enlazado', () => {
    // Es la mitad del valor: repetir lo que el escritor ya hizo es ruido.
    const found = findUnlinkedMentions(texto, cast, ['e1']);
    expect(found.map(m => m.name)).toEqual(['Marcus']);
  });

  it('pone primero a quien más se repite', () => {
    // Enlazar a quien sale tres veces cambia más el grafo que a quien sale una.
    expect(findUnlinkedMentions(texto, cast, [])[0].name).toBe('Elena');
  });

  it('reúne las distintas formas de la misma entidad', () => {
    const mixto = 'La capitana ordenó avanzar. El comandante Vega no miró atrás.';
    const [found] = findUnlinkedMentions(mixto, cast, []);
    expect(found.name).toBe('Comandante Vega');
    expect(found.count).toBe(2);
    expect(found.forms.sort()).toEqual(['La capitana', 'comandante Vega']);
  });

  it('trae una frase de ejemplo, para decidir sin abrir nada', () => {
    const [found] = findUnlinkedMentions(texto, cast, []);
    expect(found.excerpt).toContain('Elena');
    expect(found.excerpt.length).toBeLessThanOrEqual(140);
  });

  it('recorta el extracto por los dos lados cuando hay texto alrededor', () => {
    const largo = `${'palabra '.repeat(40)}Elena habló.${' palabra'.repeat(40)}`;
    const [found] = findUnlinkedMentions(largo, cast, []);
    expect(found.excerpt.startsWith('…')).toBe(true);
    expect(found.excerpt.endsWith('…')).toBe(true);
  });

  it('no dice nada de un capítulo vacío ni de un reparto vacío', () => {
    expect(findUnlinkedMentions('', cast, [])).toEqual([]);
    expect(findUnlinkedMentions(texto, [], [])).toEqual([]);
  });

  it('calla cuando ya está todo enlazado', () => {
    expect(findUnlinkedMentions(texto, cast, ['e1', 'e2', 'e3', 'e4'])).toEqual([]);
  });

  it('propone, nunca decide', () => {
    // La firma no puede enlazar nada: devuelve datos, no efectos. Un enlace es
    // una afirmación sobre la obra y la hace el escritor.
    const found = findUnlinkedMentions(texto, cast, []);
    expect(Object.isFrozen(found)).toBe(false);
    expect(found.every(m => typeof m.entityId === 'string' && m.count > 0)).toBe(true);
  });
});
