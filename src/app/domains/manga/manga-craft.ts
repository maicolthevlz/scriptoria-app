import { MangaPanelMetadata } from './manga.models';

/**
 * Inteligencia editorial pura para manga/cómic.
 *
 * Este fichero NO persiste, NO conoce Angular y NO decide por el autor.
 * Convierte metadata ya existente en métricas y avisos heurísticos que pueden
 * reutilizar el workspace, la mesa de luz, tests o futuras vistas de revisión.
 *
 * Principios:
 * - la unidad visual relevante es también la página/doble página;
 * - los avisos deben describir señales observables, no sentenciar calidad;
 * - ninguna regla bloquea escritura ni modifica contenido;
 * - las cifras son umbrales editoriales heurísticos, no leyes universales.
 */

/** Dirección de lectura de la secuencia. */
export type ReadingDirection = 'LTR' | 'RTL';

/** Una página con la información mínima necesaria para analizarla. */
export interface CraftPage {
  readonly id: string;
  readonly title: string;
  /** Número mostrado al usuario. Si falta metadata, el caller usa la posición. */
  readonly pageNumber: number;
  readonly panels: readonly MangaPanelMetadata[];
}

/**
 * Grupo de páginas que se muestran juntas.
 *
 * `pages` está ordenado en dirección de lectura, no necesariamente por número.
 */
export interface Spread {
  readonly index: number;
  readonly pages: readonly CraftPage[];
  /**
   * Página inmediatamente anterior a un giro real.
   * null cuando la doble está incompleta o no existe contenido posterior.
   */
  readonly turnsAfter: CraftPage | null;
}

/**
 * Umbrales heurísticos.
 *
 * Están centralizados para que tests y UI no dispersen números mágicos.
 * Si más adelante Scriptoria permite configurar estilo editorial, estos valores
 * pueden convertirse en defaults sin cambiar las funciones consumidoras.
 */
export const MAX_WORDS_PER_BALLOON = 25;
export const MAX_WORDS_PER_PANEL = 35;
export const MAX_WORDS_PER_PAGE = 150;
export const MAX_PANELS_PER_PAGE = 9;
export const FLAT_STAGING_RUN = 3;

export type CraftIssueKind =
  | 'BALLOON_TOO_LONG'
  | 'PANEL_OVERLOADED'
  | 'PAGE_OVERLOADED'
  | 'PAGE_CRAMPED'
  | 'FLAT_STAGING'
  | 'WEAK_TURN'
  | 'EMPTY_PAGE';

export interface CraftIssue {
  readonly kind: CraftIssueKind;
  readonly pageNumber: number;
  /** Viñeta dentro de la página, empezando en 1. Cero = aviso de página. */
  readonly panel: number;
  readonly message: string;
}

export interface CraftPageStats {
  readonly pageNumber: number;
  readonly panelCount: number;
  readonly wordCount: number;
  readonly describedPanels: number;
  readonly dialoguePanels: number;
  readonly sfxPanels: number;
  readonly rhythm: string;
}

export interface CraftReviewSummary {
  readonly pageCount: number;
  readonly panelCount: number;
  readonly wordCount: number;
  readonly issueCount: number;
  readonly pagesWithIssues: number;
  readonly issues: readonly CraftIssue[];
}

/**
 * Cuenta palabras de manera tolerante con Unicode, espacios repetidos y signos
 * sueltos.
 */
export function countWords(value: string): number {
  const clean = value.replace(/\s+/gu, ' ').trim();

  if (!clean) {
    return 0;
  }

  return clean
    .split(' ')
    .filter(part => /[\p{L}\p{N}]/u.test(part))
    .length;
}

/** Texto que previsiblemente necesita rotulación dentro de la viñeta. */
export function panelWordCount(panel: MangaPanelMetadata): number {
  return (
    countWords(panel.dialogue) +
    countWords(panel.thought) +
    countWords(panel.narration)
  );
}

/**
 * Bocadillos individuales.
 *
 * Diálogo y pensamiento pueden contener varias líneas; cada línea no vacía se
 * trata como una unidad separada para la heurística de longitud.
 */
export function balloons(panel: MangaPanelMetadata): string[] {
  return [panel.dialogue, panel.thought]
    .flatMap(field => field.split('\n'))
    .map(line => line.trim())
    .filter(Boolean);
}

/**
 * Agrupa páginas como spreads.
 *
 * La primera página queda sola. A partir de ahí se agrupan de dos en dos.
 * Dentro de cada doble se respeta la dirección de lectura solicitada.
 *
 * IMPORTANTE: no se ordena por `pageNumber`; el orden estructural recibido es
 * la fuente de verdad, porque Scriptoria permite reordenar documentos.
 */
export function spreads(
  pages: readonly CraftPage[],
  direction: ReadingDirection = 'LTR',
): Spread[] {
  const out: Spread[] = [];

  if (!pages.length) {
    return out;
  }

  out.push({
    index: 0,
    pages: [pages[0]!],
    turnsAfter: pages.length > 1 ? pages[0]! : null,
  });

  for (let at = 1; at < pages.length; at += 2) {
    const first = pages[at]!;
    const second = pages[at + 1];
    const pair = second ? [first, second] : [first];

    /*
     * Solo existe un giro útil cuando:
     * - la doble está completa;
     * - queda al menos una página después.
     */
    const hasContentAfterSpread = at + 2 < pages.length;

    out.push({
      index: out.length,
      pages: direction === 'RTL' ? [...pair].reverse() : pair,
      turnsAfter: second && hasContentAfterSpread ? second : null,
    });
  }

  return out;
}

/**
 * Métricas observables de una página. No generan avisos por sí mismas.
 */
export function pageStats(page: CraftPage): CraftPageStats {
  let wordCount = 0;
  let describedPanels = 0;
  let dialoguePanels = 0;
  let sfxPanels = 0;

  for (const panel of page.panels) {
    wordCount += panelWordCount(panel);

    if (
      panel.visualDescription.trim() ||
      panel.action.trim() ||
      panel.background.trim() ||
      panel.lighting.trim()
    ) {
      describedPanels++;
    }

    if (panel.dialogue.trim() || panel.thought.trim() || panel.narration.trim()) {
      dialoguePanels++;
    }

    if (panel.soundEffects.trim()) {
      sfxPanels++;
    }
  }

  return {
    pageNumber: page.pageNumber,
    panelCount: page.panels.length,
    wordCount,
    describedPanels,
    dialoguePanels,
    sfxPanels,
    rhythm: pageRhythm(page.panels.length),
  };
}

/**
 * Revisa señales editoriales de una página.
 *
 * Los avisos son deliberadamente descriptivos. Una página cargada de texto o
 * nueve viñetas puede ser una decisión correcta; Scriptoria solo muestra la
 * señal para que el autor la evalúe.
 */
export function reviewPage(page: CraftPage): CraftIssue[] {
  const issues: CraftIssue[] = [];

  const add = (
    kind: CraftIssueKind,
    panel: number,
    message: string,
  ): void => {
    issues.push({
      kind,
      pageNumber: page.pageNumber,
      panel,
      message,
    });
  };

  if (!page.panels.length) {
    add(
      'EMPTY_PAGE',
      0,
      'Esta página todavía no contiene viñetas.',
    );

    return issues;
  }

  if (page.panels.length > MAX_PANELS_PER_PAGE) {
    add(
      'PAGE_CRAMPED',
      0,
      `${page.panels.length} viñetas en la página. Supera el umbral editorial de ${MAX_PANELS_PER_PAGE}; revisa si cada viñeta conserva suficiente espacio visual.`,
    );
  }

  let pageWords = 0;

  page.panels.forEach((panel, index) => {
    const panelNumber = index + 1;
    const total = panelWordCount(panel);

    pageWords += total;

    for (const balloon of balloons(panel)) {
      const words = countWords(balloon);

      if (words > MAX_WORDS_PER_BALLOON) {
        add(
          'BALLOON_TOO_LONG',
          panelNumber,
          `Un bocadillo de la viñeta ${panelNumber} contiene ${words} palabras. Supera el umbral de ${MAX_WORDS_PER_BALLOON}; comprueba que no domine el dibujo.`,
        );
      }
    }

    if (total > MAX_WORDS_PER_PANEL) {
      add(
        'PANEL_OVERLOADED',
        panelNumber,
        `La viñeta ${panelNumber} contiene ${total} palabras entre diálogo, pensamiento y narración. Revisa su densidad visual.`,
      );
    }
  });

  if (pageWords > MAX_WORDS_PER_PAGE) {
    add(
      'PAGE_OVERLOADED',
      0,
      `${pageWords} palabras en esta página. Supera el umbral editorial de ${MAX_WORDS_PER_PAGE}; revisa el equilibrio entre texto e imagen.`,
    );
  }

  const flatRun = flatStagingRun(page.panels);

  if (flatRun) {
    add(
      'FLAT_STAGING',
      flatRun.from + 1,
      `Las viñetas ${flatRun.from + 1} a ${flatRun.to + 1} repiten el mismo plano (${flatRun.shot}). Comprueba si esa repetición es intencional.`,
    );
  }

  return issues;
}

/**
 * Revisa una secuencia completa de páginas y spreads.
 *
 * Útil para una vista de "revisión del capítulo" sin introducir estado ni
 * duplicar lógica en componentes.
 */
export function reviewPages(
  pages: readonly CraftPage[],
  direction: ReadingDirection = 'LTR',
): CraftIssue[] {
  const issues = pages.flatMap(page => reviewPage(page));

  for (const spread of spreads(pages, direction)) {
    const issue = reviewTurn(spread);

    if (issue) {
      issues.push(issue);
    }
  }

  return issues;
}

/**
 * Resumen agregado de una secuencia. No modifica ni ordena las páginas.
 */
export function summarizePages(
  pages: readonly CraftPage[],
  direction: ReadingDirection = 'LTR',
): CraftReviewSummary {
  const issues = reviewPages(pages, direction);

  let panelCount = 0;
  let wordCount = 0;

  for (const page of pages) {
    panelCount += page.panels.length;

    for (const panel of page.panels) {
      wordCount += panelWordCount(panel);
    }
  }

  return {
    pageCount: pages.length,
    panelCount,
    wordCount,
    issueCount: issues.length,
    pagesWithIssues: new Set(issues.map(issue => issue.pageNumber)).size,
    issues,
  };
}

/**
 * Primera tirada de viñetas consecutivas con el mismo plano informado.
 *
 * Los valores vacíos cortan la secuencia. Solo devolvemos una tirada para no
 * inundar la interfaz con avisos equivalentes.
 */
function flatStagingRun(
  panels: readonly MangaPanelMetadata[],
): { from: number; to: number; shot: string } | null {
  if (panels.length < FLAT_STAGING_RUN) {
    return null;
  }

  let runStart = 0;

  for (let at = 1; at <= panels.length; at++) {
    const previous = normalizeShot(panels[at - 1]?.shot ?? '');
    const current = normalizeShot(panels[at]?.shot ?? '');

    const continues =
      at < panels.length &&
      Boolean(previous) &&
      Boolean(current) &&
      current === previous;

    if (continues) {
      continue;
    }

    const runLength = at - runStart;

    if (
      runLength >= FLAT_STAGING_RUN &&
      normalizeShot(panels[runStart]?.shot ?? '')
    ) {
      return {
        from: runStart,
        to: at - 1,
        shot: panels[runStart]!.shot.trim(),
      };
    }

    runStart = at;
  }

  return null;
}

/** `Plano medio` y `plano   medio` se consideran el mismo plano. */
function normalizeShot(value: string): string {
  return value
    .toLowerCase()
    .replace(/\s+/gu, ' ')
    .trim();
}

/**
 * Revisa únicamente si la viñeta previa a un giro está prácticamente vacía de
 * información narrativa/visual.
 *
 * No intentamos decidir algorítmicamente si existe un "buen cliffhanger": eso
 * generaría demasiados falsos positivos. La regla solo detecta ausencia clara
 * de material que pueda sostener el giro.
 */
export function reviewTurn(spread: Spread): CraftIssue | null {
  const page = spread.turnsAfter;

  if (!page || !page.panels.length) {
    return null;
  }

  const last = page.panels[page.panels.length - 1]!;

  if (hasTurnMaterial(last)) {
    return null;
  }

  return {
    kind: 'WEAK_TURN',
    pageNumber: page.pageNumber,
    panel: page.panels.length,
    message:
      `La página ${page.pageNumber} precede a un giro y su última viñeta no contiene acción, diálogo, pensamiento, narración, SFX ni descripción visual. Revisa si el cierre está intencionalmente vacío.`,
  };
}

function hasTurnMaterial(panel: MangaPanelMetadata): boolean {
  return Boolean(
    panel.action.trim() ||
    panel.dialogue.trim() ||
    panel.thought.trim() ||
    panel.narration.trim() ||
    panel.soundEffects.trim(),
  );
}

/**
 * Ritmo aproximado derivado únicamente del número de viñetas.
 *
 * Es una etiqueta orientativa para UI; no pretende medir tiempo de lectura con
 * precisión.
 */
export function pageRhythm(panelCount: number): string {
  const safeCount = Math.max(0, Math.floor(panelCount));

  if (safeCount === 0) {
    return 'vacía';
  }

  if (safeCount === 1) {
    return 'splash';
  }

  if (safeCount <= 3) {
    return 'lento';
  }

  if (safeCount <= 6) {
    return 'normal';
  }

  if (safeCount <= 9) {
    return 'rápido';
  }

  return 'apretado';
}

/**
 * Resumen breve del problema dominante.
 *
 * Se usa para superficies compactas: el detalle completo permanece disponible
 * en la colección de issues.
 */
export function summarizeCraft(
  issues: readonly CraftIssue[],
): string {
  if (!issues.length) {
    return '';
  }

  const priority: readonly CraftIssueKind[] = [
    'PAGE_OVERLOADED',
    'BALLOON_TOO_LONG',
    'PANEL_OVERLOADED',
    'PAGE_CRAMPED',
    'FLAT_STAGING',
    'WEAK_TURN',
    'EMPTY_PAGE',
  ];

  const dominant = priority.find(
    kind => issues.some(issue => issue.kind === kind),
  );

  if (!dominant) {
    return issues[0]?.message ?? '';
  }

  const sameKind = issues.filter(issue => issue.kind === dominant);

  if (sameKind.length === 1) {
    return sameKind[0]!.message;
  }

  const pageCount = new Set(
    sameKind.map(issue => issue.pageNumber),
  ).size;

  return pageCount === 1
    ? `${sameKind.length} avisos del mismo tipo en la página ${sameKind[0]!.pageNumber}. ${sameKind[0]!.message}`
    : `${sameKind.length} avisos del mismo tipo en ${pageCount} páginas. ${sameKind[0]!.message}`;
}
