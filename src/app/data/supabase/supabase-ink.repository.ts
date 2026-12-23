import { Injectable } from '@angular/core';

import { supabase } from '../../core/services';
import { InkLedgerEntry, InkWallet } from '../../domains/economy/ink.models';
import { InkRepository } from '../repositories/ink.repository';
import {parseEconomyPolicy, type EconomyPolicy} from '../../domains/economy/economy-policy';

interface WalletRow {
  user_id: string;
  balance: number;
  lifetime_earned: number;
  lifetime_spent: number;
  updated_at: string;
}

interface LedgerRow {
  id: string;
  direction: 'EARN' | 'SPEND';
  amount: number;
  reason: string;
  balance_after: number;
  metadata: unknown;
  created_at: string;
}

@Injectable({ providedIn: 'root' })
export class SupabaseInkRepository extends InkRepository {
  override async getPolicy():Promise<EconomyPolicy|null>{
    const {data,error}=await supabase.rpc('get_my_economy_policy');if(error)throw error;
    const policy=parseEconomyPolicy(data);if(!policy)throw Error('invalid_economy_policy');return policy;
  }
  override async restoreAcquisitions():Promise<number>{
    const {data,error}=await supabase.rpc('restore_my_economy');if(error)throw error;
    if(!data||data.charged!==0||!Number.isSafeInteger(data.restored)||data.restored<0)throw Error('unconfirmed_restore');return data.restored;
  }
  override async configurePolicy(settings:Readonly<Record<string,number>>):Promise<void>{
    const {error}=await supabase.rpc('configure_economy_v1',{settings});if(error)throw error;
  }
  override async getWallet(): Promise<InkWallet> {
    const { data, error } = await supabase.rpc('get_my_ink_wallet');
    if (error) throw error;
    return mapWallet(single<WalletRow>(data));
  }

  override async listLedger(limit = 20,cursor?:{at:string;id:string}): Promise<InkLedgerEntry[]> {
    const safeLimit = Math.min(50, Math.max(1, Math.trunc(limit)));
    const { data, error } = cursor?await supabase.rpc('get_my_ink_history',{before_created_at:cursor.at,before_id:cursor.id,page_size:safeLimit}):await supabase
      .from('ink_ledger')
      .select('id,direction,amount,reason,balance_after,metadata,created_at')
      .order('created_at', { ascending: false })
      .order('id', {ascending:false})
      .limit(safeLimit);
    if (error) throw error;
    return ((data ?? []) as LedgerRow[]).map(row => ({
      id: row.id,
      direction: row.direction,
      amount: Number(row.amount),
      reason: row.reason,
      balanceAfter: Number(row.balance_after),
      metadata: isRecord(row.metadata) ? row.metadata : {},
      createdAt: row.created_at,
    }));
  }

  override async purchaseMascotAccessory(rewardId: string,expectedPrice?:number): Promise<InkWallet> {
    if(expectedPrice!==undefined)return this.purchaseReward(rewardId,expectedPrice);
    const { data, error } = await supabase.rpc('purchase_my_mascot_accessory', {
      target_reward_id: rewardId,
    });
    if (error) throw error;
    return mapWallet(single<WalletRow>(data));
  }

  override async purchaseReward(rewardId: string,expectedPrice?:number): Promise<InkWallet> {
    const {data,error}=expectedPrice===undefined?await supabase.rpc('purchase_my_reward_with_ink',{target_reward_id:rewardId})
      :await supabase.rpc('purchase_my_reward_v1',{target_reward_id:rewardId,expected_price:expectedPrice});
    if(error) throw error;
    return mapWallet(single<WalletRow>(data));
  }
}

function mapWallet(row: WalletRow): InkWallet {
  return {
    userId: row.user_id,
    balance: Number(row.balance ?? 0),
    lifetimeEarned: Number(row.lifetime_earned ?? 0),
    lifetimeSpent: Number(row.lifetime_spent ?? 0),
    updatedAt: row.updated_at,
  };
}

function single<T>(value: unknown): T {
  const row = Array.isArray(value) ? value[0] : value;
  if (!row || typeof row !== 'object') throw new Error('El servidor no devolvió el monedero.');
  return row as T;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
