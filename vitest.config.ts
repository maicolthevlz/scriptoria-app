import { defineConfig } from 'vitest/config';

// Las funciones de servidor se incluyen porque su lógica de decisión —quién
// tiene acceso, cómo se traduce cada estado de Google— es TypeScript puro y no
// debe quedar sin probar solo por vivir fuera de `src`. Aquí no hay runtime de
// Deno, así que solo se prueban los módulos que no dependen de él.
// `tools/` entra por el mismo motivo: el laboratorio de rendimiento decide si
// una carga puede lanzarse contra producción y calcula los percentiles sobre
// los que se juzgará la capacidad. Un fallo ahí no da error, solo miente.
export default defineConfig({
  test: {
    environment: 'node',
    // Several architectural/theme contracts intentionally scan the complete
    // source tree. Five seconds became flaky as the repository grew; 15 s keeps
    // genuine hangs bounded without failing on normal Windows I/O contention.
    testTimeout: 15_000,
    // La pirámide de pruebas: unitarias e integración conviven con el código
    // en `src/`; las de seguridad viven aparte, en `tests/security/`, porque
    // se leen como catálogo de vulnerabilidades corregidas y cada una nombra
    // su hallazgo y su reproducción.
    include: [
      'src/**/*.spec.ts',
      'supabase/functions/**/*.spec.ts',
      'tools/**/*.spec.mjs',
      'tests/**/*.spec.ts',
    ],
  },
});
