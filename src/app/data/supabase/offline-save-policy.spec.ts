import { describe, expect, it } from 'vitest';

import { canRetryLater } from './offline-save-policy';

/**
 * Cuándo un guardado fallido se guarda para más tarde y cuándo se le cuenta al
 * escritor.
 *
 * Esta regla se escribió mal la primera vez —excluía los 5xx junto con los
 * 4xx— y solo se vio probando el modo avión de punta a punta: la pasarela
 * devolvía 504 y el capítulo se quedaba sin guardar **y** sin encolar, que es
 * el peor de los dos mundos.
 */

const httpError = (status: number) => Object.assign(new Error(`Request failed`), { status });

describe('lo que se reintenta', () => {
  it('sin red', () => {
    expect(canRetryLater(new TypeError('Failed to fetch'), true)).toBe(true);
    expect(canRetryLater(new Error('NetworkError when attempting to fetch resource'), true)).toBe(true);
    expect(canRetryLater(new Error('net::ERR_INTERNET_DISCONNECTED'), true)).toBe(true);
  });

  it('con la forma real que lanza supabase-js, que no es un Error', () => {
    // Es un objeto plano `{message, details, hint, code}`. Tratarlo como
    // cadena da «[object Object]», no casa con nada y el guardado se
    // descartaba en vez de encolarse. Se descubrió probando, no leyendo.
    expect(canRetryLater({
      message: 'TypeError: Failed to fetch', details: '', hint: '', code: '',
    }, true)).toBe(true);
  });

  it('con la pasarela caída, que también es un «ahora no»', () => {
    expect(canRetryLater(httpError(502), true)).toBe(true);
    expect(canRetryLater(httpError(504), true)).toBe(true);
    expect(canRetryLater(new Error('504 Gateway Timeout'), true)).toBe(true);
  });
});

describe('lo que no se reintenta', () => {
  it('does not enqueue PT409 or the legacy conflict even when connectivity drops', () => {
    for (const online of [true, false]) {
      expect(canRetryLater({ code: 'PT409', message: 'timeout while resolving conflict' }, online)).toBe(false);
      expect(canRetryLater({ code: '40001', message: 'Document version conflict' }, online)).toBe(false);
    }
  });
  it('un conflicto de versión: volvería a fallar igual dentro de una hora', () => {
    expect(canRetryLater(httpError(409), true)).toBe(false);
    expect(canRetryLater(new Error('409 Conflict'), true)).toBe(false);
  });

  it('un permiso denegado', () => {
    expect(canRetryLater(httpError(403), true)).toBe(false);
  });

  it('una petición mal formada', () => {
    expect(canRetryLater(httpError(400), true)).toBe(false);
  });

  it('el código de la respuesta manda sobre el texto del mensaje', () => {
    // Un 409 cuyo mensaje mencione «timeout» no se encola: lo que decide es
    // la respuesta, no una palabra suelta.
    expect(canRetryLater(Object.assign(new Error('timeout while resolving conflict'), { status: 409 }), true)).toBe(false);
  });
});

describe('sin red no hace falta interpretar el error', () => {
  it('cualquier fallo se reintenta si el navegador está sin conexión', () => {
    // Es la regla que sostiene el modo avión: la petición no llegó al
    // servidor, así que da igual qué diga el error.
    expect(canRetryLater(new Error('lo que sea'), false)).toBe(true);
    expect(canRetryLater({ message: '' }, false)).toBe(true);
  });

  it('incluso el error vacío que entrega supabase-js', () => {
    // `{message: ''}`: objeto plano, sin código, sin estado, mensaje vacío.
    // No hay patrón que reconocer, y por eso la red manda sobre la forma.
    expect(canRetryLater({ message: '' }, false)).toBe(true);
    // Con red, ese mismo error vacío no se encola: no sabemos que sea de red.
    expect(canRetryLater({ message: '' }, true)).toBe(false);
  });

  it('pero un 409 con red sigue siendo una decisión del servidor', () => {
    expect(canRetryLater(httpError(409), true)).toBe(false);
  });
});

describe('lo desconocido', () => {
  it('no se encola: ante la duda, se le cuenta al escritor', () => {
    // Encolar un error que no entendemos es prometer un envío que quizá nunca
    // salga. Es preferible que lo vea.
    expect(canRetryLater(new Error('algo raro pasó'), true)).toBe(false);
    expect(canRetryLater(null, true)).toBe(false);
    expect(canRetryLater(undefined, true)).toBe(false);
  });
});
