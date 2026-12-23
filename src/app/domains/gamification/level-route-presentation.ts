import {uiText} from '../../shared/i18n/ui-locale';
import type { RewardDefinition } from './gamification.models';
import type { ProgressionTitle } from './progression-access.service';
import { levelInkReward, progressionRewardsAt } from './progression-catalog';
import { officialAssetForReward, type OfficialItemAssetKey } from '../../shared/official-assets.catalog';

/** Read-only product projection. These groups never grant or revoke access. */
export const LEVEL_CATEGORIES = [
  { key: 'ALL', get label(){return uiText("Todas");}, icon: 'layers' },
  { key: 'WRITING', get label(){return uiText("Escritura");}, icon: 'feather' },
  { key: 'PRODUCTIVITY', get label(){return uiText("Productividad");}, icon: 'target' },
  { key: 'PERSONALIZATION', get label(){return uiText("Personalización");}, icon: 'palette' },
  { key: 'TOOLS', get label(){return uiText("Herramientas");}, icon: 'wand-sparkles' },
  { key: 'AI', get label(){return uiText('IA');}, icon: 'sparkles' },
  { key: 'MASCOTS', get label(){return uiText("Mascotas");}, icon: 'paw-print' },
  { key: 'AUDIO', get label(){return uiText("Audio");}, icon: 'music' },
  { key: 'INK', get label(){return uiText("Tinta");}, icon: 'droplet' },
] as const;
export type LevelCategory = typeof LEVEL_CATEGORIES[number]['key'];
export interface LevelRewardPreview {
  id: string; name: string; level: number; category: LevelCategory;
  asset: OfficialItemAssetKey; unlocked: boolean; rarity: string; ink?: number;
}
export const LEVEL_CHAPTERS = [
  { from: 1, to: 10, name: 'Primeras palabras' },
  { from: 11, to: 20, name: 'Encontrando tu voz' },
  { from: 21, to: 30, name: 'Construyendo mundos' },
  { from: 31, to: 40, name: 'Dominio del escritor' },
  { from: 41, to: 50, name: 'Maestría' },
] as const;

export function levelRewardCategory(reward: RewardDefinition): LevelCategory {
  if (reward.kind === 'MASCOT_ACCESSORY') return 'MASCOTS';
  if (reward.kind !== 'FEATURE') return 'PERSONALIZATION';
  const feature = reward.config['feature'];
  if (feature === 'GEMINI') return 'AI';
  if (typeof reward.config['sound'] === 'string' || feature === 'AMBIENCE') return 'AUDIO';
  if (reward.config['group'] === 'Productividad' || ['SPRINT_ROOMS', 'FOCUS_MODE', 'WEEKLY_GOALS', 'SCOPED_GOALS', 'SESSION_TIMEBOX', 'WEEKLY_PLANNER', 'WRITING_SCHEDULE', 'FOCUS_PRESETS'].includes(String(feature))) return 'PRODUCTIVITY';
  if (['Inspiración', 'Escritura', 'Lectura'].includes(String(reward.config['group'])) || ['NAMES', 'TYPEWRITER_MODE', 'READER_MODE', 'SCENE_CARDS', 'RHYTHM'].includes(String(feature))) return 'WRITING';
  return 'TOOLS';
}

export function projectLevelRoute(definitions: readonly RewardDefinition[], owned: ReadonlySet<string>, titles: readonly ProgressionTitle[], currentLevel: number) {
  const level = Math.max(1, Math.min(50, Math.trunc(currentLevel) || 1));
  return Array.from({ length: 50 }, (_, i) => {
    const value = i + 1;
    const rewards: LevelRewardPreview[] = progressionRewardsAt(value, definitions).map(reward => ({
      id: reward.id, name: reward.name, level: value, category: levelRewardCategory(reward),
      asset: officialAssetForReward(reward), unlocked: owned.has(reward.id), rarity: reward.rarity,
    }));
    rewards.push(...titles.filter(title => title.level === value).map(title => ({
      id: `title:${title.id}`, name: title.name, level: value, category: 'WRITING' as const,
      asset: 'bookmark' as const, unlocked: title.unlocked, rarity: 'TITLE',
    })));
    rewards.push({ id: `ink:${value}`, name: `${levelInkReward(value)} Tinta`, level: value,
      category: 'INK', asset: 'ink-drop', unlocked: false, rarity: 'INK', ink: levelInkReward(value) });
    return { level: value, current: value === level, reached: value <= level, completed: value < level,
      milestone: value % 5 === 0, rewards };
  });
}

export function nextLevelReward(route: ReturnType<typeof projectLevelRoute>, currentLevel: number): LevelRewardPreview | null {
  const future = route.filter(step => step.level > currentLevel);
  return future.flatMap(step => step.rewards).find(reward => reward.category !== 'INK' && !reward.unlocked)
    ?? future[0]?.rewards.find(reward => reward.category === 'INK') ?? null;
}
