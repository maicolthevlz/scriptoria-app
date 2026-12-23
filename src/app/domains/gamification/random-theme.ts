import {uiText} from '../../shared/i18n/ui-locale';
/**
 * El modo aleatorio de temas.
 *
 * Un anuncio abre doce horas en las que Scriptoria elige la paleta por ti y la
 * cambia cada hora. No es un tema más: es dejar de decidir durante una tarde,
 * que para mucha gente es justo lo que apetece cuando se sienta a escribir.
 *
 * Aquí vive solo la aritmética —qué paleta toca, cuánto queda— porque es lo
 * que se puede probar sin navegador y lo que no debe cambiar por accidente.
 * Quién puede abrir la ventana y cuándo caduca lo decide el servidor: el
 * cliente nunca se regala horas a sí mismo.
 */

/** Lo que dura una ventana. El precio es un anuncio. */
export const RANDOM_THEME_HOURS = 12;

/** Cada cuánto cambia la paleta dentro de la ventana. */
export const RANDOM_THEME_ROTATION_MS = 60 * 60 * 1000;

/** Si la ventana sigue viva. Sin fecha o caducada, no lo está. */
export function randomThemeActive(until: string | null | undefined, now: Date = new Date()): boolean {
  if (!until) return false;
  const end = Date.parse(until);
  return Number.isFinite(end) && end > now.getTime();
}

/** Los milisegundos que quedan; cero si ya pasó. */
export function remainingMs(until: string | null | undefined, now: Date = new Date()): number {
  if (!until) return 0;
  const end = Date.parse(until);
  if (!Number.isFinite(end)) return 0;
  return Math.max(0, end - now.getTime());
}

/**
 * Lo que queda, dicho como lo diría una persona.
 *
 * Se redondea hacia arriba a propósito: «queda 1 h» con cincuenta y nueve
 * minutos por delante es más fiel que «quedan 0 h», y nadie se siente
 * engañado al ver que aún le quedaba casi la hora entera.
 */
export function remainingLabel(until: string | null | undefined, now: Date = new Date()): string {
  const left = remainingMs(until, now);
  if (left <= 0) return uiText("Terminado");
  const minutes = Math.ceil(left / 60000);
  if (minutes < 60) return minutes === 1 ? 'Queda 1 minuto' : `Quedan ${minutes} minutos`;
  const hours = Math.ceil(minutes / 60);
  return hours === 1 ? 'Queda 1 hora' : `Quedan ${hours} horas`;
}

/**
 * Qué paleta toca ahora.
 *
 * Determinista dentro de la misma hora, y esto no es un detalle: si la
 * elección se rehiciera en cada pintado, la aplicación parpadearía de un color
 * a otro mientras alguien escribe. Con la hora como semilla, el tema es
 * estable hasta que cambia de hora y entonces cambia una sola vez.
 *
 * Devuelve `null` cuando no hay de dónde elegir, que es lo mismo que decir
 * «déjalo como estaba»: inventarse un tema que el escritor no tiene sería
 * enseñarle algo que no ha ganado.
 */
export function pickRandomTheme(
  tokens: readonly string[],
  now: Date = new Date(),
): string | null {
  if (tokens.length === 0) return null;
  if (tokens.length === 1) return tokens[0];
  const slot = Math.floor(now.getTime() / RANDOM_THEME_ROTATION_MS);
  return tokens[mix(slot) % tokens.length];
}

/** Cuándo cambia la paleta la próxima vez. Para programar el siguiente pase. */
export function msUntilNextRotation(now: Date = new Date()): number {
  const elapsed = now.getTime() % RANDOM_THEME_ROTATION_MS;
  return RANDOM_THEME_ROTATION_MS - elapsed;
}

/**
 * Revuelve un entero.
 *
 * Las horas consecutivas se parecen demasiado entre sí: sin mezclarlas, una
 * lista de tres temas saldría siempre en el mismo orden y el «modo aleatorio»
 * sería un carrusel. Es la mezcla de enteros de 32 bits de Thomas Wang,
 * suficiente para que dos horas seguidas no se parezcan y lo bastante corta
 * para leerse de un vistazo.
 */
function mix(value: number): number {
  let x = value | 0;
  x = (x ^ 61) ^ (x >>> 16);
  x = x + (x << 3);
  x = x ^ (x >>> 4);
  x = Math.imul(x, 0x27d4eb2d);
  x = x ^ (x >>> 15);
  return Math.abs(x);
}
