import { describe, expect, it } from 'vitest';

import {
  AMBIENCE_KEYS,
  AMBIENCE_RECIPES,
  MAX_AMBIENCE_GAIN,
  ambienceGain,
  ambienceRecipe,
  ambienceShouldSound,
  normalizeAmbienceKey,
} from './ambience';

describe('el catálogo de ambientes', () => {
  it('no descarga nada: son recetas, no grabaciones', () => {
    // Es la promesa entera. Si algún día alguien mete la ruta de un audio
    // aquí, esta prueba lo dice antes de que llegue a una release.
    const serializado = JSON.stringify(AMBIENCE_RECIPES);
    expect(serializado).not.toMatch(/\.(mp3|wav|ogg|m4a)/iu);
    expect(serializado).not.toMatch(/https?:/u);
  });

  it('mantiene los cortes dentro de lo audible', () => {
    for (const recipe of AMBIENCE_RECIPES) {
      expect(recipe.cutoff, recipe.key).toBeGreaterThan(100);
      expect(recipe.cutoff, recipe.key).toBeLessThan(12000);
    }
  });

  it('respira por debajo del umbral de audición', () => {
    // Si el vaivén pasara de ~20 Hz dejaría de ser un vaivén y se oiría como
    // un zumbido: el ambiente se volvería el protagonista.
    for (const recipe of AMBIENCE_RECIPES) {
      expect(recipe.sway, recipe.key).toBeGreaterThan(0);
      expect(recipe.sway, recipe.key).toBeLessThan(2);
    }
  });

  it('cada ambiente tiene su propia clave', () => {
    const claves = AMBIENCE_RECIPES.map(recipe => recipe.key);
    expect(new Set(claves).size).toBe(claves.length);
    expect(AMBIENCE_KEYS[0]).toBe('none');
  });

  it('ignora una clave que no existe en vez de romperse', () => {
    expect(normalizeAmbienceKey('trueno')).toBe('none');
    expect(normalizeAmbienceKey(null)).toBe('none');
    expect(normalizeAmbienceKey('rain')).toBe('rain');
    expect(ambienceRecipe('trueno')).toBeNull();
  });
});

describe('el volumen', () => {
  const rain = ambienceRecipe('rain')!;

  it('nunca pasa del tope, ni al máximo', () => {
    // Es fondo, no es el disco que has puesto.
    expect(ambienceGain(100, rain)).toBeLessThanOrEqual(MAX_AMBIENCE_GAIN);
  });

  it('crece despacio al principio, como lo oye el oído', () => {
    // Con una escala recta, medio deslizador ya suena casi al máximo y toda
    // la regulación fina se apelotona en el primer cuarto.
    const mitad = ambienceGain(50, rain);
    const todo = ambienceGain(100, rain);
    expect(mitad).toBeLessThan(todo * 0.3);
  });

  it('a cero es silencio', () => {
    expect(ambienceGain(0, rain)).toBe(0);
  });

  it('recorta valores imposibles en vez de propagarlos', () => {
    expect(ambienceGain(-40, rain)).toBe(0);
    expect(ambienceGain(500, rain)).toBeLessThanOrEqual(MAX_AMBIENCE_GAIN);
    expect(ambienceGain(Number.NaN, rain)).toBe(0);
  });
});

describe('cuándo suena el ambiente', () => {
  const base = {
    enabled: true,
    key: 'rain' as const,
    volumePercent: 50,
    focusOnly: true,
    autoFocus: true,
    inFocus: true,
    pageVisible: true,
  };

  it('suena en foco cuando está reservado al foco', () => {
    expect(ambienceShouldSound(base)).toBe(true);
  });

  it('calla fuera del foco si está reservado al foco', () => {
    // De serie es así: una app que empieza a llover en cuanto la abres es una
    // app que se apaga.
    expect(ambienceShouldSound({ ...base, inFocus: false })).toBe(false);
  });

  it('suena en toda la app si el escritor lo pidió', () => {
    expect(ambienceShouldSound({ ...base, focusOnly: false, inFocus: false })).toBe(true);
  });

  it('calla con la pestaña al fondo', () => {
    // Nadie quiere descubrir que su portátil llevaba dos horas lloviendo en
    // una pestaña olvidada.
    expect(ambienceShouldSound({ ...base, pageVisible: false })).toBe(false);
  });

  it('calla sin ambiente elegido o con el volumen a cero', () => {
    expect(ambienceShouldSound({ ...base, key: 'none' })).toBe(false);
    expect(ambienceShouldSound({ ...base, volumePercent: 0 })).toBe(false);
  });
});
