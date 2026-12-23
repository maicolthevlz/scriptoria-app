import { describe, expect, it } from 'vitest';

import {
  Sprint,
  countdownLabel,
  generateCode,
  isSprintDuration,
  isValidCode,
  normalizeCode,
  rankParticipants,
  sprintPhase,
  sprintView,
} from './sprint';

/**
 * La sala. Lo que se fija aquí es que nadie salga castigado por revisar, que
 * el número grande sea el del grupo y que el código se pueda dictar en voz
 * alta sin que nadie pregunte «¿cero o o?».
 */

const START = new Date('2026-08-26T21:00:00Z');
const sprint: Sprint = {
  id: 'sprint-1',
  code: 'K7QM',
  hostId: 'user-host',
  durationMinutes: 25,
  startsAt: START,
  endsAt: new Date(START.getTime() + 25 * 60_000),
};

const people = [
  { userId: 'a', displayName: 'Arlen', startWords: 1000, currentWords: 1300 },
  { userId: 'b', displayName: 'Marta', startWords: 500, currentWords: 1100 },
  { userId: 'c', displayName: 'Nico', startWords: 200, currentWords: 200 },
];

describe('las fases', () => {
  it('espera, corre y termina', () => {
    expect(sprintPhase(sprint, new Date(START.getTime() - 60_000))).toBe('WAITING');
    expect(sprintPhase(sprint, new Date(START.getTime() + 60_000))).toBe('RUNNING');
    expect(sprintPhase(sprint, new Date(START.getTime() + 26 * 60_000))).toBe('FINISHED');
  });

  it('esperando cuenta hacia el arranque; corriendo, hacia el final', () => {
    const waiting = sprintView(sprint, people, new Date(START.getTime() - 90_000));
    expect(waiting.secondsLeft).toBe(90);
    expect(waiting.percent).toBe(0);

    const running = sprintView(sprint, people, new Date(START.getTime() + 5 * 60_000));
    expect(running.secondsLeft).toBe(20 * 60);
    expect(running.percent).toBe(20);
  });

  it('terminado no sigue contando', () => {
    const done = sprintView(sprint, people, new Date(START.getTime() + 40 * 60_000));
    expect(done.secondsLeft).toBe(0);
    expect(done.percent).toBe(100);
  });

  it('la cuenta atrás se lee como una cuenta atrás', () => {
    expect(countdownLabel(750)).toBe('12:30');
    expect(countdownLabel(9)).toBe('0:09');
    expect(countdownLabel(-5)).toBe('0:00');
  });
});

describe('el marcador', () => {
  it('el número grande es el del grupo', () => {
    // 300 + 600 + 0. Es lo que hace que la sala sea una sala y no un duelo.
    expect(sprintView(sprint, people, new Date(START.getTime() + 60_000)).totalWritten).toBe(900);
  });

  it('ordena por lo escrito dentro del sprint, no por el total del documento', () => {
    const ranked = rankParticipants(people);
    expect(ranked.map(person => person.userId)).toEqual(['b', 'a', 'c']);
    expect(ranked[0]!.written).toBe(600);
  });

  it('quien borra no baja de cero', () => {
    // Revisar también es escribir: un número negativo al lado de un nombre es
    // un castigo por revisar.
    const ranked = rankParticipants([
      { userId: 'x', displayName: 'Ana', startWords: 900, currentWords: 400 },
    ]);
    expect(ranked[0]!.written).toBe(0);
  });

  it('los empates se resuelven por nombre, para que el orden no baile', () => {
    const ranked = rankParticipants([
      { userId: 'z', displayName: 'Zoe', startWords: 0, currentWords: 100 },
      { userId: 'a', displayName: 'Ana', startWords: 0, currentWords: 100 },
    ]);
    expect(ranked.map(person => person.displayName)).toEqual(['Ana', 'Zoe']);
  });
});

describe('el código', () => {
  it('se puede dictar: sin ceros, oes, unos ni eles', () => {
    for (let i = 0; i < 400; i++) {
      const code = generateCode();
      expect(code).toHaveLength(4);
      expect(code).not.toMatch(/[0O1IL]/u);
      expect(isValidCode(code)).toBe(true);
    }
  });

  it('se teclea con prisa y se limpia solo', () => {
    expect(normalizeCode(' k7 qm ')).toBe('K7QM');
    expect(normalizeCode('k7qm-extra')).toBe('K7QM');
  });

  it('rechaza lo que no es un código', () => {
    expect(isValidCode('K7Q')).toBe(false);
    expect(isValidCode('K0QM')).toBe(false);
    expect(isValidCode('')).toBe(false);
  });

  it('es determinista cuando se le da el azar', () => {
    expect(generateCode(() => 0)).toBe('AAAA');
    expect(generateCode(() => 0.999999)).toBe('9999');
  });
});

describe('las duraciones', () => {
  it('son las del guion y nada más', () => {
    expect(isSprintDuration(25)).toBe(true);
    expect(isSprintDuration(7)).toBe(false);
  });
});
