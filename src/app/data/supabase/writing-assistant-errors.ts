import {uiText}from '../../shared/i18n/ui-locale';
interface AssistantEnvelope {readonly error?:{readonly code?:string;readonly message?:string};}

const ERROR_MESSAGES: Readonly<Record<string, string>> = {
  get AI_PERMISSION_REQUIRED(){return uiText('Autoriza el envío de contexto antes de crear una propuesta.');},
  get UNAUTHORIZED(){return uiText("Inicia sesión de nuevo para usar La Musa.");},
  get FORBIDDEN(){return uiText("Ese documento no está disponible para esta cuenta.");},
  get PROVIDER_CONFIG(){return uiText("La Musa no tiene un proveedor habilitado para este contexto. Prueba Automático, otro proveedor o un fragmento menor.");},
  get FEATURE_DISABLED(){return uiText("La Musa está temporalmente pausada. El editor y Story Compiler siguen disponibles.");},
  get DAILY_LIMIT(){return uiText("Alcanzaste el límite diario de La Musa. Puedes seguir escribiendo y volver mañana.");},
  get AI_UNITS_LIMIT(){return uiText("No hay capacidad disponible en La Musa en este momento. La escritura local sigue disponible.");},
  get PERSONAL_QUOTA_LIMIT(){return uiText("No tienes unidades suficientes en la IA elegida. Prueba otra IA, selecciona Automático o espera a que se renueve tu saldo.");},
  get MINUTE_LIMIT(){return uiText("Hiciste varias solicitudes seguidas. Espera un momento antes de reintentar.");},
  get IN_FLIGHT(){return uiText("Ya hay una propuesta en curso para tu cuenta. Espera a que termine antes de pedir otra.");},
  get USAGE_STATE(){return uiText("No pudimos comprobar la capacidad de La Musa. Inténtalo más tarde; tu texto sigue guardado.");},
  get HOURLY_LIMIT(){return uiText("Alcanzaste el límite temporal de La Musa. Puedes seguir escribiendo y volver más tarde.");},
  get ACTION_LIMIT(){return uiText("Alcanzaste el límite temporal de esta acción. Puedes seguir escribiendo y volver más tarde.");},
  get DUPLICATE(){return uiText("Esta solicitud ya fue procesada. Crea una propuesta nueva.");},
  get INVALID_INPUT(){return uiText("El contexto es demasiado grande o no es válido. Prueba con un fragmento menor.");},
  get CONTEXT_CHANGED(){return uiText("Las fuentes cambiaron durante la propuesta. Solicita una nueva revisión.");},
};

export async function readableFunctionError(error: unknown, envelope: AssistantEnvelope | null): Promise<string> {
  let code = envelope?.error?.code;
  if (!code && error && typeof error === 'object' && 'context' in error && error.context instanceof Response) {
    try {
      const body = await error.context.clone().json() as AssistantEnvelope;
      code = body?.error?.code;
    } catch { /* A proxy may return HTML. Never show it or expose raw provider errors. */ }
  }
  if (typeof code === 'string' && Object.hasOwn(ERROR_MESSAGES, code)) return ERROR_MESSAGES[code];
  if(typeof code==='string'&&code.startsWith('OMNIS_'))return uiText('La memoria remota no está disponible o necesita reintentarse. Puedes seguir escribiendo y usar Story Compiler local.');
  if (typeof code === 'string' && code.startsWith('STORY_CONTEXT_')) return 'No pudimos verificar las fuentes narrativas. Tu texto sigue guardado; prueba con un proyecto menor o reintenta más tarde.';
  const message = error instanceof Error ? error.message : '';
  if (/429|quota|límite|limit/iu.test(message)) {
    return 'Alcanzaste el límite temporal del asistente. Puedes seguir escribiendo y volver más tarde.';
  }
  if (/fetch|network|offline/iu.test(message)) {
    return 'El asistente necesita conexión. Tu editor y la revisión local siguen disponibles.';
  }
  return 'El asistente no está disponible ahora. Tu texto no se modificó.';
}
