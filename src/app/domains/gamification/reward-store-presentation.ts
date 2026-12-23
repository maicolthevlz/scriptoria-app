import { RewardDefinition } from './gamification.models';
import { tintaStoreRewards } from './progression-catalog';
import { rewardCollectionCategory } from './reward-discovery';

/** Visibility is not purchase eligibility. Exclusive cosmetics remain manageable. */
export function manageableStoreRewards(
  definitions: readonly RewardDefinition[], owned: ReadonlySet<string>, now = Date.now(),
): RewardDefinition[] {
  const purchasable = new Set(tintaStoreRewards(definitions, owned, now).map(reward => reward.id));
  const rows = definitions.filter(reward => {
    const from = reward.availableFrom ? Date.parse(reward.availableFrom) : -Infinity;
    const until = reward.availableUntil ? Date.parse(reward.availableUntil) : Infinity;
    if (Number.isNaN(from) || Number.isNaN(until) || from > now || until <= now) return false;
    return purchasable.has(reward.id);
  }).sort((a, b) => Number(owned.has(b.id)) - Number(owned.has(a.id))
    || a.sortOrder - b.sortOrder || a.key.localeCompare(b.key));
  const seen = new Set<string>();
  const unique=rows.filter(reward => {
    const token = reward.config['token'];
    const key = reward.kind === 'PROFILE_BACKGROUND' && typeof token === 'string' && token
      ? `background:${token}` : reward.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  // Pagination belongs to the view, after category filtering. A global daily
  // slice hid entire categories and made the catalogue look incomplete.
  const order=['THEME','PROFILE_BACKGROUND','PROFILE_FRAME','CARD_BACKGROUND','ICON','FONT','MASCOT_ACCESSORY','FEATURE','SOUND','WRITER_STYLE','BADGE','TITLE'];
  const groups=new Map<string,RewardDefinition[]>();
  for(const reward of unique){const kind=rewardCollectionCategory(reward);const group=groups.get(kind)??[];group.push(reward);groups.set(kind,group);}
  const categories=[...order,...[...groups.keys()].filter(kind=>!order.includes(kind))];
  const result:RewardDefinition[]=[];
  for(let i=0;result.length<unique.length;i++)for(const kind of categories){const reward=groups.get(kind)?.[i];if(reward)result.push(reward);}
  return result;
}
