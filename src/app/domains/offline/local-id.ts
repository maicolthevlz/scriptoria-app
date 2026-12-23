/**
 * El identificador lo pone el cliente, no el servidor.
 *
 * Parece un detalle de fontanería y es la llave de todo el modo avión.
 *
 * Cuando el id lo genera la base de datos, **crear algo sin conexión es
 * imposible**: no hay id, y toda la aplicación navega por id. Un capítulo con
 * un id provisional que cambia al subir arrastraría a los enlaces, al historial
 * del navegador, a las referencias `@` y a la cola de sincronización. Por eso
 * hasta ahora la respuesta a «crear un capítulo en un avión» era que no.
 *
 * Con el id puesto aquí, el capítulo existe con su id definitivo desde el
 * primer instante: en el disco, en la barra de direcciones y en el servidor
 * cuando llegue. La subida deja de ser «crear» y pasa a ser «entregar algo que
 * ya existe».
 *
 * La colisión es un no-problema: un UUID versión 4 tiene 122 bits de azar.
 * Habría que generar miles de millones al segundo durante un siglo para tener
 * una probabilidad apreciable de repetir uno.
 */

/**
 * Un identificador nuevo.
 *
 * `crypto.randomUUID` existe en todos los navegadores que Scriptoria soporta y
 * en el WebView de Android. El repliegue no es por compatibilidad sino por los
 * contextos no seguros —algunas previsualizaciones locales sirven por HTTP—,
 * donde `crypto` existe a medias y la aplicación no puede quedarse sin poder
 * crear nada.
 */
export function newLocalId(): string {
  const source = globalThis.crypto;
  if (source && typeof source.randomUUID === 'function') return source.randomUUID();

  // Repliegue con la misma forma y la misma versión, sobre `getRandomValues`
  // si lo hay. Nunca `Math.random` para los bits que importan.
  const bytes = new Uint8Array(16);
  if (source && typeof source.getRandomValues === 'function') {
    source.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }

  // Versión 4 y variante RFC 4122, como manda el formato.
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;

  const hex = [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Si una cadena tiene forma de identificador. Para no subir basura. */
export function isLocalId(value: unknown): value is string {
  return typeof value === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(value);
}
