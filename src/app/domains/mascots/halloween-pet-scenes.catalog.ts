import type { MascotKey } from './mascot.models';

export const HALLOWEEN_PET_SCENES: Readonly<Record<MascotKey, string>> = {
  LUMA: '/assets/scriptoria/halloween/pet-scenes/luma-pumpkin-nook.webp',
  FOLIO: '/assets/scriptoria/halloween/pet-scenes/folio-haunted-archive.webp',
};

export function halloweenPetSceneFor(mascot: MascotKey): string {
  return HALLOWEEN_PET_SCENES[mascot];
}
