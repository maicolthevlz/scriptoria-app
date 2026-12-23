/** Discovery and field priority only; never an access/entitlement decision. */
export const SIMPLE_CHARACTER_FIELDS: Readonly<Record<string, readonly string[]>> = {
  identity: ['age'], personality: ['temperament', 'virtues', 'flaws'], psychology: ['externalGoal'],
};
export const SIMPLE_WORLD_FIELDS: Readonly<Record<string, readonly string[]>> = {
  PLACE: ['placeKind', 'storyRole'],
  POWER: ['effects', 'limits', 'cost'],
  OBJECT: ['owner', 'capabilities'],
  ORGANIZATION: ['goals', 'leader', 'allies', 'enemies'],
};
export const SIMPLE_WORKSHOP_FIELDS: Readonly<Record<string, readonly string[]>> = {
  FANTASY_CALENDAR: ['elapsed'], MAGIC_WORKSHOP: ['power', 'cost', 'limit'],
  ARTIFACT_WORKSHOP: ['name', 'use', 'flaw'], FACTION_CHARTER: ['name', 'goal', 'ideal'],
  CONSEQUENCE_TREE: ['action', 'immediate', 'later'], REVEAL_WORKSHOP: ['fact', 'recipient', 'method'],
  FICTIONAL_EXCHANGE: ['amount'], SESSION_TIMEBOX: ['words', 'block'],
  LEXICAL_INDEX: [], ACRONYM_FORGE: ['phrase'],
};
export const SIMPLE_RECOMMENDED_TOOLS = new Set([
  'NAMES', 'FLOATING_NOTES', 'GEMINI', 'DICTATION', 'FOCUS_MODE', 'TEXT_STATS', 'READER_MODE',
]);

export function matchesToolSearch(name: string, query: string): boolean {
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase();
  return normalize(name).includes(normalize(query.trim()));
}
