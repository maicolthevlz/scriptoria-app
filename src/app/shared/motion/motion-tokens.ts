/**
 * Scriptoria's motion contract. Values live here rather than in individual
 * screens so a new sequence inherits the same weight, distance and rhythm.
 * CSS keeps the equivalent public custom properties in `theme/tokens.scss`.
 */
export const SCRIPTORIA_MOTION = {
  duration: {
    instant: 90,
    fast: 140,
    standard: 220,
    moderate: 280,
    slow: 360,
    ceremony: 560,
  },
  distance: {
    whisper: 4,
    subtle: 8,
    enter: 14,
    deep: 24,
  },
  stagger: {
    dashboard: 28,
    list: 42,
    collection: 56,
    streak: 68,
  },
  scale: {
    enter: 0.985,
    deep: 0.94,
    seal: 0.82,
    pulse: 1.045,
  },
  ease: {
    enter: 'outExpo',
    settle: 'outQuart',
    exit: 'inExpo',
    ambient: 'inOutSine',
  },
  spring: {
    settle: { stiffness: 210, damping: 24, mass: 0.82 },
    seal: { stiffness: 260, damping: 19, mass: 0.78 },
    press: { stiffness: 340, damping: 28, mass: 0.66 },
  },
  fragments: {
    normal: 5,
    milestone: 11,
    distance: 38,
  },
} as const;

export type ScriptoriaMotionDuration = keyof typeof SCRIPTORIA_MOTION.duration;
