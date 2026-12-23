/**
 * Colecciones: agrupaciones locales de proyectos de la Biblioteca.
 *
 * Una colección no mueve ni duplica proyectos; solo guarda referencias
 * (`projectIds`). Si un proyecto se archiva o se va a la papelera, sigue
 * listado en la colección hasta que el usuario lo quite: la colección es
 * una vista, nunca el dueño del proyecto.
 *
 * Persistencia device-local por usuario (misma idea que Privacy Mode):
 * sin tablas, sin migraciones, sin RLS. La sincronización Supabase queda
 * como deuda explícita, no como parte de este MVP.
 */

export interface ProjectCollection {
  id: string;
  userId?: string;
  name: string;
  color: string;
  icon: string;
  projectIds: string[];
  createdAt: string;
  updatedAt: string;
}

/** Tonos ya aprobados en la app (ICON_TOKENS): nada nuevo. */
export const COLLECTION_COLORS: readonly string[] = [
  '#b85c34',
  '#2f9f84',
  '#c9a961',
  '#5f9ac4',
  '#8e5fc0',
  '#dd6b6b',
];

/** Iconos existentes verificados en `app-icon`. */
export const COLLECTION_ICONS: readonly string[] = [
  'folder',
  'archive',
  'star',
  'book-open',
  'library',
];

export const DEFAULT_COLLECTION_COLOR = COLLECTION_COLORS[0] ?? '#b85c34';
export const DEFAULT_COLLECTION_ICON = COLLECTION_ICONS[0] ?? 'folder';

const STORAGE_PREFIX = 'scriptoria.collections.v1';

export function defaultCollection(name: string): ProjectCollection {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    name,
    color: DEFAULT_COLLECTION_COLOR,
    icon: DEFAULT_COLLECTION_ICON,
    projectIds: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function sanitizeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').slice(0, 60);
}

/** Valida un preset desconocido; devuelve `null` si no es recuperable. */
export function sanitizeCollection(input: unknown): ProjectCollection | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const raw = input as Record<string, unknown>;
  if (typeof raw['id'] !== 'string' || !raw['id']) return null;
  if (typeof raw['name'] !== 'string' || !sanitizeName(raw['name'])) return null;
  const projectIds = Array.isArray(raw['projectIds'])
    ? raw['projectIds'].filter((id): id is string => typeof id === 'string' && id.length > 0)
    : [];
  return {
    id: raw['id'],
    userId: typeof raw['userId'] === 'string' ? raw['userId'] : undefined,
    name: sanitizeName(raw['name']),
    color: typeof raw['color'] === 'string' && (COLLECTION_COLORS as readonly string[]).includes(raw['color'])
      ? raw['color']
      : DEFAULT_COLLECTION_COLOR,
    icon: typeof raw['icon'] === 'string' && (COLLECTION_ICONS as readonly string[]).includes(raw['icon'])
      ? raw['icon']
      : DEFAULT_COLLECTION_ICON,
    projectIds: [...new Set(projectIds)],
    createdAt: typeof raw['createdAt'] === 'string' && Number.isFinite(Date.parse(raw['createdAt']))
      ? raw['createdAt']
      : new Date().toISOString(),
    updatedAt: typeof raw['updatedAt'] === 'string' && Number.isFinite(Date.parse(raw['updatedAt']))
      ? raw['updatedAt']
      : new Date().toISOString(),
  };
}

function storageKey(userId: string | null): string {
  return `${STORAGE_PREFIX}.${userId ?? 'anonymous'}`;
}

/**
 * Mueve un proyecto una posición dentro de la lista.
 * En bordes o con id desconocido devuelve la misma lista (sin duplicar).
 */
export function moveProjectInList(projectIds: string[], projectId: string, direction: -1 | 1): string[] {
  const from = projectIds.indexOf(projectId);
  const to = from + direction;
  if (from === -1 || to < 0 || to >= projectIds.length) return [...projectIds];
  const next = [...projectIds];
  const moving = next[from] as string;
  next[from] = next[to] as string;
  next[to] = moving;
  return next;
}

export interface SingleCollectionResult {
  collections: ProjectCollection[];
  /** Id de la colección de la que salió, o `null` si no estaba en ninguna. */
  movedFromId: string | null;
}

/**
 * Garantiza máximo una colección por proyecto (V1): lo quita de todas las
 * demás y lo añade a la destino si aún no está. Nunca duplica.
 */
export function applySingleCollection(
  collections: ProjectCollection[],
  targetId: string,
  projectId: string,
): SingleCollectionResult {
  let movedFromId: string | null = null;
  const now = new Date().toISOString();
  const next = collections.map(collection => {
    if (collection.id === targetId) return collection;
    if (!collection.projectIds.includes(projectId)) return collection;
    movedFromId ??= collection.id;
    return {
      ...collection,
      projectIds: collection.projectIds.filter(id => id !== projectId),
      updatedAt: now,
    };
  }).map(collection => {
    if (collection.id !== targetId || collection.projectIds.includes(projectId)) return collection;
    return { ...collection, projectIds: [...collection.projectIds, projectId], updatedAt: now };
  });
  return { collections: next, movedFromId };
}

export function loadCollections(userId: string | null): ProjectCollection[] {
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey(userId)) ?? '[]');
    if (!Array.isArray(raw)) return [];
    const out: ProjectCollection[] = [];
    for (const item of raw) {
      const clean = sanitizeCollection(item);
      if (clean) out.push(clean);
    }
    return out;
  } catch {
    return [];
  }
}

export function saveCollections(userId: string | null, collections: ProjectCollection[]): void {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(collections));
  } catch {
    // Navegación privada: la lista vive solo la sesión.
  }
}
