import { MascotEquipmentSlot, MascotKey, MascotProfile } from '../../domains/mascots/mascot.models';

export abstract class MascotRepository {
  abstract list(): Promise<MascotProfile[]>;
  abstract hatchForTesting(mascot: MascotKey): Promise<MascotProfile>;
  abstract equipEquipment(
    mascot: MascotKey,
    rewardId: string | null,
    slot: MascotEquipmentSlot,
  ): Promise<MascotProfile>;
  abstract rename(mascot: MascotKey, nickname: string | null): Promise<MascotProfile>;
}
