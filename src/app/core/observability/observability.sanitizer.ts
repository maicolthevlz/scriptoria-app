import {
  FLAG_TOKENS,
  MEASURE_KEYS,
  OBSERVABILITY_LIMITS,
  SIGNATURE_FORBIDDEN_DOMAINS,
  type ObservabilityBreadcrumb,
  type ObservabilityDomain,
  type ObservabilityEventCode,
} from './observability.models';

/**
 * El filtro por el que pasa todo antes de salir del dispositivo.
 *
 * Funciona por **lista blanca**, no por lista negra, y esa es la diferencia
 * entre una promesa y una garantía. Una lista negra de patrones prohibidos
 * acierta con los correos y los JWT que alguien pensó en escribir, y falla el
 * día que un mensaje de error arrastra el primer párrafo de un capítulo. Aquí
 * los números tienen claves conocidas, los tokens pertenecen a un vocabulario
 * fijo y el único texto que sobrevive es un mensaje de error que ha pasado por
 * el redactor y por el detector de prosa.
 *
 * Todas las funciones son puras y no lanzan: se llaman desde el camino de
 * guardado de una obra, y un sanitizador que lance excepciones convertiría la
 * observabilidad en la causa del incidente que pretendía observar.
 */

type Redaction = readonly [RegExp, string | ((match: string, ...groups: string[]) => string)];

/** Lo que se tacha, en orden. El orden importa: lo más específico primero. */
const REDACTIONS: readonly Redaction[] = [
  // JWT y claves con forma de token. Antes que nada, porque contienen puntos
  // y guiones que otros patrones partirían en trozos irreconocibles.
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]+)?/gu, '[jwt]'],
  [/\b(?:sk|pk|rk)_[A-Za-z0-9_-]{8,}/gu, '[key]'],
  [/\bBearer\s+[A-Za-z0-9._-]{8,}/giu, 'Bearer [token]'],
  // Correos. Antes de las URL: un correo dentro de un `mailto:` debe caer aquí.
  [/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/gu, '[email]'],
  // URL completas. Una URL firmada de R2 lleva la credencial en la query, así
  // que se reduce al host y jamás se conserva la ruta ni los parámetros.
  [/\b[a-z][a-z0-9+.-]*:\/\/([^\s/?#"'`)\]]+)[^\s"'`)\]]*/giu, (_m: string, host: string) => `[url:${host}]`],
  // UUID: identifican proyecto, documento o usuario. Se conserva el prefijo
  // para poder reconocer dos eventos del mismo objeto sin poder resolverlo.
  [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/giu, (m: string) => `[id:${m.slice(0, 4)}]`],
  // Rutas de almacenamiento `userId/projectId/contextId/fileId.ext`.
  [/\b[\w-]{6,}\/[\w-]{6,}\/[\w-]{6,}\/[\w.-]+\b/gu, '[object-key]'],
  // Tokens de compra y cualquier cadena larga sin espacios.
  [/\b[A-Za-z0-9_-]{40,}\b/gu, '[token]'],
  // Números largos: no son códigos de error, son identificadores o cantidades.
  [/\b\d{7,}\b/gu, '[num]'],
  // Rutas absolutas del sistema de ficheros, en ambas convenciones.
  [/(?:[A-Za-z]:\\|\\\\)[^\s"'`)\]]+/gu, '[path]'],
  [/\/(?:Users|home|data|storage|var|private)\/[^\s"'`)\]]+/gu, '[path]'],
];

/** Palabras técnicas que legitiman un mensaje de error. */
const TECHNICAL_HINTS: readonly RegExp[] = [
  /\b(?:error|failed|failure|timeout|timed out|abort|aborted|refused|denied|invalid|unexpected|unsupported|unavailable|exceeded|violation|constraint|conflict|missing|null|undefined|not found|forbidden|unauthorized|offline|network|quota|rate limit|parse|syntax|schema|column|relation|rls|policy|transaction|rollback|deadlock|disk|storage|cors|ssl|tls|certificate|socket|closed|reset|retry|cancel|cancelled|readonly|locked|corrupt)\b/iu,
  /\b[A-Z][A-Za-z]*(?:Error|Exception)\b/u,
  /\b(?:HTTP|PGRST|SQLITE|ERR)[_A-Z0-9-]{2,}\b/u,
  /\b[45]\d{2}\b/u,
];

/**
 * Prosa: la señal de que un mensaje arrastra texto de un escritor.
 *
 * El primer intento contaba palabras de tres letras o más seguidas, y lo
 * descartó una prueba con una frase de novela de verdad: la prosa real intercala
 * `la`, `y`, `que`, `del`, y cada una de esas partículas rompía la racha. El
 * detector dejaba pasar «Elena cerró la puerta del faro» entero.
 *
 * La señal que sí funciona aprovecha una asimetría del producto: **los
 * manuscritos de Scriptoria están en español y los mensajes de las librerías
 * están en inglés**. Una vocal acentuada o una eñe en un mensaje de error no
 * viene de Chromium ni de PostgREST; viene de una persona escribiendo. Y dos
 * partículas españolas seguidas tampoco aparecen en `IndexedDB transaction
 * aborted`.
 *
 * La consecuencia buscada es que también se descartan los mensajes de interfaz
 * de Scriptoria, que están en español. No es un efecto colateral molesto: esos
 * textos no sirven para diagnosticar y algunos interpolan títulos de obras.
 */
const ACCENTED = /[áéíóúüñÁÉÍÓÚÜÑ¿¡]/u;

/**
 * Partículas españolas que no son también palabras inglesas.
 *
 * Se excluyen a propósito `no`, `a`, `e`, `o`, `son` y `van`: aparecen en
 * mensajes técnicos en inglés y provocarían descartes falsos de firmas útiles.
 */
const SPANISH_PARTICLES = new Set([
  'de', 'del', 'la', 'las', 'el', 'los', 'un', 'una', 'unos', 'unas',
  'que', 'con', 'por', 'para', 'pero', 'como', 'más', 'cuando', 'donde',
  'porque', 'nadie', 'nunca', 'siempre', 'también', 'aunque', 'mientras',
  'todo', 'toda', 'todos', 'todas', 'su', 'sus', 'ya', 'muy', 'sin',
  'sobre', 'entre', 'hasta', 'desde', 'ella', 'ellos', 'esto', 'esta',
  'ese', 'esa', 'este', 'al', 'lo', 'le', 'les', 'mi', 'tu', 'se',
  'había', 'era', 'fue', 'está', 'están', 'hay',
]);

/** Racha de palabras en minúsculas, ya sin exigir tres letras a cada una. */
const PROSE = /(?:\b[a-záéíóúñü]{2,}\b[ ,;]+){5,}\b[a-záéíóúñü]{2,}\b/u;

/** `true` cuando el texto parece escrito por una persona, no por una librería. */
function looksLikeProse(value: string): boolean {
  if (ACCENTED.test(value)) return true;
  const particles = value
    .toLowerCase()
    .split(/[^a-záéíóúüñ]+/u)
    .filter(token => SPANISH_PARTICLES.has(token));
  if (particles.length >= 2) return true;
  return PROSE.test(value);
}

/** Normaliza un identificador corto y seguro: `ERR_NETWORK`, `PGRST301`, `23505`. */
export function sanitizeErrorCode(value: unknown): string | null {
  if (typeof value === 'number' && Number.isFinite(value)) return String(Math.trunc(value));
  if (typeof value !== 'string') return null;
  const token = value.trim().toUpperCase().replace(/[^A-Z0-9_.-]/gu, '');
  if (!token || token.length > 40) return null;
  return token;
}

/** Nombre de la clase del error. Solo letras: es un identificador, no un mensaje. */
export function sanitizeErrorName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.trim().replace(/[^A-Za-z0-9_]/gu, '');
  return name && name.length <= 60 ? name : null;
}

/**
 * Convierte el mensaje de un error en una firma publicable, o en nada.
 *
 * Devuelve `null` —y lo hace a propósito y a menudo— cuando no puede
 * garantizar que el texto sea técnico. Perder una firma cuesta una
 * investigación más lenta; publicar una frase de una novela cuesta la
 * confianza de quien la escribió, y eso no se recupera con un parche.
 */
export function sanitizeErrorSignature(value: unknown, domain: ObservabilityDomain): string | null {
  if (SIGNATURE_FORBIDDEN_DOMAINS.has(domain)) return null;
  if (typeof value !== 'string') return null;

  const redacted = redact(value)
    .replace(/\s+/gu, ' ')
    .trim()
    .slice(0, OBSERVABILITY_LIMITS.signatureChars);
  if (redacted.length < 3) return null;

  // Lo que queda después de tachar tiene que seguir pareciendo un error...
  if (!TECHNICAL_HINTS.some(pattern => pattern.test(redacted))) return null;
  // ...y no puede parecer una frase escrita por una persona.
  if (looksLikeProse(redacted)) return null;
  return redacted;
}

/** Aplica el redactor sin juzgar si el resultado es publicable. */
export function redact(value: string): string {
  let output = value;
  for (const [pattern, replacement] of REDACTIONS) {
    output = typeof replacement === 'string'
      ? output.replace(pattern, replacement)
      : output.replace(pattern, (...args: unknown[]) => {
        const [match, ...rest] = args;
        const groups = rest.filter((item): item is string => typeof item === 'string');
        return replacement(match as string, ...groups);
      });
  }
  return output;
}

/**
 * Descompone un error desconocido en sus tres partes publicables.
 *
 * Acepta `unknown` porque es lo que llega de un `catch`, de una promesa
 * rechazada con un string y de un `PostgrestError`, que no es un `Error`.
 */
export function describeError(error: unknown, domain: ObservabilityDomain): {
  readonly errorName: string | null;
  readonly errorCode: string | null;
  readonly errorSignature: string | null;
  readonly httpStatus: number | null;
} {
  if (error === null || error === undefined) {
    return { errorName: null, errorCode: null, errorSignature: null, httpStatus: null };
  }
  if (typeof error === 'string') {
    return {
      errorName: null,
      errorCode: null,
      errorSignature: sanitizeErrorSignature(error, domain),
      httpStatus: null,
    };
  }
  if (error instanceof Error) {
    const candidate = error as Error & { code?: unknown; status?: unknown; statusCode?: unknown };
    return {
      errorName: sanitizeErrorName(error.name) ?? 'Error',
      errorCode: sanitizeErrorCode(candidate.code),
      errorSignature: sanitizeErrorSignature(error.message, domain),
      httpStatus: sanitizeHttpStatus(candidate.status ?? candidate.statusCode),
    };
  }
  if (typeof error === 'object') {
    // Forma de `PostgrestError`, de `FunctionsHttpError` y de la mayoría de
    // los SDK: un objeto plano con `message`, `code` y `status`.
    const row = error as Record<string, unknown>;
    return {
      errorName: sanitizeErrorName(row['name']),
      errorCode: sanitizeErrorCode(row['code']),
      errorSignature: sanitizeErrorSignature(row['message'] ?? row['error_description'] ?? row['error'], domain),
      httpStatus: sanitizeHttpStatus(row['status'] ?? row['statusCode']),
    };
  }
  return { errorName: null, errorCode: null, errorSignature: null, httpStatus: null };
}

export function sanitizeHttpStatus(value: unknown): number | null {
  const numeric = typeof value === 'string' ? Number.parseInt(value, 10) : value;
  if (typeof numeric !== 'number' || !Number.isFinite(numeric)) return null;
  const status = Math.trunc(numeric);
  return status >= 100 && status <= 599 ? status : null;
}

/** Entero acotado y no negativo, o `null`. Nunca `NaN`, nunca `Infinity`. */
export function sanitizeDuration(value: unknown, maximum = 600_000): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.min(maximum, Math.max(0, Math.round(value)));
}

/**
 * Filtra el mapa de medidas: solo claves conocidas y solo números finitos.
 *
 * Las claves desconocidas se descartan en silencio en lugar de lanzar. Quien
 * instrumenta ve el hueco en el panel y añade la clave al catálogo; lo que no
 * puede pasar es que una medida mal nombrada tumbe un guardado.
 */
export function sanitizeMeasures(input: Readonly<Record<string, unknown>> | undefined): Record<string, number> {
  const output: Record<string, number> = {};
  if (!input) return output;
  for (const [key, value] of Object.entries(input)) {
    if (!MEASURE_KEYS.has(key)) continue;
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    // El techo evita que un contador desbocado reviente el `bigint` del esquema.
    output[key] = Math.max(-1_099_511_627_776, Math.min(1_099_511_627_776, Math.round(value)));
  }
  return output;
}

/** Deja pasar los tokens del vocabulario, en orden estable y sin repeticiones. */
export function sanitizeFlags(input: readonly string[] | undefined): string[] {
  if (!input?.length) return [];
  const seen = new Set<string>();
  for (const token of input) {
    if (typeof token === 'string' && FLAG_TOKENS.has(token)) seen.add(token);
  }
  return [...seen].sort();
}

/** Un detalle de miga: un token corto, sin espacios y redactado. */
export function sanitizeBreadcrumbDetail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const token = redact(value.trim()).replace(/\s+/gu, '-').slice(0, 48);
  return token || null;
}

export function sanitizeBreadcrumbs(
  input: readonly ObservabilityBreadcrumb[],
  limit = OBSERVABILITY_LIMITS.breadcrumbsPerEvent,
): ObservabilityBreadcrumb[] {
  return input.slice(-limit).map(crumb => ({
    code: crumb.code,
    module: crumb.module,
    at: crumb.at,
    detail: sanitizeBreadcrumbDetail(crumb.detail),
  }));
}

/**
 * La huella que agrupa incidentes.
 *
 * Determinista y sin reloj: dos dispositivos con el mismo fallo producen la
 * misma huella y el panel muestra un incidente con dos apariciones en lugar de
 * dos incidentes. Se construye solo con material ya sanitizado, de modo que la
 * huella tampoco puede filtrar nada.
 */
export function fingerprint(parts: {
  readonly code: ObservabilityEventCode;
  readonly module: string;
  readonly errorName?: string | null;
  readonly errorCode?: string | null;
  readonly httpStatus?: number | null;
  readonly hint?: string | null;
  readonly appVersion: string;
}): string {
  const hint = typeof parts.hint === 'string'
    ? redact(parts.hint).replace(/[^A-Za-z0-9_.:-]/gu, '').slice(0, 40)
    : '';
  const seed = [
    parts.code,
    parts.module,
    parts.errorName ?? '',
    parts.errorCode ?? '',
    parts.httpStatus ?? '',
    hint,
    // La versión entra en la huella: el mismo fallo antes y después de un
    // despliegue son incidentes distintos, y confundirlos esconde regresiones.
    parts.appVersion,
  ].join('|');
  return `${parts.code.toLowerCase()}-${hash32(seed)}`;
}

/**
 * FNV-1a de 32 bits en hexadecimal.
 *
 * No es criptográfico y no pretende serlo: agrupa, no protege. Se escribe a
 * mano porque una dependencia de hashing para esto sería un kilobyte de
 * bundle y una actualización de seguridad más que vigilar.
 */
export function hash32(value: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/**
 * Versión de Android u OS a partir del user agent.
 *
 * Solo la versión mayor y menor. El modelo de dispositivo se omite
 * deliberadamente: ayuda poco a diagnosticar y, combinado con otros campos,
 * acerca el evento a ser identificable.
 */
export function sanitizeOsVersion(userAgent: string | null | undefined): string | null {
  if (!userAgent) return null;
  const android = /Android\s+(\d+(?:\.\d+)?)/u.exec(userAgent);
  if (android) return `Android ${android[1]}`;
  const ios = /OS\s+(\d+(?:_\d+)?)\s+like Mac OS X/u.exec(userAgent);
  if (ios) return `iOS ${ios[1]?.replace('_', '.')}`;
  const windows = /Windows NT\s+(\d+(?:\.\d+)?)/u.exec(userAgent);
  if (windows) return `Windows NT ${windows[1]}`;
  const mac = /Mac OS X\s+(\d+(?:[._]\d+)?)/u.exec(userAgent);
  if (mac) return `macOS ${mac[1]?.replace('_', '.')}`;
  if (/Linux/u.test(userAgent)) return 'Linux';
  return null;
}

/** Versión publicable: `1.1.4`, `1.1.4-staging`. Nada más. */
export function sanitizeAppVersion(value: unknown): string {
  if (typeof value !== 'string') return 'unknown';
  const version = value.trim().replace(/[^A-Za-z0-9.+-]/gu, '').slice(0, 32);
  return version || 'unknown';
}

/**
 * Identificador de correlación recibido de fuera.
 *
 * Puede venir de una cabecera de respuesta de una función de servidor, así que
 * se trata como entrada hostil: solo caracteres de identificador y 64 como
 * tope.
 */
export function sanitizeCorrelationId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const id = value.trim().replace(/[^A-Za-z0-9_-]/gu, '').slice(0, 64);
  return id.length >= 8 ? id : null;
}
