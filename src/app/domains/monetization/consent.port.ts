import { Injectable, signal } from '@angular/core';

/* ═══════════════════════════════════════════════════════════════════
   CONSENTIMIENTO (UMP — User Messaging Platform)

   El consentimiento va SIEMPRE antes de inicializar el SDK de anuncios.
   No como norma escrita, sino como estructura: el adaptador de AdMob pide
   este puerto dentro de su propio `initialize()`, y si aquí no sale un
   `canRequestAds` verdadero, el SDK no llega a arrancar y `isAvailable()`
   devuelve false para todos los formatos. No hay ninguna ruta por la que se
   pueda pedir un anuncio sin haber pasado por aquí.

   Nada de lo que viaja a la plataforma de mensajes contiene contenido del
   usuario: UMP solo negocia región y consentimiento.
   ═══════════════════════════════════════════════════════════════════ */

export type ConsentStatus = 'UNKNOWN' | 'REQUIRED' | 'NOT_REQUIRED' | 'OBTAINED';

export interface ConsentState {
  readonly status: ConsentStatus;
  /** Única señal que autoriza a inicializar el SDK y pedir anuncios. */
  readonly canRequestAds: boolean;
  /** Si existe formulario, hay que ofrecer reabrir las opciones de privacidad. */
  readonly formAvailable: boolean;
  readonly privacyOptionsRequired?: boolean;
}

/**
 * El estado con el que se arranca y al que se vuelve ante cualquier fallo.
 * Negar por defecto: si no sabemos si podemos pedir anuncios, no se piden.
 */
export const CONSENT_UNRESOLVED: ConsentState = {
  status: 'UNKNOWN',
  canRequestAds: false,
  formAvailable: false,
};

export abstract class ConsentPort {
  /** In-memory reflection of UMP, never a persisted replacement for SDK state. */
  readonly state = signal<ConsentState>(CONSENT_UNRESOLVED);
  readonly busy = signal(false);
  readonly error = signal<string|null>(null);
  canRequestAds(): boolean { return !this.busy() && this.state().canRequestAds; }
  privacyOptionsRequired(): boolean { return this.state().privacyOptionsRequired === true; }
  /** Actualiza la información, muestra el formulario si procede y resuelve. */
  abstract gather(options?: {force?:boolean}): Promise<ConsentState>;
  /**
   * Reabre las opciones de privacidad. En la UE es obligatorio que el usuario
   * pueda cambiar de idea, así que Ajustes debe poder llamar a esto.
   */
  abstract showPrivacyOptions(): Promise<void>;
}

/**
 * Suplente para web y para cuando no hay plugin nativo.
 *
 * Devuelve «no se puede pedir publicidad», que es lo correcto: en el navegador
 * no se cargan SDK móviles, y sin UMP no hay forma legítima de saber si el
 * usuario está en una región que exige consentimiento.
 */
@Injectable({ providedIn: 'root' })
export class NoopConsentPort extends ConsentPort {
  override async gather(): Promise<ConsentState> {
    return CONSENT_UNRESOLVED;
  }
  override async showPrivacyOptions(): Promise<void> {}
}

/* ── Interpretación de la respuesta de UMP ────────────────────────── */

/**
 * Valores tal y como los publica UMP. Se mapean aquí, en un solo sitio, para
 * que el resto del código no dependa de las constantes del proveedor.
 */
export interface RawConsentInfo {
  readonly status?: string | number | null;
  readonly canRequestAds?: boolean | null;
  readonly isConsentFormAvailable?: boolean | null;
  readonly privacyOptionsRequirementStatus?: string | null;
}

const STATUS_BY_CODE: Readonly<Record<number, ConsentStatus>> = {
  0: 'UNKNOWN',
  1: 'REQUIRED',
  2: 'NOT_REQUIRED',
  3: 'OBTAINED',
};

const STATUS_BY_NAME: Readonly<Record<string, ConsentStatus>> = {
  UNKNOWN: 'UNKNOWN',
  REQUIRED: 'REQUIRED',
  NOT_REQUIRED: 'NOT_REQUIRED',
  OBTAINED: 'OBTAINED',
};

export function interpretConsent(raw: RawConsentInfo | null | undefined): ConsentState {
  if (!raw) return CONSENT_UNRESOLVED;

  const status = normalizeStatus(raw.status);

  // UMP calcula las reglas regionales. No se deduce permiso de una etiqueta.
  // Plugin 7.2 provides the official boolean. A status label is not permission.
  const canRequestAds = raw.canRequestAds === true;

  return {
    status,
    canRequestAds,
    formAvailable: raw.isConsentFormAvailable === true,
    privacyOptionsRequired: raw.privacyOptionsRequirementStatus === 'REQUIRED',
  };
}

function normalizeStatus(value: RawConsentInfo['status']): ConsentStatus {
  if (typeof value === 'number') return STATUS_BY_CODE[value] ?? 'UNKNOWN';
  if (typeof value === 'string') return STATUS_BY_NAME[value.trim().toUpperCase()] ?? 'UNKNOWN';
  return 'UNKNOWN';
}

/**
 * Un estado «REQUERIDO» significa que hace falta enseñar el formulario, no que
 * se pueda seguir adelante. Solo se inicializa el SDK cuando el propio UMP
 * dice que se pueden pedir anuncios.
 */
export function mayInitializeAds(state: ConsentState): boolean {
  return state.canRequestAds;
}
