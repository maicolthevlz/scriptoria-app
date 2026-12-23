import { Injectable, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { SpeechRecognition } from '@capacitor-community/speech-recognition';

/**
 * Speech in, transcript out. Nothing here knows about entities — that is
 * `dictation.models.ts`, which is pure and tested without a microphone.
 *
 * The port exists so the editor never talks to a native plugin directly, and
 * so the browser (where there is no recogniser) degrades to "unavailable"
 * instead of throwing.
 */
export interface DictationResult {
  readonly transcript: string;
  /** False when the writer cancelled, denied the microphone, or nothing was heard. */
  readonly heard: boolean;
  readonly reason?: 'unsupported' | 'denied' | 'empty' | 'failed';
}

/**
 * Cuánto se espera antes de rendirse.
 *
 * Generoso a propósito: quien dicta piensa entre frases, y cortarle a los diez
 * segundos sería peor que no ofrecer dictado. Lo que esto evita no es la
 * pausa larga, es el cuelgue infinito.
 */
const LISTEN_TIMEOUT_MS = 45_000;

const NOT_HEARD = (reason: DictationResult['reason']): DictationResult =>
  ({ transcript: '', heard: false, reason });

/**
 * Devuelve `null` si la promesa no resuelve a tiempo.
 *
 * Envuelve cada paso nativo, no solo la escucha. La primera versión solo
 * limitaba `start()`, y en el emulador el botón se quedó en «Escuchando…»
 * los setenta segundos que lo estuve mirando: el que colgaba era el permiso.
 * Cualquier llamada al plugin puede no volver, así que ninguna se espera a
 * ciegas.
 */
function withTimeout<T>(promise: Promise<T>): Promise<T | null> {
  return Promise.race([
    promise.catch(() => null),
    new Promise<null>(resolve => setTimeout(() => resolve(null), LISTEN_TIMEOUT_MS)),
  ]);
}

@Injectable({ providedIn: 'root' })
export class DictationPort {
  /** Lit while the recogniser is listening, so the UI can show it. */
  readonly listening = signal(false);

  /**
   * The web has no reliable recogniser inside an Android WebView, and asking
   * would only produce a permission prompt that leads nowhere.
   */
  available(): boolean {
    return Capacitor.isNativePlatform();
  }

  /**
   * Asks once, and only in response to the writer pressing the microphone.
   * A permission prompt that appears unprompted is the fastest way to get an
   * app uninstalled.
   */
  async ensurePermission(): Promise<boolean> {
    if (!this.available()) return false;
    try {
      const current = await withTimeout(SpeechRecognition.checkPermissions());
      if (current?.speechRecognition === 'granted') return true;
      const asked = await withTimeout(SpeechRecognition.requestPermissions());
      return asked?.speechRecognition === 'granted';
    } catch {
      return false;
    }
  }

  /**
   * Listens once and returns what was said.
   *
   * `language` comes from the project, not the device: a writer working in
   * Spanish on an English phone must not have their dictation transcribed as
   * English.
   */
  async listen(language: string): Promise<DictationResult> {
    if (!this.available()) return NOT_HEARD('unsupported');
    if (!await this.ensurePermission()) return NOT_HEARD('denied');

    this.listening.set(true);
    try {
      const outcome = await withTimeout(SpeechRecognition.start({
        language,
        maxResults: 1,
        partialResults: false,
        popup: false,
      }));
      if (!outcome) return NOT_HEARD('failed');

      const transcript = (outcome.matches ?? [])[0]?.trim() ?? '';
      return transcript ? { transcript, heard: true } : NOT_HEARD('empty');
    } catch {
      return NOT_HEARD('failed');
    } finally {
      this.listening.set(false);
      // Sin `await`, y ese detalle es el que costaba el cuelgue: un `finally`
      // que espera impide que la función retorne, así que un `stop()` que no
      // vuelve deja el botón en «Escuchando…» por mucho límite que tengan los
      // pasos anteriores. Detener es limpieza de cortesía — el plugin ya se
      // detiene solo al dar resultado — y nada depende de que termine.
      void SpeechRecognition.stop().catch(() => { /* ya estaba detenido */ });
    }
  }

  cancel(): void {
    this.listening.set(false);
    if (!this.available()) return;
    // Igual que arriba: cancelar no puede quedarse esperando a que el nativo
    // conteste, porque cancelar es justo lo que hace quien ya está atascado.
    void SpeechRecognition.stop().catch(() => { /* ya estaba detenido */ });
  }
}
