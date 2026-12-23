/**
 * Cuándo se copia la obra sola.
 *
 * Scriptoria ya sabía *avisar*: `backupReminderDue` calcula cuándo toca copia,
 * la salud del proyecto emite la señal… y nadie la enseña. El autor elige una
 * cadencia, la app decide que toca, y jamás se lo dice.
 *
 * Un recordatorio que exige acción es una tarea, y las tareas se posponen
 * hasta el día en que hacían falta. Esto lo convierte en promesa: la copia se
 * escribe sola al terminar de escribir, y el aviso deja de tener sentido
 * porque el problema ya no existe.
 *
 * La política vive aquí, separada del acto de escribir el fichero, para poder
 * razonarla sin tocar disco.
 */

export interface AutoBackupState {
  readonly enabled: boolean;
  /** Cuándo se escribió la última copia, de `projects.config`. */
  readonly lastBackupAt: string | null;
  /** Última modificación del proyecto. Si no ha cambiado, no hay qué copiar. */
  readonly projectUpdatedAt: string | null;
  /** Sin una palabra escrita no hay nada que perder. */
  readonly hasContent: boolean;
}

export type AutoBackupDecision =
  | { readonly run: true }
  | { readonly run: false; readonly because: AutoBackupSkip };

export type AutoBackupSkip =
  | 'DISABLED'
  | 'EMPTY'
  /** Nada ha cambiado desde la última copia. */
  | 'UNCHANGED'
  /** Se copió hace un momento; no se reescribe en cada guardado. */
  | 'TOO_SOON';

/**
 * Mínimo entre copias.
 *
 * El editor guarda solo cada pocos segundos. Sin este suelo, una sesión de dos
 * horas escribiría el manuscrito entero cien veces sobre la tarjeta SD, que es
 * la clase de cosa que agota una memoria y calienta un teléfono.
 */
export const MIN_BACKUP_GAP_MINUTES = 20;

export function shouldAutoBackup(
  state: AutoBackupState,
  now: Date = new Date(),
): AutoBackupDecision {
  if (!state.enabled) return { run: false, because: 'DISABLED' };
  if (!state.hasContent) return { run: false, because: 'EMPTY' };

  // Nunca copiada y con contenido: la primera copia es la que más importa,
  // porque es la única que ahora mismo no existe en ninguna parte salvo el
  // servidor.
  const last = parseTime(state.lastBackupAt);
  if (last === null) return { run: true };

  const minutesSince = (now.getTime() - last) / 60_000;
  if (minutesSince < MIN_BACKUP_GAP_MINUTES) return { run: false, because: 'TOO_SOON' };

  // Sin cambios no se reescribe: copiar un fichero idéntico solo gasta batería
  // y hace creer que hubo trabajo donde no lo hubo.
  const changed = parseTime(state.projectUpdatedAt);
  if (changed !== null && changed <= last) return { run: false, because: 'UNCHANGED' };

  return { run: true };
}

function parseTime(value: string | null): number | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Nombre estable por proyecto: la copia se sustituye, no se acumula. */
export function backupFileName(projectTitle: string, extension: 'scriptoria' | 'md'): string {
  const slug = projectTitle
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '')
    .slice(0, 48);
  return `${slug || 'obra'}.${extension}`;
}

/**
 * Lo que se le enseña al autor.
 *
 * Deliberadamente sin exclamaciones ni insignias: una copia de seguridad que
 * se celebra es una copia en la que el autor tiene que pensar, y el objetivo
 * es justo el contrario.
 */
export function backupSummary(lastBackupAt: string | null, now: Date = new Date()): string {
  const last = parseTime(lastBackupAt);
  if (last === null) return 'Todavía sin copia local.';

  const minutes = Math.floor((now.getTime() - last) / 60_000);
  if (minutes < 2) return 'Copia local al día.';
  if (minutes < 60) return `Copia local de hace ${minutes} minutos.`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Copia local de hace ${hours} ${hours === 1 ? 'hora' : 'horas'}.`;

  const days = Math.floor(hours / 24);
  return `Copia local de hace ${days} ${days === 1 ? 'día' : 'días'}.`;
}
