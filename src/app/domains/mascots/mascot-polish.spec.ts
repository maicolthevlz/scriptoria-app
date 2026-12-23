import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * Polish cosmético de mascotas: solo integra lo existente (cue, badge con
 * tokens, animaciones del avatar). Nada de motores, assets ni sonidos nuevos.
 */
const ROOT = process.cwd();
const read = (...segments: string[]) => readFileSync(join(ROOT, ...segments), 'utf8');

const PAGE = 'src/app/domains/mascots/companions.page.ts';
const AVATAR = 'src/app/domains/mascots/mascot-avatar.component.ts';

describe('mascot cosmetics polish', () => {
  it('celebra equipar con el cue existente y sin tocar el motor de sonido', () => {
    const page = read(PAGE);
    expect(page).toContain(`this.sound.play('rewardUnlocked')`);
    // Solo al equipar de verdad: ni al quitar, ni si el servidor falla.
    expect(page).toContain('if (!remove)');
    expect(page).toContain('if (!await this.mascots.equipAccessory');
    expect(page).not.toContain('new Audio(');
    expect(page).not.toContain('AudioContext');
  });

  it('muestra el estado EQUIPADO con tokens, sin lógica nueva', () => {
    const page = read(PAGE);
    expect(page).toContain('equipped-badge');
    expect(page).toContain("tr('Equipado')");
    expect(page).toContain('var(--scr-primary)');
  });

  it('las microanimaciones del avatar solo usan transform/opacity', () => {
    const avatar = read(AVATAR);
    const keyframes = [...avatar.matchAll(/@keyframes\s+[\w-]+\s*\{([^{}]*(\{[^{}]*\}[^{}]*)*)\}/gu)]
      .map(match => match[0]);
    expect(keyframes.length).toBeGreaterThan(0);
    for (const block of keyframes) {
      expect(block).not.toMatch(/(?<![a-z-])(width|height|top|left|margin|padding)\s*:/u);
    }
  });

  it('respeta reduce motion en avatar y sala', () => {
    expect(read(AVATAR)).toContain('@media (prefers-reduced-motion: reduce)');
    expect(read(PAGE)).toContain('prefers-reduced-motion: reduce');
  });
});
