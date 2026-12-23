import { describe, expect, it } from 'vitest';

import {
  MAX_DIFF_PARAGRAPHS,
  describeDiff,
  diffParagraphs,
  paragraphs,
  summarizeDiff,
} from './conflict-diff';

/**
 * Ver las dos versiones antes de elegir. Lo que se fija aquí es que el
 * resultado se pueda **leer de arriba abajo** —lo común en su sitio— y que un
 * capítulo enorme no cuelgue la pestaña justo cuando alguien intenta salvar su
 * trabajo.
 */

const local = ['Uno', 'Dos mío', 'Tres'].join('\n\n');
const remote = ['Uno', 'Dos suyo', 'Tres'].join('\n\n');

describe('los párrafos', () => {
  it('son las unidades con contenido', () => {
    expect(paragraphs('Uno\n\n\nDos\n\n   \n\nTres')).toEqual(['Uno', 'Dos', 'Tres']);
  });

  it('un texto vacío no tiene ninguno', () => {
    expect(paragraphs('   \n\n  ')).toEqual([]);
  });
});

describe('la comparación', () => {
  it('deja lo común en su sitio y lo propio de cada uno donde estaba', () => {
    // Se lee de arriba abajo: sin esto habría que reconstruir el texto
    // mentalmente para entender qué pasó.
    expect(diffParagraphs(local, remote)).toEqual([
      { kind: 'SAME', text: 'Uno' },
      { kind: 'LOCAL', text: 'Dos mío' },
      { kind: 'REMOTE', text: 'Dos suyo' },
      { kind: 'SAME', text: 'Tres' },
    ]);
  });

  it('reconoce un párrafo añadido al final', () => {
    const parts = diffParagraphs('Uno\n\nDos', 'Uno');
    expect(parts).toEqual([
      { kind: 'SAME', text: 'Uno' },
      { kind: 'LOCAL', text: 'Dos' },
    ]);
  });

  it('dos versiones iguales no tienen nada propio', () => {
    const parts = diffParagraphs(local, local);
    expect(parts.every(part => part.kind === 'SAME')).toBe(true);
  });

  it('una versión vacía deja la otra entera', () => {
    expect(diffParagraphs('', remote).every(part => part.kind === 'REMOTE')).toBe(true);
    expect(diffParagraphs(local, '').every(part => part.kind === 'LOCAL')).toBe(true);
  });

  it('un capítulo enorme no bloquea la pestaña', () => {
    // Por encima del tope se enseñan las dos versiones sin comparar, que es
    // peor que un diff y muchísimo mejor que colgar la aplicación.
    const huge = Array.from({ length: MAX_DIFF_PARAGRAPHS + 50 }, (_, i) => `Párrafo ${i}`).join('\n\n');
    const started = Date.now();
    const parts = diffParagraphs(huge, huge);
    expect(Date.now() - started).toBeLessThan(1000);
    expect(parts.some(part => part.kind === 'SAME')).toBe(false);
  });
});

describe('el resumen', () => {
  it('cuenta lo propio de cada versión', () => {
    const summary = summarizeDiff(diffParagraphs(local, remote), local, remote);
    expect(summary).toMatchObject({ same: 2, local: 1, remote: 1, identical: false, truncated: false });
  });

  it('detecta que el conflicto no era de texto', () => {
    // Mismo texto con distinto espaciado: no hay nada que elegir.
    const spaced = 'Uno\n\n\n\nDos mío\n\nTres';
    const summary = summarizeDiff(diffParagraphs(local, spaced), local, spaced);
    expect(summary.identical).toBe(true);
    expect(describeDiff(summary)).toContain('lo mismo');
  });

  it('avisa cuando no se pudo comparar', () => {
    const huge = Array.from({ length: MAX_DIFF_PARAGRAPHS + 5 }, (_, i) => `P ${i}`).join('\n\n');
    const summary = summarizeDiff(diffParagraphs(huge, huge), huge, huge);
    expect(summary.truncated).toBe(true);
    expect(describeDiff(summary)).toContain('demasiado largo');
  });
});

describe('la frase', () => {
  it('habla de lo que se pierde con cada opción', () => {
    const summary = summarizeDiff(diffParagraphs(local, remote), local, remote);
    expect(describeDiff(summary)).toBe('1 párrafo solo tuyo y 1 solo del servidor.');
  });

  it('dice cuándo una de las dos no aporta nada', () => {
    const onlyRemote = summarizeDiff(diffParagraphs('Uno', 'Uno\n\nDos'), 'Uno', 'Uno\n\nDos');
    expect(describeDiff(onlyRemote)).toContain('tu copia no añade nada');

    const onlyLocal = summarizeDiff(diffParagraphs('Uno\n\nDos', 'Uno'), 'Uno\n\nDos', 'Uno');
    expect(describeDiff(onlyLocal)).toContain('el servidor no añade nada');
  });

  it('concuerda el singular y el plural', () => {
    const many = summarizeDiff(
      diffParagraphs('A\n\nB\n\nC', 'D\n\nE'),
      'A\n\nB\n\nC',
      'D\n\nE',
    );
    expect(describeDiff(many)).toBe('3 párrafos solo tuyos y 2 solo del servidor.');
  });
});
