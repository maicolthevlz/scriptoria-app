import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const source = readFileSync(resolve(ROOT, 'src/app/domains/gamification/reward-vault.component.ts'), 'utf8');
const page = readFileSync(resolve(ROOT, 'src/app/domains/gamification/rewards-vault.page.ts'), 'utf8');
const profile = readFileSync(resolve(ROOT, 'src/app/domains/gamification/gamification-profile.page.ts'), 'utf8');

describe('reward vault visual integration', () => {
  it('keeps the server-verified roulette visible before the selected reward grid', () => {
    const wheel = source.indexOf('<section class="rewarded-wheel"');
    const rewardGrid = source.indexOf('<div class="reward-grid"');
    expect(wheel).toBeGreaterThan(-1);
    expect(rewardGrid).toBeGreaterThan(wheel);
    expect(source).toContain('Un anuncio completado · un giro');
    expect(source).toContain("service.wheelCredits() > 0 || entitlements.isSupporter() ? tr('Girar ahora') : tr('Ver anuncio y girar')");
    expect(source).toContain("showOdds() ? tr('Ocultar probabilidades') : tr('Ver probabilidades')");
  });

  it('routes to the vault component containing the roulette panel', () => {
    expect(page).toContain('<app-reward-vault [initialView]="activeView()" (viewChanged)="changeView($event)" />');
    expect(page).toContain("queryParamMap.get('vista') === 'tienda'");
  });

  it('uses dedicated reward-badge PNGs instead of the generic reward token', () => {
    expect(source).toContain('badgeAsset(reward); as badge');
    expect(source).toContain('<app-badge-asset [badgeKey]="badge.key"');
    expect(profile).toContain('<app-badge-asset [badgeKey]="badge.key"');
    expect(profile).not.toContain('/assets/scriptoria/achievements/achievement-insignia.png');
  });
});
