/**
 * THIRD-PARTY REGISTRY — the machine-readable half of
 * `docs/compliance/THIRD-PARTY-SERVICES.md`.
 *
 * It exists so the privacy surfaces built in L5 render from the same source
 * the engineers maintain, instead of from prose someone hand-copied months
 * earlier. A policy page that drifts from the code is not a documentation
 * problem — it is a false statement to users and to the stores.
 *
 * Nothing here authorises anything. It is a description, and the accompanying
 * spec asserts that the description keeps matching reality.
 */

export type IntegrationStatus =
  | 'VERIFIED'
  | 'PARTIAL'
  | 'UI_ONLY'
  | 'NOT_IMPLEMENTED'
  | 'BROKEN';

/** Categories a store privacy form asks about. */
export type DataCategory =
  | 'ACCOUNT'
  | 'CREATIVE_CONTENT'
  | 'DEVICE_IDENTIFIER'
  | 'PURCHASE'
  | 'CONTACT'
  | 'DIAGNOSTICS';

export interface ThirdPartyService {
  readonly id: string;
  readonly name: string;
  readonly purpose: string;
  readonly status: IntegrationStatus;
  /** Categories this provider actually receives. Empty means none. */
  readonly receives: readonly DataCategory[];
  /** Where the SDK runs. `SERVER` never touches the device. */
  readonly surface: 'CLIENT' | 'SERVER' | 'BOTH' | 'NONE';
  /** Can the user avoid it and still use Scriptoria? */
  readonly optOut: string | null;
  /** What happens to the app when the provider is unreachable. */
  readonly onFailure: string;
  /** True when the provider must appear in store privacy disclosures. */
  readonly storeDisclosure: boolean;
}

/**
 * The one fact worth stating loudly: exactly one provider receives what the
 * author writes, and only when the author asks for an analysis.
 */
export const THIRD_PARTY_SERVICES: readonly ThirdPartyService[] = [
  {
    id: 'supabase',
    name: 'Supabase',
    purpose: 'Autenticación, base de datos y almacenamiento privado',
    status: 'VERIFIED',
    receives: ['ACCOUNT', 'CREATIVE_CONTENT', 'PURCHASE'],
    surface: 'BOTH',
    optOut: null,
    onFailure: 'La aplicación pasa a modo offline y conserva el trabajo local.',
    storeDisclosure: true,
  },
  {
    id: 'google-play-billing',
    name: 'Google Play',
    purpose: 'Cobro y verificación de la suscripción Supporter',
    status: 'PARTIAL',
    receives: ['PURCHASE'],
    surface: 'BOTH',
    optOut: 'No comprar la suscripción.',
    onFailure: 'No se concede ningún derecho. Un fallo nunca otorga acceso.',
    storeDisclosure: true,
  },
  {
    id: 'resend',
    name: 'Resend',
    purpose: 'Correo transaccional',
    status: 'VERIFIED',
    receives: ['CONTACT'],
    surface: 'SERVER',
    optOut: 'Los avisos opcionales se desactivan en Ajustes.',
    onFailure: 'La acción del usuario continúa; el correo se registra como fallido.',
    storeDisclosure: true,
  },
  {
    id: 'onesignal',
    name: 'OneSignal',
    purpose: 'Notificaciones push',
    status: 'VERIFIED',
    receives: ['DEVICE_IDENTIFIER', 'ACCOUNT'],
    surface: 'BOTH',
    optOut: 'Denegar el permiso del sistema o desactivar categorías en Ajustes.',
    onFailure: 'La aplicación funciona con normalidad; sólo no llega el aviso.',
    storeDisclosure: true,
  },
  {
    id: 'admob',
    name: 'Google AdMob',
    purpose: 'Publicidad en el plan gratuito',
    status: 'PARTIAL',
    receives: ['DEVICE_IDENTIFIER'],
    surface: 'CLIENT',
    optOut: 'La suscripción Supporter elimina la publicidad.',
    onFailure: 'No se solicita anuncio; la interfaz no se altera.',
    storeDisclosure: true,
  },
  {
    id: 'adapty',
    name: 'Adapty',
    purpose: 'Orquestación de compras y estado de suscripción',
    status: 'PARTIAL',
    receives: ['ACCOUNT', 'PURCHASE', 'DEVICE_IDENTIFIER'],
    surface: 'BOTH',
    optOut: 'No comprar la suscripción.',
    onFailure: 'Las compras quedan no disponibles. Nunca concede derechos por fallo.',
    storeDisclosure: true,
  },
  {
    id: 'writing-intelligence',
    name: 'Writing Intelligence',
    purpose: 'Análisis de continuidad del manuscrito',
    status: 'PARTIAL',
    receives: ['CREATIVE_CONTENT'],
    surface: 'SERVER',
    optOut: 'El análisis sólo ocurre cuando el usuario lo solicita.',
    onFailure: 'La revisión cae a un analizador local en el dispositivo.',
    storeDisclosure: true,
  },
];

/**
 * Providers that are decided but not integrated. Listed so the registry can
 * answer "why is Adapty missing?" without anyone having to guess.
 */
export const PLANNED_SERVICES: readonly Pick<ThirdPartyService, 'id' | 'name' | 'purpose'>[] = [
  { id: 'cloudflare-r2', name: 'Cloudflare R2', purpose: 'Imágenes privadas para todos y archivos pesados separados para Premium' },
];

/**
 * Scriptoria collects no analytics and no crash reports today.
 *
 * Kept as an explicit constant rather than an absence, because L11 has to
 * answer that question on a store form and "we simply never added it" is a
 * fact worth being able to cite.
 */
export const TELEMETRY_PROVIDERS: readonly ThirdPartyService[] = [];

export function serviceById(id: string): ThirdPartyService | null {
  return THIRD_PARTY_SERVICES.find(service => service.id === id) ?? null;
}

/** Providers that receive a given category — the question a store form asks. */
export function servicesReceiving(category: DataCategory): readonly ThirdPartyService[] {
  return THIRD_PARTY_SERVICES.filter(service => service.receives.includes(category));
}

/** Everything that must appear in Google Data Safety and Apple App Privacy. */
export function disclosableServices(): readonly ThirdPartyService[] {
  return THIRD_PARTY_SERVICES.filter(service => service.storeDisclosure);
}
