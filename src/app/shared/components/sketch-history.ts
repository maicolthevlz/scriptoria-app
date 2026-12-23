/**
 * Modelo puro del historial de Bocetos.
 *
 * El dibujo ES la lista de operaciones: no se descarta ninguna por antigüedad,
 * porque recortar el historial borraba trazos del propio dibujo (QA-01/QA-03).
 * «Limpiar» es una operación más, así que también se puede deshacer.
 */
export interface SketchPoint { x: number; y: number }

export interface SketchStroke {
  kind: 'stroke';
  points: SketchPoint[];
  color: string;
  width: number;
  isEraser: boolean;
}

export interface SketchClear { kind: 'clear' }

export type SketchOperation = SketchStroke | SketchClear;

export interface SketchDraft {
  version: 1;
  template: string;
  operations: SketchOperation[];
  updatedAt: string;
}

/** Trazos visibles: los posteriores al último «Limpiar». */
export function visibleStrokes(operations: readonly SketchOperation[]): SketchStroke[] {
  let start = 0;
  for (let i = operations.length - 1; i >= 0; i--) {
    if (operations[i].kind === 'clear') { start = i + 1; break; }
  }
  return operations.slice(start).filter((op): op is SketchStroke => op.kind === 'stroke' && op.points.length >= 2);
}

export function hasVisibleContent(operations: readonly SketchOperation[]): boolean {
  return visibleStrokes(operations).length > 0;
}

/**
 * Convierte la posición del puntero a coordenadas CSS del lienzo.
 *
 * El contexto ya está escalado al DPR del backing store, así que el punto debe
 * quedar en píxeles CSS. Multiplicarlo otra vez por esa escala duplicaba el
 * desplazamiento del trazo respecto al puntero (QA-02).
 */
export function pointerToCanvas(clientX: number, clientY: number, rect: { left: number; top: number }): SketchPoint {
  return { x: clientX - rect.left, y: clientY - rect.top };
}

/** Valida un borrador leído del almacenamiento; nunca confía en su forma. */
export function parseSketchDraft(value: unknown): SketchDraft | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Partial<SketchDraft>;
  if (raw.version !== 1 || !Array.isArray(raw.operations)) return null;
  const operations: SketchOperation[] = [];
  for (const op of raw.operations as unknown[]) {
    if (!op || typeof op !== 'object') continue;
    const candidate = op as Omit<Partial<SketchStroke>, 'kind'> & { kind?: string };
    if (candidate.kind === 'clear') { operations.push({ kind: 'clear' }); continue; }
    if (candidate.kind !== 'stroke' || !Array.isArray(candidate.points)) continue;
    const points = candidate.points.filter((p): p is SketchPoint =>
      !!p && Number.isFinite((p as SketchPoint).x) && Number.isFinite((p as SketchPoint).y));
    if (points.length < 2) continue;
    operations.push({
      kind: 'stroke',
      points,
      color: typeof candidate.color === 'string' ? candidate.color : '#1a1a1a',
      width: Number.isFinite(candidate.width) ? Number(candidate.width) : 3,
      isEraser: candidate.isEraser === true,
    });
  }
  return {
    version: 1,
    template: typeof raw.template === 'string' ? raw.template : 'blank',
    operations,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date(0).toISOString(),
  };
}
