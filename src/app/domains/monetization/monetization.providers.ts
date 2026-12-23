import { Provider, EnvironmentProviders, inject, provideAppInitializer } from '@angular/core';

import { AdMobConsentAdapter } from './admob-consent.adapter';
import { AdMobAdsAdapter } from './admob.adapter';
import { AdsPort } from './ads.port';
import { BillingPort } from './billing.port';
import { ConsentPort } from './consent.port';
import { AdaptyBillingAdapter } from './adapty-billing.adapter';
import { RewardSessionRepository } from '../../data/repositories/reward-session.repository';
import { SupabaseRewardSessionRepository } from '../../data/supabase/supabase-reward-session.repository';
import {startConsentAtLaunch} from './consent-startup';

/**
 * Se enlazan los adaptadores nativos sin condicionar por plataforma, y a
 * propósito: cada uno comprueba por su cuenta si el plugin existe y, si no,
 * se comporta como el suplente. Un solo camino de código para web, para
 * Android con plugin y para Android sin él, en vez de tres ramas que solo se
 * prueban en una de las tres.
 *
 * Las compras pasan por Adapty (L2). `play-billing.adapter.ts` queda como
 * referencia del puente nativo directo, sin enlazar: Adapty resuelve la misma
 * superficie y además aporta precio localizado y paywall remoto. La autoridad
 * no cambia — el servidor sigue verificando el comprobante contra Google.
 */
export const MONETIZATION_PROVIDERS: (Provider|EnvironmentProviders)[] = [
  { provide: RewardSessionRepository, useExisting: SupabaseRewardSessionRepository },
  { provide: ConsentPort, useExisting: AdMobConsentAdapter },
  { provide: AdsPort, useExisting: AdMobAdsAdapter },
  { provide: BillingPort, useExisting: AdaptyBillingAdapter },
  // Return void: UMP/network/form completion never holds bootstrap or writing.
  provideAppInitializer(()=>{startConsentAtLaunch(inject(ConsentPort));}),
];
