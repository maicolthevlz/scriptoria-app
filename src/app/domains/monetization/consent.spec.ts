/**
 * El consentimiento y la compra comparten un mismo sesgo deliberado: ante la
 * duda, NO. No pedir anuncios cuesta ingresos; pedirlos sin consentimiento
 * cuesta el RGPD. Conceder de más regala suscripciones; conceder de menos se
 * arregla releyendo al servidor.
 */

import { describe, expect, it } from 'vitest';

import {
  CONSENT_UNRESOLVED,
  interpretConsent,
  mayInitializeAds,
} from './consent.port';
import { PurchaseOutcome, describeOutcome, shouldVerifyWithServer } from './billing.port';

describe('la interpretación del consentimiento', () => {
  it('traduce los códigos numéricos de UMP', () => {
    expect(interpretConsent({ status: 3 }).status).toBe('OBTAINED');
    expect(interpretConsent({ status: 2 }).status).toBe('NOT_REQUIRED');
    expect(interpretConsent({ status: 1 }).status).toBe('REQUIRED');
  });

  it('acepta también los nombres, que es como los envían algunas versiones', () => {
    expect(interpretConsent({ status: 'obtained' }).status).toBe('OBTAINED');
  });

  it('hace caso a canRequestAds por encima del estado', () => {
    // UMP calcula esa señal con reglas regionales; reimplementarlas a partir
    // del estado sería adivinar peor que el proveedor.
    const state = interpretConsent({ status: 'OBTAINED', canRequestAds: false });
    expect(state.canRequestAds).toBe(false);
  });

  it('no sustituye el booleano oficial por una etiqueta de estado', () => {
    expect(interpretConsent({ status: 'NOT_REQUIRED' }).canRequestAds).toBe(false);
    expect(interpretConsent({ status: 'REQUIRED' }).canRequestAds).toBe(false);
  });

  it('niega ante una respuesta ausente o irreconocible', () => {
    expect(interpretConsent(null)).toEqual(CONSENT_UNRESOLVED);
    expect(interpretConsent({ status: 'algo-raro' }).canRequestAds).toBe(false);
  });
});

describe('la puerta de inicialización', () => {
  it('solo abre con permiso explícito para pedir anuncios', () => {
    expect(mayInitializeAds({ status: 'OBTAINED', canRequestAds: true, formAvailable: false })).toBe(true);
  });

  it('no abre porque el consentimiento «se requiera»: requerir no es tenerlo', () => {
    expect(mayInitializeAds({ status: 'REQUIRED', canRequestAds: false, formAvailable: true })).toBe(false);
  });

  it('no abre sin resolver', () => {
    expect(mayInitializeAds(CONSENT_UNRESOLVED)).toBe(false);
  });
});

describe('el desenlace de una compra', () => {
  const purchased: PurchaseOutcome = { kind: 'PURCHASED', productId: 'p', purchaseToken: 't' };

  it('solo una compra cobrada justifica ir al servidor', () => {
    expect(shouldVerifyWithServer(purchased)).toBe(true);
  });

  it('un pago pendiente NO se verifica todavía', () => {
    // Google admite pagos diferidos en efectivo. Verificar aquí acabaría
    // concediendo la suscripción a quien aún no ha pagado.
    expect(shouldVerifyWithServer({ kind: 'PENDING' })).toBe(false);
  });

  it('cancelar, fallar o no estar disponible tampoco conceden nada', () => {
    expect(shouldVerifyWithServer({ kind: 'CANCELED' })).toBe(false);
    expect(shouldVerifyWithServer({ kind: 'UNAVAILABLE' })).toBe(false);
    expect(shouldVerifyWithServer({ kind: 'FAILED', reason: 'x' })).toBe(false);
  });

  it('no trata cancelar como un error frente al usuario', () => {
    expect(describeOutcome({ kind: 'CANCELED' })).toBeNull();
  });

  it('explica el pago pendiente en lugar de callarlo', () => {
    expect(describeOutcome({ kind: 'PENDING' })).toContain('pendiente');
  });

  it('deja claro que un fallo no cobró nada', () => {
    expect(describeOutcome({ kind: 'FAILED', reason: 'x' })).toContain('No se te ha cobrado');
  });
});
