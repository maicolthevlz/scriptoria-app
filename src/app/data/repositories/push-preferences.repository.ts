import { PushPreferences } from '../../domains/notifications/push-preferences';

/**
 * Espejo servidor de las preferencias de push.
 *
 * Existe para que `notify-send` pueda decidir **antes** de llamar al
 * proveedor. Sin esto el servidor sólo ve valores por defecto y el aviso llega
 * al dispositivo aunque el usuario lo haya desactivado.
 *
 * Es un espejo, no una segunda fuente de verdad: quien manda es lo que el
 * usuario marcó en Ajustes, y esto lo publica donde el servidor lo lee.
 */
export abstract class PushPreferencesRepository {
  abstract publish(preferences: PushPreferences): Promise<void>;
}
