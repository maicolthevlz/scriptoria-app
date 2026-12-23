import { Injectable } from '@angular/core';

import { supabase } from '../../core/services';
import {
  MascotEquippedItem,
  MascotEquipmentSlot,
  MascotKey,
  MascotProfile,
} from '../../domains/mascots/mascot.models';
import { MascotRepository } from '../repositories/mascot.repository';

interface MascotRow {
  user_id: string;
  mascot_key: MascotKey;
  nickname: string | null;
  state: MascotProfile['state'];
  stage: number;
  affinity: number;
  equipped_accessory_id: string | null;
  unlocked_at: string | null;
  updated_at: string;
}

interface MascotEquipmentRow {
  mascot_key: MascotKey;
  slot: MascotEquipmentSlot;
  reward_id: string;
}

@Injectable({ providedIn: 'root' })
export class SupabaseMascotRepository extends MascotRepository {
  override async list(): Promise<MascotProfile[]> {
    const [mascotsResult, equipmentResult] = await Promise.all([
      supabase.rpc('get_my_mascots'),
      supabase.rpc('get_my_mascot_equipment'),
    ]);
    if (mascotsResult.error) throw mascotsResult.error;
    if (equipmentResult.error) throw equipmentResult.error;

    const equipmentByMascot = new Map<MascotKey, MascotEquippedItem[]>();
    for (const row of (equipmentResult.data ?? []) as MascotEquipmentRow[]) {
      const items = equipmentByMascot.get(row.mascot_key) ?? [];
      items.push({ slot: row.slot, rewardId: row.reward_id });
      equipmentByMascot.set(row.mascot_key, items);
    }

    return ((mascotsResult.data ?? []) as MascotRow[]).map(row =>
      mapMascot(row, equipmentByMascot.get(row.mascot_key) ?? []));
  }

  override async hatchForTesting(mascot: MascotKey): Promise<MascotProfile> {
    const { data, error } = await supabase.rpc('hatch_my_test_mascot', {
      target_mascot_key: mascot,
    });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) throw new Error('El servidor no confirmó la apertura del huevo.');
    return mapMascot(row as MascotRow, []);
  }

  override async equipEquipment(
    mascot: MascotKey,
    rewardId: string | null,
    slot: MascotEquipmentSlot,
  ): Promise<MascotProfile> {
    const { error } = await supabase.rpc('equip_my_mascot_equipment', {
      target_mascot_key: mascot,
      target_reward_id: rewardId,
      target_slot: slot,
    });
    if (error) throw error;
    const updated = (await this.list()).find(profile => profile.mascotKey === mascot);
    if (!updated) throw new Error('El servidor no confirmó el accesorio.');
    return updated;
  }

  override async rename(mascot: MascotKey, nickname: string | null): Promise<MascotProfile> {
    const { error } = await supabase.rpc('rename_my_mascot', {
      target_mascot_key: mascot,
      target_nickname: nickname,
    });
    if (error) throw error;
    const updated = (await this.list()).find(profile => profile.mascotKey === mascot);
    if (!updated) throw new Error('Supabase no confirmó el apodo.');
    return updated;
  }
}

function mapMascot(row: MascotRow, equippedAccessories: readonly MascotEquippedItem[]): MascotProfile {
  return {
    userId: row.user_id,
    mascotKey: row.mascot_key,
    nickname: typeof row.nickname === 'string' && row.nickname.trim() ? row.nickname.trim() : null,
    state: row.state,
    stage: Number(row.stage ?? 0),
    affinity: Number(row.affinity ?? 0),
    equippedAccessories,
    equippedAccessoryId: row.equipped_accessory_id,
    unlockedAt: row.unlocked_at,
    updatedAt: row.updated_at,
  };
}
