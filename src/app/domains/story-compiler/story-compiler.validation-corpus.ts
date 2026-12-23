import type { ContinuityContext } from '../continuity/continuity.models';
import type { TimelineEvent } from '../timeline/timeline.models';
import type { StoryCompilerSnapshot } from './story-compiler.snapshot';

export type StoryValidationCorpusKind = 'SMALL' | 'MEDIUM' | 'COMPLEX' | 'SCALE';

export interface StoryValidationCorpusProfile {
  readonly kind: StoryValidationCorpusKind;
  readonly chapters: number;
  readonly characters: number;
  readonly locations: number;
  readonly events: number;
  readonly threads: number;
}

export interface StoryValidationAnnotationEffort {
  readonly documentEntityLinks: number;
  readonly timelineAnchors: number;
  readonly eventParticipants: number;
  readonly explicitFacts: number;
  readonly totalStructuredAnnotations: number;
}

export interface StoryValidationCorpus {
  readonly profile: StoryValidationCorpusProfile;
  readonly context: ContinuityContext;
  readonly snapshot: StoryCompilerSnapshot;
  readonly annotationEffort: StoryValidationAnnotationEffort;
}

export const STORY_VALIDATION_PROFILES = {
  SMALL: { kind: 'SMALL', chapters: 5, characters: 5, locations: 3, events: 10, threads: 2 },
  MEDIUM: { kind: 'MEDIUM', chapters: 50, characters: 20, locations: 10, events: 100, threads: 10 },
  COMPLEX: { kind: 'COMPLEX', chapters: 100, characters: 40, locations: 30, events: 250, threads: 20 },
} as const satisfies Record<Exclude<StoryValidationCorpusKind, 'SCALE'>, StoryValidationCorpusProfile>;

export function scaleStoryValidationProfile(units: 500 | 1_000 | 2_000): StoryValidationCorpusProfile {
  return {
    kind: 'SCALE',
    chapters: units,
    characters: Math.max(40, Math.round(units * 0.12)),
    locations: Math.max(30, Math.round(units * 0.06)),
    events: units * 2,
    threads: Math.max(20, Math.round(units * 0.04)),
  };
}

/**
 * Deterministic, synthetic and prose-free. It measures structured engine cost
 * without using customer manuscripts or pretending that generated text is a
 * literary ground truth.
 */
export function createStoryValidationCorpus(
  profile: StoryValidationCorpusProfile,
): StoryValidationCorpus {
  const projectId = `validation-${profile.kind.toLowerCase()}-${profile.chapters}`;
  const documents = Array.from({ length: profile.chapters }, (_, index) => ({
    id: `chapter-${index + 1}`,
    title: `Chapter ${index + 1}`,
    order: index + 1,
    wordCount: 1_200,
    version: 1,
  }));
  const characters = Array.from({ length: profile.characters }, (_, index) => ({
    id: `character-${index + 1}`,
    name: `Character ${index + 1}`,
    aliases: [`Alias ${index + 1}`],
    typeKey: 'CHARACTER',
    enumeratedFields: [],
  }));
  const locations = Array.from({ length: profile.locations }, (_, index) => ({
    id: `location-${index + 1}`,
    name: `Location ${index + 1}`,
    aliases: [],
    typeKey: 'PLACE',
    enumeratedFields: [],
  }));
  const entities = [...characters, ...locations];
  const mentions = characters.map((character, index) => ({
    documentId: documents[index % documents.length]!.id,
    entityId: character.id,
    roles: ['PRESENT'],
  }));
  const events = Array.from({ length: profile.events }, (_, index) => ({
    id: `event-${index + 1}`,
    title: `Event ${index + 1}`,
    sortValue: index + 1,
    documentId: documents[index % documents.length]!.id,
    roles: { [characters[index % characters.length]!.id]: 'PARTICIPANT' },
    narrativeMode: index % 37 === 0 ? 'FLASHBACK' as const : 'CANONICAL' as const,
  }));
  const threads = Array.from({ length: profile.threads }, (_, index) => ({
    id: `thread-${index + 1}`,
    name: `Thread ${index + 1}`,
    entityIds: [characters[index % characters.length]!.id],
  }));
  const context: ContinuityContext = { documents, entities, mentions, events, threads };
  const timelineEvents: TimelineEvent[] = events.map((event, index) => ({
    id: event.id,
    projectId,
    title: event.title,
    description: null,
    displayDate: null,
    sortValue: event.sortValue,
    durationValue: null,
    durationUnit: null,
    importance: 'NORMAL',
    locationEntityId: locations[index % locations.length]?.id ?? null,
    documentId: event.documentId,
    metadata: { narrativeMode: event.narrativeMode },
    createdAt: new Date(index),
    updatedAt: new Date(index),
  }));
  const snapshot: StoryCompilerSnapshot = {
    continuity: context,
    timelineEvents,
    timelineStates: [],
    timelineParticipations: [],
    narrativeFindings: [],
    reviewedDocumentIds: [],
    coverage: {
      continuity: true,
      timeline: true,
      revision: false,
      knowledge: false,
      aliases: true,
      pov: false,
      canon: false,
      causal: false,
      plot: false,
      promises: false,
      narrativeUnits: false,
    },
    sourceWarning: 'Synthetic validation corpus: free prose and advanced author annotations are intentionally absent.',
  };
  const annotationEffort = {
    documentEntityLinks: mentions.length,
    timelineAnchors: timelineEvents.length,
    eventParticipants: events.length,
    explicitFacts: 0,
    totalStructuredAnnotations: mentions.length + timelineEvents.length + events.length,
  };
  return { profile, context, snapshot, annotationEffort };
}

