/* ═══════════════════════════════════════════════════════════════════
   DE QUÉ PROVEEDOR ES CADA ARCHIVO

   Scriptoria guarda media en dos sitios a la vez, y lo seguirá haciendo
   mientras dure la migración:

     · SUPABASE  todo lo subido hasta ahora, y lo nuevo si R2 no está
                 configurado
     · R2        lo nuevo, cuando Cloudflare está disponible

   La fila de `media_assets` dice cuál es cuál. El riesgo está en las filas
   antiguas —las escritas antes de que existiera la columna—, que pueden
   llegar con `storage_provider` nulo desde una caché o un export viejo.

   REGLA LEGACY, explícita y no adivinada:

     storage_provider ausente o desconocido  ⇒  SUPABASE

   Es la única lectura segura. La columna se añadió con
   `default 'SUPABASE'`, así que toda fila preexistente quedó marcada como
   Supabase en la propia migración; una ausencia sólo puede venir de un dato
   anterior a eso, que por definición vive en Supabase. Resolver hacia R2 en
   la duda haría que la aplicación buscara en Cloudflare un objeto que nunca
   se subió allí, y el usuario vería su imagen rota.
   ═══════════════════════════════════════════════════════════════════ */

import { MediaStorageProvider, MediaStorageTarget } from './media-storage.port';

/** Fila mínima necesaria para decidir. */
export interface StorageLocatorRow {
  readonly storage_provider?: string | null;
  readonly object_key?: string | null;
  readonly storage_path?: string | null;
}

export interface StorageLocator {
  readonly provider: MediaStorageProvider;
  /** Clave en R2. Nula cuando el archivo vive en Supabase. */
  readonly objectKey: string | null;
  /** Ruta en Supabase Storage. Nula cuando el archivo vive en R2. */
  readonly storagePath: string | null;
}

/**
 * Decide dónde están los bytes de este archivo.
 *
 * Una fila marcada como R2 pero sin clave es incoherente: la restricción de
 * la base de datos lo impide, pero un dato que llegue de una caché antigua o
 * de un export podría saltársela. Se resuelve hacia Supabase si hay ruta, y
 * si tampoco la hay se informa del problema en vez de devolver algo plausible
 * — un locator inventado produce una imagen rota sin explicación.
 */
export function resolveStorageLocator(row: StorageLocatorRow): StorageLocator {
  const declared = typeof row.storage_provider === 'string'
    ? row.storage_provider.trim().toUpperCase()
    : '';

  const objectKey = nonEmpty(row.object_key);
  const storagePath = nonEmpty(row.storage_path);
  if (declared === 'R2' && objectKey) {
    return { provider: 'R2', objectKey, storagePath: null };
  }

  // Declarado R2 pero sin clave: se prefiere la ruta de Supabase si existe.
  // Es recuperable; buscar en R2 una clave que no tenemos, no.
  if (storagePath) {
    return { provider: 'SUPABASE', objectKey: null, storagePath };
  }

  // Ni clave ni ruta. Devolver un locator vacío haría fallar la lectura más
  // tarde y en un sitio donde ya no se sabe por qué.
  throw new Error('El archivo no indica dónde está almacenado.');
}

/**
 * Si esta fila puede leerse sin consultar a Cloudflare.
 *
 * Sirve para no pedir URLs firmadas a R2 en lotes que son todos de Supabase,
 * que es el caso normal durante toda la migración.
 */
export function isLegacyAsset(row: StorageLocatorRow): boolean {
  return resolveStorageLocator(row).provider === 'SUPABASE';
}

/** Converts a persistence row into the only locator shape application code uses. */
export function resolveMediaStorageTarget(
  id: string,
  row: StorageLocatorRow,
): MediaStorageTarget {
  const locator = resolveStorageLocator(row);
  return {
    id,
    provider: locator.provider,
    storagePath: locator.storagePath,
    objectKey: locator.objectKey,
  };
}

function nonEmpty(value: string | null | undefined): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}
