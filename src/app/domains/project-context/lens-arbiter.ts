/**
 * Quién habla, cuándo, y sobre todo quién se calla.
 *
 * Scriptoria tiene siete avisos que pueden aparecer a la vez en el editor —
 * memoria de escena, pins, continuidad, menciones sin enlazar, diálogo,
 * progresión, fallos de carga— y cada uno decide por su cuenta. Apilarle tres
 * notas a alguien que está escribiendo no es ayudar: es lo que hace que apague
 * la función entera, y entonces no queda ninguna.
 *
 * La semilla estaba escrita en la propia app:
 *
 *   «Scene Memory is a courtesy, not a checkpoint. It only earns the writer's
 *    attention when they have actually been away.»
 *
 * Esto es esa regla subida un nivel: de «¿muestro la memoria de escena?» a «de
 * todo lo que podría decir ahora, ¿algo se ha ganado la interrupción?».
 *
 * Puro y síncrono, como los demás motores.
 */

/**
 * En qué está el escritor.
 *
 * Es el filtro que más pesa, más que la gravedad. Una contradicción importa,
 * pero decírsela a mitad de una frase es el peor momento posible: no la va a
 * arreglar ahora y le has roto el hilo.
 */
export type WriterMoment =
  /** Acaba de abrir el capítulo. Está mirando, no escribiendo. */
  | 'OPENING'
  /** Está escribiendo. Casi nada merece esto. */
  | 'WRITING'
  /** Ha cerrado la sesión. El único momento cómodo para el mantenimiento. */
  | 'FINISHING';

export type LensKind =
  | 'FEATURE_ERROR'
  | 'SCENE_MEMORY'
  | 'CONTINUITY'
  | 'UNLINKED_MENTIONS'
  | 'DIALOGUE'
  /** La medida del verso, en poesía y letras: la hermana de DIALOGUE. */
  | 'METRE'
  | 'PROGRESSION';

export interface LensCandidate {
  readonly kind: LensKind;
  /**
   * Identidad estable del aviso concreto, no de la lente.
   *
   * «tres líneas con guion» y «dos personajes sin enlazar» son avisos
   * distintos aunque vengan de la misma lente: descartar uno no puede
   * silenciar el otro.
   */
  readonly id: string;
  readonly message: string;
}

export interface ArbiterState {
  readonly moment: WriterMoment;
  readonly candidates: readonly LensCandidate[];
  /** Ids que el escritor ya apartó. */
  readonly dismissed: readonly string[];
  /** Cuántas veces se ha hablado ya en esta sesión de escritura. */
  readonly spokenThisSession: number;
  /**
   * Ya hay algo ocupando el hueco que el árbitro no reparte.
   *
   * No todo aviso es un consejo. «Progreso actualizado» y «las herramientas no
   * cargaron» son respuestas a algo que acaba de pasar, y silenciar una
   * respuesta es peor que darla: parece que el botón no funcionó. Así que se
   * pintan siempre — pero entonces el árbitro calla, porque el problema nunca
   * fue *qué* aviso sale, sino **cuántos a la vez**.
   *
   * El caso concreto que lo obliga: cerrar la sesión enciende la felicitación
   * y abre a la vez el único momento en que el mantenimiento puede hablar. Sin
   * esto, terminar de escribir te da una palmada y una corrección en el mismo
   * aliento.
   */
  readonly floorTaken?: boolean;
}

/**
 * Cuántas interrupciones caben en una sesión.
 *
 * Una. No es tacañería: la segunda nota de la misma sesión ya no se lee, se
 * cierra, y a la tercera el escritor busca cómo apagarlo todo. Un aviso que
 * acierta una vez al día vale más que cinco que aciertan a medias.
 */
export const INTERRUPTIONS_PER_SESSION = 1;

/**
 * Qué puede hablar en cada momento.
 *
 * Lo que no está, calla — y eso es la mayor parte. Mientras se escribe no
 * habla nadie salvo que algo esté roto, porque ninguna de las demás cosas se
 * arregla ahora y todas rompen la frase.
 */
const ALLOWED: Readonly<Record<WriterMoment, readonly LensKind[]>> = {
  OPENING: ['FEATURE_ERROR', 'SCENE_MEMORY', 'CONTINUITY'],
  WRITING: ['FEATURE_ERROR'],
  FINISHING: ['FEATURE_ERROR', 'CONTINUITY', 'UNLINKED_MENTIONS', 'DIALOGUE', 'METRE', 'PROGRESSION'],
};

/**
 * El orden cuando varias pueden hablar.
 *
 * Un fallo de carga primero porque el escritor está trabajando sobre algo que
 * no funciona y no lo sabe. La progresión al final: celebrar es lo único que
 * puede esperar a mañana sin perder nada.
 */
const PRIORITY: readonly LensKind[] = [
  'FEATURE_ERROR',
  'SCENE_MEMORY',
  'CONTINUITY',
  'UNLINKED_MENTIONS',
  'DIALOGUE',
  'METRE',
  'PROGRESSION',
];

/**
 * Un fallo de carga no gasta presupuesto.
 *
 * No es una sugerencia sobre la obra: es «esto que ves está incompleto».
 * Callarlo por haber gastado la cuota sería mentir por ahorro.
 */
const FREE: ReadonlySet<LensKind> = new Set<LensKind>(['FEATURE_ERROR']);

/** El único aviso que se muestra ahora mismo, si alguno se lo ha ganado. */
export function chooseVoice(
  state: ArbiterState,
  budget: number = INTERRUPTIONS_PER_SESSION,
): LensCandidate | null {
  // Alguien ya está hablando y no le tocaba al árbitro darle el turno.
  if (state.floorTaken) return null;

  const dismissed = new Set(state.dismissed);
  const allowed = new Set(ALLOWED[state.moment]);

  const eligible = state.candidates
    .filter(candidate => candidate.message.trim())
    .filter(candidate => !dismissed.has(candidate.id))
    .filter(candidate => allowed.has(candidate.kind));

  if (!eligible.length) return null;

  const ranked = [...eligible].sort(
    (a, b) => PRIORITY.indexOf(a.kind) - PRIORITY.indexOf(b.kind),
  );

  // Lo gratuito pasa siempre; lo demás solo si queda cuota.
  const free = ranked.find(candidate => FREE.has(candidate.kind));
  if (free) return free;

  return state.spokenThisSession < budget ? ranked[0]! : null;
}

/**
 * Si ese aviso consume cuota.
 *
 * El llamante lo necesita para saber si apuntar la interrupción: mostrar un
 * fallo de carga no debe agotar la única nota útil del día.
 */
export function spendsBudget(candidate: LensCandidate): boolean {
  return !FREE.has(candidate.kind);
}
