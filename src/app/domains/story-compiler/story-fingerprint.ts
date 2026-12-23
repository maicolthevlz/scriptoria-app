/** Stable, synchronous fingerprints for rules, findings and snapshots. */

export function stableSerialize(value: unknown): string {
  const seen = new WeakSet<object>();

  const visit = (item: unknown): unknown => {
    if (item === null || typeof item === 'string' || typeof item === 'boolean') return item;
    if (typeof item === 'number') return Number.isFinite(item) ? item : String(item);
    if (typeof item === 'bigint') return item.toString();
    if (typeof item === 'undefined') return null;
    if (typeof item === 'function' || typeof item === 'symbol') return String(item);
    if (item instanceof Date) return item.toISOString();

    if (typeof item === 'object') {
      if (seen.has(item)) return '[Circular]';
      seen.add(item);
      if (Array.isArray(item)) return item.map(visit);
      const record = item as Record<string, unknown>;
      return Object.fromEntries(Object.keys(record).sort().map(key => [key, visit(record[key])]));
    }

    return String(item);
  };

  return JSON.stringify(visit(value));
}

export function stableHash(value: unknown): string {
  const text = stableSerialize(value);
  return `${hash32(text, 0x811c9dc5)}${hash32(text, 0x9e3779b9)}`;
}

function hash32(value: string, seed: number): string {
  let hash = seed >>> 0;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}
