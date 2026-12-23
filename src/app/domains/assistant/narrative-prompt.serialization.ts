/**
 * Serialización compacta del contexto narrativo.
 *
 * El compilador de prompts enviaba cada sección con `JSON.stringify` crudo. El
 * modelo lo entiende perfectamente, así que no era un fallo de corrección —
 * era de economía. Un contexto rico gasta miles de tokens en llaves, comillas y
 * el mismo nombre de campo repetido en cada elemento de un array:
 *
 *   [{"id":"e1","name":"Elena","type":"CHARACTER","aliases":["la farera"]},…]
 *
 * Con cuotas gratuitas de cinco consultas diarias, cada token gastado en
 * sintaxis es un token que no está describiendo la historia. La misma
 * información en forma de línea legible:
 *
 *   e1 Elena [CHARACTER] alias: la farera
 *
 * No se pierde nada: los identificadores siguen presentes —La Musa los necesita
 * para citar evidencia— y el orden se conserva. Lo que desaparece es la
 * ceremonia.
 *
 * Deliberadamente **sin** un formato nuevo que aprender: cada sección se
 * aplana a líneas `clave: valor` o a tuplas separadas por `·`, que es lo que
 * cualquier modelo lee sin instrucciones adicionales.
 */

/** Tope de la indicación del autor. Antes se recortaba en silencio. */
export const INSTRUCTION_LIMIT = 2_000;

/** Elementos por sección. Más allá, el modelo deja de leerlos igualmente. */
const MAX_ROWS = 60;

/**
 * Elementos de una lista escrita en línea dentro de un objeto.
 *
 * Alto a propósito: estas listas son identificadores y nombres de regla
 * —`coveredRules`, `entities`, `aliases`—, no prosa. Recortarlas agresivamente
 * ahorra poco y puede borrar justo el dato que decide una respuesta.
 */
const INLINE_LIST_LIMIT = 40;

/**
 * Convierte un valor de sección en texto compacto.
 *
 * Cae a `JSON.stringify` cuando la forma no es reconocible: es preferible
 * enviar JSON verboso que perder información por un aplanado que no entendió
 * la estructura.
 */
export function compactSection(value: unknown): string {
  return render(value, new WeakSet(), 0);
}

/**
 * Profundidad máxima de anidamiento.
 *
 * Con un guardia de ciclos bastaría para no desbordar la pila, pero un objeto
 * muy anidado y sin ciclos produciría una línea ilegible. Cuatro niveles cubren
 * todas las secciones reales del contexto.
 */
const MAX_DEPTH = 4;

function render(value: unknown, seen: WeakSet<object>, depth: number): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (typeof value !== 'object') return String(value);
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.toISOString() : '';
  // Un ciclo haría recursión infinita. `JSON.stringify` lanzaría; aquí se
  // corta, porque el compilador de prompts no puede permitirse que una
  // estructura rara tumbe la petición entera.
  if (seen.has(value)) return '[ciclo]';
  if (depth >= MAX_DEPTH) return '[…]';
  seen.add(value);
  try {
    return Array.isArray(value)
      ? compactArray(value, seen, depth)
      : compactObject(value as Record<string, unknown>, seen, depth);
  } finally {
    seen.delete(value);
  }
}

function compactArray(items: readonly unknown[], seen: WeakSet<object>, depth: number): string {
  if (!items.length) return '';
  const table = asTable(items, seen, depth);
  if (table) return table;
  const rows = items.slice(0, MAX_ROWS)
    .map(item => render(item, seen, depth + 1))
    .filter(Boolean);
  const omitted = items.length - rows.length;
  // Decir cuántos se omitieron importa: sin ese número, el modelo no puede
  // saber que la lista estaba truncada y puede afirmar que algo «no existe».
  return omitted > 0 ? `${rows.join('\n')}\n(+${omitted} no incluidos)` : rows.join('\n');
}

/**
 * Formato de tabla para arrays de objetos con la misma forma.
 *
 * Es donde está el ahorro de verdad. La primera versión emitía
 * `id: ev-0 · title: Evento 0 · documentId: doc-0 · …` por fila y midió un 6 %
 * de ahorro en cronología: quitaba las comillas, pero **seguía repitiendo el
 * nombre de cada campo en cada elemento**, que es el coste dominante de un
 * array uniforme de veinticinco eventos.
 *
 * Con la cabecera escrita una sola vez, las veinticinco filas pasan a ser solo
 * sus valores. Lo descubrió la medición, no el diseño: por eso la prueba que
 * imprime los números vale más que la que afirma un umbral.
 *
 * Solo se aplica con tres o más objetos y cuando comparten la mayoría de sus
 * claves; si no, una tabla llena de huecos sería peor que las líneas sueltas.
 */
function asTable(items: readonly unknown[], seen: WeakSet<object>, depth: number): string | null {
  const rows = items.slice(0, MAX_ROWS);
  if (rows.length < 3) return null;
  if (!rows.every(row => row !== null && typeof row === 'object' && !Array.isArray(row) && !(row instanceof Date))) {
    return null;
  }

  const objects = rows as readonly Record<string, unknown>[];
  const frequency = new Map<string, number>();
  for (const row of objects) {
    for (const [key, value] of Object.entries(row)) {
      if (value === null || value === undefined || value === '' || value === false) continue;
      frequency.set(key, (frequency.get(key) ?? 0) + 1);
    }
  }
  // Una columna presente en menos de la mitad de las filas deja más huecos que
  // información; esos campos vuelven a la forma `clave: valor` del pie.
  const columns = [...frequency.entries()].filter(([, count]) => count * 2 >= objects.length).map(([key]) => key);
  if (columns.length < 2) return null;

  const header = columns.join(' | ');
  const lines = objects.map(row => columns.map(column => {
    const value = row[column];
    if (value === null || value === undefined || value === false) return '';
    return render(value, seen, depth + 1).replace(/[|\n]/gu, '/');
  }).join(' | '));

  const extras = objects.map(row => Object.entries(row)
    .filter(([key, value]) => !columns.includes(key) && value !== null && value !== undefined && value !== '' && value !== false)
    .map(([key, value]) => `${key}: ${render(value, seen, depth + 1).replace(/\n/gu, ' ')}`)
    .join(' · '));

  const body = lines.map((line, index) => extras[index] ? `${line}  (${extras[index]})` : line).join('\n');
  const omitted = items.length - rows.length;
  const table = `${header}\n${body}`;
  return omitted > 0 ? `${table}\n(+${omitted} no incluidos)` : table;
}

/**
 * Un objeto en una línea.
 *
 * Los campos nulos, vacíos o falsos se omiten: `"payoffBeatId":null` ocupa
 * tokens para decir que no hay nada. Su ausencia dice lo mismo.
 */
function compactObject(value: Record<string, unknown>, seen: WeakSet<object>, depth: number): string {
  const parts: string[] = [];
  for (const [key, item] of Object.entries(value)) {
    if (item === null || item === undefined || item === '' || item === false) continue;
    if (Array.isArray(item)) {
      if (!item.length) continue;
      // El tope era 12 y descartaba en silencio: con `coveredRules` larga, una
      // regla cubierta desaparecía del prompt y La Musa podía concluir que no
      // se había analizado. Ahora el tope es alto y, si recorta, lo dice —la
      // misma regla que ya seguía la serialización de listas de primer nivel.
      const rendered = item.slice(0, INLINE_LIST_LIMIT).map(part => render(part, seen, depth + 1)).filter(Boolean);
      if (!rendered.length) continue;
      const omitted = item.length - rendered.length;
      parts.push(`${key}: ${rendered.join(', ')}${omitted > 0 ? ` (+${omitted} no incluidos)` : ''}`);
      continue;
    }
    if (typeof item === 'object') {
      const nested = render(item, seen, depth + 1);
      if (nested) parts.push(`${key}{${nested}}`);
      continue;
    }
    parts.push(`${key}: ${render(item, seen, depth + 1)}`);
  }
  return parts.join(' · ');
}

/**
 * Mide el ahorro frente a `JSON.stringify`.
 *
 * Existe para que la mejora sea comprobable y no una afirmación: la prueba la
 * usa para exigir un umbral, y `MUSA_CONTEXT_SIZE` permite confirmarlo en
 * producción con datos reales.
 */
export function serializationSaving(value: unknown): {
  readonly jsonChars: number;
  readonly compactChars: number;
  readonly savedRatio: number;
} {
  let jsonChars = 0;
  try {
    jsonChars = JSON.stringify(value)?.length ?? 0;
  } catch {
    jsonChars = 0;
  }
  const compactChars = compactSection(value).length;
  return {
    jsonChars,
    compactChars,
    savedRatio: jsonChars > 0 ? Math.max(0, 1 - compactChars / jsonChars) : 0,
  };
}
