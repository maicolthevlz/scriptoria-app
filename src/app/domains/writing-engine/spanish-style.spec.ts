import { describe, expect, it } from 'vitest';

import { reviewStyle, summarizeStyle } from './spanish-style';

/**
 * Un corrector que se equivoca una vez ya no se usa nunca más. Por eso aquí
 * hay más casos de «esto NO debe saltar» que de «esto sí»: el trabajo difícil
 * no es encontrar el dequeísmo, es no señalar las mil frases correctas que se
 * le parecen.
 */

const clases = (texto: string) => reviewStyle(texto).map(issue => issue.kind);
const solo = (texto: string, kind: string) => reviewStyle(texto).filter(i => i.kind === kind);

describe('dequeísmo', () => {
  it('caza el error más extendido del español', () => {
    const issues = solo('Pienso de que deberíamos irnos.', 'DEQUEISMO');
    expect(issues).toHaveLength(1);
    expect(issues[0].message).toContain('Pienso que');
  });

  it('lo caza en varias personas y tiempos', () => {
    expect(solo('Creía de que era tarde.', 'DEQUEISMO')).toHaveLength(1);
    expect(solo('Resulta de que no vino.', 'DEQUEISMO')).toHaveLength(1);
    expect(solo('Me parece de que llueve.', 'DEQUEISMO')).toHaveLength(1);
  });

  it('no toca la frase correcta', () => {
    expect(clases('Pienso que deberíamos irnos.')).not.toContain('DEQUEISMO');
  });

  it('no toca un «de que» que sí corresponde', () => {
    // «Hablar de que» es correcto: el verbo rige preposición.
    expect(clases('Hablamos de que vendría el lunes.')).not.toContain('DEQUEISMO');
    expect(clases('Tengo ganas de que llegue.')).not.toContain('DEQUEISMO');
  });

  it('no se inventa nada con un verbo que admite las dos formas', () => {
    // «Informar de que» e «informar que» son ambos correctos: fuera de la lista.
    expect(clases('Me informó de que llegaba tarde.')).not.toContain('DEQUEISMO');
  });
});

describe('queísmo', () => {
  it('caza «me di cuenta que», que es el más frecuente', () => {
    const issues = solo('Me di cuenta que no estaba.', 'QUEISMO');
    expect(issues).toHaveLength(1);
    expect(issues[0].message).toContain('darse cuenta de que');
  });

  it('caza otras locuciones que rigen preposición', () => {
    expect(solo('Estoy seguro que vendrá.', 'QUEISMO')).toHaveLength(1);
    expect(solo('A pesar que llovía, salimos.', 'QUEISMO')).toHaveLength(1);
    expect(solo('Se alegra que hayas venido.', 'QUEISMO')).toHaveLength(1);
  });

  it('calla cuando la preposición ya está', () => {
    expect(clases('Me di cuenta de que no estaba.')).not.toContain('QUEISMO');
    expect(clases('Estoy seguro de que vendrá.')).not.toContain('QUEISMO');
    expect(clases('A pesar de que llovía, salimos.')).not.toContain('QUEISMO');
  });
});

describe('la cadena de «que»', () => {
  it('avisa con tres en la misma frase', () => {
    const issues = solo(
      'Dijo que creía que el hombre que esperaba no vendría.',
      'QUE_CHAIN',
    );
    expect(issues).toHaveLength(1);
    expect(issues[0].message).toContain('3 veces');
  });

  it('no avisa con dos', () => {
    expect(clases('Dijo que el hombre que esperaba no vendría.')).not.toContain('QUE_CHAIN');
  });

  it('cuenta por frase, no por párrafo', () => {
    // Tres «que» repartidos en tres frases no son una cadena.
    expect(clases('Dijo que sí. Creo que no. El que llegó era otro.'))
      .not.toContain('QUE_CHAIN');
  });

  it('no confunde «porque» ni «aunque» con «que»', () => {
    expect(clases('Vino porque quiso, aunque tarde, y se marchó.'))
      .not.toContain('QUE_CHAIN');
  });
});

describe('los verbos de filtro', () => {
  it('señala la cámara que se pone entre el lector y la escena', () => {
    const issues = solo('Vio que la puerta se abría despacio.', 'FILTER_VERB');
    expect(issues).toHaveLength(1);
    expect(issues[0].found.toLowerCase()).toBe('vio que');
  });

  it('no confunde el final de otra palabra', () => {
    // «previo que» acaba en «vio que» si se mira sin fronteras de palabra.
    expect(clases('Nada previo que fuera a pasar.')).not.toContain('FILTER_VERB');
  });

  it('encuentra varios en el mismo texto', () => {
    const texto = 'Vio que llovía. Sintió que temblaba. Notó que alguien miraba.';
    expect(solo(texto, 'FILTER_VERB').length).toBeGreaterThanOrEqual(3);
  });

  it('calla en una escena escrita en directo', () => {
    expect(clases('La puerta se abrió despacio. Llovía. Alguien miraba.'))
      .not.toContain('FILTER_VERB');
  });
});

describe('el eco', () => {
  it('caza la misma palabra repetida demasiado cerca', () => {
    const issues = solo('La penumbra lo cubría todo y en la penumbra esperaba.', 'ECHO');
    expect(issues).toHaveLength(1);
    expect(issues[0].found.toLowerCase()).toBe('penumbra');
  });

  it('no le molestan las palabras cortas', () => {
    // «casa» se repite y no canta; el umbral existe para eso.
    expect(clases('La casa estaba fría y la casa olía a hierro.')).not.toContain('ECHO');
  });

  it('deja en paz los nombres propios', () => {
    // Valentina y no Elena: «Elena» tiene cinco letras y ya la cortaba el
    // umbral de longitud, así que el test pasaba sin llegar nunca al guardia
    // de nombres propios. Lo vi porque su mutación seguía viva.
    expect(clases('Valentina cruzó el patio y Valentina no miró atrás.'))
      .not.toContain('ECHO');
  });

  it('pero no confunde el principio de frase con un nombre propio', () => {
    // La repetida es la SEGUNDA, y va en mayúscula por abrir frase. Puesta al
    // revés —minúscula la segunda— el test pasaba igual aunque el guardia
    // tomara por nombre propio todo lo que llevara mayúscula: apartar una
    // palabra sigue anotando su posición para la siguiente.
    expect(clases('La penumbra lo cubría todo. Penumbra por todas partes.'))
      .toContain('ECHO');
  });

  it('tampoco tras una raya de diálogo', () => {
    expect(clases('En la penumbra esperaba. —Penumbra —dijo ella.')).toContain('ECHO');
  });

  it('deja en paz las palabras de armazón', () => {
    expect(clases('Entonces salió, y entonces comprendió lo ocurrido.'))
      .not.toContain('ECHO');
  });

  it('no salta si están lejos', () => {
    // Relleno de palabras cortas: las de menos de siete letras no entran en el
    // eco, así que no ensucian la medida. Lo intenté con «palabra0 palabra1…»
    // y todas contaban como la misma: el extractor ignora los dígitos.
    const relleno = Array.from({ length: 60 }, () => 'y la voz del mar').join(' ');
    expect(clases(`penumbra ${relleno} penumbra`)).not.toContain('ECHO');
  });

  it('trata igual la palabra con y sin tilde', () => {
    expect(solo('El corazón latía y el corazon callaba.', 'ECHO')).toHaveLength(1);
  });
});

describe('lo que no debe romperse', () => {
  it('devuelve vacío con texto vacío', () => {
    expect(reviewStyle('')).toEqual([]);
    expect(reviewStyle('   \n  ')).toEqual([]);
  });

  it('devuelve los avisos en orden de aparición', () => {
    const texto = 'La puerta se abrió. Pienso de que era tarde. Me di cuenta que no.';
    const posiciones = reviewStyle(texto).map(issue => issue.at);
    expect(posiciones).toEqual([...posiciones].sort((a, b) => a - b));
  });

  it('no dice nada de una prosa limpia', () => {
    expect(reviewStyle('La puerta cedió con un quejido largo. Fuera llovía sobre el patio.'))
      .toEqual([]);
  });
});

describe('el resumen que ve quien escribe', () => {
  it('no dice nada cuando no hay nada', () => {
    expect(summarizeStyle([])).toBe('');
  });

  it('antepone la gramática al consejo de estilo', () => {
    // «Te falta una preposición» es un hecho; «tienes filtros» es una opinión
    // sobre tu prosa. Lo primero se corrige, lo segundo se decide.
    const issues = reviewStyle('Vio que llovía. Me di cuenta que no estaba.');
    expect(summarizeStyle(issues)).toContain('darse cuenta de que');
  });

  it('cuenta cuántos son cuando se repite el mismo', () => {
    const issues = reviewStyle('Vio que llovía. Sintió que temblaba. Notó que alguien miraba.');
    expect(summarizeStyle(issues)).toMatch(/\d+ verbos de filtro/);
  });
});
