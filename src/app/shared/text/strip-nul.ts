/**
 * PostgreSQL rechaza U+0000 en `text` y `jsonb` («unsupported Unicode escape
 * sequence»). Un NUL pegado en el editor (A-08) haría fallar el guardado
 * remoto una y otra vez, así que se elimina en la frontera con el servidor.
 */
const NUL = /\u0000/gu;

export function stripNul(value: string): string;
export function stripNul(value: string | null): string | null;
export function stripNul(value: string | null | undefined): string | null | undefined;
export function stripNul(value: string | null | undefined): string | null | undefined {
  return typeof value === 'string' && value.includes('\u0000') ? value.replace(NUL, '') : value;
}

/** Copia profunda sin NUL en claves ni valores; devuelve el mismo objeto si no hay ninguno. */
export function stripNulDeep<T>(value: T): T {
  if (typeof value === 'string') return stripNul(value) as T;
  if (Array.isArray(value)) {
    let changed = false;
    const next = value.map(item => { const clean = stripNulDeep(item); if (clean !== item) changed = true; return clean; });
    return (changed ? next : value) as T;
  }
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    let changed = false;
    const next: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      const cleanKey = stripNul(key);
      const clean = stripNulDeep(item);
      if (cleanKey !== key || clean !== item) changed = true;
      next[cleanKey] = clean;
    }
    return (changed ? next : value) as T;
  }
  return value;
}
