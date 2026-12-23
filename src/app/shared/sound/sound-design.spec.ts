import { describe, expect, it } from 'vitest';

import { SOUND_CUE_META, SOUND_CUES, SoundCue, cueDuration, shouldPlay } from './sound-design';

const CUES = Object.keys(SOUND_CUES) as SoundCue[];

describe('la partitura', () => {
  it('no descarga nada: son números, no archivos', () => {
    // Es toda la razón por la que esto no penaliza el rendimiento. Si algún
    // día alguien mete una ruta a un MP3 aquí, esta prueba lo dice.
    const serializada = JSON.stringify(SOUND_CUES);
    expect(serializada).not.toMatch(/\.(mp3|wav|ogg|m4a)/iu);
    expect(serializada).not.toMatch(/https?:/u);
  });

  it('mantiene breves los avisos y reserva más aire para celebraciones', () => {
    for (const cue of CUES) {
      const ceiling = SOUND_CUE_META[cue].category === 'CELEBRATION' ? 1.5 : 0.7;
      expect(cueDuration(cue), cue).toBeLessThanOrEqual(ceiling);
      expect(cueDuration(cue), cue).toBeGreaterThan(0);
    }
  });

  it('mantiene el volumen por debajo de lo que asusta', () => {
    for (const cue of CUES) {
      for (const note of SOUND_CUES[cue]) {
        expect(note.gain, cue).toBeGreaterThan(0);
        expect(note.gain, cue).toBeLessThanOrEqual(0.25);
      }
    }
  });

  it('guardado y sincronizado suenan distinto', () => {
    // Son los dos estados que el editor distingue con palabras; si sonaran
    // igual, el sonido no añadiría nada.
    expect(SOUND_CUES.sessionEnd).not.toEqual(SOUND_CUES.syncCompleted);
  });
});

describe('cuándo suena', () => {
  const base = { enabled: true, lastPlayedAt: null, now: 1000, cooldownMs: 500 };

  it('suena si está encendido y es la primera vez', () => {
    expect(shouldPlay(base)).toBe(true);
  });

  it('no suena si el escritor lo apagó', () => {
    expect(shouldPlay({ ...base, enabled: false })).toBe(false);
  });

  it('reduced motion no cambia una preferencia de audio independiente', () => {
    expect(shouldPlay({ ...base, reduceMotion: true })).toBe(true);
  });

  it('no se repite antes de su tiempo de gracia', () => {
    // Veinte guardados seguidos sonarían como una alarma.
    expect(shouldPlay({ ...base, lastPlayedAt: 1000, now: 1499 })).toBe(false);
    expect(shouldPlay({ ...base, lastPlayedAt: 1000, now: 1500 })).toBe(true);
  });
});
