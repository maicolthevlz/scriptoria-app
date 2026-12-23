import { describe, expect, it } from 'vitest';

import {
  ACTIVE_REFERENCE_KINDS,
  collectReferences,
  collectTags,
  foldForSearch,
  isValidTagSlug,
  kindForTypeKey,
  rankCandidates,
  rankCommands,
  ReferenceCandidate,
  slugifyTag,
  typeKeyForKind,
} from './writing-surface.models';

const candidate = (name: string, typeKey = 'CHARACTER'): ReferenceCandidate => ({
  entityId: `id-${name}`,
  name,
  kind: kindForTypeKey(typeKey),
  typeKey,
  summary: '',
  thumbnailUrl: null,
});

const paragraph = (...content: unknown[]) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content }],
});

const reference = (entityId: string, label: string, typeKey = 'CHARACTER') => ({
  type: 'entityReference',
  attrs: { entityId, label, typeKey },
});

const tag = (slug: string, label = slug) => ({ type: 'projectTag', attrs: { slug, label } });

describe('reference kinds', () => {
  it('maps the brief LOCATION kind onto this project PLACE type', () => {
    // The brief names the type LOCATION; the schema has always called it
    // PLACE. Both directions must agree or references would not round-trip.
    expect(typeKeyForKind('LOCATION')).toBe('PLACE');
    expect(kindForTypeKey('PLACE')).toBe('LOCATION');
  });

  it('offers existing universe types without inventing a second place or organization type', () => {
    expect([...ACTIVE_REFERENCE_KINDS]).toEqual(['CHARACTER', 'LOCATION', 'OBJECT','EVENT','FACTION','LORE','CREATURE','CONCEPT']);
    expect(typeKeyForKind('FACTION')).toBe('ORGANIZATION');
  });

  it('presents an unknown custom type as an object rather than dropping it', () => {
    expect(kindForTypeKey('CUSTOM_ARTIFACT')).toBe('OBJECT');
  });
});

describe('candidate ranking', () => {
  it('matches without accents or case, which Spanish names require', () => {
    expect(foldForSearch('María')).toBe('maria');
    const results = rankCandidates([candidate('María')], 'maria');
    expect(results.map(item => item.name)).toEqual(['María']);
  });

  it('puts a prefix match above a mid-word match', () => {
    const results = rankCandidates(
      [candidate('Comarca del Mar'), candidate('Mariana')],
      'mar',
    );
    expect(results[0].name).toBe('Mariana');
  });

  it('caps how many rows the menu can be asked to paint', () => {
    const many = Array.from({ length: 50 }, (_, index) => candidate(`Ana ${index}`));
    expect(rankCandidates(many, 'ana')).toHaveLength(8);
  });

  it('returns nothing when the query matches nothing', () => {
    expect(rankCandidates([candidate('María')], 'zzz')).toEqual([]);
  });
});

describe('slash commands', () => {
  it('lists every command for an empty query', () => {
    expect(rankCommands('').map(command => command.id)).toEqual([
      'CHARACTER', 'LOCATION', 'OBJECT', 'IMAGE', 'NOTE', 'ASSISTANT', 'SCENE', 'DIVIDER',
    ]);
  });

  it('finds /imagen by its label', () => {
    expect(rankCommands('imagen').map(command => command.id)).toEqual(['IMAGE']);
  });

  it('finds a command through a synonym the writer is likely to try', () => {
    expect(rankCommands('foto').map(command => command.id)).toEqual(['IMAGE']);
    expect(rankCommands('personaje').map(command => command.id)).toEqual(['CHARACTER']);
    expect(rankCommands('lugar').map(command => command.id)).toEqual(['LOCATION']);
    expect(rankCommands('objeto').map(command => command.id)).toEqual(['OBJECT']);
    expect(rankCommands('gemini').map(command => command.id)).toEqual(['ASSISTANT']);
  });
});

describe('tag slugs', () => {
  it('normalises what a writer types into a storable slug', () => {
    expect(slugifyTag('Plot Twist!')).toBe('plot-twist');
    expect(slugifyTag('Batalla')).toBe('batalla');
    expect(slugifyTag('  revisar  ')).toBe('revisar');
  });

  it('returns empty for input with nothing usable, so no empty tag is made', () => {
    expect(slugifyTag('!!!')).toBe('');
    expect(slugifyTag('   ')).toBe('');
  });

  it('agrees with the SQL check constraint', () => {
    expect(isValidTagSlug('plot-twist')).toBe(true);
    expect(isValidTagSlug('-leading')).toBe(false);
    expect(isValidTagSlug('Upper')).toBe(false);
    expect(isValidTagSlug('a'.repeat(50))).toBe(false);
  });
});

describe('reading references back out of stored content', () => {
  it('collects a reference with its entity id and type', () => {
    const found = collectReferences(paragraph(reference('entity-1', 'María')));
    expect(found).toEqual([{
      entityId: 'entity-1',
      entityType: 'CHARACTER',
      typeKey: 'CHARACTER',
      displayText: 'María',
    }]);
  });

  it('counts an entity mentioned twice as one relationship', () => {
    const found = collectReferences(paragraph(
      reference('entity-1', 'María'),
      { type: 'text', text: ' y ' },
      reference('entity-1', 'María'),
    ));
    expect(found).toHaveLength(1);
  });

  it('keeps pointing at the entity after a rename', () => {
    // The stored label is a stale snapshot; the id is the durable part. This
    // is the property that makes María -> Mariana safe.
    const found = collectReferences(paragraph(reference('entity-1', 'María')));
    expect(found[0].entityId).toBe('entity-1');
  });

  it('preserves a custom type key so the project keeps its own type', () => {
    const found = collectReferences(paragraph(reference('e', 'Reliquia', 'CUSTOM_RELIC')));
    expect(found[0].typeKey).toBe('CUSTOM_RELIC');
    expect(found[0].entityType).toBe('OBJECT');
  });

  it('ignores a malformed reference rather than emitting an empty link', () => {
    const found = collectReferences(paragraph({ type: 'entityReference', attrs: { label: 'X' } }));
    expect(found).toEqual([]);
  });

  it('finds references nested inside lists and quotes', () => {
    const nested = {
      type: 'doc',
      content: [{
        type: 'blockquote',
        content: [{ type: 'paragraph', content: [reference('deep', 'Carlos')] }],
      }],
    };
    expect(collectReferences(nested).map(item => item.entityId)).toEqual(['deep']);
  });

  it('returns nothing for a legacy chapter that has no reference nodes', () => {
    // Existing manuscripts must keep working untouched.
    expect(collectReferences(paragraph({ type: 'text', text: 'María llegó.' }))).toEqual([]);
  });

  it('survives content that is not a document at all', () => {
    expect(collectReferences(null)).toEqual([]);
    expect(collectReferences('nope')).toEqual([]);
  });
});

describe('reading tags back out of stored content', () => {
  it('collects tags and drops duplicates', () => {
    const found = collectTags(paragraph(tag('batalla'), tag('batalla'), tag('importante')));
    expect(found.map(item => item.slug)).toEqual(['batalla', 'importante']);
  });

  it('drops a tag whose slug would fail the database check', () => {
    expect(collectTags(paragraph(tag('Batalla')))).toEqual([]);
  });

  it('falls back to the slug when the label is missing', () => {
    const found = collectTags(paragraph({ type: 'projectTag', attrs: { slug: 'revisar' } }));
    expect(found).toEqual([{ slug: 'revisar', label: 'revisar' }]);
  });

  it('caps how many tags one chapter can register', () => {
    const many = Array.from({ length: 80 }, (_, index) => tag(`t${index}`));
    expect(collectTags(paragraph(...many))).toHaveLength(50);
  });
});
