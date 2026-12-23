import {uiText} from '../../shared/i18n/ui-locale';
/** Never display SDK/backend messages: they may contain private request data. */
export type AdFailurePhase='CONSENT'|'SDK'|'RESERVATION'|'LOAD'|'SHOW';
export function adFailureMessage(error: unknown, phase: AdFailurePhase): string {
 const value=error as {code?:unknown;status?:unknown;message?:unknown};
 const message=typeof error==='string'?error:typeof value?.message==='string'?value.message:'';
 const code=String(value?.code??'');
 if(value?.status===401||/PGRST30[13]|PT401/u.test(code)||/jwt|session.*expir|refresh token/iu.test(message))return uiText("Tu sesión necesita renovarse antes de reservar la recompensa. Inicia sesión de nuevo; tus cambios locales se conservan.");
 if(value?.status===429||/rate.?limit|cooldown|too many|daily.*limit/iu.test(message))return uiText("Se alcanzó el límite de anuncios o el intervalo entre intentos. Espera antes de volver a intentarlo.");
 if(/network|offline|timeout|connection/iu.test(message)||(phase==='LOAD'&&code==='2'))return uiText("No se pudo conectar con el servicio de anuncios. Comprueba la conexión y vuelve a intentarlo.");
 if(phase==='LOAD'&&(code==='3'||/no.?fill|no ad (?:config|available)|inventory/iu.test(message)))return uiText("AdMob no tiene un anuncio disponible para este dispositivo ahora. Puedes volver a intentarlo más tarde.");
 if(/misconfig|invalid.*(?:app|ad unit)|publisher|account.*(?:approv|disabled)|no.*(?:consent|form).*config/iu.test(message))return uiText("El proveedor rechazó la configuración publicitaria. Se necesita revisar la aplicación y sus mensajes en AdMob.");
 if(phase==='CONSENT')return uiText("No se pudo resolver el consentimiento de anuncios. Comprueba la conexión y vuelve a intentarlo; también puedes revisar las opciones de privacidad en Ajustes.");
 if(phase==='RESERVATION')return uiText("El servidor no pudo reservar la recompensa. Comprueba tu conexión y sesión antes de volver a intentarlo.");
 if(phase==='SHOW')return uiText("El anuncio no pudo abrirse o se cerró antes de completarlo. No se ha consumido ninguna recompensa.");
 return uiText("El servicio de anuncios no pudo iniciarse. Vuelve a intentarlo cuando la aplicación esté en primer plano.");
}
