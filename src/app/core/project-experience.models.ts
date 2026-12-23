/** Presentation only. Independent of editor format, progression and entitlement. */
export type ProjectExperienceMode = 'SIMPLE' | 'ADVANCED';

export function projectExperienceMode(value: unknown): ProjectExperienceMode {
  // An absent preference preserves the complete interface of existing projects.
  return value === 'SIMPLE' ? 'SIMPLE' : 'ADVANCED';
}

export function newProjectExperienceMode(value: unknown): ProjectExperienceMode {
  return value === 'ADVANCED' ? 'ADVANCED' : 'SIMPLE';
}

/** Only this key may change when switching presentation. */
export function experienceConfigPatch(mode: ProjectExperienceMode): Record<string, unknown> {
  return { experienceMode: projectExperienceMode(mode) };
}
