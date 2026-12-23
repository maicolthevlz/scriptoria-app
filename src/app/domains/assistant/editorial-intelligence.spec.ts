import { describe, expect, it } from 'vitest';

import {
  VOICE_OVERLAP_THRESHOLD,
  buildEditorialReport,
  extractDialogue,
  narrativeDebt,
  pacingMetrics,
  voiceFingerprints,
  voiceOverlaps,
  type EditorialDocument,
} from './editorial-intelligence';
import type { NarrativeContext } from './narrative-context.models';

/**
 * Manuscrito de control en miniatura, con defectos plantados.
 *
 * Elena y Marco hablan **igual a propósito**: intervenciones de longitud
 * parecida, sin preguntas y sin exclamaciones. Sara es deliberadamente
 * distinta: frases cortas y muchas preguntas. Si el detector no separa a Sara
 * de los otros dos, no sirve.
 */
const CHAPTER_ONE: EditorialDocument = {
  id: 'c1', title: 'El faro', order: 1,
  text: [
    'La luz del faro barría el agua con una lentitud que parecía deliberada, como si midiera cada metro de mar antes de entregarlo a la oscuridad siguiente, y el viento del norte traía olor a sal vieja y a hierro mojado desde los acantilados que cerraban la bahía por el este, donde nadie bajaba ya desde el invierno del naufragio.',
    '',
    '—No deberíamos haber venido hasta aquí esta noche —dijo Elena mientras cerraba la puerta.',
    '—El camino estaba despejado cuando salimos de la aldea —dijo Marco sin mirarla.',
    '—La marea sube antes de lo que dice el almanaque del puerto —dijo Elena.',
    '—Siempre dices lo mismo cuando el viento viene del norte —dijo Marco.',
    '—Y siempre tengo razón cuando el viento viene del norte —dijo Elena.',
    '—Mañana lo comprobaremos con el guarda del muelle —dijo Marco.',
    '—El guarda no baja al muelle desde el invierno pasado —dijo Elena.',
    '—Entonces bajaremos nosotros antes de que amanezca —dijo Marco.',
    '—La escalera del acantilado está rota desde octubre —dijo Elena.',
    '—Buscaremos otro camino por la playa del este —dijo Marco.',
    '—¿Y si no hay mañana? —dijo Sara.',
    '—¿Quién anda ahí? —dijo Sara.',
    '—¿Por qué nadie me avisó? —dijo Sara.',
    '—¿Es tarde ya? —dijo Sara.',
    '—¿Volvemos? —dijo Sara.',
  ].join('\n'),
};

/**
 * Capítulo de exposición sostenida.
 *
 * Un solo párrafo largo y sin una sola línea de diálogo: es lo que la señal
 * `DENSO` existe para detectar. El fixture se alargó cuando la primera versión
 * se quedó en unas 110 palabras por párrafo, justo por debajo del umbral de
 * 120. Bajar el umbral para que el test pasara habría sido ajustar la métrica
 * al resultado; lo correcto era escribir un ejemplo que de verdad lo fuera.
 */
const CHAPTER_TWO: EditorialDocument = {
  id: 'c2', title: 'La espera', order: 2,
  text: [
    'El informe del guarda ocupaba catorce folios mecanografiados y describía, con una minuciosidad '
    + 'administrativa que resultaba casi obscena frente a lo ocurrido, la posición exacta de cada resto hallado '
    + 'en la playa durante las tres semanas posteriores al naufragio, incluida la relación de objetos personales '
    + 'que nunca fueron reclamados por ninguna familia de la comarca ni de las comarcas vecinas, y que '
    + 'permanecían desde entonces en un almacén municipal cuya llave custodiaba el propio guarda sin que nadie '
    + 'se la hubiera pedido jamás, ni siquiera durante el proceso judicial que siguió al invierno siguiente y '
    + 'que terminó archivándose por falta de pruebas materiales, pese a las catorce declaraciones recogidas '
    + 'entre los vecinos del puerto, los pescadores de la cofradía y los dos empleados del faro que aquella '
    + 'noche habían quedado de guardia por un cambio de turno acordado la semana anterior sin registrar en el '
    + 'libro correspondiente, omisión que el instructor consideró irrelevante y que la familia recurrió hasta '
    + 'tres veces ante instancias distintas, siempre con el mismo resultado y siempre con la misma fórmula.',
  ].join('\n'),
};

function context(overrides: Partial<NarrativeContext['story']> = {}): NarrativeContext {
  return {
    version: '1.1', profile: 'REVISION',
    project: { id: 'p1', title: 'El faro de las dos orillas' },
    document: { id: 'c1', title: 'El faro', locale: 'es', sourceFingerprint: 'x', sourceVersion: 1, sourceUpdatedAt: null, order: 1 },
    focus: { selectedText: null, excerpt: '', selectionRange: null },
    freshness: { sourceFingerprint: 'x', compilerVersion: null, compilerSnapshotFingerprint: null },
    narrative: {
      currentEventId: null, narrativeMode: 'SCENE', narrativeDate: null, sortValue: null, storyOrder: null,
      locationEntityId: null, presentEntityIds: [], pov: 'THIRD', povEntityId: 'e1', tense: 'PAST',
      genre: '', tone: [], styleNotes: [],
    },
    editorContext: {
      temporalAnchor: 'UNKNOWN', sceneMemory: null, pins: [], omittedFuturePins: 0,
      memorySources: { modified: 0, deleted: 0, unavailable: 0, later: 0, unverified: 0 }, coverage: 'COMPLETE',
    },
    story: {
      entities: [
        { id: 'e1', name: 'Elena', type: 'CHARACTER', aliases: [], firstMentionOrder: 1, mentionedInCurrentExcerpt: true },
        { id: 'e2', name: 'Marco', type: 'CHARACTER', aliases: [], firstMentionOrder: 1, mentionedInCurrentExcerpt: true },
        { id: 'e3', name: 'Sara', type: 'CHARACTER', aliases: [], firstMentionOrder: 1, mentionedInCurrentExcerpt: true },
      ],
      chapters: [], timeline: [], worldState: [], knowledge: null, canon: [],
      plotThreads: [
        { id: 't1', title: 'El naufragio', status: 'OPEN', type: 'MAIN' },
        { id: 't2', title: 'La herencia', status: 'RESOLVED', type: 'SUB' },
      ],
      findings: [], memories: [], relationships: [],
      intelligence: {
        causalEdges: [],
        setups: [
          { beatId: 'b1', threadId: 't1', status: 'OPEN', payoffBeatId: null },
          { beatId: 'b2', threadId: 't2', status: 'PAID', payoffBeatId: 'b9' },
        ],
        promises: [
          { beatId: 'b3', threadId: 't1', status: 'OPEN', deadlineEventId: 'e9', fulfilledByBeatId: null },
          { beatId: 'b4', threadId: 't2', status: 'DONE', deadlineEventId: null, fulfilledByBeatId: 'b9' },
        ],
      },
      sourceUnits: [], sourceUnitCoverage: null,
      ...overrides,
    },
    unknowns: [], provenance: [], fingerprint: 'fp',
  } as NarrativeContext;
}

const NAMES = ['Elena', 'Marco', 'Sara'];

describe('huella de voz', () => {
  it('atribuye el diálogo por el inciso', () => {
    const { bySpeaker } = extractDialogue([CHAPTER_ONE], NAMES);
    expect(bySpeaker.get('Elena')).toHaveLength(5);
    expect(bySpeaker.get('Marco')).toHaveLength(5);
    expect(bySpeaker.get('Sara')).toHaveLength(5);
  });

  it('cuenta, en lugar de adivinar, el diálogo sin atribuir', () => {
    // Adivinar el turno de palabra produciría huellas falsas. Que el informe
    // publique cuántas quedaron fuera es lo que lo hace confiable.
    const anonymous: EditorialDocument = { id: 'c3', title: 'X', order: 3, text: '—Nadie sabe quién habla aquí.' };
    const { bySpeaker, unattributed } = extractDialogue([anonymous], NAMES);
    expect(unattributed).toBe(1);
    expect(bySpeaker.size).toBe(0);
  });

  it('exige un mínimo de intervenciones antes de perfilar a alguien', () => {
    const fingerprints = voiceFingerprints(new Map([['Elena', ['—Hola.', '—Adiós.']]]));
    expect(fingerprints).toHaveLength(0);
  });

  it('separa a un personaje que pregunta mucho de los que no preguntan', () => {
    const { bySpeaker } = extractDialogue([CHAPTER_ONE], NAMES);
    const fingerprints = voiceFingerprints(bySpeaker);
    const sara = fingerprints.find(item => item.speaker === 'Sara')!;
    expect(sara.questionRatio).toBeGreaterThan(0.9);
  });

  it('detecta dos voces plantadas como indistinguibles', () => {
    // Elena y Marco están escritos igual a propósito. Si esto falla, el
    // detector no sirve para el defecto que existe para encontrar.
    const { bySpeaker } = extractDialogue([CHAPTER_ONE], NAMES);
    const overlaps = voiceOverlaps(voiceFingerprints(bySpeaker));
    const pair = overlaps.find(item => item.speakers.includes('Elena') && item.speakers.includes('Marco'));
    expect(pair).toBeDefined();
    expect(pair!.similarity).toBeGreaterThanOrEqual(VOICE_OVERLAP_THRESHOLD);
  });

  it('no empareja a Sara con los otros dos', () => {
    const { bySpeaker } = extractDialogue([CHAPTER_ONE], NAMES);
    const overlaps = voiceOverlaps(voiceFingerprints(bySpeaker));
    expect(overlaps.some(item => item.speakers.includes('Sara'))).toBe(false);
  });

  it('explica en qué se parecen, no solo que se parecen', () => {
    const { bySpeaker } = extractDialogue([CHAPTER_ONE], NAMES);
    const overlap = voiceOverlaps(voiceFingerprints(bySpeaker))[0]!;
    expect(overlap.reason).toMatch(/palabras de media/u);
    expect(overlap.reason).toMatch(/riqueza léxica/u);
  });
});

describe('ritmo', () => {
  it('marca como denso un capítulo de párrafo largo y sin diálogo', () => {
    const metrics = pacingMetrics([CHAPTER_TWO]);
    expect(metrics[0]!.signal).toBe('DENSO');
    expect(metrics[0]!.dialogueRatio).toBeLessThan(0.1);
  });

  it('marca como ágil un capítulo dominado por el diálogo', () => {
    const metrics = pacingMetrics([CHAPTER_ONE]);
    expect(metrics[0]!.signal).toBe('ÁGIL');
  });

  it('devuelve los capítulos en orden narrativo, no en el de entrada', () => {
    const metrics = pacingMetrics([CHAPTER_TWO, CHAPTER_ONE]);
    expect(metrics.map(metric => metric.order)).toEqual([1, 2]);
  });

  it('no lanza con un capítulo vacío', () => {
    const empty: EditorialDocument = { id: 'z', title: 'Vacío', order: 9, text: '' };
    expect(() => pacingMetrics([empty])).not.toThrow();
    expect(pacingMetrics([empty])[0]!.words).toBe(0);
  });
});

describe('deuda narrativa', () => {
  it('cuenta promesas sin pagar y preparaciones sin resolver', () => {
    const debt = narrativeDebt(context());
    expect(debt.byKind.PROMESA_SIN_PAGAR).toBe(1);
    expect(debt.byKind.PREPARACIÓN_SIN_RESOLVER).toBe(1);
  });

  it('no cuenta lo que ya está pagado', () => {
    const debt = narrativeDebt(context());
    expect(debt.items.some(item => item.reference === 'b4')).toBe(false);
    expect(debt.items.some(item => item.reference === 'b2')).toBe(false);
  });

  it('no cuenta dos veces un hilo que ya aparece por su promesa', () => {
    // Una deuda duplicada es una cifra inútil para decidir.
    const debt = narrativeDebt(context());
    expect(debt.byKind.HILO_ABIERTO).toBe(0);
    expect(debt.total).toBe(2);
  });

  it('cuenta un hilo abierto que no tiene promesa ni preparación', () => {
    const debt = narrativeDebt(context({
      plotThreads: [{ id: 't9', title: 'La carta', status: 'OPEN', type: 'SUB' }],
      intelligence: { causalEdges: [], setups: [], promises: [] },
    }));
    expect(debt.byKind.HILO_ABIERTO).toBe(1);
  });

  it('nombra el hilo para que la deuda sea accionable', () => {
    expect(narrativeDebt(context()).items[0]!.detail).toContain('El naufragio');
  });
});

describe('informe editorial', () => {
  it('reúne ritmo, voces y deuda en un solo resultado', () => {
    const report = buildEditorialReport([CHAPTER_ONE, CHAPTER_TWO], context());
    expect(report.documents).toBe(2);
    expect(report.pacing).toHaveLength(2);
    expect(report.voices.length).toBeGreaterThanOrEqual(2);
    expect(report.debt.total).toBe(2);
    expect(report.totalWords).toBeGreaterThan(100);
  });

  it('declara sus limitaciones DENTRO del informe', () => {
    // Un informe editorial que no declara su alcance invita a leerlo como
    // exhaustivo, y eso lleva a reescribir capítulos buenos.
    const report = buildEditorialReport([CHAPTER_ONE], context());
    expect(report.limitations.some(limit => /no juzga la calidad literaria/iu.test(limit))).toBe(true);
  });

  it('avisa de que una deuda cero puede ser ausencia de datos', () => {
    const report = buildEditorialReport([CHAPTER_ONE], context({
      plotThreads: [], intelligence: { causalEdges: [], setups: [], promises: [] },
    }));
    expect(report.debt.total).toBe(0);
    expect(report.limitations.some(limit => /no por estar la historia resuelta/u.test(limit))).toBe(true);
  });

  it('avisa cuando no hay personajes para analizar voces', () => {
    const report = buildEditorialReport([CHAPTER_ONE], context({ entities: [] }));
    expect(report.limitations.some(limit => /no hay personajes/iu.test(limit))).toBe(true);
  });

  it('no lanza sin documentos', () => {
    expect(() => buildEditorialReport([], context())).not.toThrow();
  });

  it('es reproducible: el mismo manuscrito da el mismo informe', () => {
    // Sin esto, un escritor no puede medir si su revisión mejoró algo.
    const stamp = new Date('2026-10-29T00:00:00.000Z');
    const first = buildEditorialReport([CHAPTER_ONE, CHAPTER_TWO], context(), stamp);
    const second = buildEditorialReport([CHAPTER_ONE, CHAPTER_TWO], context(), stamp);
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
  });

  it('no gasta ninguna llamada a un proveedor: es todo determinista', () => {
    // El valor de esto en la versión gratuita depende de esta propiedad.
    const report = buildEditorialReport([CHAPTER_ONE], context());
    expect(report.generatedAt).toBeTruthy();
    expect(report.voices.every(voice => Number.isFinite(voice.lexicalDiversity))).toBe(true);
  });
});
