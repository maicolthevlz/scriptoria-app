import { describe, expect, it } from 'vitest';
import { resolvePushNavigation } from './push-notifications.service';

const PROJECT_ID = '22222222-2222-4222-8222-222222222222';
const DOCUMENT_ID = '33333333-3333-4333-8333-333333333333';

describe('push notification navigation', () => {
  it('maps every supported notification family to an internal route', () => {
    expect(resolvePushNavigation({ type: 'daily_challenge' })).toMatchObject({ url: '/gamification/goals' });
    expect(resolvePushNavigation({ type: 'streak' })).toMatchObject({ url: '/gamification/streaks' });
    expect(resolvePushNavigation({ notification_type: 'objectives' })).toMatchObject({ url: '/gamification/goals' });
    expect(resolvePushNavigation({ type: 'reward' })).toMatchObject({ url: '/recompensas' });
    expect(resolvePushNavigation({ type: 'backup' })).toMatchObject({ url: '/settings' });
    expect(resolvePushNavigation({ type: 'account' })).toMatchObject({ url: '/settings' });
  });

  it('routes Writing Intelligence to its document when its private IDs are valid', () => {
    expect(resolvePushNavigation({
      type: 'writing intelligence ready',
      project_id: PROJECT_ID,
      document_id: DOCUMENT_ID,
    })).toEqual({
      type: 'writing_intelligence_ready',
      url: `/projects/${PROJECT_ID}/documents/${DOCUMENT_ID}`,
    });
  });

  it('never accepts arbitrary URLs or malformed routes from notification data', () => {
    expect(resolvePushNavigation({ type: 'writing_intelligence_ready', projectId: 'not-a-project' }))
      .toEqual({ type: 'writing_intelligence_ready', url: '/home' });
    expect(resolvePushNavigation({ type: 'https://outside.example', url: 'https://outside.example' })).toBeNull();
    expect(resolvePushNavigation(null)).toBeNull();
  });
});
