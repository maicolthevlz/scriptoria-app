import type { SoundCue } from '../../sound/sound-design';
import type { BrandPiece } from './brand-animation.policy';

export type AnimationAuditState = 'IMPLEMENTED' | 'PARTIAL' | 'UNUSED_ASSET' | 'PLACEHOLDER' | 'BROKEN';

export interface BrandAnimationRegistration {
  readonly event: BrandPiece;
  readonly sourceAssets: readonly string[];
  readonly implementation: string;
  readonly status: AnimationAuditState;
  readonly overlay: boolean;
  readonly skippable: boolean;
  readonly sound?: SoundCue;
}

/**
 * Inventario ejecutable de Claude Design.
 *
 * No agenda ni renderiza nada: esa responsabilidad sigue perteneciendo al
 * BrandOrchestratorService. El registro evita que evento, pieza y sonido se
 * desalineen y hace posible auditar cada diseño original con una prueba pura.
 */
export const BRAND_ANIMATION_REGISTRY: Readonly<Record<BrandPiece, BrandAnimationRegistration>> = {
  FIRST_TIME: registration('FIRST_TIME', ['scriptoria-libro.jsx'], 'first-time-book.component.ts'),
  WELCOME_INTRO: registration('WELCOME_INTRO', ['scriptoria-intro.jsx'], 'welcome-intro.component.ts'),
  SESSION_END: registration('SESSION_END', ['scriptoria-cierre.jsx'], 'session-end-fold.component.ts', 'sessionEnd'),
  STREAK_GROW: registration('STREAK_GROW', ['scriptoria-racha.jsx'], 'streak-candle.component.ts', 'streak', false),
  LEVEL_UP: registration('LEVEL_UP', ['scriptoria-nivel.jsx'], 'brand-overlay.component.ts', 'levelUp'),
  ACHIEVEMENT_UNLOCK: registration('ACHIEVEMENT_UNLOCK', ['scriptoria-logro.jsx', 'scriptoria-logro2.jsx'], 'brand-celebration.component.ts', 'achievementUnlocked'),
  PREMIUM_UNLOCKED: registration('PREMIUM_UNLOCKED', ['scriptoria-premium.jsx', 'scriptoria-premium2.jsx'], 'brand-celebration.component.ts', 'premiumUnlocked'),
  FIRST_CHARACTER: registration('FIRST_CHARACTER', ['scriptoria-personaje.jsx'], 'brand-celebration.component.ts', 'firstCharacter'),
  LEGENDARY_WRITER: registration('LEGENDARY_WRITER', ['scriptoria-legendario.jsx'], 'brand-celebration.component.ts', 'legendaryWriter'),
  RANKS_GALLERY: registration('RANKS_GALLERY', ['scriptoria-rangos.jsx'], 'brand-celebration.component.ts'),
  ANNIVERSARY: registration('ANNIVERSARY', ['scriptoria-aniversario.jsx'], 'brand-celebration.component.ts'),
};

/** Original design/source files retained for provenance; Angular owns runtime playback. */
export const CLAUDE_DESIGN_SOURCE_FILES = [
  'animations-v3.jsx',
  'tweaks-panel.jsx',
] as const;

/** @deprecated These files are not loaded by the app; use CLAUDE_DESIGN_SOURCE_FILES. */
export const CLAUDE_RUNTIME_ASSETS = CLAUDE_DESIGN_SOURCE_FILES;

export function animationFor(event: BrandPiece): BrandAnimationRegistration {
  return BRAND_ANIMATION_REGISTRY[event];
}

function registration(
  event: BrandPiece,
  files: readonly string[],
  implementation: string,
  sound?: SoundCue,
  overlay = true,
): BrandAnimationRegistration {
  return {
    event,
    // Identificadores de procedencia, no rutas de carga. Las implementaciones
    // viven íntegramente dentro de Scriptoria y nunca consultan el archivo externo.
    sourceAssets: files,
    implementation,
    status: 'IMPLEMENTED',
    overlay,
    skippable: overlay,
    ...(sound ? { sound } : {}),
  };
}
