import {uiText} from '../../shared/i18n/ui-locale';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';

import { SessionService } from '../../core/services';
import { InkRepository } from '../../data/repositories/ink.repository';
import { EMPTY_INK_WALLET, InkLedgerEntry, InkWallet } from './ink.models';
import { LocalEcosystemTestService } from '../../core/local-ecosystem-test.service';
import type {EconomyPolicy} from './economy-policy';

@Injectable({ providedIn: 'root' })
export class InkService {
  private readonly repository = inject(InkRepository);
  private readonly sessions = inject(SessionService);
  private readonly localTest = inject(LocalEcosystemTestService);
  private boundUserId: string | null = null;
  private revision=0;
  private ledgerRequest=0;

  readonly wallet = signal<InkWallet>(EMPTY_INK_WALLET);
  readonly ledger = signal<readonly InkLedgerEntry[]>([]);
  readonly loading = signal(false);
  readonly purchasingRewardId = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  readonly policy=signal<EconomyPolicy|null>(null);
  readonly restoring=signal(false);
  readonly loadingLedger=signal(false);
  readonly hasMoreLedger=signal(false);

  constructor(){inject(DestroyRef).onDestroy(this.sessions.onUserChange(user=>this.bind(user?.id??null)));}
  private bind(userId:string|null):void {
    if(userId===this.boundUserId) return;
    this.boundUserId=userId;this.revision++;this.wallet.set(EMPTY_INK_WALLET);
    this.ledger.set([]);this.loading.set(false);this.purchasingRewardId.set(null);this.error.set(null);this.policy.set(null);this.restoring.set(false);this.ledgerRequest++;this.loadingLedger.set(false);this.hasMoreLedger.set(false);
  }

  async initialize(includeLedger = false): Promise<void> {
    const userId = this.sessions.user()?.id ?? null;
    this.bind(userId);
    if (!userId || this.loading() || this.purchasingRewardId() || this.restoring()) return;
    const generation=++this.revision;
    this.loading.set(true);
    this.error.set(null);
    try {
      if (this.localTest.active()) {
        this.wallet.set(this.localTest.decorateWallet(EMPTY_INK_WALLET, userId));
        this.ledger.set(this.localTest.decorateLedger([], userId));
        return;
      }
      const [wallet, ledger,policy] = await Promise.all([
        this.repository.getWallet(),
        includeLedger ? this.repository.listLedger() : Promise.resolve(this.ledger()),
        this.repository.getPolicy?.().catch(()=>null)??Promise.resolve(null),
      ]);
      if(generation!==this.revision || this.sessions.user()?.id!==userId) return;
      if(wallet.userId!==userId) throw new Error('wallet_owner_mismatch');
      this.wallet.set(this.localTest.decorateWallet(wallet, userId));
      this.policy.set(policy?.userId===userId?policy:null);
      this.ledger.set(this.localTest.decorateLedger(ledger, userId));
      if(includeLedger){this.ledgerRequest++;this.loadingLedger.set(false);this.hasMoreLedger.set(ledger.length===20);}
    } catch {
      if(generation!==this.revision || this.sessions.user()?.id!==userId) return;
      if (this.localTest.active()) {
        this.wallet.set(this.localTest.decorateWallet(EMPTY_INK_WALLET, userId));
        this.ledger.set(this.localTest.decorateLedger([], userId));
      } else {
        this.error.set(uiText("No fue posible sincronizar tu Tinta. Ningún saldo local se usará como sustituto."));
      }
    } finally {
      if(generation===this.revision) this.loading.set(false);
    }
  }

  async purchaseMascotAccessory(rewardId: string,expectedPrice?:number): Promise<boolean> {
    return this.purchase(rewardId,true,expectedPrice);
  }
  async restoreAcquisitions():Promise<number|null>{
    const actor=this.sessions.user()?.id;if(!actor||this.restoring()||this.purchasingRewardId()||this.localTest.active())return null;
    const generation=++this.revision;this.restoring.set(true);this.loading.set(false);this.error.set(null);
    try{
      const count=await this.repository.restoreAcquisitions();
      if(generation!==this.revision||this.sessions.user()?.id!==actor)return null;
      return count;
    }catch{if(generation===this.revision)this.error.set(uiText("No se pudo confirmar la restauración. No se ha descontado Tinta."));return null;}
    finally{if(generation===this.revision)this.restoring.set(false);}
  }
  async loadMoreLedger():Promise<void>{
    const actor=this.sessions.user()?.id,last=this.ledger().at(-1);
    if(!actor||!last||this.loadingLedger()||!this.hasMoreLedger())return;
    const request=++this.ledgerRequest;this.loadingLedger.set(true);
    try{
      const page=await this.repository.listLedger(20,{at:last.createdAt,id:last.id});
      if(request!==this.ledgerRequest||this.sessions.user()?.id!==actor)return;
      this.ledger.update(rows=>{const known=new Set(rows.map(r=>r.id));return [...rows,...page.filter(r=>!known.has(r.id))];});this.hasMoreLedger.set(page.length===20);
    }catch{if(request===this.ledgerRequest)this.error.set(uiText("No se pudo cargar el historial anterior. Tu saldo no ha cambiado."));}
    finally{if(request===this.ledgerRequest)this.loadingLedger.set(false);}
  }
  async configurePolicy(settings:Readonly<Record<string,number>>):Promise<boolean>{
    const actor=this.sessions.user()?.id;if(!actor||!this.policy()?.canConfigure)return false;
    try{await this.repository.configurePolicy(settings);if(this.sessions.user()?.id!==actor)return false;await this.initialize();return true;}
    catch{if(this.sessions.user()?.id===actor)this.error.set(uiText("No se pudo guardar la configuración económica."));return false;}
  }

  async purchaseReward(rewardId:string,expectedPrice?:number):Promise<boolean>{return this.purchase(rewardId,false,expectedPrice);}

  private async purchase(rewardId:string,mascotOnly:boolean,expectedPrice?:number):Promise<boolean>{
    const userId=this.sessions.user()?.id??null;
    this.bind(userId);
    if(!userId) return false;
    if (this.purchasingRewardId() || this.restoring()) return false;
    const generation=++this.revision;
    this.loading.set(false);
    this.purchasingRewardId.set(rewardId);
    this.error.set(null);
    try {
      // En el laboratorio local todo el catálogo ya está desbloqueado. Evita
      // convertir una prueba visual en una escritura remota o en un cobro real.
      if (this.localTest.active()) return true;
      const wallet=await (mascotOnly?(expectedPrice===undefined?this.repository.purchaseMascotAccessory(rewardId):this.repository.purchaseMascotAccessory(rewardId,expectedPrice))
        :(expectedPrice===undefined?this.repository.purchaseReward(rewardId):this.repository.purchaseReward(rewardId,expectedPrice)));
      if(generation!==this.revision||this.sessions.user()?.id!==userId) return false;
      if(wallet.userId!==userId) throw new Error('wallet_owner_mismatch');
      this.wallet.set(wallet);
      // A receipt-read failure does not undo an already committed purchase.
      try{const ledger=await this.repository.listLedger();if(generation===this.revision&&this.sessions.user()?.id===userId)this.ledger.set(ledger);}
      catch{if(generation===this.revision)this.error.set(uiText("Canje confirmado. El historial se actualizará al reconectar."));}
      return generation===this.revision && this.sessions.user()?.id===userId;
    } catch (error) {
      if(generation!==this.revision||this.sessions.user()?.id!==userId)return false;
      const message = error instanceof Error ? error.message : String(error);
      this.error.set(/reward_price_changed/iu.test(message)?'El precio cambió. Vuelve a abrir la tienda antes de confirmar el canje.':/insufficient_ink/iu.test(message)
        ? 'No tienes Tinta suficiente para esta recompensa.'
        : 'No se pudo confirmar el canje. Reconecta y consulta tu colección antes de reintentar.');
      return false;
    } finally {
      if(generation===this.revision)this.purchasingRewardId.set(null);
    }
  }
}
