import { describe, expect, it } from 'vitest';

import { measureFor, metreWarning } from './format-measure';

/**
 * La prueba de que cada formato mide lo suyo: el mismo texto puesto delante de
 * dos perfiles distintos tiene que dar dos lecturas distintas. Si no, la
 * identidad sigue siendo una etiqueta.
 */

const soneto = [
  'Un soneto me manda hacer Violante',
  'que en mi vida me he visto en tal aprieto',
  'catorce versos dicen que es soneto',
  'burla burlando van los tres delante',
].join('\n');

describe('cada formato mide lo suyo', () => {
  it('la novela cuenta palabras y minutos de lectura', () => {
    const medida = measureFor('NOVEL', soneto);
    expect(medida.primary).toMatch(/\d+ palabras/);
    expect(medida.detail).toContain('min de lectura');
  });

  it('la poesía cuenta versos, no palabras', () => {
    const medida = measureFor('POETRY', soneto);
    expect(medida.primary).toBe('4 versos');
    expect(medida.primary).not.toContain('palabra');
  });

  it('y nombra el metro en vez de dar un número', () => {
    // «endecasílabo» es como se habla de esto; «11» no le dice nada a nadie.
    expect(measureFor('POETRY', soneto).detail).toContain('endecasílabo');
  });

  it('el mismo texto da lecturas distintas según el perfil', () => {
    // Es la prueba de fondo: sin esto la identidad sería una etiqueta.
    expect(measureFor('NOVEL', soneto).primary)
      .not.toBe(measureFor('POETRY', soneto).primary);
  });

  it('el guion mide minutos de pantalla y lo marca como estimación', () => {
    const largo = Array.from({ length: 400 }, (_, i) => `palabra${i}`).join(' ');
    const medida = measureFor('SCREENPLAY', largo);
    expect(medida.primary).toContain('min de pantalla');
    expect(medida.estimated).toBe(true);
  });

  it('la prosa no se marca como estimación, porque no lo es', () => {
    expect(measureFor('NOVEL', soneto).estimated).toBe(false);
    expect(measureFor('POETRY', soneto).estimated).toBe(false);
  });

  it('las letras hablan de secciones, no de estrofas', () => {
    const cancion = `${soneto}\n\n${soneto}`;
    expect(measureFor('LYRICS', cancion).detail).toContain('secciones');
    expect(measureFor('POETRY', cancion).detail).toContain('estrofas');
  });

  it('enseña el esquema de rima cuando es corto', () => {
    expect(measureFor('POETRY', soneto).detail).toContain('ABBA');
  });

  it('lo calla cuando sería una tira ilegible', () => {
    // Cuarenta letras seguidas no las lee nadie.
    const largo = Array.from({ length: 40 }, (_, i) => `verso numero ${i} distinto`).join('\n');
    expect(measureFor('POETRY', largo).detail).not.toMatch(/[a-z]{9,}/);
  });
});

describe('un documento vacío', () => {
  it('no inventa versos', () => {
    expect(measureFor('POETRY', '').primary).toBe('Sin versos');
    expect(measureFor('LYRICS', '').primary).toBe('Sin letra');
  });

  it('ni palabras', () => {
    const medida = measureFor('NOVEL', '   ');
    expect(medida.primary).toBe('0 palabras');
    expect(medida.detail).toBe('');
  });

  it('ni minutos de pantalla', () => {
    expect(measureFor('SCREENPLAY', '').estimated).toBe(false);
  });
});

describe('la concordancia', () => {
  it('dice «1 verso» y no «1 versos»', () => {
    expect(measureFor('POETRY', 'Un soneto me manda hacer Violante').primary).toBe('1 verso');
  });

  it('dice «1 palabra» en singular', () => {
    expect(measureFor('NOVEL', 'hola').primary).toBe('1 palabra');
  });
});

describe('el aviso de metro', () => {
  it('señala el verso que se sale', () => {
    // Un octosílabo metido entre endecasílabos.
    const aviso = metreWarning(`${soneto}\nVerde que te quiero verde`);
    expect(aviso).toContain('endecasílabo');
    expect(aviso).toContain('Verde');
  });

  it('calla cuando el poema mantiene su medida', () => {
    expect(metreWarning(soneto)).toBe('');
  });

  it('calla en verso libre', () => {
    // Si la medida dominante no la cumple ni la mitad, no hay medida rota:
    // hay verso libre, y regañar ahí es no entender lo que se tiene delante.
    const libre = [
      'Un verso corto',
      'y otro que se alarga bastante más que el anterior sin razón',
      'breve',
      'y aquí uno de longitud completamente distinta a los demás versos',
      'mínimo',
    ].join('\n');
    expect(metreWarning(libre)).toBe('');
  });

  it('calla con muy pocos versos', () => {
    // Tres a propósito, no dos: con dos, el guardia de verso libre ya cortaba
    // por su cuenta y este test pasaba sin comprobar nada del umbral. Lo vi
    // porque la mutación que quita el umbral seguía viva.
    const tres = [
      'Un soneto me manda hacer Violante',
      'que en mi vida me he visto en tal aprieto',
      'Verde que te quiero verde',
    ].join('\n');
    expect(metreWarning(tres)).toBe('');
  });

  it('calla con un texto vacío', () => {
    expect(metreWarning('')).toBe('');
    expect(metreWarning('   \n  \n')).toBe('');
  });

  it('resume cuando son varios', () => {
    const aviso = metreWarning([
      ...soneto.split('\n'),
      ...soneto.split('\n'),
      'Verde que te quiero verde',
      'El barco sobre la mar',
    ].join('\n'));
    expect(aviso).toContain('2 versos se salen');
  });
});
