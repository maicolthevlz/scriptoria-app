import type { NarrativeContext } from './narrative-context.models';

/**
 * Verificación de afirmaciones: el control anti-alucinaciones que faltaba.
 *
 * El validador anterior (`assistant-response-validation.ts`) hacía tres
 * comprobaciones y **ninguna examinaba lo que la respuesta afirma**: buscaba
 * referencias con sintaxis `@Nombre` —que La Musa no escribe nunca en prosa—,
 * y dos señales del *contexto de entrada*. El efecto era que una propuesta que
 * inventaba un hermano muerto recibía `PASS` si la obra estaba limpia, y una
 * propuesta impecable recibía `WARNING` si la obra tenía conflictos abiertos.
 * Su única prueba de `PASS` usaba la cadena «Una continuación breve.».
 *
 * Esto sí mira la respuesta. Extrae las afirmaciones **comprobables** y las
 * contrasta con el contexto que se le dio al modelo.
 *
 * Tres decisiones que explican el diseño:
 *
 *   1. **Una sugerencia no es una afirmación.** «Podrías hacer que Elena tenga
 *      una hermana» es el trabajo de un asistente creativo; «Elena tiene una
 *      hermana» es una afirmación sobre el canon. Inventar en la primera es
 *      correcto; en la segunda es una alucinación. Se clasifica antes de
 *      juzgar, o el sistema castigaría exactamente lo que debe fomentar.
 *
 *   2. **No hay `PASS` sin nada que comprobar.** Si una respuesta no contiene
 *      ninguna afirmación verificable, el resultado es `NO_CHECKABLE_CLAIMS`,
 *      no «verificado». Decir «verificado» cuando no se verificó nada es el
 *      fallo que esto viene a corregir, y repetirlo con mejor código seguiría
 *      siendo el mismo engaño.
 *
 *   3. **Se señala, no se rechaza.** Devuelve afirmaciones marcadas para que la
 *      interfaz las muestre junto a la propuesta. La autoridad creativa es del
 *      escritor: un validador que bloquease una respuesta por nombrar a alguien
 *      que todavía no está fichado sería un obstáculo, no una ayuda.
 */

export type AssistantClaimKind =
  /** Un nombre propio que la respuesta trata como existente en la obra. */
  | 'ENTITY_REFERENCE'
  /** Una referencia a un capítulo concreto por número. */
  | 'CHAPTER_REFERENCE'
  /** «X sabe / descubrió / ignora que…» */
  | 'KNOWLEDGE_CLAIM';

export type AssistantClaimVerdict =
  /** Respaldada por el contexto entregado al modelo. */
  | 'SUPPORTED'
  /** No hay respaldo. Puede ser invención o puede faltar contexto. */
  | 'UNSUPPORTED'
  /** El contexto dice lo contrario. */
  | 'CONTRADICTED';

export interface AssistantClaim {
  readonly kind: AssistantClaimKind;
  /** El término exacto afirmado: un nombre, un número de capítulo. */
  readonly subject: string;
  /** La frase donde aparece, recortada. Permite localizarla en la respuesta. */
  readonly sentence: string;
  readonly verdict: AssistantClaimVerdict;
  readonly detail: string;
}

export type ClaimVerificationStatus =
  /** Había afirmaciones comprobables y todas se respaldan. */
  | 'VERIFIED'
  /** Hay afirmaciones sin respaldo o contradichas. */
  | 'UNSUPPORTED_CLAIMS'
  /** No había nada comprobable. **No** es lo mismo que verificado. */
  | 'NO_CHECKABLE_CLAIMS'
  /** Sin contexto no se puede comprobar nada. */
  | 'NO_CONTEXT';

export interface ClaimVerification {
  readonly status: ClaimVerificationStatus;
  readonly claims: readonly AssistantClaim[];
  readonly unsupported: readonly AssistantClaim[];
  readonly warnings: readonly string[];
}

/** Máximo de afirmaciones devueltas. Una lista infinita no se lee. */
const MAX_CLAIMS = 24;

/**
 * Palabras que empiezan por mayúscula y no son nombres de personaje.
 *
 * Sin esta lista, «El Martes llegó la carta» produciría un personaje inventado
 * llamado Martes y el validador gritaría en cada respuesta hasta que nadie lo
 * mirase. Un detector ruidoso se desactiva solo.
 */
const NOT_A_NAME = new Set([
  'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo',
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
  'septiembre', 'octubre', 'noviembre', 'diciembre',
  'capítulo', 'escena', 'parte', 'libro', 'acto', 'prólogo', 'epílogo',
  'musa', 'scriptoria', 'dios', 'norte', 'sur', 'este', 'oeste',
  'nota', 'aviso', 'resumen', 'propuesta', 'sugerencia', 'opción', 'idea',
  // Palabras que inician frase en español y llevan mayúscula por posición, no
  // por ser nombres. Sin esta lista no se puede examinar el primer token, y sin
  // examinarlo «Rodrigo mató a Elena.» pasaría sin marcar: justo la frase que
  // más importa detectar.
  'además', 'sin', 'con', 'para', 'por', 'pero', 'aunque', 'cuando', 'mientras',
  'también', 'quizá', 'quizás', 'tal', 'así', 'luego', 'entonces', 'ahora',
  'podrías', 'puedes', 'sí', 'aquí', 'allí', 'ahí',
  'los', 'las', 'una', 'unos', 'unas', 'este', 'esta', 'esto', 'esos', 'esas',
  'ese', 'esa', 'aquel', 'aquella', 'sus', 'nuestro', 'nuestra',
  'todo', 'toda', 'todos', 'todas', 'cada', 'otro', 'otra', 'otros', 'otras',
  'más', 'muy', 'tras', 'hay', 'era', 'eran', 'fue', 'fueron', 'son', 'está',
  'están', 'había', 'habían', 'tenía', 'tenían', 'hace', 'desde', 'hasta',
  'durante', 'antes', 'después', 'sobre', 'entre', 'bajo', 'ante',
  'nunca', 'siempre', 'nadie', 'algo', 'alguien', 'nada', 'algunos', 'algunas',
  'cómo', 'qué', 'quién', 'dónde', 'cuál', 'cuándo', 'porque', 'pues',
  'aun', 'incluso', 'apenas', 'casi', 'solo', 'sólo', 'mucho', 'poco',
  'ambos', 'ambas', 'ninguno', 'ninguna', 'cualquier', 'varios', 'varias',
  'dos', 'tres', 'primero', 'primera', 'segundo', 'segunda', 'último', 'última',
  // Se normaliza la lista al construirla. Escrita con acentos y comparada
  // contra tokens sin ellos, «Además» no se encontraba y se marcaba como
  // personaje inventado en cada respuesta que empezara una frase así.
].map(word => word.normalize('NFD').replace(/\p{Mn}/gu, '').toLocaleLowerCase('es')));

/**
 * Señales de que la frase propone en lugar de afirmar.
 *
 * El condicional y el subjuntivo españoles hacen casi todo el trabajo:
 * «tendría», «fuera», «pudiera». Añadir verbos de propuesta explícitos cubre el
 * resto.
 */
/*
 * Nota sobre `\b` y el español.
 *
 * La primera versión usaba `\bquiz[áa]s?\b` y no reconocía «Quizá» como
 * propuesta: `\b` se define sobre `\w`, que es `[A-Za-z0-9_]`, así que una
 * vocal acentuada **no** es carácter de palabra y la frontera no existe donde
 * uno la espera. Lo descubrió una prueba, no un usuario.
 *
 * Las fronteras se expresan con lookarounds sobre `\p{L}`, que sí entiende los
 * acentos y la eñe.
 */
const L = '(?<![\\p{L}])';
const R = '(?![\\p{L}])';

const PROPOSAL_MARKERS = new RegExp(
  `${L}(?:podr[íi]as?|podr[íi]a|podr[íi]amos|puedes|puede|sugiero|sugerir[íi]a|propongo|propondr[íi]a`
  + `|recomiendo|considera|plantea|imagina|quisieras|tal vez|quiz[áa]s?|interesante que|una opci[óo]n`
  + `|deber[íi]as?|valdr[íi]a la pena|prueba a|intenta|ser[íi]a|estar[íi]a|tendr[íi]a|har[íi]a|podr[íi]an`
  + `|funcionar[íi]a|ayudar[íi]a|aportar[íi]a)${R}`,
  'iu',
);

/**
 * Morfología del condicional y del subjuntivo.
 *
 * Enumerar verbos de propuesta no escala: «Y si Rodrigo apareciera en el faro»
 * no contiene ninguno y sin embargo no afirma nada. El español marca la
 * hipótesis en la terminación, así que se detecta ahí: `-ía/-ían` para el
 * condicional y `-ara/-iera/-ase/-iese` para el subjuntivo imperfecto.
 *
 * Se exigen cinco letras antes de la terminación para no capturar palabras
 * cortas que acaban igual por casualidad («día», «vía», «cara», «era»).
 */
const HYPOTHETICAL_MORPHOLOGY = new RegExp(
  `${L}\\p{L}{4,}(?:[íi]an?|[ií]amos|aran?|ieran?|asen?|iesen?|[áa]ramos|i[ée]ramos)${R}`,
  'iu',
);

/** Señales de que la frase pregunta o declara ignorancia. */
const NON_ASSERTION_MARKERS =
  /^[¿¡]|\?\s*$|\b(?:no consta|no aparece|no hay informaci[óo]n|no se menciona|no puedo confirmar|no s[ée]|desconozco|no est[áa] establecido)\b/iu;

/** «Elena sabe que…», «Marco descubrió…», «Elena ignoraba…» */
const KNOWLEDGE_PATTERN =
  /\b([A-ZÁÉÍÓÚÜÑ][\p{L}]+(?:\s+[A-ZÁÉÍÓÚÜÑ][\p{L}]+)?)\s+(?:ya\s+)?(sabe|sab[íi]a|conoce|conoc[íi]a|descubre|descubri[óo]|ignora|ignoraba|desconoce|desconoc[íi]a|averigua|averigu[óo]|recuerda|recordaba)\b/gu;

/** `capítulo 7`, `cap. 12`, `capítulo séptimo` no (solo dígitos, a propósito). */
const CHAPTER_PATTERN = /\b(?:cap[íi]tulo|cap\.)\s*(\d{1,3})\b/giu;

/**
 * Verifica las afirmaciones de una respuesta contra el contexto entregado.
 *
 * Pura y sin excepciones: se llama en el camino de presentación de una
 * propuesta, y un validador que lance convertiría una respuesta útil en una
 * pantalla de error.
 */
export function verifyAssistantClaims(
  content: string,
  context: NarrativeContext | null | undefined,
): ClaimVerification {
  if (!context) {
    return { status: 'NO_CONTEXT', claims: [], unsupported: [], warnings: [] };
  }
  try {
    return verify(content, context);
  } catch {
    // Ante un fallo propio se declara lo único honesto: no se comprobó.
    return { status: 'NO_CHECKABLE_CLAIMS', claims: [], unsupported: [], warnings: [] };
  }
}

function verify(content: string, context: NarrativeContext): ClaimVerification {
  const known = knownNames(context);
  const chapterOrders = new Set(context.story.chapters.map(chapter => chapter.order));
  const povName = povEntityName(context);
  const claims: AssistantClaim[] = [];

  for (const sentence of splitSentences(content)) {
    if (NON_ASSERTION_MARKERS.test(sentence)) continue;
    // Una propuesta puede inventar: es su trabajo. Se reconoce por verbo
    // explícito o por la morfología hipotética del español.
    if (PROPOSAL_MARKERS.test(sentence) || HYPOTHETICAL_MORPHOLOGY.test(sentence)) continue;

    for (const name of properNouns(sentence)) {
      if (known.has(normalize(name))) continue;
      claims.push({
        kind: 'ENTITY_REFERENCE',
        subject: name,
        sentence: clip(sentence),
        verdict: 'UNSUPPORTED',
        detail: `«${name}» no coincide con ninguna entidad ni alias del contexto de esta escena.`,
      });
    }

    for (const match of sentence.matchAll(CHAPTER_PATTERN)) {
      const number = Number(match[1]);
      if (!Number.isFinite(number)) continue;
      // Los órdenes del compilador pueden empezar en 0 o en 1; se aceptan ambos
      // antes que inundar de falsos positivos una numeración legítima.
      const present = chapterOrders.has(number) || chapterOrders.has(number - 1);
      if (present || chapterOrders.size === 0) continue;
      claims.push({
        kind: 'CHAPTER_REFERENCE',
        subject: `capítulo ${number}`,
        sentence: clip(sentence),
        verdict: 'UNSUPPORTED',
        detail: `El contexto no incluye un capítulo ${number}.`,
      });
    }

    for (const match of sentence.matchAll(KNOWLEDGE_PATTERN)) {
      const subject = match[1]!.trim();
      const verb = match[2]!.toLocaleLowerCase('es');
      if (!known.has(normalize(subject))) continue;
      // Afirmar lo que sabe alguien que no es el punto de vista es la fuga que
      // `knowledge-boundaries` evita en la entrada. Aquí se vigila la salida.
      if (povName && normalize(subject) !== normalize(povName)) {
        claims.push({
          kind: 'KNOWLEDGE_CLAIM',
          subject,
          sentence: clip(sentence),
          verdict: 'UNSUPPORTED',
          detail: `La respuesta afirma qué ${verb} ${subject}, pero el punto de vista de esta escena es ${povName}: `
            + 'el contexto no contiene el conocimiento de otros personajes.',
        });
        continue;
      }
      if (!context.story.knowledge || context.story.knowledge.assertions.length === 0) {
        claims.push({
          kind: 'KNOWLEDGE_CLAIM',
          subject,
          sentence: clip(sentence),
          verdict: 'UNSUPPORTED',
          detail: `No hay conocimiento por personaje en el contexto que respalde qué ${verb} ${subject}.`,
        });
        continue;
      }
      claims.push({
        kind: 'KNOWLEDGE_CLAIM',
        subject,
        sentence: clip(sentence),
        verdict: 'SUPPORTED',
        detail: `Afirmación sobre el conocimiento del punto de vista, con conocimiento disponible en contexto.`,
      });
    }
    if (claims.length >= MAX_CLAIMS) break;
  }

  const bounded = claims.slice(0, MAX_CLAIMS);
  const unsupported = bounded.filter(claim => claim.verdict !== 'SUPPORTED');
  return {
    status: bounded.length === 0
      ? 'NO_CHECKABLE_CLAIMS'
      : unsupported.length ? 'UNSUPPORTED_CLAIMS' : 'VERIFIED',
    claims: bounded,
    unsupported,
    warnings: summarize(unsupported),
  };
}

function summarize(unsupported: readonly AssistantClaim[]): string[] {
  if (!unsupported.length) return [];
  const warnings: string[] = [];
  const names = [...new Set(unsupported.filter(claim => claim.kind === 'ENTITY_REFERENCE').map(claim => claim.subject))];
  if (names.length) {
    warnings.push(`Nombres que no están en el contexto de esta escena: ${names.slice(0, 5).join(', ')}. `
      + 'Pueden ser invención del modelo o faltar en la ficha.');
  }
  const chapters = [...new Set(unsupported.filter(claim => claim.kind === 'CHAPTER_REFERENCE').map(claim => claim.subject))];
  if (chapters.length) {
    warnings.push(`Referencias a capítulos ausentes del contexto: ${chapters.slice(0, 5).join(', ')}.`);
  }
  const knowledge = unsupported.filter(claim => claim.kind === 'KNOWLEDGE_CLAIM');
  if (knowledge.length) {
    warnings.push(`${knowledge.length} afirmación(es) sobre lo que un personaje sabe sin respaldo en el contexto.`);
  }
  return warnings;
}

/** Nombres y alias de las entidades del contexto, normalizados. */
function knownNames(context: NarrativeContext): Set<string> {
  const names = new Set<string>();
  for (const entity of context.story.entities) {
    names.add(normalize(entity.name));
    for (const alias of entity.aliases) names.add(normalize(alias));
    // Un nombre compuesto se nombra a menudo por su primera palabra.
    for (const part of entity.name.split(/\s+/u)) if (part.length > 2) names.add(normalize(part));
  }
  for (const identity of context.story.knowledge?.aliases ?? []) {
    names.add(normalize(identity.canonicalName));
    for (const alias of identity.aliases) names.add(normalize(alias));
  }
  // El título del proyecto y del documento aparecen legítimamente en prosa.
  for (const part of `${context.project.title} ${context.document.title}`.split(/\s+/u)) {
    if (part.length > 2) names.add(normalize(part));
  }
  return names;
}

function povEntityName(context: NarrativeContext): string | null {
  const id = context.narrative.povEntityId;
  if (!id) return null;
  return context.story.entities.find(entity => entity.id === id)?.name ?? null;
}

/**
 * Nombres propios de una frase.
 *
 * Se descarta el primer token: en español toda frase empieza por mayúscula y
 * tomarlo como nombre propio produciría un falso positivo en cada frase.
 */
function properNouns(sentence: string): string[] {
  const tokens = sentence.trim().split(/[\s,;:()«»"'¿?¡!.]+/u).filter(Boolean);
  const found: string[] = [];
  // Se examina también el token 0. Saltárselo evitaba falsos positivos de forma
  // barata, pero dejaba pasar «Rodrigo mató a Elena.» — la frase que más
  // importa detectar. El coste es mantener `NOT_A_NAME`; el beneficio es que
  // el detector sirve para algo.
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]!;
    if (!/^[A-ZÁÉÍÓÚÜÑ][\p{Ll}]{2,}$/u.test(token)) continue;
    if (NOT_A_NAME.has(normalize(token))) continue;
    if (!found.includes(token)) found.push(token);
  }
  return found;
}

function splitSentences(content: string): string[] {
  return content
    .replace(/\s+/gu, ' ')
    .split(/(?<=[.!?…])\s+/u)
    .map(sentence => sentence.trim())
    .filter(sentence => sentence.length > 3);
}

function normalize(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/gu, '').toLocaleLowerCase('es').trim();
}

function clip(sentence: string): string {
  return sentence.length <= 160 ? sentence : `${sentence.slice(0, 157)}…`;
}
