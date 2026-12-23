import { describe, expect, it } from 'vitest';

import { isLegacyAsset, resolveMediaStorageTarget, resolveStorageLocator } from './media-provider';

/**
 * Dónde están los bytes de cada archivo.
 *
 * Scriptoria guarda media en dos proveedores a la vez mientras dure la
 * migración. Equivocarse aquí no da un error: da una imagen rota, porque se
 * busca en Cloudflare un objeto que sólo existe en Supabase.
 */

describe('archivos ya existentes', () => {
  it('una fila de Supabase se resuelve a Supabase', () => {
    const locator = resolveStorageLocator({
      storage_provider: 'SUPABASE',
      storage_path: 'users/u1/projects/p1/m1.webp',
      object_key: null,
    });

    expect(locator).toEqual({
      provider: 'SUPABASE',
      objectKey: null,
      storagePath: 'users/u1/projects/p1/m1.webp',
    });
  });

  it('sin proveedor declarado se asume Supabase', () => {
    // Regla legacy explícita. La columna se añadió con default 'SUPABASE', así
    // que una ausencia sólo puede venir de un dato anterior a la migración —y
    // ese dato, por definición, vive en Supabase.
    const locator = resolveStorageLocator({ storage_path: 'legacy/path.png' });

    expect(locator.provider).toBe('SUPABASE');
  });

  it('un proveedor desconocido no se toma por bueno', () => {
    // Resolver hacia R2 en la duda mandaría a buscar a Cloudflare un objeto
    // que nunca se subió allí.
    const locator = resolveStorageLocator({
      storage_provider: 'GLACIER',
      storage_path: 'legacy/path.png',
    });

    expect(locator.provider).toBe('SUPABASE');
  });
});

describe('archivos nuevos en R2', () => {
  it('se resuelve a R2 cuando hay proveedor y clave', () => {
    const locator = resolveStorageLocator({
      storage_provider: 'R2',
      object_key: 'users/u1/projects/p1/m1/original',
      storage_path: null,
    });

    expect(locator).toEqual({
      provider: 'R2',
      objectKey: 'users/u1/projects/p1/m1/original',
      storagePath: null,
    });
  });

  it('acepta el proveedor en minúsculas', () => {
    expect(resolveStorageLocator({ storage_provider: 'r2', object_key: 'k' }).provider).toBe('R2');
  });
});

describe('filas incoherentes', () => {
  it('R2 sin clave cae a la ruta de Supabase si la hay', () => {
    // La restricción de la base de datos lo impide, pero un dato de una caché
    // antigua podría saltársela. Caer a Supabase es recuperable; buscar en R2
    // una clave que no tenemos, no.
    const locator = resolveStorageLocator({
      storage_provider: 'R2',
      object_key: null,
      storage_path: 'users/u1/legacy.png',
    });

    expect(locator.provider).toBe('SUPABASE');
  });

  it('sin clave y sin ruta falla en voz alta', () => {
    // Devolver un locator vacío rompería la lectura más tarde, en un sitio
    // donde ya no se sabe por qué.
    expect(() => resolveStorageLocator({ storage_provider: 'R2' }))
      .toThrowError(/dónde está almacenado/u);
  });

  it('trata una cadena vacía como ausencia', () => {
    expect(() => resolveStorageLocator({ object_key: '   ', storage_path: '' }))
      .toThrowError();
  });
});

describe('atajo para lotes', () => {
  it('distingue lo que no necesita consultar a Cloudflare', () => {
    // Durante toda la migración el caso normal es un lote enteramente de
    // Supabase; pedir URLs firmadas a R2 para él sería trabajo tirado.
    expect(isLegacyAsset({ storage_provider: 'SUPABASE', storage_path: 'a' })).toBe(true);
    expect(isLegacyAsset({ storage_provider: 'R2', object_key: 'k' })).toBe(false);
  });

  it('crea un target neutral que conserva el id lógico', () => {
    expect(resolveMediaStorageTarget('media-1', {
      storage_provider: 'R2',
      object_key: 'u/user/p/project/media/original.webp',
    })).toEqual({
      id: 'media-1',
      provider: 'R2',
      storagePath: null,
      objectKey: 'u/user/p/project/media/original.webp',
    });
  });
});
