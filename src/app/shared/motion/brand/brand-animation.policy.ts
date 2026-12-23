/**
 * Quién se ve, cuándo, y sobre todo quién no.
 *
 * Cuatro piezas de marca compiten por la misma pantalla: la bienvenida de cada
 * entrada, la de la primera vez, el cierre de sesión y la vela de la racha.
 * Puestas a competir sin reglas, el escritor abre la app y se come seis
 * segundos de animación antes de poder escribir una palabra — todos los días.
 *
 * Aquí solo están las decisiones. Ni Angular, ni DOM, ni tiempo real: se le
 * pasa el reloj. Así las reglas que de verdad importan —el enfriamiento, que
 * la primera vez excluya a la otra, que nunca haya dos a la vez— se comprueban
 * con tests en milisegundos en vez de montando la aplicación entera.
 */

export type BrandPiece =
  /** Solo la primerísima vez. El libro que libera las letras. */
  | 'FIRST_TIME'
  /** Las entradas siguientes. La chispa que se vuelve pluma. */
  | 'WELCOME_INTRO'
  /** Al cerrar el editor. La esquina que se dobla. */
  | 'SESSION_END'
  /** La vela que crece. No es un overlay: vive dentro de una tarjeta. */
  | 'STREAK_GROW'
  /** El sello de lacre con el emblema del rango recién alcanzado. */
  | 'LEVEL_UP'
  | 'ACHIEVEMENT_UNLOCK'
  | 'PREMIUM_UNLOCKED'
  | 'FIRST_CHARACTER'
  | 'LEGENDARY_WRITER'
  | 'RANKS_GALLERY'
  | 'ANNIVERSARY';

/** Lo que se recuerda entre sesiones. */
export interface BrandFlags {
  readonly hasSeenWelcomeIntro: boolean;
  /** Época en milisegundos de la última bienvenida mostrada. */
  readonly lastIntroShownAt: number | null;
  /** El valor de racha que ya se celebró, para no repetirlo. */
  readonly streakLastCelebrated: number | null;
  /** El nivel que ya se selló. Subir dos de golpe solo sella el último. */
  readonly levelLastCelebrated: number | null;
}

export const EMPTY_BRAND_FLAGS: BrandFlags = {
  hasSeenWelcomeIntro: false,
  lastIntroShownAt: null,
  streakLastCelebrated: null,
  levelLastCelebrated: null,
};

/**
 * Cada cuánto puede repetirse la bienvenida.
 *
 * Cuatro horas. Quien abre la app diez veces al día no está pidiendo diez
 * bienvenidas: está buscando algo. La animación más bonita del mundo, vista
 * cuatro veces seguidas, deja de ser un regalo y pasa a ser un peaje.
 */
export const INTRO_COOLDOWN_MS = 4 * 60 * 60 * 1000;

/** Cuánto dura cada pieza, del guion de las propias animaciones. */
export const PIECE_DURATION_MS: Readonly<Record<BrandPiece, number>> = {
  FIRST_TIME: 6000,
  WELCOME_INTRO: 6000,
  SESSION_END: 3500,
  STREAK_GROW: 3500,
  LEVEL_UP: 2800,
  ACHIEVEMENT_UNLOCK: 4100,
  PREMIUM_UNLOCKED: 5000,
  FIRST_CHARACTER: 4200,
  LEGENDARY_WRITER: 6200,
  RANKS_GALLERY: 4200,
  ANNIVERSARY: 4300,
};

/** Las que ocupan la pantalla entera. La vela no. */
export const OVERLAY_PIECES: ReadonlySet<BrandPiece> = new Set<BrandPiece>([
  'FIRST_TIME', 'WELCOME_INTRO', 'SESSION_END', 'LEVEL_UP',
  'ACHIEVEMENT_UNLOCK', 'PREMIUM_UNLOCKED', 'FIRST_CHARACTER',
  'LEGENDARY_WRITER', 'RANKS_GALLERY', 'ANNIVERSARY',
]);

export function isOverlay(piece: BrandPiece): boolean {
  return OVERLAY_PIECES.has(piece);
}

/**
 * Qué toca al abrir la aplicación.
 *
 * La primera vez manda y excluye a la otra: encadenar las dos serían doce
 * segundos de animación como primera impresión de una herramienta de escribir.
 * A partir de ahí va la bienvenida, y solo si ha pasado el enfriamiento.
 */
export function pieceForAppOpen(
  flags: BrandFlags,
  now: number,
  cooldownMs: number = INTRO_COOLDOWN_MS,
): BrandPiece | null {
  if (!flags.hasSeenWelcomeIntro) return 'FIRST_TIME';

  const last = flags.lastIntroShownAt;
  if (last === null) return 'WELCOME_INTRO';

  // Un reloj que va hacia atrás —cambio de zona horaria, hora de verano— no
  // debe dejar la bienvenida muda para siempre. Si la última vez cae en el
  // futuro, se trata como si no hubiera habido ninguna.
  if (last > now) return 'WELCOME_INTRO';

  return now - last >= cooldownMs ? 'WELCOME_INTRO' : null;
}

/**
 * Si toca celebrar la racha.
 *
 * Se compara contra el valor ya celebrado y no contra «ayer»: abrir la app en
 * dos dispositivos el mismo día no puede celebrar dos veces, y por eso este
 * dato vive en el servidor junto a la racha y no en el teléfono.
 *
 * Una racha que baja no se celebra. Que se apague la vela es otra animación y
 * otra conversación.
 */
export function shouldCelebrateStreak(currentStreak: number, flags: BrandFlags): boolean {
  if (!Number.isFinite(currentStreak) || currentStreak < 1) return false;
  const celebrated = flags.streakLastCelebrated;
  return celebrated === null || currentStreak > celebrated;
}

export type Admission = 'PLAY' | 'QUEUE' | 'DISCARD';

/**
 * Qué hacer con una pieza que llega mientras otra está sonando.
 *
 * **Se descarta, salvo el cierre de sesión.**
 *
 * Encolar suena generoso y es peor: si abres la app, arranca la bienvenida y a
 * los dos segundos cierras el editor, una cola te sirve seis segundos más tres
 * y medio seguidos sin que hayas pedido ninguno. La cola convierte un retraso
 * en un secuestro.
 *
 * Dos excepciones, por dos motivos distintos:
 *
 * **El cierre de sesión** es la respuesta a algo que acabas de hacer: le has
 * dado a «Finalizar sesión». Tragárselo en silencio parece que el botón no
 * funcionó.
 *
 * **La subida de nivel** es irrepetible. La bienvenida sale mañana otra vez;
 * el nivel 12 se alcanza una sola vez en la vida de esa cuenta. Descartarla
 * sería quitarle algo que no puede recuperar.
 */
const QUEUEABLE: ReadonlySet<BrandPiece> = new Set<BrandPiece>([
  'SESSION_END', 'LEVEL_UP', 'ACHIEVEMENT_UNLOCK', 'PREMIUM_UNLOCKED',
  'FIRST_CHARACTER', 'LEGENDARY_WRITER', 'ANNIVERSARY',
]);

export function admit(incoming: BrandPiece, playing: BrandPiece | null): Admission {
  if (playing === null) return 'PLAY';
  if (incoming === playing) return 'DISCARD';
  return QUEUEABLE.has(incoming) ? 'QUEUE' : 'DISCARD';
}

/**
 * Si toca sellar un nivel nuevo.
 *
 * Igual que la racha, se compara contra lo ya celebrado y no contra el nivel
 * anterior: así subir dos niveles de una tacada sella el último y no encadena
 * dos animaciones, y abrir la app en dos sitios no sella dos veces.
 */
export function shouldCelebrateLevel(currentLevel: number, flags: BrandFlags): boolean {
  if (!Number.isFinite(currentLevel) || currentLevel < 2) return false;
  const celebrated = flags.levelLastCelebrated;
  return celebrated === null || currentLevel > celebrated;
}

/**
 * Cómo quedan las marcas después de mostrar —o de omitir— una pieza.
 *
 * Omitir cuenta como visto. Quien le da a «Omitir» está diciendo «ya, gracias»,
 * y volver a enseñárselo mañana porque no llegó al final sería no escuchar.
 */
export function flagsAfter(
  piece: BrandPiece,
  flags: BrandFlags,
  now: number,
  streak?: number,
): BrandFlags {
  if (piece === 'FIRST_TIME') {
    // La primera vez también arranca el enfriamiento: si no, la bienvenida
    // saldría en el siguiente arranque, justo después de la otra.
    return { ...flags, hasSeenWelcomeIntro: true, lastIntroShownAt: now };
  }
  if (piece === 'WELCOME_INTRO') {
    return { ...flags, hasSeenWelcomeIntro: true, lastIntroShownAt: now };
  }
  if (piece === 'STREAK_GROW') {
    return { ...flags, streakLastCelebrated: streak ?? flags.streakLastCelebrated };
  }
  if (piece === 'LEVEL_UP') {
    return { ...flags, levelLastCelebrated: streak ?? flags.levelLastCelebrated };
  }
  // El cierre de sesión no deja marca: se muestra siempre que se cierre una.
  return flags;
}
