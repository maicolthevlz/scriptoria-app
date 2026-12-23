import {uiText} from '../../shared/i18n/ui-locale';
import { DialogueConvention } from './project-context.models';

/**
 * La lente de diálogo: comparar lo que la obra declaró con lo que el capítulo
 * hace.
 *
 * El ADN lleva construido desde hace tiempo —punto de vista, tiempo verbal,
 * convención de diálogo— y el editor no lo lee. Una obra que declara sus
 * propias normas y un sitio de escribir que las ignora.
 *
 * Y aquí está el detalle que ninguna herramienta anglosajona acierta: el
 * español abre el diálogo con **raya** (—, U+2014), no con guion (-) ni con
 * semirraya (–). Nadie teclea la raya: se teclea el guion y se confía en que
 * algo la convierta. Word lo hace mal, los correctores en inglés ni lo miran,
 * y el manuscrito llega a la editorial con guiones donde iban rayas.
 *
 * Todo es texto puro: se razona sin editor delante.
 */

export type DialogueIssueKind =
  /** Se abre con guion o semirraya donde la obra usa raya. */
  | 'WRONG_DASH'
  /** Se abre con una convención distinta a la declarada. */
  | 'MIXED_CONVENTION'
  /** Hay raya de apertura pero falta el espacio que la separa del texto. */
  | 'DASH_SPACING';

export interface DialogueIssue {
  readonly kind: DialogueIssueKind;
  /** Número de línea dentro del capítulo, empezando en 1. */
  readonly line: number;
  /** La línea tal cual, recortada. */
  readonly excerpt: string;
  /** Lo que se encontró abriendo el diálogo. */
  readonly found: string;
  /** Lo que la obra declaró usar. */
  readonly expected: string;
}

const EM_DASH = '—';
const EN_DASH = '–';
const HYPHEN = '-';

/** Cómo abre cada convención, para el mensaje que ve el escritor. */
const OPENER: Readonly<Record<DialogueConvention, string>> = {
  EM_DASH: EM_DASH,
  QUOTES: '"',
  ANGLE_QUOTES: '«',
  CORNER_BRACKETS: '「',
  UNSET: '',
};

/**
 * Cuántas líneas de diálogo hacen falta para opinar.
 *
 * Con una sola línea no hay convención, hay una línea. Avisar ahí convertiría
 * la lente en el corrector que salta en cuanto escribes, que es exactamente lo
 * que se apaga a los dos días.
 */
const MIN_DIALOGUE_LINES = 2;

/**
 * Revisa un capítulo contra la convención declarada.
 *
 * Devuelve vacío si la obra no declaró ninguna: sin norma no hay incumplimiento,
 * y adivinarla sería inventarle al escritor una regla que no puso.
 */
export function reviewDialogue(
  text: string,
  convention: DialogueConvention,
): DialogueIssue[] {
  if (convention === 'UNSET' || !text.trim()) return [];

  const expected = OPENER[convention];
  const lines = text.split('\n');
  const issues: DialogueIssue[] = [];
  let dialogueLines = 0;

  for (let index = 0; index < lines.length; index++) {
    const raw = lines[index]!;
    const line = raw.trimStart();
    if (!line) continue;

    const opener = line[0]!;
    const isDialogue = isDialogueOpener(opener);
    if (!isDialogue) continue;
    dialogueLines++;

    const at = index + 1;
    const excerpt = trim(raw);

    if (convention === 'EM_DASH') {
      // El caso que de verdad ocurre: se tecleó un guion donde va la raya.
      if (opener === HYPHEN || opener === EN_DASH) {
        issues.push({ kind: 'WRONG_DASH', line: at, excerpt, found: opener, expected: EM_DASH });
        continue;
      }
      if (opener === EM_DASH) {
        // «— Hola» lleva un espacio que la norma española no pone: la raya va
        // pegada a la primera palabra.
        if (line[1] === ' ') {
          issues.push({ kind: 'DASH_SPACING', line: at, excerpt, found: `${EM_DASH} `, expected: EM_DASH });
        }
        continue;
      }
    }

    if (opener !== expected) {
      issues.push({ kind: 'MIXED_CONVENTION', line: at, excerpt, found: opener, expected });
    }
  }

  // Con muy poco diálogo no hay costumbre que contradecir.
  return dialogueLines >= MIN_DIALOGUE_LINES ? issues : [];
}

/**
 * Si esa línea parece abrir un diálogo.
 *
 * Deliberadamente estrecho: solo los signos con los que se abre un parlamento.
 * Una línea que empieza por letra es narración, y meterla aquí llenaría el
 * aviso de falsos positivos hasta volverlo inservible.
 */
function isDialogueOpener(character: string): boolean {
  return character === EM_DASH
    || character === EN_DASH
    || character === HYPHEN
    || character === '"'
    || character === '“'
    || character === '«'
    || character === '「';
}

function trim(line: string, max = 90): string {
  const clean = line.replace(/\s+/gu, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}

/** Cómo se llama cada convención cuando hay que decírselo a alguien. */
export const CONVENTION_LABEL: Readonly<Record<DialogueConvention, string>> = {
  get EM_DASH(){return uiText("raya (—)");},
  get QUOTES(){return uiText("comillas inglesas (\")");},
  get ANGLE_QUOTES(){return uiText("comillas latinas («»)");},
  get CORNER_BRACKETS(){return uiText("corchetes japoneses (「」)");},
  get UNSET(){return uiText("sin definir");},
};

/**
 * Un resumen en una frase, que es lo que cabe en el editor.
 *
 * Se cuenta el fallo dominante y no todos: una lista de catorce avisos no se
 * lee, y el escritor casi siempre está cometiendo el mismo una y otra vez.
 */
export function summarizeDialogue(
  issues: readonly DialogueIssue[],
  convention: DialogueConvention,
): string {
  if (!issues.length) return '';

  const counts = new Map<DialogueIssueKind, number>();
  for (const issue of issues) counts.set(issue.kind, (counts.get(issue.kind) ?? 0) + 1);
  const [kind, count] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]!;
  const veces = count === 1 ? 'una línea' : `${count} líneas`;

  if (kind === 'WRONG_DASH') {
    return `${veces} abren el diálogo con guion en vez de raya (—).`;
  }
  if (kind === 'DASH_SPACING') {
    return `${veces} dejan un espacio tras la raya. En español va pegada a la palabra.`;
  }
  return `${veces} usan otra convención: tu obra usa ${CONVENTION_LABEL[convention]}.`;
}
