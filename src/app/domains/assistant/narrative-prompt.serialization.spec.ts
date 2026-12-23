import { describe, expect, it } from 'vitest';

import { compactSection, serializationSaving, INSTRUCTION_LIMIT } from './narrative-prompt.serialization';
import { instructionWillBeTruncated } from './narrative-prompt.compiler';

/**
 * El ahorro se mide, no se afirma.
 *
 * La auditoría estimó «30–50 % menos tokens» a ojo. Estas pruebas convierten
 * esa estimación en un umbral que falla si una refactorización futura vuelve a
 * engordar el prompt.
 */
const ENTITIES = Array.from({ length: 30 }, (_, index) => ({
  id: `entity-${index}`,
  name: `Personaje ${index}`,
  type: 'CHARACTER',
  aliases: index % 2 ? [`alias-${index}`] : [],
  firstMentionOrder: index,
  mentionedInCurrentExcerpt: index < 3,
}));

const FINDINGS = Array.from({ length: 12 }, (_, index) => ({
  id: `finding-${index}`,
  category: 'CONTINUITY',
  severity: index % 3 === 0 ? 'ERROR' : 'WARNING',
  title: `Hallazgo ${index}`,
  message: 'Dos declaraciones incompatibles sobre el mismo hecho.',
  chapterId: `chapter-${index}`,
  entities: [`entity-${index}`],
  ruleId: 'KNOWLEDGE_FACT_DEFINITION_CONFLICT_001',
  ruleVersion: null,
  authorDecision: null,
  evidence: [{ kind: 'EXCERPT', label: 'cap. 7', documentId: `doc-${index}`, unitId: null, eventId: null, entityId: null, excerptHash: 'abc123' }],
}));

const TIMELINE = Array.from({ length: 25 }, (_, index) => ({
  id: `ev-${index}`, title: `Evento ${index}`, documentId: `doc-${index}`,
  sortValue: index * 10, storyOrder: index, mode: 'SCENE',
}));

describe('serialización compacta del contexto', () => {
  it('mide el ahorro real por sección', () => {
    // Los umbrales de abajo salen de esta medición, no de una estimación.
    for (const [name, data] of [['entidades', ENTITIES], ['hallazgos', FINDINGS], ['cronología', TIMELINE]] as const) {
      const saving = serializationSaving(data);
      console.log(`${name}: json=${saving.jsonChars} compacto=${saving.compactChars} ahorro=${(saving.savedRatio * 100).toFixed(1)}%`);
      expect(saving.compactChars).toBeLessThan(saving.jsonChars);
    }
  });

  // Umbrales fijados por debajo de lo medido (60,5 / 54,7 / 42,3 %) para
  // proteger la ganancia sin que un cambio menor de fixture rompa la suite.
  it('ahorra al menos un 50 % en entidades', () => {
    expect(serializationSaving(ENTITIES).savedRatio).toBeGreaterThanOrEqual(0.5);
  });

  it('ahorra al menos un 45 % en cronología', () => {
    expect(serializationSaving(TIMELINE).savedRatio).toBeGreaterThanOrEqual(0.45);
  });

  it('ahorra al menos un 35 % en hallazgos, pese a su texto en prosa', () => {
    // La prosa de un mensaje no se comprime quitando comillas, así que esta
    // sección ahorra menos que las tabulares. El umbral lo reconoce.
    expect(serializationSaving(FINDINGS).savedRatio).toBeGreaterThanOrEqual(0.35);
  });

  it('conserva los identificadores: La Musa los necesita para citar evidencia', () => {
    const text = compactSection(ENTITIES);
    expect(text).toContain('entity-0');
    expect(text).toContain('Personaje 0');
  });

  it('conserva el orden de los elementos', () => {
    const text = compactSection(ENTITIES);
    expect(text.indexOf('entity-0')).toBeLessThan(text.indexOf('entity-1'));
  });

  it('omite campos nulos, vacíos y falsos en lugar de gastar tokens en ellos', () => {
    const text = compactSection([{ id: 'a', payoffBeatId: null, resuelto: false, notas: '', titulo: 'Hilo' }]);
    expect(text).toContain('titulo: Hilo');
    expect(text).not.toContain('payoffBeatId');
    expect(text).not.toContain('resuelto');
    expect(text).not.toContain('notas');
  });

  it('declara cuántos elementos omitió', () => {
    // Sin ese número, el modelo no sabe que la lista estaba cortada y puede
    // afirmar que algo «no existe» cuando simplemente no se lo enviamos.
    const many = Array.from({ length: 90 }, (_, index) => ({ id: `x${index}` }));
    expect(compactSection(many)).toContain('(+30 no incluidos)');
  });

  it('aplana objetos anidados sin perder su contenido', () => {
    const text = compactSection({ a: 1, b: { c: 'dentro' } });
    expect(text).toContain('dentro');
  });

  it('no lanza con valores extraños', () => {
    for (const value of [null, undefined, Number.NaN, '', [], {}, [[1, 2]], new Date(0)]) {
      expect(() => compactSection(value)).not.toThrow();
    }
  });

  it('sobrevive a una referencia circular', () => {
    // `JSON.stringify` lanzaría; el compilador de prompts no puede permitirse
    // que una estructura rara tumbe la petición entera.
    const circular: Record<string, unknown> = { id: 'a' };
    circular['self'] = circular;
    expect(() => compactSection(circular)).not.toThrow();
  });
});

describe('indicación del autor: el recorte deja de ser silencioso', () => {
  it('no recorta una instrucción normal', () => {
    expect(instructionWillBeTruncated('Reescribe este párrafo con más tensión.')).toBe(false);
  });

  it('eleva el tope muy por encima de los 500 caracteres anteriores', () => {
    // 500 caracteres cortaban a mitad de frase la petición matizada de un
    // escritor, y ni él ni el modelo se enteraban.
    expect(INSTRUCTION_LIMIT).toBeGreaterThanOrEqual(2_000);
    expect(instructionWillBeTruncated('a'.repeat(1_500))).toBe(false);
  });

  it('avisa cuando sí va a recortar', () => {
    expect(instructionWillBeTruncated('a'.repeat(INSTRUCTION_LIMIT + 1))).toBe(true);
  });
});
