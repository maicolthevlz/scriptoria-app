import { InkLedgerEntry, InkWallet } from '../../domains/economy/ink.models';
import type {EconomyPolicy} from '../../domains/economy/economy-policy';

export abstract class InkRepository {
  async getPolicy():Promise<EconomyPolicy|null>{return null;}
  async restoreAcquisitions():Promise<number>{throw new Error('restore_unavailable');}
  async configurePolicy(_settings:Readonly<Record<string,number>>):Promise<void>{throw new Error('configuration_unavailable');}
  abstract getWallet(): Promise<InkWallet>;
  abstract listLedger(limit?: number,cursor?:{at:string;id:string}): Promise<InkLedgerEntry[]>;
  abstract purchaseMascotAccessory(rewardId: string,expectedPrice?:number): Promise<InkWallet>;
  abstract purchaseReward(rewardId: string,expectedPrice?:number): Promise<InkWallet>;
}
