/**
 * Si un guardado fallido se puede reintentar más tarde.
 *
 * La frontera está en el 4xx, no en «hubo respuesta»:
 *
 * - **4xx es una decisión.** Un 409 por conflicto de versión o un 403 por
 *   permiso volverían a fallar igual dentro de una hora. Encolarlos sería
 *   prometerle al escritor un envío que nunca va a salir, así que suben tal
 *   cual y se le cuentan.
 * - **5xx y los fallos de red son un «ahora no».** Sin red, con un portal
 *   cautivo por medio o con la pasarela devolviendo 502/504, el texto tiene
 *   que quedarse a salvo y reintentarse.
 *
 * Ante la duda, **no** se encola: prometer un envío que quizá nunca salga es
 * peor que enseñar el fallo.
 *
 * Vive en su propio archivo porque es una regla, no un detalle del
 * repositorio, y porque una regla que se escribió mal una vez merece sus
 * propias pruebas.
 */
import { isDocumentVersionConflict } from '../../core/document-version-conflict';

export function canRetryLater(
  error: unknown,
  online: boolean = typeof navigator === 'undefined' || navigator.onLine !== false,
): boolean {
  // The response may arrive just as connectivity drops. Its explicit business
  // conflict still wins over navigator.onLine and words such as "timeout".
  if (isDocumentVersionConflict(error)) return false;
  /*
   * Sin red no hace falta interpretar nada: la petición no llegó al servidor,
   * punto. Esta comprobación va **primera** y es la que de verdad sostiene el
   * modo avión.
   *
   * Sin ella, todo dependía de reconocer el error por su forma, y probando de
   * punta a punta apareció el caso que lo tiraba todo abajo: supabase-js
   * entrega `{ message: '' }` —objeto plano, sin código, sin estado y con el
   * mensaje vacío—. No hay patrón que reconocer ahí. Un capítulo escrito sin
   * conexión se descartaba en silencio por no saber leer un error vacío.
   */
  if (!online) return true;

  const status = readStatus(error);
  if (status !== null) return status >= 500;

  const message = readMessage(error);
  if (/\b4\d\d\b/u.test(message)) return false;
  if (/\b5\d\d\b/u.test(message)) return true;
  return /failed to fetch|networkerror|network request failed|load failed|offline|err_internet|err_network|err_connection|timeout|gateway/iu
    .test(message);
}

/**
 * El texto del error, venga como venga.
 *
 * **supabase-js no lanza `Error`**: lanza un objeto plano
 * `{ message, details, hint, code }`. Con un `String(error)` eso da
 * «[object Object]», no casa con ningún patrón y el resultado era que un
 * guardado sin red se descartaba en vez de encolarse. Se descubrió probando el
 * modo avión de punta a punta, no leyendo el código.
 */
function readMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  if (typeof error === 'object' && error !== null) {
    const parts = ['message', 'details', 'hint', 'code', 'name']
      .map(key => (error as Record<string, unknown>)[key])
      .filter((value): value is string => typeof value === 'string');
    if (parts.length) return parts.join(' ');
  }
  return String(error ?? '');
}

/** El código HTTP, si el error lo lleva encima. */
function readStatus(error: unknown): number | null {
  if (typeof error !== 'object' || error === null) return null;
  const candidate = (error as { status?: unknown; statusCode?: unknown }).status
    ?? (error as { statusCode?: unknown }).statusCode;
  return typeof candidate === 'number' && Number.isFinite(candidate) ? candidate : null;
}

/**
 * El aparato ya dice que no hay red.
 *
 * Se usa para **no** salir a preguntar: sin esto, cada lectura sin conexión
 * esperaba a que el navegador diera la petición por perdida, y una pantalla
 * que tiene su copia en el disco se quedaba en «Cargando…» varios segundos
 * por nada. Local-first significa contestar con lo que hay y ya.
 *
 * `navigator.onLine` miente en un sentido —decir que sí no garantiza que
 * haya internet— pero no en el otro: si dice que no, no la hay.
 */
export function knownOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}
