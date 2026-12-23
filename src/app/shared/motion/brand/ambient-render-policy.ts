import type { ImageQualityPreference } from '../../../domains/settings/global-settings.models';

export interface AmbientDeviceProfile {
  readonly viewportWidth: number;
  readonly hardwareConcurrency: number | null;
  readonly deviceMemoryGb: number | null;
  readonly coarsePointer: boolean;
  readonly devicePixelRatio: number;
}

const QUALITY_RANK: Readonly<Record<ImageQualityPreference, number>> = {
  economy: 0,
  balanced: 1,
  high: 2,
};

const QUALITY_BY_RANK: readonly ImageQualityPreference[] = ['economy', 'balanced', 'high'];

/** Reads only stable device hints; the renderer never polls them per frame. */
export function readAmbientDeviceProfile(): AmbientDeviceProfile {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      viewportWidth: 1280,
      hardwareConcurrency: null,
      deviceMemoryGb: null,
      coarsePointer: false,
      devicePixelRatio: 1,
    };
  }

  const nav = navigator as Navigator & { deviceMemory?: number };
  return {
    viewportWidth: window.innerWidth,
    hardwareConcurrency: Number.isFinite(nav.hardwareConcurrency) ? nav.hardwareConcurrency : null,
    deviceMemoryGb: Number.isFinite(nav.deviceMemory) ? nav.deviceMemory ?? null : null,
    coarsePointer: window.matchMedia?.('(pointer: coarse)').matches ?? false,
    devicePixelRatio: window.devicePixelRatio || 1,
  };
}

/**
 * User quality is an upper bound. Constrained hardware receives a smaller DOM
 * and effects budget automatically, while the scene identity remains intact.
 */
export function resolveAmbientRenderQuality(
  preference: ImageQualityPreference,
  device: AmbientDeviceProfile,
): ImageQualityPreference {
  const lowMemory = device.deviceMemoryGb !== null && device.deviceMemoryGb <= 4;
  const lowCpu = device.hardwareConcurrency !== null && device.hardwareConcurrency <= 4;
  const denseSmallScreen = device.viewportWidth <= 520 && device.devicePixelRatio >= 2.5;
  const mobile = device.coarsePointer || device.viewportWidth <= 900;
  const ceiling: ImageQualityPreference = lowMemory || lowCpu || denseSmallScreen
    ? 'economy'
    : mobile
      ? 'balanced'
      : 'high';
  return QUALITY_BY_RANK[Math.min(QUALITY_RANK[preference], QUALITY_RANK[ceiling])] ?? 'economy';
}
