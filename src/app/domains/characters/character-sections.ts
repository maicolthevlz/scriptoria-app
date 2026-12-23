import { CharacterProfileSection } from './character-profile.catalog';

/**
 * Qué secciones de la ficha están encendidas en esta obra.
 *
 * La ficha de personaje trae siete secciones y más de cien campos. Para una
 * novela coral eso es justo lo que hace falta; para un cancionero o un libro
 * de no ficción es un muro que hay que bajar entero cada vez. Aquí se guarda
 * cuáles quedan apagadas **por obra**, no por cuenta: la misma persona puede
 * necesitar «Psicología narrativa» en su novela y no querer verla en sus
 * letras.
 *
 * Se guardan las **apagadas**, no las encendidas. Así una obra sin nada
 * configurado las tiene todas —que es el comportamiento de siempre— y una
 * sección nueva aparece encendida en las obras que ya existen en vez de
 * quedarse invisible porque nadie la había marcado.
 */

/** La clave dentro de la configuración del proyecto. */
export const HIDDEN_SECTIONS_KEY = 'characterHiddenSections';

/** Lo que hay guardado, leído sin confiar: viene de un JSON de la base. */
export function hiddenSections(config: Record<string, unknown> | null | undefined): readonly string[] {
  const value = config?.[HIDDEN_SECTIONS_KEY];
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

/**
 * Las secciones que se pintan.
 *
 * Nunca devuelve la lista vacía: una ficha sin ninguna sección no es una
 * ficha simplificada, es una pantalla rota. Si alguien las apaga todas —o si
 * una configuración corrupta dice eso— se conserva la primera, que es la
 * identidad, lo mínimo para que un personaje sea alguien.
 */
export function visibleSections(
  all: readonly CharacterProfileSection[],
  config: Record<string, unknown> | null | undefined,
): readonly CharacterProfileSection[] {
  const ocultas = new Set(hiddenSections(config));
  const visibles = all.filter(section => !ocultas.has(section.key));
  return visibles.length > 0 ? visibles : all.slice(0, 1);
}

/** Enciende o apaga una sección y devuelve la lista de apagadas resultante. */
export function toggleSection(
  hidden: readonly string[],
  key: string,
): readonly string[] {
  return hidden.includes(key)
    ? hidden.filter(item => item !== key)
    : [...hidden, key];
}

/**
 * Con qué secciones empieza una obra según su formato.
 *
 * Quien escribe canciones o ensayos no llega buscando el arco psicológico de
 * nadie: llega a apuntar una voz y un tema. Empezar con menos y dejar que lo
 * encienda quien lo necesite es mejor que empezar con todo y esperar a que lo
 * apague, porque lo segundo no lo hace nadie.
 */
export function defaultHiddenSections(formatKey: string | null | undefined): readonly string[] {
  switch (formatKey) {
    case 'SONG_LYRICS':
    case 'POEM':
    case 'POETRY_COLLECTION':
      return ['psychology', 'history', 'skills', 'appearance'];
    case 'NON_FICTION':
    case 'ESSAYS':
    case 'MEMOIR':
      return ['psychology', 'skills', 'voice'];
    case 'CHILDRENS_BOOK':
      return ['psychology', 'history'];
    default:
      return [];
  }
}
