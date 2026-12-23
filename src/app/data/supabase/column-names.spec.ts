import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * Los nombres de columna que viajan dentro de `select('…')` no los mira nadie.
 *
 * TypeScript ve una cadena. Los tests con cliente simulado devuelven lo que se
 * les diga. Y PostgREST responde 400 con un cuerpo que el código descarta en
 * silencio, así que la pantalla no se rompe: simplemente se queda vacía y
 * parece que no había datos.
 *
 * Así estuvo `document_entity_links.role` —la columna se llama `link_role`—
 * dejando la memoria de escena sin personajes y los retroenlaces de cada
 * entidad sin capítulos, hasta que un navegador enseñó la petición fallida.
 *
 * Esto lee el código fuente, no lo ejecuta: es lo único que puede cazar un
 * nombre de columna equivocado sin base de datos delante.
 */

const CARPETA = join(process.cwd(), 'src/app/data/supabase');

/** Columnas que NO existen en esa tabla, con la que sí existe al lado. */
const PROHIBIDAS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  document_entity_links: { role: 'link_role' },
};

/** Cada `.from('tabla')` con el `.select('…')` que le sigue. */
function consultas(fuente: string): { tabla: string; select: string }[] {
  const encontradas: { tabla: string; select: string }[] = [];
  const patron = /\.from\(\s*'([a-z_]+)'\s*\)([\s\S]{0,400}?)\.select\(\s*'([^']*)'/g;
  for (const coincidencia of fuente.matchAll(patron)) {
    // Si aparece otro `.from(` entre medias, ese `select` no es de esta tabla.
    if (coincidencia[2]!.includes('.from(')) continue;
    encontradas.push({ tabla: coincidencia[1]!, select: coincidencia[3]! });
  }
  return encontradas;
}

/** Las columnas pedidas, ya sin alias: `role:link_role` pide `link_role`. */
function columnasPedidas(select: string): string[] {
  return select
    .replace(/\([^)]*\)/g, '')          // fuera los embebidos: entities!inner(...)
    .split(',')
    .map(parte => parte.trim())
    .map(parte => (parte.includes(':') ? parte.slice(parte.indexOf(':') + 1) : parte))
    .map(parte => parte.replace(/!.*$/, '').trim())
    .filter(Boolean);
}

describe('los nombres de columna de cada select', () => {
  const ficheros = readdirSync(CARPETA).filter(nombre => nombre.endsWith('.repository.ts'));

  it('hay repositorios que revisar', () => {
    // Si el patrón deja de encontrar consultas, este fichero pasaría vacío y
    // no protegería nada. Mejor que falle a que mienta.
    const total = ficheros.reduce(
      (suma, nombre) => suma + consultas(readFileSync(join(CARPETA, nombre), 'utf8')).length,
      0,
    );
    expect(ficheros.length).toBeGreaterThan(5);
    expect(total).toBeGreaterThan(30);
  });

  it.each(ficheros)('%s no pide columnas que no existen', (nombre) => {
    const fuente = readFileSync(join(CARPETA, nombre), 'utf8');

    for (const { tabla, select } of consultas(fuente)) {
      const prohibidas = PROHIBIDAS[tabla];
      if (!prohibidas) continue;

      for (const columna of columnasPedidas(select)) {
        const correcta = prohibidas[columna];
        if (!correcta) continue;
        expect.fail(
          `${nombre}: ${tabla}.${columna} no existe; la columna es «${correcta}». `
          + `Usa '${columna}:${correcta}' si el código de arriba espera «${columna}».`,
        );
      }
    }
  });
});
