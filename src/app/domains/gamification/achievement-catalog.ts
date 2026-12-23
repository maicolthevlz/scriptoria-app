import {uiText} from '../../shared/i18n/ui-locale';
import {
  AchievementCategory,
  AchievementDefinition,
  TitleDefinition,
} from './gamification.models';

export interface AchievementCheckResult {
  unlocked: AchievementDefinition[];
  xpEarned: number;
}

export interface ConditionCheck {
  conditionType: string;
  currentValue: number;
  targetValue: number;
  achievementKey: string;
}

export const ACHIEVEMENT_CATEGORIES: {
  key: AchievementCategory;
  name: string;
  description: string;
  icon: string;
  color: string;
}[] = [
  // Colours are semantic tokens, not raw hex: these were `#5bff9a`-style
  // literals that ignored the theme entirely and clashed with the palette.
  // Icons use Scriptoria's own domain glyphs where one exists.
  { key: 'WRITING', name: 'Escritura', get description(){return uiText("Logros de escritura y palabras.");}, icon: 'scr-chapter', color: 'var(--scr-accent)' },
  { key: 'CHARACTERS', name: 'Personajes', get description(){return uiText("Creación y desarrollo de personajes.");}, icon: 'scr-character', color: 'var(--scr-lavender)' },
  { key: 'WORLDBUILDING', name: 'Worldbuilding', get description(){return uiText("Construcción de mundos y lugares.");}, icon: 'scr-place', color: 'var(--scr-success)' },
  { key: 'CONSISTENCY', name: 'Consistencia', get description(){return uiText("Rachas y constancia.");}, icon: 'flame', color: 'var(--scr-warning)' },
  { key: 'PRODUCTIVITY', name: 'Productividad', get description(){return uiText("Creación de contenido.");}, icon: 'scr-scene', color: 'var(--scr-info)' },
  { key: 'PROJECTS', name: 'Proyectos', get description(){return uiText("Gestión de proyectos.");}, icon: 'scr-project', color: 'var(--scr-accent-quiet)' },
  { key: 'SECRET', name: 'Secretos', get description(){return uiText("Logros ocultos por descubrir.");}, icon: 'lock', color: 'var(--scr-text-muted)' },
  { key: 'SPECIAL', name: 'Especiales', get description(){return uiText("Logros extraordinarios.");}, icon: 'scr-achievement', color: 'var(--scr-gold)' },
];

export function checkAchievementConditions(
  achievements: AchievementDefinition[],
  userStats: {
    totalWords: number;
    totalCharacters: number;
    totalLocations: number;
    totalDocuments: number;
    totalScenes: number;
    totalProjects: number;
    totalWorlds: number;
    totalIdeas: number;
    totalStoryThreads: number;
    totalObjects: number;
    totalMedia: number;
    currentStreak: number;
    projectsCompleted: number;
    worldbuildingEntities: number;
  },
  unlockedKeys: Set<string>,
  additionalConditions: Map<string, boolean>,
): AchievementDefinition[] {
  const newlyUnlocked: AchievementDefinition[] = [];

  const conditions: Record<string, number> = {
    words_written: userStats.totalWords,
    characters_created: userStats.totalCharacters,
    locations_created: userStats.totalLocations,
    documents_created: userStats.totalDocuments,
    scenes_created: userStats.totalScenes,
    projects_created: userStats.totalProjects,
    worlds_created: userStats.totalWorlds,
    ideas_created: userStats.totalIdeas,
    streak_days: userStats.currentStreak,
    story_threads_created: userStats.totalStoryThreads,
    objects_created: userStats.totalObjects,
    media_uploaded: userStats.totalMedia,
    projects_completed: userStats.projectsCompleted,
    total_characters: userStats.totalCharacters,
    worldbuilding_entities: userStats.worldbuildingEntities,
  };

  for (const achievement of achievements) {
    if (unlockedKeys.has(achievement.key)) continue;

    if (achievement.conditionType.startsWith('secret_') || achievement.conditionType.startsWith('special_')) {
      if (additionalConditions.get(achievement.conditionType) === true) {
        newlyUnlocked.push(achievement);
      }
      continue;
    }

    const currentValue = conditions[achievement.conditionType] ?? 0;
    if (currentValue >= achievement.conditionValue) {
      newlyUnlocked.push(achievement);
    }
  }

  return newlyUnlocked;
}