import {uiText} from '../i18n/ui-locale';
/**
 * Los ambientes de fondo, también sin descargar nada.
 *
 * La lluvia, el fuego y el viento no son grabaciones: son **ruido filtrado**.
 * Un segundo de ruido blanco en bucle, pasado por un filtro que se mueve
 * despacio, suena a lo que se le diga según dónde se ponga el filtro. Es el
 * mismo truco que usan los sintetizadores desde hace cincuenta años y es la
 * razón de que veinte minutos de lluvia pesen cero bytes y no toquen la red.
 *
 * Aquí vive la receta de cada ambiente. Encenderlo es cosa del servicio.
 */

export type AmbienceKey =
  | 'none'
  | 'rain'
  | 'fire'
  | 'wind'
  | 'library'
  | 'waves'
  | 'cafe'
  | 'night'
  | 'brown';

export interface AmbienceRecipe {
  readonly key: Exclude<AmbienceKey, 'none'>;
  readonly label: string;
  readonly description: string;
  /**
   * Dónde corta el filtro, en hercios.
   *
   * Es lo que decide a qué suena: grave y cerrado es lluvia lejana o mar,
   * abierto y agudo es lluvia cerca o viento.
   */
  readonly cutoff: number;
  /** Paso bajo deja los graves; paso banda estrecha el sonido a una franja. */
  readonly filter: BiquadFilterType;
  /** Resonancia del filtro. Alta = más «tubo», baja = más plano. */
  readonly resonance: number;
  /** Cuántas veces por segundo respira el filtro. Muy lento a propósito. */
  readonly sway: number;
  /** Cuánto se mueve el corte con esa respiración, en hercios. */
  readonly swayDepth: number;
  /** Volumen relativo del ambiente, antes del volumen del usuario. */
  readonly gain: number;
  /** Brown noise is generated independently; everything else starts white. */
  readonly noiseColor?: 'white' | 'brown';
}

/**
 * Ocho ambientes y ninguno con melodía.
 *
 * Nada de música: una melodía se aprende, y algo que se aprende deja de ser
 * fondo y empieza a competir con la frase que estás escribiendo. Todos son
 * texturas sin tono, que es lo que se puede oír durante tres horas sin
 * enterarse de que está ahí.
 */
export const AMBIENCE_RECIPES: readonly AmbienceRecipe[] = [
  {
    key: 'rain',
    get label(){return uiText("Lluvia");},
    get description(){return uiText("Agua constante contra la ventana.");},
    cutoff: 1800, filter: 'lowpass', resonance: 0.6,
    sway: 0.07, swayDepth: 500, gain: 0.5,
  },
  {
    key: 'fire',
    get label(){return uiText("Chimenea");},
    get description(){return uiText("Brasas y madera crepitando.");},
    cutoff: 420, filter: 'lowpass', resonance: 3.2,
    sway: 0.9, swayDepth: 260, gain: 0.62,
  },
  {
    key: 'wind',
    get label(){return uiText("Bosque y viento");},
    get description(){return uiText("Aire leve entre hojas lejanas.");},
    cutoff: 700, filter: 'bandpass', resonance: 1.4,
    sway: 0.11, swayDepth: 420, gain: 0.55,
  },
  {
    key: 'library',
    get label(){return uiText("Biblioteca");},
    get description(){return uiText("Sala serena, páginas y aire discreto.");},
    cutoff: 620, filter: 'bandpass', resonance: 0.55,
    sway: 0.09, swayDepth: 100, gain: 0.32,
  },
  {
    key: 'waves',
    get label(){return uiText("Mar");},
    get description(){return uiText("Olas que van y vienen despacio.");},
    cutoff: 520, filter: 'lowpass', resonance: 0.9,
    sway: 0.055, swayDepth: 380, gain: 0.6,
  },
  {
    key: 'cafe',
    get label(){return uiText("Cafetería");},
    get description(){return uiText("Murmullo lejano y loza.");},
    cutoff: 950, filter: 'bandpass', resonance: 0.8,
    sway: 0.28, swayDepth: 180, gain: 0.42,
  },
  {
    key: 'night',
    get label(){return uiText("Noche");},
    get description(){return uiText("Grillos y aire quieto.");},
    cutoff: 2600, filter: 'bandpass', resonance: 5.5,
    sway: 0.6, swayDepth: 300, gain: 0.34,
  },
  {
    key: 'brown',
    get label(){return uiText("Ruido marrón");},
    get description(){return uiText("Textura grave y uniforme para concentrarse.");},
    cutoff: 1100, filter: 'lowpass', resonance: 0.35,
    sway: 0.035, swayDepth: 90, gain: 0.46, noiseColor: 'brown',
  },
];

const BY_KEY = new Map(AMBIENCE_RECIPES.map(recipe => [recipe.key, recipe]));

/** La receta pedida, o nula para «ninguno» y para lo que no exista. */
export function ambienceRecipe(key: AmbienceKey | string | null | undefined): AmbienceRecipe | null {
  return typeof key === 'string' ? BY_KEY.get(key as AmbienceRecipe['key']) ?? null : null;
}

/** Los valores válidos del ajuste. El primero es «sin ambiente». */
export const AMBIENCE_KEYS: readonly AmbienceKey[] = ['none', ...AMBIENCE_RECIPES.map(recipe => recipe.key)];

export function normalizeAmbienceKey(value: unknown): AmbienceKey {
  return typeof value === 'string' && (AMBIENCE_KEYS as readonly string[]).includes(value)
    ? value as AmbienceKey
    : 'none';
}

/** Tope del volumen del ambiente. Es fondo, no es el disco que has puesto. */
export const MAX_AMBIENCE_GAIN = 0.22;

/**
 * El volumen real, del 0 al 1.
 *
 * La escala es **cuadrática** porque el oído no es lineal: con una recta, la
 * mitad del deslizador ya suena casi al máximo y toda la regulación fina se
 * apelotona en el primer cuarto. Al cuadrado, el recorrido se siente parejo.
 */
export function ambienceGain(volumePercent: number, recipe: AmbienceRecipe): number {
  const clamped = Math.min(100, Math.max(0, Number.isFinite(volumePercent) ? volumePercent : 0));
  const normalized = clamped / 100;
  return normalized * normalized * recipe.gain * MAX_AMBIENCE_GAIN;
}

/**
 * Si el ambiente debe estar sonando ahora mismo.
 *
 * Cuatro condiciones, y la del foco es la que da sentido a todo: de serie el
 * ambiente **solo suena en modo foco**, porque una app que empieza a llover en
 * cuanto la abres es una app que se apaga. Quien lo quiera siempre, lo dice.
 */
export function ambienceShouldSound(options: {
  readonly enabled: boolean;
  readonly key: AmbienceKey;
  readonly volumePercent: number;
  readonly focusOnly: boolean;
  readonly autoFocus: boolean;
  readonly inFocus: boolean;
  readonly pageVisible: boolean;
}): boolean {
  if (!options.enabled || options.key === 'none' || options.volumePercent <= 0) return false;
  if (!options.pageVisible) return false;
  if (!options.focusOnly) return true;
  return options.autoFocus && options.inFocus;
}
