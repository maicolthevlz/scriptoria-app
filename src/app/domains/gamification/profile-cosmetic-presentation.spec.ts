import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const root = process.cwd();
const read = (...path: string[]) => readFileSync(join(root, ...path), 'utf8');

const avatar = read('src', 'app', 'shared', 'components', 'profile-avatar.component.ts');
const profile = read('src', 'app', 'domains', 'gamification', 'gamification-profile.page.ts');
const atmosphere = read('src', 'theme', 'atmosphere.scss');
const app = read('src', 'app', 'app.component.ts');
const ambient = read('src', 'app', 'shared', 'motion', 'brand', 'ambient-layer.component.ts');
const vault = read('src', 'app', 'domains', 'gamification', 'reward-vault.component.ts');
const settings = read('src', 'app', 'domains', 'settings', 'settings.page.ts');
const cardBackground = read('src', 'app', 'shared', 'components', 'profile-card-background.component.ts');
const selection = read('src', 'app', 'shared', 'profile-card-background-selection.service.ts');
const picker = read('src', 'app', 'shared', 'components', 'profile-card-background-picker.component.ts');

describe('profile cosmetic presentation', () => {
  it('uses the prominent avatar treatment in the profile hero only', () => {
    expect(profile).toContain('[size]="104"');
    expect(profile).toContain('[prominent]="true"');
    expect(avatar).toContain("[class.is-prominent]=\"prominent()\"");
    expect(avatar).toContain('background-size: 116%');
    expect(avatar).toContain('frame.is-prominent .frame-art');
  });

  it('keeps equipped global backgrounds visible through normal Ionic routes', () => {
    expect(atmosphere).toContain("html[data-profile-background]:not([data-profile-background='default'])");
    expect(atmosphere).toContain('--background: transparent !important;');
  });

  it('initializes the equipped scene at app startup and keeps particles on dense routes', () => {
    expect(app).toContain('this.personalization.initialize()');
    expect(app).toContain('--ion-background-color: transparent;');
    expect(app).toContain('app-shell {');
    expect(app).toContain('z-index: 1;');
    expect(ambient).toContain("contentSafety() !== 'reading'");
    expect(ambient).toContain('const DETAIL_COUNT = 52');
    expect(ambient).toContain(".scene[data-content-safety='dense'] .details{opacity:");
    expect(ambient).toContain('[attr.data-background]="scene.visualToken"');
    expect(ambient).toContain("[data-particle-preset='light-rain']");
    expect(ambient).toContain('@keyframes light-rain-fall');
    expect(ambient).toContain("[data-particle-preset='neon-rain']");
    expect(ambient).toContain("[data-particle-preset='shooting-stars']");
    expect(ambient).toContain("[data-particle-preset='ink-dust']");
    expect(ambient).toContain("[data-particle-preset='ash-fall']");
    expect(ambient).toContain("[data-particle-preset='living-leaves']");
    expect(ambient).toContain("[data-particle-preset='ambient'] .details i");
    expect(ambient).toContain("data-reward-theme-premium='true'");
  });

  it('renders independently selected cover art only on the full profile hero', () => {
    expect(profile).toContain('<app-profile-card-background />');
    expect(profile).toContain('<app-profile-card-background-picker />');
    expect(settings).not.toContain('<app-profile-card-background />');
    expect(vault).toContain('cardBackgroundAsset(reward)');
    expect(vault).toContain('card-background-preview-image');
    expect(vault).toContain("kind: 'CARD_BACKGROUND', get label(){return uiText(\"Tarjetas\");}");
    expect(vault).toContain('selectedKind() === cardBackgroundKind');
    expect(vault).toContain('<app-profile-card-background-picker />');
    expect(cardBackground).toContain('object-fit:cover');
    expect(cardBackground).toContain('card-background-overlay');
    expect(cardBackground).not.toContain('RewardPersonalizationService');
    expect(cardBackground).not.toContain('PROFILE_BACKGROUND');
    expect(selection).toContain("scriptoria.profile-card-background.v1");
    expect(selection).not.toContain('RewardPersonalizationService');
    expect(picker).toContain('backgrounds = computed(() => CARD_BACKGROUND_ASSETS.filter(background => isHalloweenAssetAvailable(background.event)');
    expect(picker).toContain('[disabled]="!isUnlocked(background.id)"');
    expect(picker).toContain("reward.config['cardBackgroundId']===id");
    expect(picker).toContain('selection.equip(background.id)');
  });
});
