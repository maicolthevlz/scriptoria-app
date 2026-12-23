import { RANK_DEFINITIONS, findRankForLevel } from '../../../domains/gamification/gamification.models';

/**
 * El sello de lacre, atado a los rangos reales de Scriptoria.
 *
 * La animación original venía con quince niveles y un nombre para cada uno
 * —Aprendiz, Copista, Amanuense…—, uno a uno. Scriptoria no funciona así:
 * tiene **once rangos repartidos del nivel 1 al 50 y más allá**, y la curva no
 * tiene tope. Usar la tabla de la animación habría dejado el sello mudo a
 * partir del nivel 15 y, peor, habría enseñado nombres que no existen en la
 * app: alguien subiría a «Copista» y no lo encontraría en ninguna pantalla.
 *
 * Así que el sello lee `RANK_DEFINITIONS`, que es la única fuente. Lo que la
 * animación aportaba de verdad —la cera y la figura grabada— se reparte entre
 * los once rangos siguiendo la misma progresión de material: rojo y vino
 * abajo, violeta e índigo en medio, bronce y oro arriba.
 *
 * El emblema dice el **rango**; el número grabado debajo dice el **nivel**. Son
 * dos cosas distintas y por eso se ven las dos.
 */

/** Las ceras de la pieza original, de menos a más noble. */
export const SEAL_WAX = {
  rojo: '#B3372E',
  vino: '#7E2B33',
  violeta: '#5B2E86',
  violeta2: '#6D2EFF',
  indigo: '#2E3A86',
  bronce: '#8C5A2B',
  oro: '#B8860B',
  oro2: '#D9A94A',
} as const;

export type SealFigure =
  | 'punto' | 'lineas' | 'triangulo' | 'rombo' | 'circulos' | 'estrella'
  | 'sol' | 'chevron' | 'laurel' | 'columna' | 'corona';

export interface LevelSeal {
  /** El nivel alcanzado. Es el número grabado bajo el emblema. */
  readonly level: number;
  /** El rango al que pertenece ese nivel, con su nombre real. */
  readonly rankName: string;
  readonly rankNumber: number;
  readonly wax: string;
  readonly figure: SealFigure;
  /** Si este nivel además estrena rango: el sello se merece más brillo. */
  readonly entersNewRank: boolean;
}

/**
 * Cera y figura por rango.
 *
 * Once entradas, una por rango, en el mismo orden que `RANK_DEFINITIONS`. La
 * progresión de material acompaña al ascenso: cuanto más arriba, más noble.
 */
const BY_RANK: readonly { wax: string; figure: SealFigure }[] = [
  { wax: SEAL_WAX.rojo, figure: 'punto' },        // 1 Aprendiz
  { wax: SEAL_WAX.vino, figure: 'lineas' },       // 2 Escriba
  { wax: SEAL_WAX.vino, figure: 'triangulo' },    // 3 Narrador
  { wax: SEAL_WAX.violeta, figure: 'rombo' },     // 4 Fabulista
  { wax: SEAL_WAX.violeta, figure: 'circulos' },  // 5 Cronista
  { wax: SEAL_WAX.violeta2, figure: 'estrella' }, // 6 Urdidor
  { wax: SEAL_WAX.indigo, figure: 'sol' },        // 7 Arquiescriba
  { wax: SEAL_WAX.indigo, figure: 'chevron' },    // 8 Custodio del Canon
  { wax: SEAL_WAX.bronce, figure: 'laurel' },     // 9 Demiurgo
  { wax: SEAL_WAX.oro, figure: 'columna' },       // 10 Astrógrafo
  { wax: SEAL_WAX.oro2, figure: 'corona' },       // 11 Estrella Guía
];

/** El sello que le corresponde a un nivel. */
export function sealForLevel(level: number): LevelSeal {
  const safe = Number.isFinite(level) && level >= 1 ? Math.floor(level) : 1;
  const rank = findRankForLevel(safe);
  // El rango se numera desde 1, así que el índice es uno menos. Y se acota:
  // la tabla de rangos podría crecer sin que crezca la de ceras, y un sello
  // sin cera sería un sello invisible.
  const index = Math.max(0, Math.min(BY_RANK.length - 1, rank.rank - 1));
  const look = BY_RANK[index]!;

  return {
    level: safe,
    rankName: rank.name,
    rankNumber: rank.rank,
    wax: look.wax,
    figure: look.figure,
    // El primer nivel de un rango es el que lo estrena. `minLevel` lo dice
    // sin que haya que recordar dónde empieza cada uno.
    entersNewRank: safe === rank.minLevel,
  };
}

/**
 * La frase que acompaña al sello.
 *
 * Estrenar rango merece una frase distinta a subir un nivel dentro del mismo:
 * pasar de 20 a 21 es avanzar, y pasar de 19 a 20 es convertirse en otra cosa.
 */
export function sealCaption(seal: LevelSeal): string {
  return seal.entersNewRank
    ? `Ahora eres ${seal.rankName}`
    : `Nivel ${seal.level} · ${seal.rankName}`;
}

/** Cuántos rangos hay; el sello no debe quedarse corto si crecen. */
export const SEAL_RANK_COUNT = RANK_DEFINITIONS.length;
