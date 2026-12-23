import { describe, expect, it } from 'vitest';

import {
  ArbiterState,
  LensCandidate,
  LensKind,
  chooseVoice,
  spendsBudget,
} from './lens-arbiter';

/**
 * Casi todos estos tests comprueban **silencio**, y esa proporción es el
 * diseño, no un descuido. La app tiene siete avisos capaces de aparecer a la
 * vez; el trabajo del árbitro es que seis se callen. Un aviso que acierta una
 * vez al día vale más que cinco que aciertan a medias, porque a la tercera nota
 * seguida el escritor busca cómo apagarlo todo — y entonces no queda ninguno.
 */

const candidate = (kind: LensKind, id = kind.toLowerCase()): LensCandidate =>
  ({ kind, id, message: `aviso de ${kind}` });

const state = (patch: Partial<ArbiterState> = {}): ArbiterState => ({
  moment: 'OPENING',
  candidates: [],
  dismissed: [],
  spokenThisSession: 0,
  ...patch,
});

describe('mientras se escribe', () => {
  it('no habla nadie', () => {
    // Ninguna de estas cosas se arregla a mitad de una frase, y todas la rompen.
    const voice = chooseVoice(state({
      moment: 'WRITING',
      candidates: [candidate('CONTINUITY'), candidate('DIALOGUE'), candidate('UNLINKED_MENTIONS')],
    }));
    expect(voice).toBeNull();
  });

  it('salvo que algo esté roto', () => {
    // «Esto que ves está incompleto» no es una sugerencia sobre la obra.
    const voice = chooseVoice(state({
      moment: 'WRITING',
      candidates: [candidate('DIALOGUE'), candidate('FEATURE_ERROR')],
    }));
    expect(voice?.kind).toBe('FEATURE_ERROR');
  });
});

describe('al abrir el capítulo', () => {
  it('recuerda dónde estabas antes que corregirte', () => {
    const voice = chooseVoice(state({
      moment: 'OPENING',
      candidates: [candidate('CONTINUITY'), candidate('SCENE_MEMORY')],
    }));
    expect(voice?.kind).toBe('SCENE_MEMORY');
  });

  it('guarda el mantenimiento para el final', () => {
    // Enlazar menciones y arreglar rayas no es con lo que se empieza a escribir.
    const voice = chooseVoice(state({
      moment: 'OPENING',
      candidates: [candidate('UNLINKED_MENTIONS'), candidate('DIALOGUE')],
    }));
    expect(voice).toBeNull();
  });
});

describe('al terminar la sesión', () => {
  it('es cuando cabe el mantenimiento', () => {
    const voice = chooseVoice(state({
      moment: 'FINISHING',
      candidates: [candidate('DIALOGUE')],
    }));
    expect(voice?.kind).toBe('DIALOGUE');
  });

  it('una contradicción pesa más que una raya mal puesta', () => {
    const voice = chooseVoice(state({
      moment: 'FINISHING',
      candidates: [candidate('DIALOGUE'), candidate('CONTINUITY'), candidate('PROGRESSION')],
    }));
    expect(voice?.kind).toBe('CONTINUITY');
  });

  it('celebrar es lo último, porque puede esperar a mañana', () => {
    const voice = chooseVoice(state({
      moment: 'FINISHING',
      candidates: [candidate('PROGRESSION'), candidate('UNLINKED_MENTIONS')],
    }));
    expect(voice?.kind).toBe('UNLINKED_MENTIONS');
  });
});

describe('la medida del verso', () => {
  it('espera al final, como el resto del mantenimiento', () => {
    // Contarle las sílabas a alguien que está escribiendo un verso es la peor
    // interrupción posible: la está midiendo él en la cabeza ahora mismo.
    expect(chooseVoice(state({ moment: 'WRITING', candidates: [candidate('METRE')] }))).toBeNull();
  });

  it('pero llega antes que la celebración', () => {
    const voice = chooseVoice(state({
      moment: 'FINISHING',
      candidates: [candidate('PROGRESSION'), candidate('METRE')],
    }));
    expect(voice?.kind).toBe('METRE');
  });

  it('y después de una contradicción de la obra', () => {
    const voice = chooseVoice(state({
      moment: 'FINISHING',
      candidates: [candidate('METRE'), candidate('CONTINUITY')],
    }));
    expect(voice?.kind).toBe('CONTINUITY');
  });

  it('gasta cuota como cualquier consejo', () => {
    expect(spendsBudget(candidate('METRE'))).toBe(true);
  });
});

describe('el presupuesto', () => {
  it('deja hablar una vez por sesión', () => {
    expect(chooseVoice(state({
      moment: 'FINISHING', candidates: [candidate('DIALOGUE')], spokenThisSession: 0,
    }))).not.toBeNull();
  });

  it('y calla a partir de la segunda', () => {
    // La segunda nota de la misma sesión ya no se lee, se cierra.
    expect(chooseVoice(state({
      moment: 'FINISHING', candidates: [candidate('DIALOGUE')], spokenThisSession: 1,
    }))).toBeNull();
  });

  it('no gasta cuota en decir que algo está roto', () => {
    const voice = chooseVoice(state({
      moment: 'OPENING', candidates: [candidate('FEATURE_ERROR')], spokenThisSession: 5,
    }));
    expect(voice?.kind).toBe('FEATURE_ERROR');
    expect(spendsBudget(voice!)).toBe(false);
  });

  it('sí la gasta con todo lo demás', () => {
    expect(spendsBudget(candidate('DIALOGUE'))).toBe(true);
    expect(spendsBudget(candidate('SCENE_MEMORY'))).toBe(true);
  });
});

describe('lo que el escritor apartó', () => {
  it('no vuelve', () => {
    expect(chooseVoice(state({
      moment: 'FINISHING',
      candidates: [candidate('DIALOGUE', 'dialogo:3-guiones')],
      dismissed: ['dialogo:3-guiones'],
    }))).toBeNull();
  });

  it('pero deja paso al siguiente', () => {
    const voice = chooseVoice(state({
      moment: 'FINISHING',
      candidates: [candidate('CONTINUITY', 'cont:1'), candidate('DIALOGUE', 'dialogo:1')],
      dismissed: ['cont:1'],
    }));
    expect(voice?.kind).toBe('DIALOGUE');
  });

  it('no silencia un aviso distinto de la misma lente', () => {
    // Descartar «tres líneas con guion» no puede callar «dos con comillas».
    const voice = chooseVoice(state({
      moment: 'FINISHING',
      candidates: [candidate('DIALOGUE', 'dialogo:comillas')],
      dismissed: ['dialogo:guiones'],
    }));
    expect(voice?.id).toBe('dialogo:comillas');
  });
});

describe('cuando el hueco ya está ocupado', () => {
  it('calla, aunque tuviera algo bueno que decir', () => {
    // Terminar la sesión enciende «Progreso actualizado» y abre a la vez el
    // único momento en que cabe el mantenimiento. Sin esto, acabar de escribir
    // te da una palmada y una corrección en el mismo aliento.
    const voice = chooseVoice(state({
      moment: 'FINISHING',
      candidates: [candidate('CONTINUITY'), candidate('DIALOGUE')],
      floorTaken: true,
    }));
    expect(voice).toBeNull();
  });

  it('calla incluso ante algo roto', () => {
    // Un fallo de carga se salta el presupuesto, pero no se salta a otro aviso
    // que ya está en pantalla: dos avisos siguen siendo dos.
    expect(chooseVoice(state({
      moment: 'WRITING',
      candidates: [candidate('FEATURE_ERROR')],
      floorTaken: true,
    }))).toBeNull();
  });

  it('vuelve a hablar cuando se libera', () => {
    const candidates = [candidate('DIALOGUE')];
    expect(chooseVoice(state({ moment: 'FINISHING', candidates, floorTaken: true }))).toBeNull();
    expect(chooseVoice(state({ moment: 'FINISHING', candidates, floorTaken: false }))?.kind).toBe('DIALOGUE');
  });

  it('no gasta cuota mientras está callado', () => {
    // Si el silencio contase como turno, la nota útil del día se perdería sin
    // que el escritor llegara a verla nunca.
    const callado = chooseVoice(state({
      moment: 'FINISHING', candidates: [candidate('DIALOGUE')], floorTaken: true,
    }));
    expect(callado).toBeNull();
    expect(spendsBudget(candidate('DIALOGUE'))).toBe(true);
  });
});

describe('nada que decir', () => {
  it('calla sin candidatos', () => {
    expect(chooseVoice(state({ moment: 'FINISHING' }))).toBeNull();
  });

  it('ignora un aviso sin texto', () => {
    // Una lente que aún no ha calculado nada no debe gastar el turno.
    expect(chooseVoice(state({
      moment: 'FINISHING',
      candidates: [{ kind: 'DIALOGUE', id: 'd', message: '   ' }],
    }))).toBeNull();
  });

  it('elige uno, nunca dos', () => {
    const voice = chooseVoice(state({
      moment: 'FINISHING',
      candidates: [candidate('CONTINUITY'), candidate('DIALOGUE'), candidate('PROGRESSION')],
    }));
    expect(voice).not.toBeNull();
    expect(Array.isArray(voice)).toBe(false);
  });
});
