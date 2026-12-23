import { Injectable } from '@angular/core';

import { supabase } from '../../core/services';
import { PurchaseVerificationRepository } from '../repositories/purchase-verification.repository';

@Injectable({ providedIn: 'root' })
export class SupabasePurchaseVerificationRepository extends PurchaseVerificationRepository {
  override async verifyGooglePlayPurchase(purchaseToken: string, productId: string | null): Promise<boolean> {
    try {
      const { data, error } = await supabase.functions.invoke('verify-purchase', {
        body: { provider: 'GOOGLE_PLAY', purchaseToken, productId },
      });
      return !error && (data as { verified?: boolean } | null)?.verified === true;
    } catch {
      return false;
    }
  }
  override async reconcileSubscriptions(): Promise<boolean> {
    try {
      const { data, error } = await supabase.functions.invoke('adapty-sync', { body: {} });
      return !error && (data as { reconciled?: boolean } | null)?.reconciled === true;
    } catch {
      // A reconcile that cannot run is not a failure the user should see:
      // their existing entitlement is untouched and the next attempt retries.
      return false;
    }
  }
}
