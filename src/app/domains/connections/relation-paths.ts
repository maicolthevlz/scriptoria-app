/**
 * Cómo llega una entidad hasta otra, dicho en una frase.
 *
 * Esta es la única lente que va de conexiones, y a propósito **no dibuja un
 * grafo**. Una vista de grafo enseña todo a la vez, sin dirección ni tiempo, y
 * con todos los nodos iguales: se mira una vez, se dice «qué bonito» y no se
 * vuelve. Un camino, en cambio, se lee:
 *
 *   Elena → hermana de → Marcus → sirvió bajo → Comandante Vega
 *
 * El grafo es el sustrato, nunca la vista.
 */

export interface PathNode {
  readonly entityId: string;
  readonly name: string;
}

export interface PathEdge {
  readonly sourceEntityId: string;
  readonly targetEntityId: string;
  /** `HERMANA_DE`, `SIRVIO_BAJO`… tal cual está en la base. */
  readonly relationType: string;
  /** Cómo se lee en el sentido origen→destino, si el escritor lo escribió. */
  readonly sourceLabel?: string;
  /** Y en el sentido contrario. */
  readonly targetLabel?: string;
}

export interface RelationStep {
  readonly from: PathNode;
  readonly to: PathNode;
  /** Ya orientado en el sentido en que se recorre. */
  readonly label: string;
}

export interface RelationPath {
  readonly steps: readonly RelationStep[];
  /** Cuántos saltos. Uno es «se conocen»; cuatro ya casi no significa nada. */
  readonly length: number;
}

/**
 * Hasta dónde se busca.
 *
 * Más allá de cuatro saltos, en una obra mediana todo el mundo está conectado
 * con todo el mundo, y decirlo deja de informar: «Elena conoce a alguien que
 * conoce a alguien que conoce a Marcus» es verdad y no sirve de nada.
 */
export const MAX_PATH_LENGTH = 4;

/**
 * El camino más corto entre dos entidades, o nada.
 *
 * Anchura primero, porque lo que se busca es el más corto: el primero que
 * llega es el mejor, y no hace falta explorar el resto. Las relaciones se
 * recorren en ambos sentidos —«hermana de» vale igual leída al revés— pero la
 * etiqueta se orienta según por dónde se pasa.
 */
export function findRelationPath(
  fromEntityId: string,
  toEntityId: string,
  nodes: readonly PathNode[],
  edges: readonly PathEdge[],
  maxLength: number = MAX_PATH_LENGTH,
): RelationPath | null {
  if (fromEntityId === toEntityId) return null;

  const byId = new Map(nodes.map(node => [node.entityId, node]));
  if (!byId.has(fromEntityId) || !byId.has(toEntityId)) return null;

  // Cada arista se indexa por sus dos extremos: una relación no tiene un
  // sentido «bueno», solo una lectura distinta según desde dónde se mire.
  const outgoing = new Map<string, { edge: PathEdge; forward: boolean }[]>();
  for (const edge of edges) {
    push(outgoing, edge.sourceEntityId, { edge, forward: true });
    push(outgoing, edge.targetEntityId, { edge, forward: false });
  }

  const cameFrom = new Map<string, { previous: string; step: RelationStep }>();
  const seen = new Set([fromEntityId]);
  let frontier = [fromEntityId];

  for (let depth = 0; depth < maxLength && frontier.length; depth++) {
    const next: string[] = [];
    for (const current of frontier) {
      for (const { edge, forward } of outgoing.get(current) ?? []) {
        const neighbour = forward ? edge.targetEntityId : edge.sourceEntityId;
        if (seen.has(neighbour)) continue;
        const from = byId.get(current);
        const to = byId.get(neighbour);
        // Una arista que apunta a alguien que ya no está en el reparto —
        // borrado, archivado— no es un camino transitable.
        if (!from || !to) continue;

        seen.add(neighbour);
        cameFrom.set(neighbour, { previous: current, step: { from, to, label: readLabel(edge, forward) } });
        if (neighbour === toEntityId) return rebuild(cameFrom, fromEntityId, toEntityId);
        next.push(neighbour);
      }
    }
    frontier = next;
  }

  return null;
}

/**
 * El camino, escrito.
 *
 *   «Elena → hermana de → Marcus → sirvió bajo → Comandante Vega»
 */
export function describePath(path: RelationPath): string {
  if (!path.steps.length) return '';
  const parts = [path.steps[0]!.from.name];
  for (const step of path.steps) parts.push(step.label, step.to.name);
  return parts.join(' → ');
}

/**
 * Con quién está conectada una entidad, ordenado por cercanía.
 *
 * Responde «¿de quién depende esto?» sin pedirle a nadie que interprete una
 * madeja. El corte por longitud es el mismo: a partir de cierta distancia,
 * estar conectado deja de significar algo.
 */
export function neighboursOf(
  entityId: string,
  nodes: readonly PathNode[],
  edges: readonly PathEdge[],
  maxLength: number = MAX_PATH_LENGTH,
): { node: PathNode; path: RelationPath }[] {
  return nodes
    .filter(node => node.entityId !== entityId)
    .map(node => ({ node, path: findRelationPath(entityId, node.entityId, nodes, edges, maxLength) }))
    .filter((entry): entry is { node: PathNode; path: RelationPath } => entry.path !== null)
    .sort((a, b) => a.path.length - b.path.length || a.node.name.localeCompare(b.node.name, 'es'));
}

/**
 * La etiqueta en el sentido en que se recorre.
 *
 * `source_label` y `target_label` son las dos lecturas que el escritor
 * escribió: «hermana de» hacia un lado, «hermano de» hacia el otro. Cuando
 * faltan se cae al tipo de relación, humanizado, que es feo pero cierto.
 */
function readLabel(edge: PathEdge, forward: boolean): string {
  const written = (forward ? edge.sourceLabel : edge.targetLabel)?.trim();
  if (written) return written;
  return humanizeType(edge.relationType);
}

/** `SIRVIO_BAJO` → `sirvio bajo`. Sin inventar acentos que no sabemos. */
function humanizeType(relationType: string): string {
  return relationType.replace(/_/gu, ' ').trim().toLowerCase() || 'se relaciona con';
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

function rebuild(
  cameFrom: Map<string, { previous: string; step: RelationStep }>,
  fromEntityId: string,
  toEntityId: string,
): RelationPath {
  const steps: RelationStep[] = [];
  let cursor = toEntityId;
  while (cursor !== fromEntityId) {
    const entry = cameFrom.get(cursor);
    if (!entry) break;
    steps.unshift(entry.step);
    cursor = entry.previous;
  }
  return { steps, length: steps.length };
}
