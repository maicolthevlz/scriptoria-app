import { describe, expect, it } from 'vitest';

import { reviewDialogue, summarizeDialogue } from './dialogue-lens';

/**
 * Esta lente le dice al escritor que su manuscrito no cumple sus propias
 * normas. Si se equivoca, es peor que no existir: nadie discute con un
 * corrector dos veces, lo apaga. Por eso hay tantos tests de «esto NO debe
 * saltar» como de «esto sí».
 */

const dialogo = (...lines: string[]) => lines.join('\n');

describe('la raya española', () => {
  it('caza el guion donde va la raya', () => {
    // Lo que pasa siempre: nadie teclea —, se teclea - y se confía.
    const issues = reviewDialogue(dialogo('-Hola -dijo ella.', '-No respondió él.'), 'EM_DASH');
    expect(issues).toHaveLength(2);
    expect(issues[0].kind).toBe('WRONG_DASH');
    expect(issues[0].found).toBe('-');
    expect(issues[0].expected).toBe('—');
  });

  it('caza también la semirraya, que es la que mete el corrector automático', () => {
    const issues = reviewDialogue(dialogo('–Hola.', '–Adiós.'), 'EM_DASH');
    expect(issues.every(issue => issue.kind === 'WRONG_DASH')).toBe(true);
  });

  it('calla cuando la raya está bien puesta', () => {
    expect(reviewDialogue(dialogo('—Hola —dijo ella.', '—Adiós.'), 'EM_DASH')).toEqual([]);
  });

  it('avisa del espacio tras la raya', () => {
    // «— Hola» es lo que hace Word; en español la raya va pegada.
    const issues = reviewDialogue(dialogo('— Hola.', '— Adiós.'), 'EM_DASH');
    expect(issues).toHaveLength(2);
    expect(issues[0].kind).toBe('DASH_SPACING');
  });

  it('señala la línea, para poder ir', () => {
    const issues = reviewDialogue(dialogo('Narración.', '-Hola.', '', '-Adiós.'), 'EM_DASH');
    expect(issues.map(issue => issue.line)).toEqual([2, 4]);
  });
});

describe('mezclar convenciones', () => {
  it('avisa cuando la obra usa comillas latinas y aparecen inglesas', () => {
    const issues = reviewDialogue(dialogo('«Hola».', '"Adiós".'), 'ANGLE_QUOTES');
    expect(issues).toHaveLength(1);
    expect(issues[0].kind).toBe('MIXED_CONVENTION');
    expect(issues[0].expected).toBe('«');
  });

  it('acepta la comilla tipográfica como comilla inglesa', () => {
    // Los teclados y los editores sustituyen " por “ sin avisar.
    expect(reviewDialogue(dialogo('"Hola".', '“Adiós".'), 'QUOTES')).toHaveLength(1);
  });
});

describe('cuándo se calla', () => {
  it('no dice nada si la obra no declaró convención', () => {
    // Sin norma no hay incumplimiento, y adivinarla sería inventarle una regla
    // que el escritor no puso.
    expect(reviewDialogue(dialogo('-Hola.', '-Adiós.'), 'UNSET')).toEqual([]);
  });

  it('no dice nada con una sola línea de diálogo', () => {
    // Una línea no es una costumbre. Saltar aquí es lo que convierte esto en
    // el corrector que se apaga a los dos días.
    expect(reviewDialogue(dialogo('Narración larga.', '-Hola.'), 'EM_DASH')).toEqual([]);
  });

  it('no confunde narración con diálogo', () => {
    expect(reviewDialogue(dialogo(
      'Elena cruzó el patio.',
      'Marcus la esperaba, impaciente.',
      'El aire olía a hierro.',
    ), 'EM_DASH')).toEqual([]);
  });

  it('no toca un guion dentro de una frase', () => {
    // «teórico-práctico» no abre ningún diálogo.
    expect(reviewDialogue(dialogo(
      'Un enfoque teórico-práctico.',
      'Otro más —dijo— con incisos.',
    ), 'EM_DASH')).toEqual([]);
  });

  it('no dice nada de un capítulo vacío', () => {
    expect(reviewDialogue('', 'EM_DASH')).toEqual([]);
    expect(reviewDialogue('   \n  \n', 'EM_DASH')).toEqual([]);
  });
});

describe('el resumen que ve el escritor', () => {
  it('cuenta el fallo dominante, no los catorce', () => {
    const issues = reviewDialogue(dialogo('-Hola.', '-Adiós.', '-Vuelve.'), 'EM_DASH');
    expect(summarizeDialogue(issues, 'EM_DASH'))
      .toBe('3 líneas abren el diálogo con guion en vez de raya (—).');
  });

  it('concuerda en singular', () => {
    const issues = reviewDialogue(dialogo('—Bien.', '-Mal.'), 'EM_DASH');
    expect(summarizeDialogue(issues, 'EM_DASH')).toContain('una línea');
  });

  it('nombra la convención de la obra al mezclar', () => {
    const issues = reviewDialogue(dialogo('«Hola».', '"Adiós".'), 'ANGLE_QUOTES');
    expect(summarizeDialogue(issues, 'ANGLE_QUOTES')).toContain('comillas latinas');
  });

  it('no dice nada cuando no hay nada que decir', () => {
    expect(summarizeDialogue([], 'EM_DASH')).toBe('');
  });
});
