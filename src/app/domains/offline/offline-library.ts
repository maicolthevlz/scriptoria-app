/**
 * La copia local de lo que se puede **leer** sin conexión.
 *
 * Es una cosa distinta de los borradores offline que ya existían. Aquellos son
 * trabajo nuevo que todavía no ha subido; esto es un espejo de lo que ya está
 * en el servidor, para que abrir una obra en un avión enseñe la obra y no un
 * error de red.
 *
 * Dos decisiones que la definen:
 *
 * - **Se descarga a propósito.** Cachear en silencio todo lo que alguien abre
 *   parece más listo hasta que el teléfono se queda sin espacio o hasta que en
 *   el avión resulta que justo esa obra no estaba. Con una descarga explícita,
 *   el escritor sabe qué lleva encima **antes** de perder la red, que es el
 *   único momento en que puede hacer algo al respecto.
 * - **Cada entrada lleva su dueño.** Misma regla que el almacén de borradores:
 *   el disco es del dispositivo, no de la sesión. Sin esto, quien inicie sesión
 *   después en el mismo navegador leería la novela del anterior.
 */

export type LibraryKind =
  /** Read-only account UI snapshot; never authorization or a project download. */
  | 'ACCOUNT_PROFILE'
  /** Complete, integrity-checked recovery package/job; no automatic remote authorization. */
  | 'PROJECT_RECOVERY'
  /** La ficha de la obra: título, color, perfil de escritura, módulos. */
  | 'PROJECT'
  /**
   * La obra **vista en la estantería**, no descargada.
   *
   * Existe por un fallo observado en el Samsung Galaxy A14: la aplicación abría
   * sin conexión y la biblioteca salía vacía aunque la cuenta tuviera cinco
   * obras, porque la única manera de que algo llegase al disco era pulsar
   * «Descargar obra». Quien no lo hubiera pulsado veía, sin red, una estantería
   * vacía —indistinguible, para quien la mira, de haber perdido su trabajo—.
   *
   * Es deliberadamente **otro tipo** y no un `PROJECT` incompleto. `PROJECT`
   * significa «esta obra está descargada»: lo consultan `has()` y la lista de
   * descargas para decirle al escritor qué lleva encima *antes* de quedarse sin
   * red, que es el único momento en que puede hacer algo al respecto. Escribir
   * un `PROJECT` por cada obra listada convertiría esa promesa en una mentira.
   *
   * Una tarjeta da identidad y portada: deja ver la estantería y abrir lo que
   * sí esté descargado. Nunca promete el contenido.
   */
  | 'PROJECT_CARD'
  /** Account-scoped mirror of a confirmed server deletion; no manuscript. */
  | 'PROJECT_DELETION'
  | 'DOWNLOAD_STATUS'
  /** El índice de capítulos. */
  | 'DOCUMENT_LIST'
  | 'DOCUMENT'
  /** El catálogo de personajes, lugares y objetos de la obra. */
  | 'ENTITY_LIST'
  | 'ENTITY'
  /** Los tipos de ficha de la obra: sin ellos la pantalla ni arranca. */
  | 'ENTITY_TYPES'
  | 'FIELD_DEFINITIONS';

export interface LibraryEntry {
  /** `usuario:tipo:id`. La cuenta va **dentro** de la clave, no al lado. */
  readonly key: string;
  readonly userId: string;
  readonly projectId: string;
  readonly kind: LibraryKind;
  readonly id: string;
  readonly payload: unknown;
  /** ISO. Para poder decir «descargado hace tres días». */
  readonly cachedAt: string;
}

export interface LibrarySummary {
  readonly complete?: boolean;
  readonly projectId: string;
  readonly title: string;
  readonly documents: number;
  readonly cachedAt: string;
  readonly bytes: number;
}

/**
 * La clave.
 *
 * La cuenta forma parte de la clave y no de un campo aparte: así dos sesiones
 * en el mismo navegador no pueden pisarse la entrada ni por descuido de quien
 * escriba la consulta.
 */
export function libraryKey(userId: string, kind: LibraryKind, id: string): string {
  return `${userId}:${kind}:${id}`;
}

/** Si la entrada es de esta sesión. Deniega ante la duda. */
export function usable(entry: LibraryEntry | null | undefined, userId: string | null): boolean {
  if (!entry || !userId) return false;
  return entry.userId === userId;
}

/**
 * Cuánto ocupa una entrada, aproximado.
 *
 * Se mide sobre el JSON serializado, que es lo que de verdad se guarda. No es
 * exacto —IndexedDB comprime y añade lo suyo— y por eso la interfaz dice
 * «aproximadamente». Un número inventado con precisión falsa sería peor que
 * uno redondo y honesto.
 */
export function estimateBytes(entry: LibraryEntry): number {
  try {
    return JSON.stringify(entry.payload)?.length ?? 0;
  } catch {
    // Payload con ciclos o valores no serializables: no debería llegar aquí,
    // pero contar cero es mejor que romper el resumen de la biblioteca.
    return 0;
  }
}

/** `1,2 MB`, `840 kB`. Redondo, que es como se lee un tamaño. */
export function describeSize(bytes: number): string {
  if (bytes < 1024) return `${Math.max(0, Math.round(bytes))} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} kB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * «Hace un momento», «hace 3 h», «hace 2 días».
 *
 * Importa más de lo que parece: una copia de hace una hora es la obra; una de
 * hace tres semanas puede que ya no lo sea, y el escritor tiene que poder
 * verlo de un vistazo antes de fiarse.
 */
export function describeAge(cachedAt: string, now: Date): string {
  const then = new Date(cachedAt).getTime();
  if (!Number.isFinite(then)) return 'hace un tiempo';

  const minutes = Math.floor((now.getTime() - then) / 60_000);
  if (minutes < 2) return 'hace un momento';
  if (minutes < 60) return `hace ${minutes} min`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;

  const days = Math.floor(hours / 24);
  return days === 1 ? 'hace 1 día' : `hace ${days} días`;
}

/**
 * El resumen de una obra descargada.
 *
 * Cuenta solo los documentos: el proyecto y la lista son andamiaje, y decir
 * «41 elementos» donde hay 39 capítulos sería contar mal a propósito.
 */
export function summarize(entries: readonly LibraryEntry[], projectId: string, title: string): LibrarySummary {
  const mine = entries.filter(entry => entry.projectId === projectId);
  const documents = mine.filter(entry => entry.kind === 'DOCUMENT').length;
  const types=mine.find(entry=>entry.kind==='ENTITY_TYPES')?.payload;
  const fieldsComplete=Array.isArray(types)&&types.every(type=>typeof type?.id==='string'&&mine.some(entry=>entry.kind==='FIELD_DEFINITIONS'&&entry.id===type.id));
  const newest = mine.reduce<string>(
    (latest, entry) => (entry.cachedAt > latest ? entry.cachedAt : latest),
    '',
  );

  return {
    ...(mine.some(entry => entry.kind === 'DOWNLOAD_STATUS') ? { complete: fieldsComplete&&mine.find(entry => entry.kind === 'DOWNLOAD_STATUS')?.payload != null && (mine.find(entry => entry.kind === 'DOWNLOAD_STATUS')!.payload as {complete?:boolean}).complete === true } : {}),
    projectId,
    title,
    documents,
    cachedAt: newest || new Date(0).toISOString(),
    bytes: mine.reduce((total, entry) => total + estimateBytes(entry), 0),
  };
}
