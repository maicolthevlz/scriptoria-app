import { describe, expect, it } from 'vitest';
import { LEVEL_CHAPTERS, levelRewardCategory, nextLevelReward, projectLevelRoute } from './level-route-presentation';
import type { RewardDefinition } from './gamification.models';
import { levelInkReward } from './progression-catalog';
const reward = (id: string, level: number, patch: Partial<RewardDefinition> = {}): RewardDefinition => ({
  id, key: id, name: id, description: '', kind: 'FEATURE', icon: 'book', rarity: 'RARE',
  unlockRule: 'LEVEL', unlockValue: level, unlockAchievementKey: null, config: {feature:'NAMES'},
  origin: 'LEVEL', requirement: null, isPermanent: true, availableFrom: null, availableUntil: null,
  sortOrder: level, previewAssetKey: null, ...patch,
});
describe('read-only premium level route', () => {
  it('has exactly 50 levels and five ten-level chapters', () => {
    const steps = projectLevelRoute([], new Set(), [], 8);
    expect(steps).toHaveLength(50);
    expect(LEVEL_CHAPTERS.flatMap(item=>Array.from({length:10},(_,i)=>item.from+i))).toEqual(steps.map(step=>step.level));
  });
  it('highlights one current level and ten existing milestones', () => {
    const steps = projectLevelRoute([], new Set(), [], 23);
    expect(steps.filter(step=>step.current).map(step=>step.level)).toEqual([23]);
    expect(steps.filter(step=>step.milestone).map(step=>step.level)).toEqual([5,10,15,20,25,30,35,40,45,50]);
    expect(steps[23].reached).toBe(false);
    expect(steps[21].completed).toBe(true);
  });
  it('does not turn the level number into ownership', () => {
    const steps=projectLevelRoute([reward('not-granted',5)],new Set(),[],20);
    expect(steps[4].rewards.find(item=>item.id==='not-granted')?.unlocked).toBe(false);
  });
  it('keeps a purchased future reward owned without unlocking its level', () => {
    const steps=projectLevelRoute([reward('purchased',40)],new Set(['purchased']),[],8);
    expect(steps[39].reached).toBe(false);
    expect(steps[39].rewards.find(item=>item.id==='purchased')?.unlocked).toBe(true);
  });
  it('reuses the existing Tinta amounts without asserting a ledger receipt', () => {
    for(const step of projectLevelRoute([],new Set(),[],50)) {
      expect(step.rewards[0].ink).toBe(levelInkReward(step.level));
      expect(step.rewards[0].unlocked).toBe(false);
    }
  });
  it('only projects real LEVEL rewards and real titles', () => {
    const rows=[reward('level',5),reward('premium',5,{unlockRule:'PREMIUM',origin:'PREMIUM'}),reward('ad',5,{unlockRule:'REWARDED_ADS'})];
    const steps=projectLevelRoute(rows,new Set(['level']),[{id:'a',name:'Autor',level:5,unlocked:false}],5);
    expect(steps[4].rewards.map(item=>item.id)).toEqual(['level','title:a','ink:5']);
    expect(steps[4].rewards[1].unlocked).toBe(false);
  });
  it.each([
    ['AI',{config:{feature:'GEMINI'}}],['AUDIO',{config:{sound:'rain'}}],
    ['MASCOTS',{kind:'MASCOT_ACCESSORY'}],['PERSONALIZATION',{kind:'THEME'}],
    ['PRODUCTIVITY',{config:{feature:'SCOPED_GOALS'}}],['WRITING',{config:{feature:'NAMES'}}],
    ['TOOLS',{config:{feature:'LEXICAL_INDEX'}}],
  ] as const)('classifies %s without changing requirements', (category,patch) => {
    const value=reward('id',5,patch as Partial<RewardDefinition>);
    expect(levelRewardCategory(value)).toBe(category);
    expect(value.unlockValue).toBe(5);
  });
  it('selects the next unowned item, skipping items bought ahead of time', () => {
    const steps=projectLevelRoute([reward('owned',9),reward('next',10)],new Set(['owned']),[],8);
    expect(nextLevelReward(steps,8)?.id).toBe('next');
    expect(nextLevelReward(steps,50)).toBeNull();
  });
  it('uses the next Tinta milestone when no other reward is available', () => {
    expect(nextLevelReward(projectLevelRoute([],new Set(),[],49),49)?.id).toBe('ink:50');
  });
  it('does not mutate reward, title or ownership data', () => {
    const rows=[Object.freeze(reward('entry',8))],owned=new Set(['entry']),titles=[Object.freeze({id:'a',name:'Autor',level:8,unlocked:true})];
    const before=JSON.stringify({rows,titles});projectLevelRoute(rows,owned,titles,8);
    expect(JSON.stringify({rows,titles})).toBe(before);expect([...owned]).toEqual(['entry']);
  });
});
