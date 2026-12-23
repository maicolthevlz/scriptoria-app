import { describe, expect, it } from 'vitest';

import {
  describeError,
  fingerprint,
  redact,
  sanitizeAppVersion,
  sanitizeBreadcrumbDetail,
  sanitizeCorrelationId,
  sanitizeDuration,
  sanitizeErrorCode,
  sanitizeErrorName,
  sanitizeErrorSignature,
  sanitizeFlags,
  sanitizeHttpStatus,
  sanitizeMeasures,
  sanitizeOsVersion,
} from './observability.sanitizer';

/**
 * El contrato de privacidad, comprobado.
 *
 * Estas pruebas no verifican una función: verifican una **promesa** escrita en
 * `docs/observability/PRIVACY.md` y en la política de privacidad de la
 * aplicación. Si una de ellas falla, Scriptoria está incumpliendo lo que le
 * dice a sus escritores, y eso es un fallo de producto, no de código.
 */
describe('sanitizador de observabilidad: lo que nunca debe salir del dispositivo', () => {
  it('tacha el contenido de un manuscrito que llegue dentro de un mensaje de error', () => {
    const leak = 'Error al guardar: "Elena cerró la puerta del faro y supo que nadie volvería a encenderlo."';
    expect(sanitizeErrorSignature(leak, 'PERSISTENCE')).toBeNull();
  });

  it('rechaza prosa aunque venga acompañada de una palabra técnica', () => {
    const leak = 'failed: el capitan miro el horizonte mientras la tormenta rompia contra las rocas del muelle';
    expect(sanitizeErrorSignature(leak, 'PERSISTENCE')).toBeNull();
  });

  it('nunca conserva firma de error en el dominio de IA, por técnica que parezca', () => {
    // El dominio AI está prohibido entero: los mensajes de los proveedores de
    // IA suelen devolver un eco del prompt que los provocó.
    expect(sanitizeErrorSignature('HTTP 500 invalid request: prompt rejected', 'AI')).toBeNull();
  });

  it('descarta un mensaje de interfaz de Scriptoria, que está en español y puede interpolar títulos', () => {
    expect(sanitizeErrorSignature('No se pudo leer el almacenamiento local. Error de disco.', 'PERSISTENCE')).toBeNull();
    expect(sanitizeErrorSignature('Otra pestaña modificó este documento', 'SYNC')).toBeNull();
  });

  it('descarta prosa sin tildes mediante las partículas del idioma', () => {
    // Las tildes son la señal más fuerte, pero no la única: un texto en
    // español sin acentuar sigue delatándose por sus partículas.
    expect(sanitizeErrorSignature('error: la puerta del faro estaba abierta', 'PERSISTENCE')).toBeNull();
  });

  it('conserva un mensaje de error genuinamente técnico', () => {
    const signature = sanitizeErrorSignature('QuotaExceededError: IndexedDB transaction aborted', 'PERSISTENCE');
    expect(signature).toBe('QuotaExceededError: IndexedDB transaction aborted');
  });

  it('tacha correos, JWT, tokens, UUID y URL firmadas', () => {
    const redacted = redact([
      'contacto autora.prueba@example.com',
      'token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dBjftJeZ4CVPmB92K27uhbUJU1p1r',
      'firma https://scriptoria.r2.cloudflarestorage.com/img.webp?X-Amz-Signature=abcdef0123456789',
      'proyecto 3f2a9c14-5b6d-4e7f-8a90-1b2c3d4e5f60',
    ].join(' | '));

    expect(redacted).not.toContain('autora.prueba');
    expect(redacted).not.toContain('eyJhbGciOiJIUzI1NiJ9');
    expect(redacted).not.toContain('X-Amz-Signature');
    expect(redacted).not.toContain('3f2a9c14-5b6d-4e7f-8a90-1b2c3d4e5f60');
    expect(redacted).toContain('[email]');
    expect(redacted).toContain('[jwt]');
  });

  it('reduce una URL firmada a su host y descarta la ruta y la query', () => {
    const redacted = redact('GET https://media.scriptoria.app/users/abc/projects/def/file.webp?sig=xyz failed');
    expect(redacted).toContain('[url:media.scriptoria.app]');
    expect(redacted).not.toContain('sig=');
    expect(redacted).not.toContain('file.webp');
  });

  it('tacha una ruta de objeto con el patrón userId/projectId/contextId/fileId', () => {
    expect(redact('key=usuario123/proyecto456/contexto789/fichero.webp')).toContain('[object-key]');
  });

  it('tacha un token de compra de Google Play sin dejar rastro parcial', () => {
    const token = 'kjadhfkjasdhfkjashdfkjahsdfkjhasdkfjhasdkfjhaskdjfhaksjdhfkajshdf';
    expect(redact(`purchaseToken=${token}`)).not.toContain(token.slice(0, 20));
  });

  it('tacha rutas absolutas de ambos sistemas de ficheros', () => {
    expect(redact('at C:\\Users\\ana\\obras\\novela.json')).toContain('[path]');
    expect(redact('at /Users/ana/obras/novela.json')).toContain('[path]');
  });
});

describe('sanitizador: campos acotados', () => {
  it('acepta solo claves de medida del catálogo y descarta las inventadas', () => {
    const measures = sanitizeMeasures({
      queueDepth: 7,
      'capitulo-3-palabras': 1200,
      titulo: 42,
      latencyMs: 180.6,
    });
    expect(measures).toEqual({ queueDepth: 7, latencyMs: 181 });
  });

  it('descarta valores no finitos en lugar de propagarlos a la base de datos', () => {
    expect(sanitizeMeasures({ queueDepth: Number.NaN, retryCount: Number.POSITIVE_INFINITY })).toEqual({});
  });

  it('acota las medidas al techo del esquema', () => {
    expect(sanitizeMeasures({ bytes: 1e30 })['bytes']).toBe(1_099_511_627_776);
  });

  it('acepta solo tokens del vocabulario de flags, ordenados y sin repetir', () => {
    expect(sanitizeFlags(['timeout', 'inventado', 'offline', 'timeout'])).toEqual(['offline', 'timeout']);
  });

  it('normaliza códigos de error y rechaza los que no parecen identificadores', () => {
    expect(sanitizeErrorCode('pgrst301')).toBe('PGRST301');
    expect(sanitizeErrorCode(23505)).toBe('23505');
    expect(sanitizeErrorCode('x'.repeat(80))).toBeNull();
  });

  it('acepta solo nombres de clase de error como nombre', () => {
    expect(sanitizeErrorName('QuotaExceededError')).toBe('QuotaExceededError');
    expect(sanitizeErrorName('Error: no se pudo guardar el capítulo')).toBe('Errornosepudoguardarelcaptulo');
  });

  it('acota duraciones y nunca devuelve NaN ni negativos', () => {
    expect(sanitizeDuration(-5)).toBe(0);
    expect(sanitizeDuration(10_000_000)).toBe(600_000);
    expect(sanitizeDuration('180')).toBeNull();
    expect(sanitizeDuration(Number.NaN)).toBeNull();
  });

  it('acepta solo códigos HTTP reales', () => {
    expect(sanitizeHttpStatus(503)).toBe(503);
    expect(sanitizeHttpStatus(99)).toBeNull();
    expect(sanitizeHttpStatus('404')).toBe(404);
  });

  it('exige una longitud mínima al identificador de correlación recibido', () => {
    expect(sanitizeCorrelationId('abc')).toBeNull();
    expect(sanitizeCorrelationId('a1b2c3d4e5')).toBe('a1b2c3d4e5');
    expect(sanitizeCorrelationId('../../etc/passwd-aaaa')).toBe('etcpasswd-aaaa');
  });

  it('convierte el detalle de una miga en un token corto y sin espacios', () => {
    expect(sanitizeBreadcrumbDetail('guardar capítulo')).toBe('guardar-capítulo');
    // Un token largo se colapsa en la redacción ANTES del recorte: eso es lo
    // correcto, porque una cadena de cuarenta caracteres sin espacios es un
    // identificador o una credencial, no un nombre de acción.
    expect(sanitizeBreadcrumbDetail('x'.repeat(100))).toBe('[token]');
    // El recorte a 48 se comprueba con texto que la redacción no colapsa.
    expect(sanitizeBreadcrumbDetail('abrir ajustes '.repeat(10))?.length).toBe(48);
  });

  it('deduce la versión del sistema sin registrar el modelo del dispositivo', () => {
    const android = sanitizeOsVersion('Mozilla/5.0 (Linux; Android 14; Pixel 8 Pro) AppleWebKit/537.36');
    expect(android).toBe('Android 14');
    expect(android).not.toContain('Pixel');
  });

  it('normaliza la versión de la app y degrada a unknown sin lanzar', () => {
    expect(sanitizeAppVersion('1.1.4-staging')).toBe('1.1.4-staging');
    expect(sanitizeAppVersion(undefined)).toBe('unknown');
  });
});

describe('describeError: lo que se extrae de un catch', () => {
  it('descompone un Error nativo', () => {
    const described = describeError(new TypeError('Cannot read properties of null'), 'APP');
    expect(described.errorName).toBe('TypeError');
    expect(described.errorSignature).toContain('null');
  });

  it('descompone un PostgrestError, que no es un Error', () => {
    const described = describeError(
      { name: 'PostgrestError', code: '42501', message: 'new row violates row-level security policy', status: 403 },
      'BACKEND',
    );
    expect(described.errorCode).toBe('42501');
    expect(described.httpStatus).toBe(403);
    expect(described.errorSignature).toContain('row-level security');
  });

  it('no lanza con null, undefined ni con un objeto vacío', () => {
    for (const value of [null, undefined, {}, 0, Symbol('x')]) {
      expect(() => describeError(value, 'APP')).not.toThrow();
    }
  });
});

describe('fingerprint: agrupar incidentes', () => {
  it('es estable para el mismo fallo y distinto para otro', () => {
    const base = { code: 'LOCAL_WRITE_FAILED', module: 'OFFLINE', errorName: 'QuotaExceededError', appVersion: '1.1.4' } as const;
    expect(fingerprint(base)).toBe(fingerprint({ ...base }));
    expect(fingerprint(base)).not.toBe(fingerprint({ ...base, errorName: 'DataError' }));
  });

  it('separa el mismo fallo entre versiones, para no esconder una regresión', () => {
    const base = { code: 'RPC_FAILED', module: 'EDITOR', errorCode: '42501', appVersion: '1.1.4' } as const;
    expect(fingerprint(base)).not.toBe(fingerprint({ ...base, appVersion: '1.1.5' }));
  });

  it('empieza por el código, para que una huella sea legible en un panel', () => {
    expect(fingerprint({ code: 'DATA_LOSS_RISK', module: 'OFFLINE', appVersion: '1.0.0' }))
      .toMatch(/^data_loss_risk-[0-9a-f]{8}$/u);
  });

  it('redacta la pista antes de incorporarla, por si llega un identificador', () => {
    const withUuid = fingerprint({
      code: 'RPC_FAILED', module: 'EDITOR', appVersion: '1.0.0',
      hint: '3f2a9c14-5b6d-4e7f-8a90-1b2c3d4e5f60',
    });
    expect(withUuid).not.toContain('3f2a9c14');
  });
});
