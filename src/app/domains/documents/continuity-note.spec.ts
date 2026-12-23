import { describe, expect, it } from 'vitest';

import {
  ContinuityNote,
  NOTE_MAX_LENGTH,
  alreadyWritten,
  isExpired,
  normalizeNote,
  noteToShow,
  shouldAskForNote,
} from './continuity-note';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 7, 26, 12);

const note = (text: string, savedAt = NOW): ContinuityNote => ({
  documentId: 'doc-1', text, savedAt,
});

describe('la nota', () => {
  it('cabe en una línea', () => {
    const long = 'a'.repeat(NOTE_MAX_LENGTH + 120);
    expect(normalizeNote(long)).toHaveLength(NOTE_MAX_LENGTH);
  });

  it('colapsa los saltos: es un gancho, no un esquema', () => {
    expect(normalizeNote('  Camila abre\n\n  la puerta   del fondo  '))
      .toBe('Camila abre la puerta del fondo');
  });

  it('vacía se queda vacía', () => {
    expect(normalizeNote('   \n  ')).toBe('');
  });
});

describe('cuándo preguntar', () => {
  it('no después de tres palabras', () => {
    expect(shouldAskForNote({ words: 12, hasNote: false })).toBe(false);
  });

  it('sí después de una sesión de verdad', () => {
    expect(shouldAskForNote({ words: 480, hasNote: false })).toBe(true);
  });

  it('no si ya hay una nota sin usar', () => {
    // Repetir la pregunta sobre una respuesta que sigue ahí es no escuchar.
    expect(shouldAskForNote({ words: 480, hasNote: true })).toBe(false);
  });
});

describe('cuándo enseñarla', () => {
  it('al día siguiente, que es para lo que existe', () => {
    expect(noteToShow(note('Camila cierra la puerta', NOW - DAY), NOW, 'texto previo')).not.toBeNull();
  });

  it('pero no dos meses después', () => {
    expect(isExpired(note('algo', NOW - 40 * DAY), NOW)).toBe(true);
    expect(noteToShow(note('algo', NOW - 40 * DAY), NOW, '')).toBeNull();
  });

  it('ni cuando no hay nada guardado', () => {
    expect(noteToShow(null, NOW, '')).toBeNull();
    expect(noteToShow(note(''), NOW, '')).toBeNull();
  });

  it('desaparece sola cuando ya se escribió', () => {
    const pending = note('Camila abre la puerta del fondo');
    const text = 'El jardín estaba en silencio. Camila abre la puerta del fondo y espera.';
    expect(alreadyWritten(pending, text)).toBe(true);
    expect(noteToShow(pending, NOW, text)).toBeNull();
  });

  it('reconoce el texto aunque cambien tildes y puntuación', () => {
    const pending = note('El jardín se abrió, otra vez, a la misma hora');
    expect(alreadyWritten(pending, 'el jardin se abrio otra vez a la misma hora que siempre')).toBe(true);
  });

  it('no se da por escrita porque coincidan dos palabras', () => {
    const pending = note('Camila abre la puerta del fondo');
    expect(alreadyWritten(pending, 'Camila abre los ojos en mitad de la noche.')).toBe(false);
  });

  it('una nota demasiado corta no se compara con nada', () => {
    // Con «se va» dentro de un capítulo entero, el parecido es casualidad.
    expect(alreadyWritten(note('se va'), 'ella se va del pueblo')).toBe(false);
  });
});
