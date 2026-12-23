import { describe, expect, it } from 'vitest';

import {
  CraftPage,
  balloons,
  countWords,
  pageRhythm,
  panelWordCount,
  reviewPage,
  reviewTurn,
  spreads,
  summarizeCraft,
} from './manga-craft';
import { EMPTY_MANGA_PANEL, MangaPanelMetadata } from './manga.models';

/**
 * Estas comprobaciones le dicen a un dibujante que su página no cabe. Si se
 * equivocan valen menos que nada, porque nadie discute dos veces con una
 * herramienta que se inventa notas: la apaga. Por eso hay tantos casos de
 * «esto NO debe saltar» como de «esto sí».
 */

const viñeta = (patch: Partial<MangaPanelMetadata> = {}): MangaPanelMetadata =>
  ({ ...EMPTY_MANGA_PANEL, ...patch });

const pagina = (pageNumber: number, panels: MangaPanelMetadata[], id = `p${pageNumber}`): CraftPage =>
  ({ id, title: `Página ${pageNumber}`, pageNumber, panels });

const palabras = (n: number) => Array.from({ length: n }, (_, i) => `palabra${i}`).join(' ');

describe('las dobles páginas', () => {
  it('deja la primera sola, porque no tiene pareja', () => {
    // En un libro encuadernado la página 1 queda contra la cubierta.
    const resultado = spreads([1, 2, 3, 4, 5].map(n => pagina(n, [])));
    expect(resultado[0].pages.map(p => p.pageNumber)).toEqual([1]);
  });

  it('enfrenta par con impar a partir de ahí', () => {
    const resultado = spreads([1, 2, 3, 4, 5].map(n => pagina(n, [])));
    expect(resultado[1].pages.map(p => p.pageNumber)).toEqual([2, 3]);
    expect(resultado[2].pages.map(p => p.pageNumber)).toEqual([4, 5]);
  });

  it('en manga el ojo entra por la derecha', () => {
    // Misma encuadernación, orden de lectura invertido.
    const resultado = spreads([1, 2, 3].map(n => pagina(n, [])), 'RTL');
    expect(resultado[1].pages.map(p => p.pageNumber)).toEqual([3, 2]);
  });

  it('marca la página que precede al giro', () => {
    const resultado = spreads([1, 2, 3, 4, 5].map(n => pagina(n, [])));
    expect(resultado[1].turnsAfter?.pageNumber).toBe(3);
  });

  it('no inventa un giro donde la doble está a medias', () => {
    // Una página suelta al final del capítulo no llega al canto de la hoja.
    const resultado = spreads([1, 2, 3, 4].map(n => pagina(n, [])));
    expect(resultado[resultado.length - 1].turnsAfter).toBeNull();
  });

  it('tampoco al final del capítulo, aunque la doble esté completa', () => {
    // Las 4 y 5 se enfrentan bien, pero al otro lado no hay nada: anunciar un
    // «paso de página» ahí promete algo que no existe.
    const resultado = spreads([1, 2, 3, 4, 5].map(n => pagina(n, [])));
    expect(resultado[resultado.length - 1].pages).toHaveLength(2);
    expect(resultado[resultado.length - 1].turnsAfter).toBeNull();
  });

  it('ni cuando el capítulo es una sola página', () => {
    expect(spreads([pagina(1, [])])[0].turnsAfter).toBeNull();
  });

  it('pero sí en las dobles del medio', () => {
    const resultado = spreads([1, 2, 3, 4, 5, 6, 7].map(n => pagina(n, [])));
    expect(resultado[1].turnsAfter?.pageNumber).toBe(3);
    expect(resultado[2].turnsAfter?.pageNumber).toBe(5);
  });

  it('no se rompe sin páginas', () => {
    expect(spreads([])).toEqual([]);
  });
});

describe('el texto que no cabe', () => {
  it('caza un bocadillo más largo que la viñeta', () => {
    const issues = reviewPage(pagina(4, [viñeta({ dialogue: palabras(30) })]));
    expect(issues.map(i => i.kind)).toContain('BALLOON_TOO_LONG');
    expect(issues[0].message).toContain('30 palabras');
  });

  it('mide cada globo por separado, no la viñeta entera', () => {
    // Cuatro bocadillos de veinte caben. Uno de ochenta, no. La diferencia es
    // el trabajo del rotulista, y por eso el límite es por globo.
    const cuatroGlobos = viñeta({ dialogue: [palabras(20), palabras(20), palabras(20), palabras(20)].join('\n') });
    const issues = reviewPage(pagina(4, [cuatroGlobos]));
    expect(issues.filter(i => i.kind === 'BALLOON_TOO_LONG')).toHaveLength(0);
  });

  it('pero sí avisa de que la viñeta entera va cargada', () => {
    const cuatroGlobos = viñeta({ dialogue: [palabras(20), palabras(20)].join('\n') });
    expect(reviewPage(pagina(4, [cuatroGlobos])).map(i => i.kind)).toContain('PANEL_OVERLOADED');
  });

  it('suma diálogo, pensamiento y cartela', () => {
    const cargada = viñeta({ dialogue: palabras(15), thought: palabras(15), narration: palabras(15) });
    expect(panelWordCount(cargada)).toBe(45);
    expect(reviewPage(pagina(4, [cargada])).map(i => i.kind)).toContain('PANEL_OVERLOADED');
  });

  it('avisa cuando la página entera entierra el dibujo', () => {
    // Seis viñetas correctas por separado que juntas pasan de 150.
    const panels = Array.from({ length: 6 }, () => viñeta({ dialogue: palabras(30) }));
    expect(reviewPage(pagina(4, panels)).map(i => i.kind)).toContain('PAGE_OVERLOADED');
  });

  it('calla con una página normal', () => {
    const panels = [
      viñeta({ dialogue: 'No deberías estar aquí.', action: 'Marcus sale de la sombra.', shot: 'plano medio' }),
      viñeta({ dialogue: 'Y sin embargo aquí estoy.', action: 'Elena no se gira.', shot: 'primer plano' }),
      viñeta({ soundEffects: 'CLANG', action: 'La puerta cede.', shot: 'plano general' }),
    ];
    expect(reviewPage(pagina(4, panels))).toEqual([]);
  });
});

describe('el ritmo de la página', () => {
  it('avisa cuando no queda aire', () => {
    const panels = Array.from({ length: 11 }, () => viñeta({ action: 'algo' }));
    expect(reviewPage(pagina(4, panels)).map(i => i.kind)).toContain('PAGE_CRAMPED');
  });

  it('deja pasar la retícula de nueve, que es un clásico', () => {
    // Tres por tres es exactamente el límite, no un exceso.
    const panels = Array.from({ length: 9 }, () => viñeta({ action: 'algo' }));
    expect(reviewPage(pagina(4, panels)).filter(i => i.kind === 'PAGE_CRAMPED')).toEqual([]);
  });

  it('nombra el ritmo a partir del número de viñetas', () => {
    expect(pageRhythm(1)).toBe('splash');
    expect(pageRhythm(3)).toBe('lento');
    expect(pageRhythm(5)).toBe('normal');
    expect(pageRhythm(8)).toBe('rápido');
    expect(pageRhythm(12)).toBe('apretado');
  });

  it('avisa de una página vacía y no dice nada más', () => {
    const issues = reviewPage(pagina(4, []));
    expect(issues).toHaveLength(1);
    expect(issues[0].kind).toBe('EMPTY_PAGE');
  });
});

describe('la puesta en escena', () => {
  it('caza tres viñetas seguidas al mismo plano', () => {
    const panels = [
      viñeta({ shot: 'plano medio', action: 'a' }),
      viñeta({ shot: 'plano medio', action: 'b' }),
      viñeta({ shot: 'plano medio', action: 'c' }),
    ];
    const issues = reviewPage(pagina(4, panels));
    expect(issues.map(i => i.kind)).toContain('FLAT_STAGING');
    expect(issues.find(i => i.kind === 'FLAT_STAGING')!.message).toContain('1 a 3');
  });

  it('no le molesta que se repita dos veces', () => {
    // Dos planos iguales seguidos es un plano-contraplano, no un descuido.
    const panels = [
      viñeta({ shot: 'primer plano', action: 'a' }),
      viñeta({ shot: 'primer plano', action: 'b' }),
      viñeta({ shot: 'plano general', action: 'c' }),
    ];
    expect(reviewPage(pagina(4, panels)).filter(i => i.kind === 'FLAT_STAGING')).toEqual([]);
  });

  it('trata igual el mismo plano escrito distinto', () => {
    const panels = [
      viñeta({ shot: 'Plano Medio', action: 'a' }),
      viñeta({ shot: 'plano  medio', action: 'b' }),
      viñeta({ shot: 'PLANO MEDIO ', action: 'c' }),
    ];
    expect(reviewPage(pagina(4, panels)).map(i => i.kind)).toContain('FLAT_STAGING');
  });

  it('no cuenta como repetición lo que nadie ha rellenado', () => {
    // Tres viñetas sin plano indicado no son una puesta en escena plana: son
    // tres campos vacíos. Avisar ahí sería regañar por no haber empezado.
    const panels = [viñeta({ action: 'a' }), viñeta({ action: 'b' }), viñeta({ action: 'c' })];
    expect(reviewPage(pagina(4, panels)).filter(i => i.kind === 'FLAT_STAGING')).toEqual([]);
  });

  it('encuentra la tirada aunque empiece tarde', () => {
    const panels = [
      viñeta({ shot: 'plano general', action: 'a' }),
      viñeta({ shot: 'primer plano', action: 'b' }),
      viñeta({ shot: 'primer plano', action: 'c' }),
      viñeta({ shot: 'primer plano', action: 'd' }),
    ];
    const plano = reviewPage(pagina(4, panels)).find(i => i.kind === 'FLAT_STAGING')!;
    expect(plano.message).toContain('2 a 4');
  });
});

describe('el paso de página', () => {
  /** La doble 2-3, con capítulo por delante: ahí el giro existe de verdad. */
  const dobleConGiro = (cierre: CraftPage) =>
    spreads([pagina(1, []), pagina(2, []), cierre, pagina(4, [])])[1];

  it('avisa cuando nada empuja a girar la hoja', () => {
    expect(reviewTurn(dobleConGiro(pagina(3, [viñeta({ visualDescription: 'El patio, vacío.' })])))?.kind)
      .toBe('WEAK_TURN');
  });

  it('calla si la última viñeta deja algo colgando', () => {
    expect(reviewTurn(dobleConGiro(pagina(3, [viñeta({ dialogue: '¿Y si te digo que sigue vivo?' })]))))
      .toBeNull();
  });

  it('un sonido también es un gancho', () => {
    expect(reviewTurn(dobleConGiro(pagina(3, [viñeta({ soundEffects: 'CRACK' })])))).toBeNull();
  });

  it('no juzga el final del capítulo como si fuera un giro', () => {
    // Cerrar un capítulo y colgar al lector antes de girar la hoja son dos
    // cosas distintas. Regañar por la última página sería pedirle un gancho a
    // un final.
    const cierre = pagina(3, [viñeta({ visualDescription: 'El patio, vacío.' })]);
    const ultima = spreads([pagina(1, []), pagina(2, []), cierre])[1];
    expect(reviewTurn(ultima)).toBeNull();
  });

  it('no juzga una doble a medias, porque ahí no hay giro', () => {
    const doble = spreads([pagina(1, []), pagina(2, [viñeta({ visualDescription: 'nada' })])])[1];
    expect(reviewTurn(doble)).toBeNull();
  });
});

describe('contar palabras', () => {
  it('no cuenta los espacios de más', () => {
    expect(countWords('  hola   mundo  ')).toBe(2);
  });

  it('no cuenta signos sueltos como palabras', () => {
    // «—» y «...» son rotulación, no texto que ocupe sitio en el globo.
    expect(countWords('— Hola . . . mundo')).toBe(2);
  });

  it('devuelve cero con texto vacío', () => {
    expect(countWords('   ')).toBe(0);
  });

  it('separa los globos por línea', () => {
    expect(balloons(viñeta({ dialogue: 'Uno\nDos', thought: 'Tres' }))).toEqual(['Uno', 'Dos', 'Tres']);
  });

  it('ignora las líneas en blanco entre globos', () => {
    expect(balloons(viñeta({ dialogue: 'Uno\n\n  \nDos' }))).toEqual(['Uno', 'Dos']);
  });
});

describe('el resumen que ve quien escribe', () => {
  it('no dice nada cuando no hay nada que decir', () => {
    expect(summarizeCraft([])).toBe('');
  });

  it('da el aviso tal cual cuando solo hay uno', () => {
    const issues = reviewPage(pagina(7, [viñeta({ dialogue: palabras(40) })]));
    expect(summarizeCraft(issues)).toContain('viñeta 1');
  });

  it('antepone lo que más pesa', () => {
    // Una página que entierra el dibujo importa más que un plano repetido.
    const panels = Array.from({ length: 6 }, () => viñeta({ dialogue: palabras(30), shot: 'plano medio' }));
    expect(summarizeCraft(reviewPage(pagina(7, panels)))).toContain('palabras en esta página');
  });
});
