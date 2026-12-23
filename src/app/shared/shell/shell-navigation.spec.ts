import { describe, expect, it } from 'vitest';

import {
  GLOBAL_DESTINATIONS,
  MOBILE_TABS,
  PROJECT_SUPPORT_DESTINATIONS,
  activeKeyForUrl,
} from './shell-navigation';
import { SCRIPTORIA_GLYPHS } from '../icons/scriptoria-glyphs';

describe('mascot shell navigation', () => {
  it('opens the Tinta store from the journey with its own real glyph', () => {
    const store = GLOBAL_DESTINATIONS.flatMap(group => group.items).find(item => item.key === 'store');
    expect(store).toEqual({ key: 'store', label: 'Tienda', icon: 'scr-shop', route: ['/recompensas'], queryParams: { vista: 'tienda' } });
    expect(SCRIPTORIA_GLYPHS['scr-shop'].paths.length).toBeGreaterThan(0);
    expect(SCRIPTORIA_GLYPHS['scr-shop']).not.toEqual(SCRIPTORIA_GLYPHS['scr-reward']);
  });

  it('keeps collection and store active states distinct on the same route', () => {
    expect(activeKeyForUrl(['recompensas'], { vista: 'tienda' })).toBe('store');
    expect(activeKeyForUrl(['recompensas'], {})).toBe('rewards');
    expect(activeKeyForUrl(['recompensas'], { vista: 'niveles' })).toBe('rewards');
  });
  it('keeps Luma and Folio reachable from the global journey', () => {
    const destinations = GLOBAL_DESTINATIONS.flatMap(group => group.items);
    expect(destinations).toContainEqual(expect.objectContaining({
      key: 'mascots',
      route: ['/mascotas'],
    }));
    expect(activeKeyForUrl(['mascotas'], {})).toBe('mascots');
  });

  it('does not overcrowd the five-slot mobile writing navigation', () => {
    expect(MOBILE_TABS).toHaveLength(5);
    expect(MOBILE_TABS.some(destination => destination.key === 'mascots')).toBe(false);
  });

  it('keeps Story Cards inside the project context', () => {
    expect(PROJECT_SUPPORT_DESTINATIONS).toContainEqual(expect.objectContaining({
      key: 'story-cards',
      route: ['story-cards'],
    }));
    expect(activeKeyForUrl(['projects', 'project-1', 'story-cards'], {})).toBe('story-cards');
  });
});
