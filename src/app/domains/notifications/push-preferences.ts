/* ═══════════════════════════════════════════════════════════════════
   PREFERENCIAS DE PUSH — lo que el usuario marca y lo que el servidor lee

   Había dos almacenes que no se hablaban:

     · `global_settings.notify*`   lo que el usuario ve y cambia en Ajustes,
                                   guardado en `profiles.preferences`
     · `notification_preferences`  lo que `notify-send` consulta antes de
                                   llamar al proveedor

   El segundo no lo escribía nadie, así que el servidor veía siempre los
   valores por defecto —todo activado— y enviaba el push igualmente. El aviso
   llegaba al teléfono y sólo entonces el cliente decidía no mostrarlo.

   Eso no es un opt-out: es filtrar después de entregar. Con la aplicación en
   segundo plano el sistema operativo ya lo ha mostrado, y el dato ya viajó al
   dispositivo. Este módulo cierra esa brecha proyectando lo que el usuario
   marcó a las columnas que el servidor lee de verdad.

   El filtro del cliente se mantiene como segunda barrera: cubre los avisos
   que ya estaban en vuelo cuando el usuario cambió de opinión.
   ═══════════════════════════════════════════════════════════════════ */

import { GlobalSettings } from '../settings/global-settings.models';

/** Espejo exacto de las columnas de `notification_preferences`. */
export interface PushPreferences {
  readonly challenge: boolean;
  readonly streak: boolean;
  readonly goals: boolean;
  readonly writing: boolean;
  readonly rewards: boolean;
  readonly account: boolean;
  /** Franja de silencio en hora local (0-23). `null` = sin franja. */
  readonly quietHoursStart: number | null;
  readonly quietHoursEnd: number | null;
  /** Zona IANA. Sin ella el servidor no puede saber qué hora es para el usuario. */
  readonly timezone: string;
}

/**
 * Proyecta los ajustes visibles a las columnas del servidor.
 *
 * El mapa no es uno a uno porque las dos listas se escribieron por separado.
 * Se documenta cada correspondencia en vez de dejarla implícita, porque una
 * proyección equivocada silencia avisos que el usuario sí quiere —o, peor,
 * envía los que rechazó.
 */
export function toPushPreferences(settings: GlobalSettings): PushPreferences {
  return {
    // El reto diario y las metas son la misma intención del usuario:
    // «recuérdame lo que me propuse». No hay un interruptor separado.
    challenge: settings.notifyObjectives,
    goals: settings.notifyObjectives,

    streak: settings.notifyStreak,

    // Una recompensa es un logro con premio. Exigir ambos interruptores
    // coincide con lo que ya hace el filtro del cliente, y discrepar entre
    // los dos lados sería peor que cualquiera de las dos reglas.
    rewards: settings.notifyRewards && settings.notifyAchievements,

    // Revisión terminada, copia completada y avisos de cuenta caen bajo el
    // único interruptor de sistema que existe hoy.
    writing: settings.notifySyncErrors,
    account: settings.notifySyncErrors,

    quietHoursStart: normalizeHour(settings.quietHoursStart),
    quietHoursEnd: normalizeHour(settings.quietHoursEnd),
    timezone: settings.timezone,
  };
}

/**
 * Una franja sólo existe si sus dos extremos son válidos y distintos.
 *
 * `22 → 22` no es «silencio todo el día», es una franja vacía; tratarla como
 * completa dejaría al usuario sin ningún aviso sin que él lo pidiera.
 */
export function hasQuietHours(preferences: PushPreferences): boolean {
  return preferences.quietHoursStart !== null
    && preferences.quietHoursEnd !== null
    && preferences.quietHoursStart !== preferences.quietHoursEnd;
}

function normalizeHour(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= 23 ? parsed : null;
}
