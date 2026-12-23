/**
 * Catálogo único para las ilustraciones editoriales de Scriptoria.
 *
 * Configura aquí las URL definitivas. Una URL vacía conserva el fallback CSS
 * de cada pantalla y no inicia ninguna petición de red.
 */
export type VisualAssetKey =
  | 'splashHero'
  | 'welcomeHero'
  | 'homeHero'
  | 'homeStreakAtmosphere'
  | 'homeGoalsAtmosphere'
  | 'homeWeekAtmosphere'
  | 'homeReviewAtmosphere'
  | 'homeAchievementsAtmosphere'
  | 'homeCollectionAtmosphere'
  | 'streakSeal'
  | 'wizardCover'
  | 'projectFallback'
  | 'projectLibraryAtmosphere'
  | 'projectFeaturedAtmosphere'
  | 'characterPortraitFallback'
  | 'charactersStudioHero'
  | 'characterDossierAtmosphere'
  | 'worldStudioHero'
  | 'worldAtlasAtmosphere'
  | 'mediaStudioHero'
  | 'gamificationHero'
  | 'goalsRitualAtmosphere'
  | 'statsConstellationAtmosphere'
  | 'achievementsChamberAtmosphere'
  | 'rewardsVaultAtmosphere'
  | 'profileHero'
  | 'profileCosmeticsAtmosphere'
  | 'revisionObservatoryAtmosphere'
  | 'writerPortalAtmosphere'
  | 'emptyProjects'
  | 'emptyCharacters'
  | 'emptyDocuments'
  | 'emptyWorldbuilding'
  | 'emptyMedia'
  | 'stateOffline'
  | 'offlineLanternAtmosphere'
  | 'ideasSparkAtmosphere'
  | 'plotWeaveAtmosphere'
  | 'timelineChronicleAtmosphere'
  | 'mangaStudioAtmosphere'
  | 'connectionsObservatoryAtmosphere';

export interface VisualAssetDefinition {
  readonly url: string;
  readonly alt: string;
  readonly objectPosition: string;
  readonly width: number;
  readonly height: number;
}

const ASSET_ROOT = '/assets/scriptoria';

export const VISUAL_ASSETS: Readonly<Record<VisualAssetKey, VisualAssetDefinition>> = {
  splashHero: portrait('scriptoria-welcome-hero-v1.webp', '', 'center 64%'),
  welcomeHero: portrait(
    'scriptoria-welcome-hero-v1.webp',
    'Un libro abierto ilumina una estrella guía sobre un mundo fantástico.',
    'center 67%',
  ),
  homeHero: landscape(
    'home-writing-hero-v1.webp',
    'Un manuscrito abierto bajo una constelación violeta.',
    'center right',
  ),
  homeStreakAtmosphere: landscape(
    'home-streak-constellation-v1.webp',
    'Una pluma violeta y siete luces doradas marcan la constancia de escritura.',
    'center right',
  ),
  homeGoalsAtmosphere: landscape(
    'home-goals-codex-v1.webp',
    'Un códice iluminado reúne los objetivos del día.',
    'center right',
  ),
  homeWeekAtmosphere: landscape(
    'home-weekly-orbit-v1.webp',
    'Un astrolabio y siete estrellas trazan el ritmo semanal.',
    'center right',
  ),
  homeReviewAtmosphere: landscape(
    'home-review-lantern-v1.webp',
    'Un farol cuida un manuscrito listo para revisión.',
    'center right',
  ),
  homeAchievementsAtmosphere: landscape(
    'home-achievement-seals-v1.webp',
    'Sellos celestes guardan los logros del escritor.',
    'center right',
  ),
  homeCollectionAtmosphere: landscape(
    'home-collection-vault-v1.webp',
    'Una vitrina oscura contiene cosméticos narrativos coleccionables.',
    'center right',
  ),
  streakSeal: square(
    'streak-seal-v1.webp',
    'Emblema de racha: una pluma violeta rodeada por siete estrellas.',
    'center',
  ),
  wizardCover: portrait('scriptoria-welcome-hero-v1.webp', '', 'center 68%'),
  projectFallback: portrait('project-featured-portal-v1.webp', '', 'center 52%'),
  projectLibraryAtmosphere: landscape(
    'project-library-atmosphere-v2.webp',
    'Un manuscrito abierto conduce hacia un castillo bajo la luna.',
    'center',
  ),
  projectFeaturedAtmosphere: portrait(
    'project-featured-portal-v1.webp',
    'Un libro en blanco abre un portal de constelaciones.',
    'center 48%',
  ),
  characterPortraitFallback: square(
    'character-portrait-fallback-v1.jpg',
    '',
    'center 35%',
  ),
  charactersStudioHero: landscape(
    'characters-atelier-v1.webp',
    'Marcos vacíos enlazados por un hilo violeta en un atelier nocturno.',
    'center right',
  ),
  characterDossierAtmosphere: landscape(
    'character-dossier-v1.webp',
    'Un dossier sellado espera revelar la historia de un personaje.',
    'center right',
  ),
  worldStudioHero: landscape('worldbuilding-studio-v2.webp', '', 'center right'),
  worldAtlasAtmosphere: landscape(
    'worldbuilding-atlas-v2.webp',
    'Un atlas iluminado abre un mundo de bosques y ruinas nocturnas.',
    'center',
  ),
  mediaStudioHero: landscape('home-writing-hero-v1.webp', '', 'center right'),
  gamificationHero: landscape('gamification-hero-v1.webp', '', 'center right'),
  goalsRitualAtmosphere: landscape('goals-ritual-v1.webp', '', 'center right'),
  statsConstellationAtmosphere: landscape('stats-constellation-v1.webp', '', 'center right'),
  achievementsChamberAtmosphere: landscape('achievements-chamber-v1.webp', '', 'center right'),
  rewardsVaultAtmosphere: landscape(
    'rewards-vault-v2.webp',
    'Una pluma de cristal violeta sobre un libro abierto.',
    'center right',
  ),
  profileHero: landscape('profile-astral-v1.webp', '', 'center right'),
  profileCosmeticsAtmosphere: square('profile-cosmetics-v1.webp', '', 'center'),
  revisionObservatoryAtmosphere: landscape('revision-observatory-v1.webp', '', 'center right'),
  writerPortalAtmosphere: landscape('writer-portal-v1.webp', '', 'center right'),
  emptyProjects: square(
    'projects-empty-portal-v1.webp',
    'Un cristal violeta espera convertirse en una nueva historia.',
    'center',
  ),
  emptyCharacters: square(
    'characters-empty-cartouche-v1.webp',
    'La silueta de un personaje aún por descubrir.',
    'center',
  ),
  emptyDocuments: square(
    'empty-documents-v1.webp',
    'Un libro en blanco espera su primer capítulo.',
    'center',
  ),
  emptyWorldbuilding: square('worldbuilding-empty-atlas-v1.webp', '', 'center'),
  emptyMedia: square('empty-documents-v1.webp', '', 'center'),
  stateOffline: square(
    'state-offline-v1.webp',
    'Un mundo narrativo espera recuperar la conexión.',
    'center',
  ),
  offlineLanternAtmosphere: square(
    'offline-lantern-v2.jpg',
    'Un farol aguarda la recuperación de la conexión en una biblioteca nocturna.',
    'center',
  ),
  ideasSparkAtmosphere: square(
    'ideas-spark-v1.jpg',
    'Una tinta violeta convierte una nota en una constelación de ideas.',
    'center',
  ),
  plotWeaveAtmosphere: landscape(
    'plot-weave-v1.jpg',
    'Hilos violetas enlazan notas de una trama narrativa.',
    'center',
  ),
  timelineChronicleAtmosphere: landscape(
    'timeline-chronicle-v1.jpg',
    'Un pergamino cronológico enlaza los momentos de una historia.',
    'center',
  ),
  mangaStudioAtmosphere: landscape(
    'manga-studio-v1.jpg',
    'Un escritorio de dibujo espera la primera viñeta.',
    'center',
  ),
  connectionsObservatoryAtmosphere: square(
    'connections-observatory-v1.jpg',
    'Un astrolabio enlaza constelaciones de un mundo narrativo.',
    'center',
  ),
};

function portrait(
  fileName: string,
  alt: string,
  objectPosition: string,
): VisualAssetDefinition {
  return {
    url: `${ASSET_ROOT}/${fileName}`,
    alt,
    objectPosition,
    width: 900,
    height: 1350,
  };
}

function landscape(
  fileName: string,
  alt: string,
  objectPosition: string,
): VisualAssetDefinition {
  return {
    url: `${ASSET_ROOT}/${fileName}`,
    alt,
    objectPosition,
    width: 1600,
    height: 720,
  };
}

function square(
  fileName: string,
  alt: string,
  objectPosition: string,
): VisualAssetDefinition {
  return {
    url: `${ASSET_ROOT}/${fileName}`,
    alt,
    objectPosition,
    width: 640,
    height: 640,
  };
}
