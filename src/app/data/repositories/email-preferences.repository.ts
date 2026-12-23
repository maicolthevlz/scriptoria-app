/**
 * Preferencias de correo del usuario.
 *
 * Lo que este puerto NO permite: enviar correo. Angular no puede provocar un
 * envío ni al propio usuario ni a terceros — eso lo origina el backend a
 * través de `email-send`, que exige una clave interna que no existe en el
 * dispositivo. Desde el cliente sólo se lee y se ajusta el consentimiento.
 */
export interface EmailPreferences {
  /** Correo promocional. Opt-in: falso mientras el usuario no diga que sí. */
  readonly marketingOptedIn: boolean;
  /** Silencia el correo opcional de producto. No alcanza al imprescindible. */
  readonly productOptedOut: boolean;
}

export const DEFAULT_EMAIL_PREFERENCES: EmailPreferences = {
  marketingOptedIn: false,
  productOptedOut: false,
};

export abstract class EmailPreferencesRepository {
  /** Devuelve los valores por defecto si el usuario nunca expresó preferencia. */
  abstract load(): Promise<EmailPreferences>;
  abstract save(preferences: EmailPreferences): Promise<void>;
}
