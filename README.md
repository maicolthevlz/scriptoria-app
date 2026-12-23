# Scriptoria (frontend)

Estudio de escritura creativa para web y Android. Reúne en un mismo proyecto los personajes, el
mundo, la trama, la cronología, las ideas y el manuscrito, y permite seguir escribiendo sin
conexión.

Este repositorio contiene **solo el frontend** (Angular + Ionic). El backend en Supabase
(migraciones SQL, políticas de seguridad y funciones) y el proyecto nativo de Android son privados.

**[Descargar el APK beta](../../releases/latest)**: usa la nube real de Scriptoria, así que pide
crear una cuenta.

| Bienvenida | Inicio con sesión |
|---|---|
| ![Bienvenida](docs/screenshots/bienvenida.png) | ![Inicio](docs/screenshots/inicio.png) |

## Qué hace

- **Proyectos narrativos** con módulos de personajes, worldbuilding (lugares, objetos, lore),
  trama, cronología, ideas, conexiones entre elementos, manga/cómic y poesía.
- **Editor de documentos** estructurado con Tiptap, con capítulos, revisión y control de
  continuidad.
- **Trabajo sin conexión**: los borradores se guardan primero en el dispositivo (IndexedDB en web,
  SQLite en Android) y se sincronizan después, con detección y resolución de conflictos.
- **Exportación** del proyecto a PDF y JSON.
- **Progreso y gamificación**: rachas, niveles y recompensas por escribir.
- Interfaz en español e inglés, con opciones de accesibilidad.

## Stack

- **Angular 20** con componentes standalone y **Ionic 8**, en TypeScript estricto.
- **Capacitor 7** para Android.
- **Supabase**: autenticación, PostgreSQL con Row Level Security y almacenamiento privado con URL
  firmadas.
- **Tiptap 3** para el editor.
- **IndexedDB** (web) y **@capacitor-community/sqlite** (Android) para el modo sin conexión.
- **Vitest** para pruebas.

## Arquitectura

```
src/app/core/       cliente de Supabase, sesión, observabilidad (con borrado de datos personales)
src/app/data/       interfaces de repositorio + implementaciones de Supabase
src/app/domains/    42 dominios con carga diferida: characters, plot, worldbuilding,
                    documents, offline, export, story-compiler, gamification…
src/app/shared/     componentes reutilizables, modelos, i18n
src/environments/   configuración por entorno (sin claves reales)
```

- **Repositorios detrás de interfaces.** Los dominios dependen de clases abstractas
  (`src/app/data/repositories`), no de Supabase. Por eso la lógica se prueba sin red.
- **Local primero.** Cada cambio pasa por los estados `LOCAL → PENDING → SYNCED` (o `CONFLICT`), y
  nada se marca sincronizado hasta que el servidor lo confirma.
- **Seguridad en el servidor.** Cada tabla tiene políticas por propietario del proyecto; la app
  solo usa la clave pública y nunca la de servicio.

## Ejecutar

```bash
npm ci
cp src/environments/environment.example.ts src/environments/environment.local.ts
# edita environment.local.ts con la URL y la clave pública de tu proyecto de Supabase
npm start
```

Sin un proyecto de Supabase con el esquema de Scriptoria, la app abre pero no puede iniciar
sesión.

## Pruebas

```bash
npm test     # 3.669 pruebas en 363 archivos con Vitest
npm run lint # chequeo de tipos estricto
```

Las pruebas que verifican las migraciones SQL, los documentos legales y el manifiesto de Android
(49 archivos) viven en el repositorio privado, junto con esos archivos.

## Créditos y licencia

Música y sonidos ambientales: obras CC0 y CC BY 3.0, con autores y enlaces en
`public/assets/audio/CREDITS.txt`. Fuentes bajo SIL Open Font License (textos en
`public/assets/scriptoria/fonts/licenses/`).

© 2026 Michael Velásquez. Código publicado como portafolio; todos los derechos reservados.
