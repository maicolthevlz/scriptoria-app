import { describe, expect, it } from 'vitest';

import { CHARACTER_PROFILE_SECTIONS } from './character-profile.catalog';
import {
  HIDDEN_SECTIONS_KEY,
  defaultHiddenSections,
  hiddenSections,
  toggleSection,
  visibleSections,
} from './character-sections';

describe('qué secciones de la ficha se ven', () => {
  it('sin nada configurado se ven todas', () => {
    // Es el comportamiento de siempre: nadie debe perder secciones por el
    // hecho de que ahora se puedan apagar.
    expect(visibleSections(CHARACTER_PROFILE_SECTIONS, null)).toHaveLength(CHARACTER_PROFILE_SECTIONS.length);
    expect(visibleSections(CHARACTER_PROFILE_SECTIONS, {})).toHaveLength(CHARACTER_PROFILE_SECTIONS.length);
  });

  it('quita las apagadas y conserva el orden del catálogo', () => {
    const visibles = visibleSections(CHARACTER_PROFILE_SECTIONS, {
      [HIDDEN_SECTIONS_KEY]: ['psychology', 'skills'],
    });
    const claves = visibles.map(section => section.key);
    expect(claves).not.toContain('psychology');
    expect(claves).not.toContain('skills');
    expect(claves[0]).toBe(CHARACTER_PROFILE_SECTIONS[0].key);
  });

  it('una sección nueva aparece encendida en obras que ya existían', () => {
    // Se guardan las apagadas, no las encendidas. Al revés, cada sección
    // añadida en el futuro nacería invisible para todo el mundo.
    const visibles = visibleSections(CHARACTER_PROFILE_SECTIONS, { [HIDDEN_SECTIONS_KEY]: ['history'] });
    expect(visibles.map(section => section.key)).toContain(CHARACTER_PROFILE_SECTIONS.at(-1)!.key);
  });

  it('nunca deja la ficha sin ninguna sección', () => {
    // Una ficha vacía no es una ficha simplificada: es una pantalla rota.
    const todas = CHARACTER_PROFILE_SECTIONS.map(section => section.key);
    const visibles = visibleSections(CHARACTER_PROFILE_SECTIONS, { [HIDDEN_SECTIONS_KEY]: todas });
    expect(visibles).toHaveLength(1);
  });

  it('ignora una configuración corrupta en vez de romperse', () => {
    // El valor viene de un JSON de la base y puede ser cualquier cosa.
    expect(hiddenSections({ [HIDDEN_SECTIONS_KEY]: 'psychology' })).toEqual([]);
    expect(hiddenSections({ [HIDDEN_SECTIONS_KEY]: [1, 'skills', null] })).toEqual(['skills']);
  });
});

describe('encender y apagar', () => {
  it('apaga una que estaba encendida', () => {
    expect(toggleSection([], 'voice')).toEqual(['voice']);
  });

  it('vuelve a encender una apagada', () => {
    expect(toggleSection(['voice', 'skills'], 'voice')).toEqual(['skills']);
  });
});

describe('con qué empieza cada formato', () => {
  it('un cancionero no arranca con arco psicológico ni historial', () => {
    const ocultas = defaultHiddenSections('SONG_LYRICS');
    expect(ocultas).toContain('psychology');
    expect(ocultas).toContain('history');
  });

  it('una novela arranca con todo, como siempre', () => {
    expect(defaultHiddenSections('NOVEL')).toEqual([]);
    expect(defaultHiddenSections(null)).toEqual([]);
  });

  it('lo que se apaga por defecto existe de verdad en el catálogo', () => {
    // Una clave mal escrita aquí no da error: simplemente no apaga nada, y
    // el formato se quedaría con la ficha entera sin que nadie lo note.
    const claves = new Set(CHARACTER_PROFILE_SECTIONS.map(section => section.key));
    for (const formato of ['SONG_LYRICS', 'POEM', 'NON_FICTION', 'MEMOIR', 'CHILDRENS_BOOK']) {
      for (const clave of defaultHiddenSections(formato)) {
        expect(claves, `${formato} → ${clave}`).toContain(clave);
      }
    }
  });
});
