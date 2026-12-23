import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter, withViewTransitions } from '@angular/router';
import { IonicRouteStrategy, provideIonicAngular } from '@ionic/angular/standalone';
import { RouteReuseStrategy } from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { Capacitor } from '@capacitor/core';
import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';
import { ENTITY_DATA_PROVIDERS } from './app/data/entity.providers';
import { MONETIZATION_PROVIDERS } from './app/domains/monetization/monetization.providers';
import { provideObservability } from './app/core/observability/observability.bootstrap';
import { environment } from './environments/environment';

bootstrapApplication(AppComponent, {
  providers: [
    provideIonicAngular({ mode: 'md', focusManagerPriority: ['heading', 'content'] }),
    // Native View Transitions: covers, portraits and titles morph between
    // list and detail instead of one page vanishing and another appearing.
    // Browsers without support simply navigate as before.
    provideRouter(routes, withViewTransitions({ skipInitialTransition: true })),
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    ...ENTITY_DATA_PROVIDERS,
    ...MONETIZATION_PROVIDERS,

    /*
     * La observabilidad.
     *
     * Hasta aquí, el único tratamiento de un error no capturado era el
     * `.catch(console.error)` del final de este fichero. En un navegador de
     * escritorio eso deja rastro en una consola que alguien puede abrir; en el
     * WebView de un APK instalado no va a ninguna parte. Cada excepción de
     * Angular en un dispositivo real era invisible, y con ella cada fallo de
     * escritura local que la hubiera provocado.
     *
     * Instala un `ErrorHandler`, las capturas de `window` que Angular no ve
     * —promesas rechazadas, `chunks` que no bajan, presión de memoria— y el
     * vigilante de la cola de sincronización. Su inicializador es síncrono y
     * va entero dentro de un `try`: si esta capa se rompiera, Scriptoria
     * arranca sin telemetría en lugar de no arrancar.
     *
     * El contrato para instrumentar un módulo está en
     * `docs/ai/CLAUDE_OBSERVABILITY_HANDOFF.md`.
     */
    provideObservability(),

    /*
     * El service worker: sin él, en web, abrir Scriptoria sin conexión no
     * enseña nada. Toda la capa de borradores locales que ya existía era
     * inalcanzable en frío porque la aplicación ni siquiera cargaba.
     *
     * Cachea **solo el shell** —el JavaScript, los estilos y los iconos—.
     * Nunca las respuestas de Supabase: un caché compartido de respuestas
     * autenticadas es exactamente cómo una cuenta acaba viendo datos de otra
     * en el mismo navegador. Los datos van por IndexedDB, que sí sabe de quién
     * es cada cosa.
     *
     * Apagado en nativo a propósito: la aplicación de Android sirve sus
     * archivos desde el propio dispositivo y no necesita —ni le conviene— una
     * segunda capa de caché por delante.
     *
     * Se registra cinco segundos después de cargar, no de inmediato: bajar el
     * worker compite por el ancho de banda con lo que el escritor está
     * esperando ver.
     *
     * Con retardo fijo y no `registerWhenStable`, que es el valor que suele
     * recomendarse: Scriptoria tiene temporizadores vivos —el reloj de las
     * animaciones, la sesión de escritura, el sondeo de los sprints—, así que
     * la aplicación nunca llega a «estable» y esa estrategia acabaría cayendo
     * siempre en su tope de treinta segundos. Cinco fijos son más honestos que
     * treinta disfrazados de condición.
     */
    provideServiceWorker('ngsw-worker.js', {
      enabled: environment.production && !Capacitor.isNativePlatform(),
      registrationStrategy: 'registerWithDelay:5000',
    }),
  ],
}).catch(error => console.error(error));
