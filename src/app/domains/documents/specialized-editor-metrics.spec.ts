import { describe, expect, it } from 'vitest';

import {
  NARRATION_WORDS_PER_MINUTE,
  dialogueInsertion,
  estimateAudioTimecode,
  estimateTotalDuration,
  formatTimecode,
  pagesFor,
  primaryMetric,
  screenMinutes,
} from './specialized-editor-metrics';

/** Un minuto de narración, por definición de la constante. */
const ONE_MINUTE = Array.from({ length: NARRATION_WORDS_PER_MINUTE }, () => 'palabra').join(' ');

describe('timecode', () => {
  it('formatea minutos y segundos', () => {
    expect(formatTimecode(0)).toBe('00:00');
    expect(formatTimecode(72)).toBe('01:12');
  });

  it('añade la hora solo cuando hace falta', () => {
    expect(formatTimecode(3_599)).toBe('59:59');
    expect(formatTimecode(3_661)).toBe('1:01:01');
  });

  it('no produce NaN ni negativos', () => {
    expect(formatTimecode(Number.NaN)).toBe('00:00');
    expect(formatTimecode(-10)).toBe('00:00');
  });
});

/**
 * Nota sobre el alcance de esta estimación.
 *
 * Se usa **solo** para cifras agregadas y rotuladas como estimación. No siembra
 * el `timing` de un cue: el editor deja esos huecos en blanco a propósito, y la
 * prueba «does not invent timestamps for new audio cues after the first start
 * cue» lo defiende. Un `04:32` estimado se lee igual que uno medido sobre el
 * audio real.
 */
describe('estimación de duración de una escaleta', () => {
  it('el primer cue empieza en cero', () => {
    expect(estimateAudioTimecode(['lo que sea'], 0)).toBe('00:00');
  });

  it('acumula lo que tardan en leerse los anteriores', () => {
    expect(estimateAudioTimecode([ONE_MINUTE, 'segundo cue'], 1)).toBe('01:00');
  });

  it('acumula la duración de todos los anteriores', () => {
    expect(estimateAudioTimecode([ONE_MINUTE, ONE_MINUTE, 'tercero'], 2)).toBe('02:00');
  });

  it('un cue vacío no mueve el reloj', () => {
    expect(estimateAudioTimecode(['', '', 'tercero'], 2)).toBe('00:00');
  });

  it('estima la duración total de la escaleta', () => {
    expect(estimateTotalDuration([ONE_MINUTE, ONE_MINUTE])).toBe('02:00');
  });

  it('no lanza con una lista vacía ni con índices fuera de rango', () => {
    expect(() => estimateAudioTimecode([], 5)).not.toThrow();
    expect(estimateAudioTimecode([], 5)).toBe('00:00');
  });
});

describe('páginas por formato', () => {
  it('pagina un guion más corto que una novela: gasta espacio en encabezados', () => {
    expect(pagesFor('SCREENPLAY', 1_900)).toBe(10);
    expect(pagesFor('NOVEL', 1_900)).toBe(8);
  });

  it('pagina manga y cómic por viñeta, no por prosa', () => {
    // Casi todo es imagen: 600 palabras son diez páginas, no dos.
    expect(pagesFor('MANGA', 600)).toBe(10);
    expect(pagesFor('COMIC', 600)).toBe(10);
  });

  it('nunca devuelve cero páginas', () => {
    expect(pagesFor('NOVEL', 0)).toBe(1);
    expect(pagesFor('NOVEL', -50)).toBe(1);
  });

  it('una página de guion es un minuto de pantalla', () => {
    expect(screenMinutes(1_900)).toBe(10);
  });
});

describe('métrica principal: cada formato cuenta lo suyo', () => {
  const base = { wordCount: 1_900, verseCount: 12, panelCount: 7 };

  it('la novela cuenta palabras', () => {
    expect(primaryMetric({ ...base, key: 'NOVEL' })).toBe('1900 palabras');
  });

  it('el guion cuenta minutos de pantalla, no palabras', () => {
    expect(primaryMetric({ ...base, key: 'SCREENPLAY' })).toBe('10 minutos de pantalla');
  });

  it('el teatro también cuenta minutos', () => {
    expect(primaryMetric({ ...base, key: 'STAGE_PLAY' })).toContain('minutos de pantalla');
  });

  it('manga y cómic cuentan páginas', () => {
    expect(primaryMetric({ ...base, key: 'MANGA', wordCount: 600 })).toBe('10 páginas');
    expect(primaryMetric({ ...base, key: 'COMIC', wordCount: 600 })).toBe('10 páginas');
  });

  it('el webtoon cuenta paneles', () => {
    expect(primaryMetric({ ...base, key: 'WEBTOON' })).toBe('7 paneles');
  });

  it('la poesía y la canción cuentan versos', () => {
    expect(primaryMetric({ ...base, key: 'POETRY', writingProfile: 'POETRY' })).toBe('12 versos');
    expect(primaryMetric({ ...base, key: 'LYRICS', writingProfile: 'LYRICS' })).toBe('12 versos');
  });

  it('el pódcast cuenta duración', () => {
    const metric = primaryMetric({ ...base, key: 'AUDIO_FICTION', cueTexts: [ONE_MINUTE, ONE_MINUTE] });
    expect(metric).toBe('02:00 estimados');
  });

  it('el pódcast sin escaleta estima del manuscrito, no devuelve cero', () => {
    // Cero minutos en una página ya escrita sería una cifra falsa.
    const metric = primaryMetric({ ...base, key: 'AUDIO_FICTION', wordCount: 300, cueTexts: [] });
    expect(metric).toBe('02:00 estimados');
  });

  it('concuerda el singular', () => {
    expect(primaryMetric({ ...base, key: 'NOVEL', wordCount: 1 })).toBe('1 palabra');
    expect(primaryMetric({ ...base, key: 'WEBTOON', panelCount: 1 })).toBe('1 panel');
    expect(primaryMetric({ ...base, key: 'SCREENPLAY', wordCount: 10 })).toBe('1 minuto de pantalla');
  });
});

describe('inserción de diálogo con personajes reales', () => {
  it('usa el primer personaje de la obra en lugar del marcador', () => {
    // `PERSONAJE` tiene la costumbre de sobrevivir a la revisión y acabar
    // publicado. Un nombre real, no.
    expect(dialogueInsertion('NOVEL', ['Elena', 'Marco'])).toBe('\nElena\n\n');
  });

  it('el guion y el teatro lo escriben en versales, como manda el oficio', () => {
    expect(dialogueInsertion('SCREENPLAY', ['Mara'])).toBe('\nMARA\n\n');
    expect(dialogueInsertion('STAGE_PLAY', ['Mara'])).toBe('\nMARA\n\n');
  });

  it('el manga no usa versales: no es un guion de rodaje', () => {
    expect(dialogueInsertion('MANGA', ['Elena'])).toBe('\nElena\n\n');
  });

  it('cae al marcador cuando la obra no tiene personajes fichados', () => {
    expect(dialogueInsertion('NOVEL', [])).toBe('\nPERSONAJE\n\n');
  });

  it('ignora nombres en blanco en lugar de insertar una línea vacía', () => {
    expect(dialogueInsertion('NOVEL', ['   ', '', 'Sara'])).toBe('\nSara\n\n');
  });

  it('respeta acentos y eñes al poner versales', () => {
    expect(dialogueInsertion('SCREENPLAY', ['Begoña Núñez'])).toBe('\nBEGOÑA NÚÑEZ\n\n');
  });
});
