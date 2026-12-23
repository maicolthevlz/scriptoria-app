import { Injectable } from '@angular/core';
import { supabase } from '../../core/services';
import {
  DEFAULT_EMAIL_PREFERENCES,
  EmailPreferences,
  EmailPreferencesRepository,
} from '../repositories/email-preferences.repository';

interface EmailPreferencesRow {
  marketing_opted_in: boolean;
  product_opted_out: boolean;
}

@Injectable({ providedIn: 'root' })
export class SupabaseEmailPreferencesRepository extends EmailPreferencesRepository {
  override async load(): Promise<EmailPreferences> {
    const userId = await currentUserId();
    if (!userId) return DEFAULT_EMAIL_PREFERENCES;

    const { data, error } = await supabase
      .from('email_preferences')
      .select('marketing_opted_in,product_opted_out')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) throw error;
    if (!data) return DEFAULT_EMAIL_PREFERENCES;

    const row = data as EmailPreferencesRow;
    return {
      marketingOptedIn: Boolean(row.marketing_opted_in),
      productOptedOut: Boolean(row.product_opted_out),
    };
  }

  override async save(preferences: EmailPreferences): Promise<void> {
    const userId = await currentUserId();
    if (!userId) throw new Error('Sesión no disponible.');

    // `upsert` y no `update`: la fila no existe hasta que el usuario toca sus
    // preferencias por primera vez. Crearla en el registro habría obligado a
    // una migración de datos para las cuentas anteriores.
    //
    // No se escribe `unsubscribe_token`: la política lo revoca al rol
    // `authenticated`, porque rotarlo invalidaría los enlaces de baja de los
    // correos que el usuario ya tiene en su bandeja.
    const { error } = await supabase.from('email_preferences').upsert({
      user_id: userId,
      marketing_opted_in: preferences.marketingOptedIn,
      product_opted_out: preferences.productOptedOut,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id' });

    if (error) throw error;
  }
}

async function currentUserId(): Promise<string | null> {
  const { data } = await supabase.auth.getUser();
  return data.user?.id ?? null;
}
