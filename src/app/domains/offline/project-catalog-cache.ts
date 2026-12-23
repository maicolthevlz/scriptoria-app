import type { Project } from '../../shared/models';
import { LibraryEntry, libraryKey } from './offline-library';

/**
 * La estantería, recordada.
 *
 * El fallo que corrige se vio en un Samsung Galaxy A14 el 29 de octubre de
 * 2026: la aplicación abría sin conexión —la sesión sobrevivía, el shell
 * pintaba, SQLite respondía— y la biblioteca salía vacía con el mensaje
 * «Mostrando las obras guardadas en este dispositivo», aunque la cuenta tuviera
 * cinco obras. No era un fallo de persistencia: era que **nada se guardaba**.
 * `ProjectRepository.list()` caía correctamente a `listLocal()` al perder la
 * red, pero `listNetwork()` nunca escribía en la biblioteca local, así que no
 * había nada que listar salvo que alguien hubiera pulsado «Descargar obra».
 *
 * Para quien lo sufre, una estantería vacía y una estantería perdida son la
 * misma pantalla. Y es la peor pantalla posible en una aplicación cuyo trato
 * con el escritor es «tu obra está a salvo».
 *
 * Lo que hace: cada vez que la lista de obras se lee del servidor con éxito,
 * deja una **tarjeta** por obra. No es una descarga y no se disfraza de una:
 * `PROJECT` sigue significando «descargada» y lo sigue escribiendo solo la
 * descarga explícita. La tarjeta solo permite ver la estantería sin red.
 */

/** Tope de tarjetas por cuenta. Una estantería, no un respaldo. */
export const MAX_PROJECT_CARDS = 60;

/** Lo mínimo que la tarjeta de una obra necesita para pintarse. */
export type ProjectCard = Pick<
  Project,
  'id' | 'title' | 'projectType' | 'status' | 'updatedAt' | 'createdAt'
> & Partial<Project>;

/**
 * Lo que esta caché necesita de la biblioteca.
 *
 * Una interfaz y no `OfflineLibraryStore` directamente: así la prueba no tiene
 * que levantar IndexedDB ni el plugin de SQLite para comprobar la decisión, que
 * es lo único que hay aquí.
 */
export interface ProjectCardStore {
  listByUser(userId: string): Promise<LibraryEntry[]>;
  put(entries: readonly LibraryEntry[]): Promise<void>;
}

/**
 * Construye las tarjetas que hay que escribir, o ninguna.
 *
 * Pura: decide, no escribe. Devuelve solo lo que **cambia**, porque la lista de
 * obras se lee en cada visita a la biblioteca y reescribir sesenta filas
 * idénticas en cada una gastaría disco y batería para no cambiar nada.
 */
export function projectCardsToWrite(
  userId: string,
  projects: readonly ProjectCard[],
  existing: readonly LibraryEntry[],
  now: Date = new Date(),
): LibraryEntry[] {
  if (!userId || !projects.length) return [];

  // Una obra con tumba confirmada no vuelve a la estantería por haber aparecido
  // en una respuesta antigua del servidor.
  const buried = new Set(
    existing.filter(entry => entry.kind === 'PROJECT_DELETION').map(entry => entry.projectId),
  );
  const cards = new Map(
    existing.filter(entry => entry.kind === 'PROJECT_CARD').map(entry => [entry.projectId, entry]),
  );

  const pending: LibraryEntry[] = [];
  for (const project of projects.slice(0, MAX_PROJECT_CARDS)) {
    if (!project?.id || typeof project.title !== 'string' || buried.has(project.id)) continue;

    const card = toCard(project);
    const previous = cards.get(project.id);
    if (previous && sameCard(previous.payload, card)) continue;

    pending.push({
      key: libraryKey(userId, 'PROJECT_CARD', project.id),
      userId,
      projectId: project.id,
      kind: 'PROJECT_CARD',
      id: project.id,
      // La misma forma `{ project }` que ya leen `listLocal` y la biblioteca,
      // para no introducir un segundo formato que mantener.
      payload: { project: card },
      cachedAt: now.toISOString(),
    });
  }
  return pending;
}

/**
 * Deja constancia de la estantería. **Nunca lanza y nunca se espera.**
 *
 * Se llama con `void` desde el camino de lectura: una obra que no se pudo
 * recordar es una molestia la próxima vez que haya un avión; una excepción
 * aquí rompería la pantalla de biblioteca con la red funcionando, que es
 * infinitamente peor.
 */
export async function rememberProjectCatalog(
  store: ProjectCardStore,
  userId: string | null | undefined,
  projects: readonly ProjectCard[],
  now: Date = new Date(),
): Promise<number> {
  if (!userId || !projects?.length) return 0;
  try {
    const existing = await store.listByUser(userId);
    const pending = projectCardsToWrite(userId, projects, existing, now);
    if (!pending.length) return 0;
    await store.put(pending);
    return pending.length;
  } catch {
    // La estantería se recordará en la próxima lectura con red.
    return 0;
  }
}

/**
 * Recorta la obra a lo que se pinta en una tarjeta.
 *
 * Deliberadamente **sin** texto narrativo: ni sinopsis larga, ni notas, ni
 * contenido. Una tarjeta es un lomo en una estantería.
 */
function toCard(project: ProjectCard): Record<string, unknown> {
  return {
    id: project.id,
    title: project.title,
    projectType: project.projectType,
    status: project.status,
    primaryGenre: project.primaryGenre ?? null,
    primaryColor: project.primaryColor ?? null,
    icon: project.icon ?? null,
    tagline: project.tagline ?? null,
    progress: typeof project.progress === 'number' ? project.progress : 0,
    isFavorite: Boolean(project.isFavorite),
    coverMediaId: project.coverMediaId ?? null,
    representativeMediaId: project.representativeMediaId ?? null,
    formatKey: project.formatKey ?? null,
    experienceMode: project.experienceMode ?? null,
    createdAt: iso(project.createdAt),
    updatedAt: iso(project.updatedAt),
    lastOpenedAt: project.lastOpenedAt ? iso(project.lastOpenedAt) : null,
    deletedAt: project.deletedAt ? iso(project.deletedAt) : null,
  };
}

/**
 * Compara dos tarjetas.
 *
 * Por valor y no por `updatedAt`: el servidor puede devolver una marca de
 * tiempo nueva sin que haya cambiado nada visible, y reescribir por eso sería
 * exactamente el gasto que esta comparación evita.
 */
function sameCard(previous: unknown, next: Record<string, unknown>): boolean {
  const stored = (previous as { project?: unknown } | null)?.project;
  if (!stored || typeof stored !== 'object') return false;
  const before = stored as Record<string, unknown>;
  return Object.keys(next).every(key => {
    const a = before[key];
    const b = next[key];
    return a === b || (a === undefined && b === null) || (a === null && b === undefined);
  });
}

function iso(value: string | Date | null | undefined): string {
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.toISOString() : new Date(0).toISOString();
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? new Date(parsed).toISOString() : new Date(0).toISOString();
  }
  return new Date(0).toISOString();
}
