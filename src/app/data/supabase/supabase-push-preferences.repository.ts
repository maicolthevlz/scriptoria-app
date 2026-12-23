import { Injectable } from '@angular/core';
import { supabase } from '../../core/services';
import { PushPreferences } from '../../domains/notifications/push-preferences';
import { PushPreferencesRepository } from '../repositories/push-preferences.repository';

@Injectable({ providedIn: 'root' })
export class SupabasePushPreferencesRepository extends PushPreferencesRepository {
  override async publish(preferences: PushPreferences): Promise<void> {
    const { data } = await supabase.auth.getUser();
    const userId = data.user?.id;
    // Sin sesión no hay nada que publicar. No es un error: los ajustes se
    // pueden tocar antes de que la sesión termine de resolverse, y el espejo
    // se rehará en el siguiente guardado.
    if (!userId) return;

    const { error } = await supabase.from('notification_preferences').upsert({
      user_id: userId,
      challenge: preferences.challenge,
      streak: preferences.streak,
      goals: preferences.goals,
      writing: preferences.writing,
      rewards: preferences.rewards,
      account: preferences.account,
      quiet_hours_start: preferences.quietHoursStart,
      quiet_hours_end: preferences.quietHoursEnd,
      timezone: preferences.timezone,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id' });

    if (error) throw error;
  }
}
