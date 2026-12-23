/**
 * Cada cuánto reintentar lo que no pudo subir.
 *
 * Un reintento cada segundo contra un servidor caído es una forma educada de
 * atacarlo, y en un móvil es también una forma de vaciar la batería. Una espera
 * fija demasiado larga, en cambio, deja el trabajo del escritor en el limbo
 * media hora después de que la red haya vuelto.
 *
 * La espera crece al doble y se detiene en cinco minutos. Con eso, una caída
 * corta se recupera en segundos y una larga no cuesta nada mientras dura.
 *
 * Y **se reparte**: si el fallo fue del servidor, todos los que estaban
 * escribiendo a esa hora reintentarían a la vez y volverían a tumbarlo justo
 * cuando se estaba levantando. Un poco de azar en cada espera evita esa
 * estampida.
 */

export const FIRST_DELAY_MS = 2_000;
export const MAX_DELAY_MS = 5 * 60 * 1000;

/** Spread initial reconnections; explicit saves still start immediately. */
export function reconnectDelay(jitter: () => number = Math.random): number {
  return 500 + Math.floor(Math.max(0, Math.min(1, jitter())) * 4_500);
}

/**
 * Lo que hay que esperar tras `attempt` intentos fallidos.
 *
 * `jitter` se inyecta para poder probarlo: una función que llame a
 * `Math.random` por dentro solo se puede comprobar a ojo.
 */
export function retryDelay(attempt: number, jitter: () => number = Math.random): number {
  const safe = Math.max(0, Math.floor(attempt));
  const base = Math.min(MAX_DELAY_MS, FIRST_DELAY_MS * 2 ** safe);
  // Entre el 75 % y el 125 % de la espera: bastante para desperdigar a la
  // multitud, poco para que nadie note un retraso raro.
  return Math.round(base * (0.75 + jitter() * 0.5));
}

/**
 * Si sigue mereciendo la pena reintentar.
 *
 * No hay tope de intentos a propósito: el trabajo del escritor no caduca. Lo
 * que se detiene es la **frecuencia**, no el empeño. Rendirse y descartar un
 * capítulo porque el servidor lleva dos horas caído sería exactamente lo que
 * este sistema existe para impedir.
 */
export function shouldKeepTrying(online: boolean): boolean {
  return online;
}
