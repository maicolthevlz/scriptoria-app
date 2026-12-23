import {uiText} from '../shared/i18n/ui-locale';
import { DestroyRef, Injectable, Optional, computed, inject, signal } from '@angular/core';
import { OfflineStoreService } from '../domains/offline/offline-store.service';
import { OfflineRecord } from '../domains/offline/offline.models';
import { Capacitor } from '@capacitor/core';
import { DOCUMENT_VERSION_CONFLICT_MESSAGE, isDocumentVersionConflict } from './document-version-conflict';
import {dataFailureKind,mayUseLocalAfter} from './data-access-failure';
import { AuthChangeEvent, createClient, Session, SupabaseClient, User } from '@supabase/supabase-js';
import { environment } from '../../environments/environment';
import {
  requireMutationRow,
  SupabaseMutationNotAppliedError,
} from './supabase-mutation';
import { ClientReadCacheService } from './client-read-cache.service';
import { ProjectReadInvalidationService } from '../data/project-read-invalidation.service';
import {
  EMPTY_DRAFT,
  ModuleCardSize,
  ModuleViewMode,
  Project,
  ProjectDraft,
  ProjectModule,
  ProjectStatus,
  ProjectType,
  FormatKey,
  FormatScope,
} from '../shared/models';
import { resolveWritingProfile } from '../domains/writing-engine/writing-engine.models';
import { experienceConfigPatch, newProjectExperienceMode, projectExperienceMode, ProjectExperienceMode } from './project-experience.models';
import { resolveEditorExperience } from '../domains/writing-engine/editor-experience.models';
// El almacén de la copia local, no el servicio: ese usa este repositorio para
// descargar, y pedirlo aquí cerraría un ciclo de dependencias.
import { OfflineLibraryStore } from '../domains/offline/offline-library.store';
import { libraryKey } from '../domains/offline/offline-library';
import { normalizeWritingLocale } from '../shared/i18n/scriptoria-i18n.models';
import { resolveMediaStorageTarget, StorageLocatorRow } from '../domains/media/media-provider';
import { MediaStoragePort } from '../domains/media/media-storage.port';
import { sessionNeedsMfa, authCallbackUrl } from '../domains/auth/auth-policy';
import { authStorageKey, readCachedSession, localAuthState } from './cached-session';
import { boundedFetch } from './bounded-fetch';

export const configurationError = !environment.supabaseUrl.startsWith('https://') || environment.supabaseUrl.includes('YOUR_') || !environment.supabaseAnonKey || environment.supabaseAnonKey.includes('YOUR_')
  ? 'Supabase aún no está configurado. Completa src/environments/environment.local.ts.'
  : '';
export const supabase: SupabaseClient = createClient(configurationError ? 'https://placeholder.supabase.co' : environment.supabaseUrl, configurationError ? 'placeholder-public-key' : environment.supabaseAnonKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType:'pkce' },
  ...(configurationError
    ? {
        global: {
          fetch: async () => new Response(JSON.stringify({ message: configurationError }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          }),
        },
      }
    : { global: { fetch: boundedFetch((input,init) => globalThis.fetch(input,init)) } }),
});
function requireConfiguration(): void { if (configurationError) throw new Error(configurationError); }

export interface SupabaseErrorDetails {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
  status?: number;
}

function readStringValue(source: Record<string, unknown>, key: string): string | undefined {
  const value = source[key];
  return typeof value === 'string' ? value : undefined;
}

function stringifyForError(value: unknown): string {
  return typeof value === 'string' ? value : JSON.stringify(value ?? '');
}

function readNumberValue(source: Record<string, unknown>, key: string): number | undefined {
  const value = source[key];
  return typeof value === 'number' ? value : undefined;
}

export function humanError(error: unknown): string {
  if(dataFailureKind(error)==='STORAGE')return uiText("No se pudo completar el acceso al almacenamiento local. Comprueba el espacio libre y pulsa Reintentar. No se ha confirmado el guardado local; conserva tus cambios y no borres los datos de la aplicación.");
  if(error instanceof Error&&'context' in error&&(error.context==='WORKSPACE'||error.context==='OFFLINE_DATA'))return error.message;
  if (isDocumentVersionConflict(error)) return DOCUMENT_VERSION_CONFLICT_MESSAGE;
  if (error instanceof SupabaseMutationNotAppliedError) return error.message;
  const message = error instanceof Error
    ? error.message.toLowerCase()
    : typeof error === 'string'
      ? error.toLowerCase()
      : stringifyForError(error).toLowerCase();
  if (message.includes('supabase aún no está configurado')) return uiText("Supabase aún no está configurado. Completa la configuración local antes de continuar.");
  if (message.includes('invalid login')) return uiText("Correo o contraseña incorrectos.");
  if (message.includes('email not confirmed')) return uiText("Debes verificar tu correo antes de iniciar sesión.");
  if (message.includes('already registered')) return uiText("Ya existe una cuenta con ese correo.");
  if (message.includes('no api key found') || message.includes('invalid api key')) return uiText("La conexión con Supabase no recibió una clave pública válida. Revisa la configuración y reinicia la aplicación.");
  if (message.includes('jwt expired') || message.includes('refresh token')) return uiText("Tu sesión expiró. Inicia sesión nuevamente.");
  if (message.includes('row-level security') || message.includes('permission denied') || message.includes('"code":"42501"')) return uiText("No tienes permiso para modificar ese contenido o ya no está disponible.");
  if (message.includes('no se aplicó') || message.includes('no se pudo confirmar')) return uiText("El cambio no se aplicó. Recarga los datos e inténtalo nuevamente.");
  if (message.includes('fetch') || message.includes('network')) return uiText("No pudimos conectarnos. Revisa tu conexión e inténtalo nuevamente.");

  /*
   * Sin red, «Ocurrió un problema» es un diagnóstico falso.
   *
   * Va al final y no al principio: cuando el error **sí** se reconoce —una
   * sesión caducada, un permiso denegado— esa explicación es mejor que hablar
   * de la conexión. Pero el cajón de sastre no puede decirle a alguien que hay
   * un problema misterioso cuando lo único que pasa es que está en un avión.
   * La diferencia entre «está roto» y «no hay red» es la diferencia entre
   * desinstalar y esperar.
   */
  if (isBrowserOffline()) {
    return uiText("No se pudo completar esta operación sin conexión. Conserva tus cambios y revisa el estado de guardado local antes de cerrar.");
  }
  return uiText("Ocurrió un problema. Inténtalo nuevamente.");
}

/** `false` solo cuando el navegador está seguro de que no hay red. */
function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

export function logSupabaseError(context: string, error: unknown): void {
  const details = extractSupabaseErrorDetails(error);
  console.error(`[${context}]`, {
    // PostgREST details may contain the failing row, private prose or signed
    // URLs. Only bounded diagnostic identifiers belong in application logs.
    code: details.code && /^(?:[0-9A-Z]{5}|PGRST\d{3})$/.test(details.code) ? details.code : null,
    status: Number.isInteger(details.status) && details.status! >= 100 && details.status! <= 599
      ? details.status : null,
  });
}

export function extractSupabaseErrorDetails(error: unknown): SupabaseErrorDetails {
  if (!error || typeof error !== 'object') return {};
  const record = error as Record<string, unknown>;
  const maybeError = record['error'] && typeof record['error'] === 'object'
    ? (record['error'] as Record<string, unknown>)
    : record;
  const code = readStringValue(maybeError, 'code') ?? readStringValue(record, 'code');
  const message = readStringValue(maybeError, 'message') ?? readStringValue(record, 'message');
  const details = readStringValue(maybeError, 'details') ?? readStringValue(record, 'details');
  const hint = readStringValue(maybeError, 'hint') ?? readStringValue(record, 'hint');
  const status = readNumberValue(maybeError, 'status') ?? readNumberValue(record, 'status');
  return { code, message, details, hint, status };
}

@Injectable({ providedIn: 'root' })
export class SessionService {
  readonly session = signal<Session | null>(null);
  readonly ready = signal(false);
  readonly user = computed<User | null>(() => this.session()?.user ?? null);
  readonly mfaRequired = computed(() => sessionNeedsMfa(this.session()));
  readonly isAuthenticated = computed(() => Boolean(this.user()) && !this.mfaRequired());
  readonly recoveryMode = signal(false);
  private readonly remotelyValidated = signal(false);
  readonly localAuthState = computed(() => localAuthState(this.session(), this.remotelyValidated()));
  private restoreTask: Promise<void> | null = null;
  private validationTask:Promise<void>|null=null;
  private validatedToken:string|undefined;
  private lastValidationAt=0;
  private readonly userChangeListeners = new Set<(user: User | null) => void>();

  constructor() {
    // Do not wait for SDK initialization: getSession may refresh an expired
    // token over a dead network. Reuse ONLY the SDK's existing local session.
    // RLS/Auth still authorize every remote request; MFA is unchanged.
    const cached = this.cachedSession();
    if (cached) {
      this.session.set(cached);
      this.restoreRecovery(cached);
      this.ready.set(true);
    }
    const {data:{subscription}}=supabase.auth.onAuthStateChange((event: AuthChangeEvent, session) => {
      const previousUser=this.user()?.id;
      // INITIAL_SESSION can be null after a transient refresh failure. The SDK
      // keeps its storage in that case. Explicit SIGNED_OUT always wins.
      if (event === 'INITIAL_SESSION' && !session && this.session() &&
        this.cachedSession()?.user.id === previousUser) {
        this.ready.set(true);
        return;
      }
      this.remotelyValidated.set(false);
      this.session.set(session);
      this.publishUserChange(session?.user ?? null);
      if (event === 'INITIAL_SESSION') this.ready.set(true);
      if (event === 'PASSWORD_RECOVERY') {this.recoveryMode.set(true);this.rememberRecovery(session);}
      if (event === 'INITIAL_SESSION'||event==='SIGNED_IN')this.restoreRecovery(session);
      if (event === 'SIGNED_OUT'||(event==='SIGNED_IN'&&previousUser!==session?.user.id)) {
        if(event==='SIGNED_OUT')this.recoveryMode.set(false);
        try{if(previousUser)sessionStorage.removeItem('scriptoria.auth.recovery.'+previousUser);}catch{}
      }
    });
    const validate=()=>{if(typeof document==='undefined'||!document.hidden)void this.validateLiveSession(true);};
    if(typeof window!=='undefined'){window.addEventListener('online',validate);document.addEventListener('visibilitychange',validate);}
    inject(DestroyRef).onDestroy(()=>{subscription.unsubscribe();if(typeof window!=='undefined'){window.removeEventListener('online',validate);document.removeEventListener('visibilitychange',validate);}});
  }
  private cachedSession(): Session | null {
    try { return readCachedSession(localStorage, authStorageKey(environment.supabaseUrl)); }
    catch { return null; }
  }
  // This marker controls recovery UI only. Auth/RLS still authorize each write.
  // Bind it to the SDK session, not a SIGNED_IN event or a possibly reused date.
  private recoveryMarker(session:Session|null):string|null{
    try{if(!session)return null;const claims=JSON.parse(atob(session.access_token.split('.')[1]!.replace(/-/g,'+').replace(/_/g,'/')));
      return claims.sub===session.user.id&&typeof claims.session_id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(claims.session_id)?'sid:'+claims.session_id:null;
    }catch{return null;}
  }
  private rememberRecovery(session:Session|null){try{const marker=this.recoveryMarker(session);if(session&&marker)sessionStorage.setItem('scriptoria.auth.recovery.'+session.user.id,marker);}catch{}}
  private restoreRecovery(session:Session|null){try{const marker=this.recoveryMarker(session);this.recoveryMode.set(!!session&&!!marker&&sessionStorage.getItem('scriptoria.auth.recovery.'+session.user.id)===marker);}catch{this.recoveryMode.set(false);}}
  finishRecovery():void{this.recoveryMode.set(false);try{const id=this.user()?.id;if(id)sessionStorage.removeItem('scriptoria.auth.recovery.'+id);}catch{}}
  /** Revoked/deleted sessions fail closed online; transport failure preserves
   * the existing account-scoped offline workflow, not permission to sync. */
  async validateLiveSession(force=false):Promise<void>{
    if(this.validationTask)return this.validationTask;
    if(!this.session()||isBrowserOffline())return;
    if(!force&&this.validatedToken===this.session()?.access_token&&Date.now()-this.lastValidationAt<15000)return;
    this.validationTask=this.validateOnce().finally(()=>{this.validationTask=null;});return this.validationTask;
  }
  private async validateOnce():Promise<void>{
    const token=this.session()?.access_token;
    try{
      const {data,error:userError}=await supabase.auth.getUser();
      const {error:sessionError}=userError?{error:null}:await supabase.rpc('get_my_security_overview');
      if(this.session()?.access_token!==token)return;
      if(!userError&&data.user){this.session.update(session=>session?{...session,user:data.user}:null);}
      if(!userError&&!sessionError){this.validatedToken=token;this.lastValidationAt=Date.now();this.remotelyValidated.set(true);}
      if(userError?.status===401||userError?.status===403||userError?.status===404||userError?.code==='user_not_found'||userError?.code==='session_not_found'||sessionError?.code==='42501'){
        await supabase.auth.signOut({scope:'local'});this.session.set(null);this.publishUserChange(null);this.recoveryMode.set(false);
      }
    }catch{/* Network failure does not delete local unsent writing. */}
  }
  onUserChange(listener: (user: User | null) => void): () => void {
    this.userChangeListeners.add(listener);
    listener(this.user());
    return () => this.userChangeListeners.delete(listener);
  }

  private publishUserChange(user: User | null): void {
    for (const listener of this.userChangeListeners) listener(user);
  }
  async restore(): Promise<void> {
    if (this.ready()) return;
    if (!this.restoreTask) {
      this.restoreTask = this.restoreOnce().finally(() => {
        this.restoreTask = null;
      });
    }
    await this.restoreTask;
  }

  private async restoreOnce(): Promise<void> {
    try {
      const { data, error } = await supabase.auth.getSession();
      if (error) {
        logSupabaseError('session.restore', error);
        if (!mayUseLocalAfter(error) && (error as {name?:string}).name !== 'AuthRetryableFetchError') {
          this.session.set(null);
          this.publishUserChange(null);
        }
        return;
      }
      this.session.set(data.session);
      this.publishUserChange(data.session?.user ?? null);
      this.restoreRecovery(data.session);
      // Identity readiness and network validation are different lifecycles.
      void this.validateLiveSession();
    } catch (error) {
      logSupabaseError('session.restore', error);
      if (!mayUseLocalAfter(error)) {
        this.session.set(null);
        this.publishUserChange(null);
      }
    } finally {
      this.ready.set(true);
    }
  }
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private signupInFlight = false;
  constructor(private readonly sessions: SessionService, private readonly draft: ProjectDraftStore) {}
  async signIn(email: string, password: string, captchaToken?:string): Promise<void> {
    requireConfiguration();
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password,options:{captchaToken} });
    if (error) throw error;
    this.sessions.session.set(data.session);
  }
  async signUp(displayName: string, email: string, password: string, captchaToken?:string): Promise<boolean> {
    requireConfiguration();
    if (this.signupInFlight) throw new Error('Espera antes de solicitar otro mensaje.');
    this.signupInFlight = true;
    // Registration must not emit SIGNED_IN on the shared/offline session, even
    // if a backend is accidentally configured to auto-confirm emails. Supabase
    // owns the account and confirmation token; this is not a second OTP system.
    const pending = createClient(environment.supabaseUrl, environment.supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, flowType: 'implicit' },
      global: { fetch: boundedFetch((input, init) => globalThis.fetch(input, init)) },
    });
    try {
      const { data, error } = await pending.auth.signUp({ email: email.trim(), password, options: { data: { display_name: displayName.trim() }, emailRedirectTo: authCallbackUrl(), captchaToken } });
      if (error) throw error;
      if (data.session) {
        await pending.auth.signOut({ scope: 'local' });
        throw new Error('Signup requires native email confirmation.');
      }
      if (!data.user) throw new Error('Signup did not return a pending identity.');
      // An existing confirmed email can return an obfuscated user. Preserve
      // Auth's anti-enumeration response: never infer ownership or create again.
      return false;
    } finally {
      await pending.auth.stopAutoRefresh();
      this.signupInFlight = false;
    }
  }
  async resetPassword(email: string, captchaToken?:string): Promise<void> {
    requireConfiguration();
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: environment.passwordResetRedirectUrl,captchaToken });
    if (error) throw error;
  }
  async updatePassword(password: string): Promise<void> {
    requireConfiguration();
    if (!this.sessions.recoveryMode()) throw new Error('Confirma tu identidad desde Ajustes → Seguridad.');
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw error;
    this.sessions.finishRecovery();
  }
  /**
   * Re-checks the current password through Supabase Auth immediately before a
   * sensitive account operation. No password or custom OTP is persisted.
   */
  async reauthenticateWithPassword(password: string,totpCode=''): Promise<void> {
    const ownerId=this.sessions.user()?.id;
    const credentials = sensitiveReauthenticationCredentials(this.sessions.user(), password);
    requireConfiguration();
    // Do not downgrade the live AAL2 session while asking for its first factor.
    // This client has no persistent storage and is discarded after verification.
    const isolated=createClient(environment.supabaseUrl,environment.supabaseAnonKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
    try {
      const {data,error}=await isolated.auth.signInWithPassword(credentials);
      if(error||!data.session)throw error??new Error('No fue posible confirmar tu identidad.');
      const {data:factors,error:factorError}=await isolated.auth.mfa.listFactors();if(factorError)throw factorError;
      if(factors.totp.length){if(!totpCode)throw new Error('Introduce también el código del autenticador.');const result=await isolated.auth.mfa.challengeAndVerify({factorId:factors.totp[0]!.id,code:totpCode});if(result.error)throw result.error;}
      const {data:verified}=await isolated.auth.getSession();
      if(!verified.session||verified.session.user.id!==ownerId||this.sessions.user()?.id!==ownerId)throw new Error('La identidad cambió. Vuelve a iniciar sesión.');
      const committed=await supabase.auth.setSession({access_token:verified.session.access_token,refresh_token:verified.session.refresh_token});if(committed.error)throw committed.error;
      this.sessions.session.set(committed.data.session);
    }catch(error){await isolated.auth.signOut({scope:'local'}).catch(()=>{});throw error;}
    finally{await isolated.auth.stopAutoRefresh();}
  }
  async signOut(scope:'local'|'global'='local'): Promise<void> {
    const { error } = await supabase.auth.signOut({scope});
    if (error) throw error;
    await supabase.removeAllChannels();
    // Keep unsent drafts and account-scoped offline data; clear identity only.
    this.sessions.session.set(null);
    this.sessions.recoveryMode.set(false);
  }
}

export function sensitiveReauthenticationCredentials(
  user: Pick<User, 'email'> | null,
  password: string,
): { email: string; password: string } {
  const email = user?.email?.trim();
  if (!email || !password) throw new Error('Confirma tu contraseña actual para continuar.');
  return { email, password };
}

const DRAFT_KEY = 'scriptoria.project-draft.v1';
@Injectable({ providedIn: 'root' })
export class ProjectDraftStore {
  private ownerId = 'anonymous';
  readonly draft = signal<ProjectDraft>(this.restore());
  readonly hasProgress = computed(() => JSON.stringify(this.draft()) !== JSON.stringify(EMPTY_DRAFT));
  patch(value: Partial<ProjectDraft>): void {
    const next = { ...this.draft(), ...value };
    this.draft.set(next);
    localStorage.setItem(this.storageKey(), JSON.stringify(next));
  }
  useUser(userId: string): void {
    if (this.ownerId === userId) {
      return;
    }
    this.ownerId = userId;
    this.draft.set(this.restore());
  }
  reset(): void { this.draft.set(this.freshDraft()); localStorage.removeItem(this.storageKey()); }
  valid(step: number): boolean {
    const d = this.draft();
    if (step === 1) return d.formatKey !== null && d.projectType !== null;
    if (step === 2) return Boolean(d.primaryGenre && (d.primaryGenre !== 'Otro' || d.customGenre.trim()));
    if (step === 3) return d.scope !== null;
    if (step === 4) return d.templateMode !== null;
    if (step === 5) return d.title.trim().length > 0 && d.title.trim().length <= 100 && d.description.length <= 500;
    if (step === 6) return [1, 2, 3, 4, 5].every(item => this.valid(item));
    return false;
  }
  private restore(): ProjectDraft {
    try { return { ...this.freshDraft(), ...JSON.parse(localStorage.getItem(this.storageKey()) ?? '{}') as Partial<ProjectDraft> }; }
    catch { return this.freshDraft(); }
  }
  private storageKey(): string { return `${DRAFT_KEY}.${this.ownerId}`; }
  private freshDraft(): ProjectDraft { return { ...EMPTY_DRAFT, creationKey: crypto.randomUUID(), secondaryGenres: [] }; }
}

/**
 * Row returned by the project workspace APIs and by aggregate read models.
 *
 * Keeping the conversion in one place prevents Home from drifting away from
 * the same project representation used by the rest of the client.
 */
export interface ProjectRow {
  id: string; user_id: string; title: string; description: string | null; project_type: Project['projectType'];
  primary_genre: string | null; secondary_genres: string[]; custom_genre: string | null;
  template_mode: Project['templateMode']; template_id: string | null; cover_config: Record<string, unknown> | null;
  cover_url?: string | null; cover_media_id: string | null; representative_media_id: string | null; primary_color: string | null;
  icon: string | null; tagline: string | null; writing_locale?: string | null; config?: Record<string, unknown> | null; status: ProjectStatus; progress: number | null;
  is_favorite: boolean | null; last_opened_at: string | null; deleted_at?: string | null; created_at: string; updated_at: string;
}
interface ModuleRow {
  id: string; project_id: string; module_key: string; display_name: string; icon: string | null;
  position: number; description: string | null; color: string | null; view_mode: ModuleViewMode | null;
  card_size: ModuleCardSize | null; is_hidden: boolean | null; is_favorite: boolean | null;
  is_custom: boolean | null; template_key: string | null; entity_type_id: string | null;
  is_enabled: boolean; config: Record<string, unknown> | null; created_at: string; updated_at: string;
}
interface ProjectMediaRow extends StorageLocatorRow { id: string; }
type ProjectSummaryRow = Pick<ProjectRow,
  'id' | 'title' | 'description' | 'project_type' | 'primary_genre' | 'custom_genre' |
  'cover_url' | 'cover_media_id' | 'representative_media_id' | 'primary_color' | 'icon' | 'tagline' |
  'writing_locale' | 'config' | 'status' | 'progress' | 'is_favorite' | 'last_opened_at' | 'deleted_at' | 'updated_at'
>;

function resolveProjectPrimaryColor(
  row: Pick<ProjectRow, 'primary_color'> & Partial<Pick<ProjectRow, 'cover_config'>>,
): string {
  const explicitColor = row.primary_color?.trim();
  if (explicitColor) return explicitColor;
  const coverColor = row.cover_config?.['color'];
  return typeof coverColor === 'string' && coverColor.trim() ? coverColor : '#b85c34';
}

export function resolveLegacyProjectCoverUrl(value: string | null | undefined): string | null {
  const candidate = value?.trim();
  if (!candidate) return null;
  if (candidate.startsWith('/') && !candidate.startsWith('//')) return candidate;
  try {
    const url = new URL(candidate);
    return url.protocol === 'https:' || url.protocol === 'http:' ? candidate : null;
  } catch {
    return null;
  }
}

function resolveProjectEditorExperience(row: Pick<ProjectRow, 'project_type' | 'template_id' | 'config'>) {
  return resolveEditorExperience({
    projectType: row.project_type,
    formatKey: typeof row.config?.['formatKey'] === 'string' ? row.config['formatKey'] : null,
    templateId: row.template_id,
    writingProfile: row.config?.['writingProfile'],
    editorExperience: row.config?.['editorExperience'],
  });
}

export const mapProject = (row: ProjectRow): Project => {
  const editorExperience = resolveProjectEditorExperience(row);
  return {
  id: row.id, userId: row.user_id, title: row.title, description: row.description, projectType: row.project_type,
  config: row.config ?? {},
  primaryGenre: row.primary_genre, secondaryGenres: row.secondary_genres ?? [], customGenre: row.custom_genre,
  templateMode: row.template_mode, templateId: row.template_id, coverConfig: row.cover_config,
  coverMediaId: row.cover_media_id, representativeMediaId: row.representative_media_id,
  coverUrl: resolveLegacyProjectCoverUrl(row.cover_url), representativeImageUrl: null,
  primaryColor: resolveProjectPrimaryColor(row), icon: row.icon ?? 'book-open',
  tagline: row.tagline,
  writingLocale: normalizeWritingLocale(row.writing_locale),
  writingProfile: editorExperience.writingProfile,
  editorExperience: editorExperience.key,
  experienceMode: projectExperienceMode(row.config?.['experienceMode']),
  ...(typeof row.config?.['formatKey'] === 'string' ? { formatKey: row.config['formatKey'] as Project['formatKey'] } : {}),
  ...(typeof row.config?.['scope'] === 'string' ? { scope: row.config['scope'] as FormatScope } : {}),
  status: row.status ?? 'ACTIVE', progress: Math.max(0, Math.min(100, Number(row.progress ?? 0))),
  isFavorite: Boolean(row.is_favorite), lastOpenedAt: row.last_opened_at ? new Date(row.last_opened_at) : null,
  deletedAt: row.deleted_at ? new Date(row.deleted_at) : null,
  createdAt: new Date(row.created_at), updatedAt: new Date(row.updated_at),
  revisionToken: row.updated_at,
  };
};
const mapProjectSummary = (row: ProjectSummaryRow): ProjectSummary => ({
  id: row.id,
  title: row.title,
  description: row.description,
  projectType: row.project_type,
  primaryGenre: row.primary_genre,
  customGenre: row.custom_genre,
  coverMediaId: row.cover_media_id,
  representativeMediaId: row.representative_media_id,
  coverUrl: resolveLegacyProjectCoverUrl(row.cover_url),
  representativeImageUrl: null,
  primaryColor: resolveProjectPrimaryColor(row),
  icon: row.icon ?? 'book-open',
  tagline: row.tagline,
  writingLocale: normalizeWritingLocale(row.writing_locale),
  writingProfile: resolveWritingProfile({ projectType: row.project_type, formatKey: typeof row.config?.['formatKey'] === 'string' ? row.config['formatKey'] : null, storedProfile: row.config?.['writingProfile'] }),
  status: row.status ?? 'ACTIVE',
  progress: Math.max(0, Math.min(100, Number(row.progress ?? 0))),
  isFavorite: Boolean(row.is_favorite),
  lastOpenedAt: row.last_opened_at ? new Date(row.last_opened_at) : null,
  deletedAt: row.deleted_at ? new Date(row.deleted_at) : null,
  updatedAt: new Date(row.updated_at),
  revisionToken: row.updated_at,
});
const mapModule = (row: ModuleRow): ProjectModule => ({
  revisionToken: row.updated_at,
  id: row.id, projectId: row.project_id, key: row.module_key, name: row.display_name,
  icon: row.icon ?? 'circle-dashed', position: row.position, description: row.description,
  color: row.color ?? '#b85c34', viewMode: row.view_mode ?? 'GRID', cardSize: row.card_size ?? 'MEDIUM',
  isHidden: Boolean(row.is_hidden), isFavorite: Boolean(row.is_favorite), isCustom: Boolean(row.is_custom),
  templateKey: row.template_key, entityTypeId: row.entity_type_id, isEnabled: row.is_enabled,
  config: row.config ?? {}, createdAt: new Date(row.created_at), updatedAt: new Date(row.updated_at),
});

export type ProjectSort = 'UPDATED' | 'NAME' | 'TYPE';
export interface ProjectListQuery {
  status?: ProjectStatus;
  search?: string;
  sort?: ProjectSort;
  favoritesOnly?: boolean;
  projectTypes?: readonly ProjectType[];
}
/** Compact payload for project grids and search results; it intentionally omits workspace configuration. */
export interface ProjectSummary {
  readonly id: string;
  readonly title: string;
  readonly description: string | null;
  readonly projectType: ProjectType;
  readonly writingLocale?: import('../shared/i18n/scriptoria-i18n.models').WritingLocale;
  readonly writingProfile?: import('../domains/writing-engine/writing-engine.models').WritingProfile;
  readonly primaryGenre: string | null;
  readonly customGenre: string | null;
  readonly coverMediaId: string | null;
  readonly representativeMediaId: string | null;
  readonly coverUrl: string | null;
  readonly representativeImageUrl: string | null;
  readonly primaryColor: string;
  readonly icon: string;
  readonly tagline: string | null;
  readonly status: ProjectStatus;
  readonly progress: number;
  readonly isFavorite: boolean;
  readonly lastOpenedAt: Date | null;
  /** Null unless the project is in the recoverable trash period. */
  readonly deletedAt: Date | null;
  readonly updatedAt: Date;
  readonly revisionToken?: string;
}

/** Primary artwork for compact project surfaces, in product-defined priority order. */
export function projectCardImageUrl(
  project: Pick<Project, 'representativeImageUrl' | 'coverUrl'>,
): string | null {
  return project.representativeImageUrl?.trim() || project.coverUrl?.trim() || null;
}
export interface ProjectListPage {
  readonly items: ProjectSummary[];
  readonly page: number;
  readonly pageSize: number;
  readonly hasMore: boolean;
  readonly total: number | null;
}
export interface ProjectUpdate {
  title?: string; description?: string | null; projectType?: ProjectType; primaryGenre?: string | null;
  writingLocale?: import('../shared/i18n/scriptoria-i18n.models').WritingLocale;
  secondaryGenres?: readonly string[]; customGenre?: string | null; templateId?: string | null;
  coverMediaId?: string | null; representativeMediaId?: string | null; primaryColor?: string;
  icon?: string; tagline?: string | null; progress?: number; status?: ProjectStatus; isFavorite?: boolean;
  formatKey?: FormatKey;
  scope?: FormatScope;
  experienceMode?: ProjectExperienceMode;
  editorExperience?: import('../domains/writing-engine/editor-experience.models').EditorExperienceKey;
}
export interface ProjectModuleUpdate {
  name?: string; description?: string | null; icon?: string; color?: string; viewMode?: ModuleViewMode;
  cardSize?: ModuleCardSize; isHidden?: boolean; isFavorite?: boolean; position?: number;
  config?: Record<string, unknown>;
}

@Injectable({ providedIn: 'root' })
export class ProjectRepository {
  private async localOverlay<T extends {project:Project;modules:ProjectModule[]}>(workspace:T):Promise<T>{
    if(!this.offline)return workspace;
    const {overlayWorkspace}=await import('../domains/offline/workspace-mutation');
    return overlayWorkspace(workspace,await this.offline.list(workspace.project.id));
  }
  private async overlayCards<T extends Project|ProjectSummary>(items:T[]):Promise<T[]>{
    return Promise.all(items.map(async item=>({...item,...(await this.localOverlay({project:item as Project,modules:[]})).project})));
  }
  private async catalogOverlay<T extends Project|ProjectSummary>(items:T[],query:ProjectListQuery={},includePending=true):Promise<{items:T[];pending:boolean}>{
    const cards=await this.overlayCards(items);
    const ids=new Set((await this.offline?.listAll()??[]).filter(record=>record.kind==='WORKSPACE'&&record.payload['target']==='PROJECT'&&record.syncState!=='SYNCED').map(record=>record.projectId));
    if(!ids.size)return {items:cards,pending:false};
    const {mergeWorkspaceCatalog}=await import('../domains/offline/workspace-mutation');
    return {items:mergeWorkspaceCatalog(cards,includePending?await this.listLocal(query):[],ids,query,includePending),pending:true};
  }
  // Mirrors confirmed server tombstones while this process is alive, including
  // when disposable IndexedDB is unavailable. Account-scoped; never manuscript data.
  private readonly confirmedDeletions = new Set<string>();

  constructor(
    private readonly cache: ClientReadCacheService,
    private readonly invalidation: ProjectReadInvalidationService,
    private readonly mediaStorage: MediaStoragePort,
    private readonly library: OfflineLibraryStore,
    private readonly session: SessionService,
    @Optional() private readonly offline?: OfflineStoreService,
  ) {}

  async list(query: ProjectListQuery = {}): Promise<Project[]> {
    const owner=this.session.user()?.id;
    const normalized = {
      status: query.status ?? 'ACTIVE',
      search: query.search?.trim() ?? '',
      sort: query.sort ?? 'UPDATED',
      favoritesOnly: Boolean(query.favoritesOnly),
    } as const;
    const key = `projects:list:${JSON.stringify(normalized)}`;
    if (isBrowserOffline() || this.session.localAuthState?.() === 'SESSION_EXPIRED_OFFLINE') return this.listLocal(query);
    if (Capacitor.getPlatform() === 'android' && this.session.localAuthState?.() !== 'AUTHENTICATED_ONLINE') {
      const local = await this.listLocal(query); if (local.length) return local;
    }
    try { const items=await this.cache.getOrLoad(key, () => this.listNetwork(normalized), {
      scope: 'projects',
      ttlMs: 30_000,
    }); if(this.session.user()?.id!==owner)throw Object.assign(new Error('La cuenta cambió durante la lectura.'),{code:'42501'});
    // Deja constancia de la estantería para el próximo arranque sin red. Sin
    // esto, abrir la aplicación en modo avión mostraba una biblioteca vacía
    // aunque la cuenta tuviera obras: `listLocal` solo encontraba lo descargado
    // a mano. No se espera y no puede lanzar; ver `project-catalog-cache.ts`.
    //
    // Import dinámico a propósito: esto corre después de que la lista ya se ha
    // resuelto, así que no hay nada que esperar, y mantenerlo fuera del bundle
    // inicial es parte de respetar el presupuesto de arranque del gate de
    // build. En un teléfono de gama baja, cada kilobyte del primer paquete se
    // paga antes de pintar la primera pantalla.
    void import('../domains/offline/project-catalog-cache')
      .then(({ rememberProjectCatalog }) => rememberProjectCatalog(this.library, owner, items))
      .catch(() => undefined);
    return (await this.catalogOverlay(items,query)).items; } catch (error) {
      if (!mayUseLocalAfter(error)) throw error;
      const local = await this.listLocal(query);
      if (!local.length) throw error;
      return local;
    }
  }

  /** Only previously cached workspaces of THIS account. Not an authoritative
   * remote catalogue, nor a promise that every chapter/media is downloaded. */
  async listLocal(query: ProjectListQuery = {}): Promise<Project[]> {
    const userId = this.session.user()?.id;
    if (!userId) return [];
    const entries = await this.library.listByUser(userId);
    if (this.session.user()?.id !== userId) throw Object.assign(new Error('La cuenta cambió durante la lectura local.'), { code: '42501' });
    const projects: Project[] = [];
    // `PROJECT` es una obra descargada; `PROJECT_CARD`, solo su lomo en la
    // estantería. Se aceptan las dos para que la biblioteca sin red muestre
    // todo lo que la cuenta tiene, y la descargada gana si existen ambas.
    const seen = new Set<string>();
    for (const entry of [...entries].sort((a, b) => Number(b.kind === 'PROJECT') - Number(a.kind === 'PROJECT'))) {
      if (entry.userId !== userId || (entry.kind !== 'PROJECT' && entry.kind !== 'PROJECT_CARD')) continue;
      if (seen.has(entry.projectId)) continue;
      seen.add(entry.projectId);
      const value = entry.payload as { project?: Project } | Project | null;
      const cachedProject = value && ('project' in value ? value.project : value as Project);
      if (!cachedProject || cachedProject.id !== entry.projectId || typeof cachedProject.title !== 'string') continue;
      const project=(await this.localOverlay({project:cachedProject,modules:[]})).project;
      if (project.status !== (query.status ?? 'ACTIVE')) continue;
      if (query.favoritesOnly && !project.isFavorite) continue;
      if (query.projectTypes?.length && !query.projectTypes.includes(project.projectType)) continue;
      if (query.search?.trim() && !project.title.toLocaleLowerCase().includes(query.search.trim().toLocaleLowerCase())) continue;
      projects.push({ ...project, createdAt:new Date(project.createdAt), updatedAt: new Date(project.updatedAt), lastOpenedAt: project.lastOpenedAt ? new Date(project.lastOpenedAt) : null,
        deletedAt:project.deletedAt ? new Date(project.deletedAt) : null });
    }
    return projects.sort((a, b) => query.sort === 'NAME' ? a.title.localeCompare(b.title)
      : query.sort === 'TYPE' ? a.projectType.localeCompare(b.projectType) || a.title.localeCompare(b.title)
      : b.updatedAt.getTime() - a.updatedAt.getTime());
  }

  async listPage(
    query: ProjectListQuery = {},
    pagination: { readonly page?: number; readonly pageSize?: number } = {},
  ): Promise<ProjectListPage> {
    const owner=this.session.user()?.id;
    const normalized = {
      status: query.status ?? 'ACTIVE',
      search: query.search?.trim() ?? '',
      sort: query.sort ?? 'UPDATED',
      favoritesOnly: Boolean(query.favoritesOnly),
      projectTypes: [...(query.projectTypes ?? [])].sort(),
      page: Math.max(0, Math.floor(pagination.page ?? 0)),
      pageSize: Math.min(48, Math.max(12, Math.floor(pagination.pageSize ?? 24))),
    } as const;
    const key = `projects:page:${JSON.stringify(normalized)}`;
    const localPage = async (): Promise<ProjectListPage> => {
      const all = await this.listLocal(query), start = normalized.page * normalized.pageSize;
      return { items: all.slice(start, start + normalized.pageSize).map(project => ({ ...project, deletedAt: project.deletedAt ?? null })), page: normalized.page, pageSize: normalized.pageSize, hasMore: all.length > start + normalized.pageSize, total: null };
    };
    if (isBrowserOffline() || this.session.localAuthState?.() === 'SESSION_EXPIRED_OFFLINE') return localPage();
    if (Capacitor.getPlatform() === 'android' && this.session.localAuthState?.() !== 'AUTHENTICATED_ONLINE') {
      const local = await localPage(); if (local.items.length) return local;
    }
    try { const page=await this.cache.getOrLoad(key, () => this.listPageNetwork(normalized), {
      scope: 'projects',
      ttlMs: 30_000,
    }); if(this.session.user()?.id!==owner)throw Object.assign(new Error('La cuenta cambió durante la lectura.'),{code:'42501'});
    const local=await this.catalogOverlay(page.items,query,normalized.page===0);
    return {...page,items:local.items,total:local.pending?null:page.total}; } catch (error) {
      if (!mayUseLocalAfter(error)) throw error;
      const page = await localPage();
      if (!page.items.length) throw error;
      return page;
    }
  }

  private async listPageNetwork(query: {
    readonly status: ProjectStatus;
    readonly search: string;
    readonly sort: ProjectSort;
    readonly favoritesOnly: boolean;
    readonly projectTypes: readonly ProjectType[];
    readonly page: number;
    readonly pageSize: number;
  }): Promise<ProjectListPage> {
    requireConfiguration();
    const from = query.page * query.pageSize;
    const to = from + query.pageSize;
    let request = supabase.from('projects').select(
      'id,title,description,project_type,primary_genre,custom_genre,cover_url,cover_media_id,representative_media_id,primary_color,icon,tagline,config,status,progress,is_favorite,last_opened_at,deleted_at,updated_at',
      { count: 'exact' },
    ).eq('status', query.status);
    if (query.search) request = request.ilike('title', `%${this.escapeLike(query.search)}%`);
    if (query.favoritesOnly) request = request.eq('is_favorite', true);
    if (query.projectTypes.length) request = request.in('project_type', query.projectTypes);
    if (query.sort === 'NAME') request = request.order('title', { ascending: true });
    else if (query.sort === 'TYPE') request = request.order('project_type', { ascending: true }).order('title', { ascending: true });
    else request = request.order('updated_at', { ascending: false });
    const { data, error, count } = await request.range(from, to);
    if (error) throw error;
    const rows = (data ?? []) as ProjectSummaryRow[];
    const items = await this.hydrateProjectImages(rows.slice(0, query.pageSize).map(mapProjectSummary));
    return {
      items,
      page: query.page,
      pageSize: query.pageSize,
      hasMore: rows.length > query.pageSize,
      total: count ?? null,
    };
  }

  private async listNetwork(query: Required<Pick<ProjectListQuery, 'status' | 'sort'>> & Pick<ProjectListQuery, 'search' | 'favoritesOnly'>): Promise<Project[]> {
    requireConfiguration();
    let request = supabase.from('projects').select('*').eq('status', query.status);
    if (query.search?.trim()) request = request.ilike('title', `%${this.escapeLike(query.search.trim())}%`);
    if (query.favoritesOnly) request = request.eq('is_favorite', true);
    const sort = query.sort;
    if (sort === 'NAME') request = request.order('title', { ascending: true });
    else if (sort === 'TYPE') request = request.order('project_type', { ascending: true }).order('title', { ascending: true });
    else request = request.order('updated_at', { ascending: false });
    const { data, error } = await request;
    if (error) throw error;
    return this.hydrateProjectImages((data as ProjectRow[]).map(mapProject));
  }
  /**
   * La obra y sus módulos.
   *
   * Tres capas, y la tercera existe por el modo avión: la caché en memoria
   * —veinte segundos, muere con la pestaña—, la red, y la copia en disco.
   *
   * Sin la tercera, una obra descargada se abría por sus capítulos pero no por
   * su ficha: en arranque en frío sin red no había título, ni color, ni perfil
   * de escritura, y la pantalla del proyecto no llegaba a montarse.
   *
   * Habla con `OfflineLibraryStore` y no con `OfflineLibraryService` a
   * propósito: ese servicio usa **este** repositorio para descargar, así que
   * pedirlo aquí cerraría un ciclo. El almacén no depende de nadie.
   */
  async get(id: string, options: { fresh?: boolean } = {}): Promise<{ project: Project; modules: ProjectModule[] }> {
    const owner=this.session.user()?.id;
    await this.assertNotLocallyDeleted(id,owner);
    if(this.offline&&!options.fresh){
      const local=await this.readOffline(id);
      if(local&&(await this.offline.list(id)).some(record=>record.kind==='WORKSPACE'&&record.syncState!=='SYNCED'))return local;
    }
    // Sin red se contesta con la copia del disco sin salir a preguntar: la
    // obra abre al instante en vez de esperar a que la petición se pierda.
    if (!options.fresh && (isBrowserOffline() || Capacitor.getPlatform() === 'android' || this.session.localAuthState?.() === 'SESSION_EXPIRED_OFFLINE')) {
      const cached = await this.readOffline(id);
      if (cached) return cached;
      if (isBrowserOffline()) throw new Error('Este proyecto aún no está disponible sin conexión en este dispositivo. Conéctate para descargarlo; los borradores locales se conservan.');
    }

    try {
      const workspace = await this.cache.getOrLoad(`project:${id}:workspace:${this.session.user()?.id??'anonymous'}`, () => this.getNetwork(id), {
        scope: 'project',
        ttlMs: 20_000,
      });
      if(this.session.user()?.id!==owner)throw Object.assign(new Error('La cuenta cambió durante la apertura.'),{code:'42501'});
      await this.assertNotLocallyDeleted(id,owner);
      void this.rememberOffline(id, workspace,owner);
      return this.localOverlay(workspace);
    } catch (error) {
      if(!mayUseLocalAfter(error))throw error;
      const cached = await this.readOffline(id);
      if (!cached) throw error;
      return cached;
    }
  }

  private async assertNotLocallyDeleted(id:string,userId:string|undefined):Promise<void>{
    if(!userId)return;
    const key=`${userId}:${id}`;
    let marker;
    if(!this.confirmedDeletions.has(key)){
      try{marker=await this.library.get(userId,'PROJECT_DELETION',id);}catch{return;}
      if(marker?.kind==='PROJECT_DELETION')this.confirmedDeletions.add(key);
    }
    if(this.confirmedDeletions.has(key))throw Object.assign(new Error('El proyecto fue eliminado definitivamente. Los cambios locales no sincronizados permanecen en Recuperación para exportarlos.'),{code:'PT404'});
  }

  private async rememberConfirmedDeletion(userId:string,id:string):Promise<void>{
    this.confirmedDeletions.add(`${userId}:${id}`);
    try{await this.library.markProjectDeleted(userId,id);}
    catch{console.warn('El servidor confirmó el borrado; no se pudo actualizar la caché local. Los borradores no sincronizados se conservan.');}
  }

  /** Guarda la ficha en disco para poder abrirla sin red. Nunca lanza. */
  private async rememberOffline(id: string, workspace: { project: Project; modules: ProjectModule[] },expectedUserId=this.session.user()?.id): Promise<void> {
    const userId = this.session.user()?.id;
    if (!userId||userId!==expectedUserId) return;
    try {
      await this.library.put([{
        key: libraryKey(userId, 'PROJECT', id),
        userId,
        projectId: id,
        kind: 'PROJECT',
        id,
        payload: workspace,
        cachedAt: new Date().toISOString(),
      }]);
    } catch {
      // Sin espacio o sin IndexedDB: refrescar la copia es un extra.
    }
  }

  private async readOffline(id: string): Promise<{ project: Project; modules: ProjectModule[] } | null> {
    const userId = this.session.user()?.id;
    if (!userId) return null;
    try {
      const entry = await this.library.get(userId, 'PROJECT', id);
      const payload = entry?.payload as { project?: Project; modules?: ProjectModule[] } | Project | undefined;
      if (!payload) return null;
      // La descarga guardaba solo el proyecto y este método guarda el
      // conjunto: se aceptan las dos formas para no invalidar lo ya bajado.
      if ('project' in payload && payload.project) {
        return this.localOverlay({ project: { ...payload.project, createdAt:new Date(payload.project.createdAt), updatedAt: new Date(payload.project.updatedAt), lastOpenedAt: payload.project.lastOpenedAt ? new Date(payload.project.lastOpenedAt) : null,
          deletedAt:payload.project.deletedAt ? new Date(payload.project.deletedAt) : null }, modules: (payload.modules ?? []).map(module => ({...module,createdAt:new Date(module.createdAt),updatedAt:new Date(module.updatedAt)})) });
      }
      const project = payload as Project;
      return this.localOverlay({ project: { ...project,createdAt:new Date(project.createdAt),updatedAt:new Date(project.updatedAt),lastOpenedAt:project.lastOpenedAt?new Date(project.lastOpenedAt):null,deletedAt:project.deletedAt?new Date(project.deletedAt):null }, modules: [] });
    } catch {
      return null;
    }
  }

  /** Patch only server-confirmed preferences into the existing account-scoped copy. */
  private async rememberWorkspaceMutation(id: string, patch: {project?: Project; module?: ProjectModule; modules?: ProjectModule[]}): Promise<void> {
    const userId = this.session.user()?.id;
    if (!userId) return;
    const cached = await this.readOffline(id);
    if (!cached || cached.project.userId !== userId || this.session.user()?.id !== userId) return;
    if (patch.project && patch.project.userId !== userId) return;
    await this.rememberOffline(id, {
      project: patch.project ?? cached.project,
      modules: patch.modules ?? cached.modules.map(module => patch.module && module.id === patch.module.id ? patch.module : module),
    });
  }

  /**
   * Applies the regular Project DTO conversion and batched signed-image lookup
   * to rows returned by a server-side read model. It deliberately does not
   * query `projects`: the aggregate has already supplied those rows.
   */
  async hydrateReadModelProjects(rows: readonly ProjectRow[]): Promise<Project[]> {
    return (await this.catalogOverlay(await this.hydrateProjectImages(rows.map(mapProject)))).items;
  }


  private async getNetwork(id: string): Promise<{ project: Project; modules: ProjectModule[] }> {
    requireConfiguration();
    const [projectResult, moduleResult] = await Promise.all([
      supabase.from('projects').select('*').eq('id', id).single(),
      supabase.from('project_modules').select('*').eq('project_id', id).order('position'),
    ]);
    if (projectResult.error) throw projectResult.error;
    const [project] = await this.hydrateProjectImages([mapProject(projectResult.data as ProjectRow)]);
    return Object.assign({project,modules:moduleResult.error?[]:(moduleResult.data as ModuleRow[]).map(mapModule)},{workspaceError:moduleResult.error?new Error('Los módulos no están disponibles. El manuscrito puede abrirse por separado.'):null});
  }
  async create(userId: string, draft: ProjectDraft): Promise<string> {
    requireConfiguration();
    const { templateForFormatKey, defaultProjectTemplateForType, getProjectTemplate } = await import('../domains/projects/project-template.catalog');
    const { selectedWorkspaceSeeds } = await import('../domains/projects/project-template.catalog');
    const { HIDDEN_SECTIONS_KEY, defaultHiddenSections } = await import('../domains/characters/character-sections');
    const formatTemplate = templateForFormatKey(draft.formatKey);
    const recommendedTemplate = defaultProjectTemplateForType(draft.projectType ?? 'CUSTOM');
    const effectiveTemplate = draft.formatKey ? formatTemplate : recommendedTemplate;
    const selectedTemplate = draft.templateMode === 'RECOMMENDED_TEMPLATE'
      ? effectiveTemplate
      : getProjectTemplate('CUSTOM_EMPTY');
    const editor = resolveEditorExperience({projectType:draft.projectType,formatKey:draft.formatKey,writingProfile:draft.writingProfile,editorExperience:draft.editorExperience});
    const payload = selectedWorkspaceSeeds(draft);
    const config_extras: Record<string, unknown> = {};
    if (draft.formatKey) config_extras['formatKey'] = draft.formatKey;
    // Las secciones de ficha que este formato no necesita nacen apagadas.
    // Quien escribe canciones no llega buscando el arco psicológico de nadie,
    // y empezar con todo esperando a que lo apague no lo hace nadie.
    const seccionesOcultas = defaultHiddenSections(draft.formatKey);
    if (seccionesOcultas.length) config_extras[HIDDEN_SECTIONS_KEY] = [...seccionesOcultas];
    if (draft.scope) config_extras['scope'] = draft.scope;
    if (draft.workStage) config_extras['workStage'] = draft.workStage;
    if (draft.workStyle) config_extras['workStyle'] = draft.workStyle;
    if (draft.tagline) config_extras['tagline'] = draft.tagline;
    if (draft.objectiveType) config_extras['objectiveType'] = draft.objectiveType;
    if (draft.wordGoal) config_extras['wordGoal'] = draft.wordGoal;
    if (draft.chapterGoal) config_extras['chapterGoal'] = draft.chapterGoal;
    if (draft.deadline) config_extras['deadline'] = draft.deadline;
    const { data, error } = await supabase.rpc('create_project_with_modules', {
      project_data: {
        user_id: userId,
        creation_key: draft.creationKey,
        title: draft.title.trim(),
        description: draft.description.trim() || null,
        project_type: draft.projectType,
        primary_genre: draft.primaryGenre,
        secondary_genres: draft.secondaryGenres,
        custom_genre: draft.primaryGenre === 'Otro' ? draft.customGenre.trim() : null,
        template_mode: draft.templateMode,
        template_id: selectedTemplate.key,
        cover_config: { color: draft.coverColor },
        primary_color: draft.coverColor,
        icon: selectedTemplate.icon,
        writing_locale: normalizeWritingLocale(draft.writingLocale),
        config: {
          experienceMode: newProjectExperienceMode(draft.experienceMode),
          writingProfile: editor.writingProfile,
          editorExperience: editor.key,
          recommendedFields: selectedTemplate.recommendedFields,
          terminology: selectedTemplate.terminology,
          initialFlow: selectedTemplate.initialFlow,
          ...config_extras,
        },
      },
      modules_data: payload,
    });
    if (error) throw error;
    const projectId = data as string;
    this.invalidation.projectLibraryChanged(projectId);
    return projectId;
  }
  async update(id: string, changes: ProjectUpdate): Promise<Project> {
    const mutation: Record<string, unknown> = {};
    const map: Record<Exclude<keyof ProjectUpdate, 'formatKey' | 'scope' | 'editorExperience' | 'experienceMode'>, string> = { title: 'title', description: 'description', projectType: 'project_type', writingLocale: 'writing_locale', primaryGenre: 'primary_genre', secondaryGenres: 'secondary_genres', customGenre: 'custom_genre', templateId: 'template_id', coverMediaId: 'cover_media_id', representativeMediaId: 'representative_media_id', primaryColor: 'primary_color', icon: 'icon', tagline: 'tagline', progress: 'progress', status: 'status', isFavorite: 'is_favorite' };
    for (const [key, column] of Object.entries(map) as [keyof ProjectUpdate, string][]) {
      const value = changes[key];
      if (value === undefined) continue;
      const resolved = key === 'title' ? (value as string).trim()
        : key === 'description' ? ((value as string | null)?.trim() ?? null)
        : key === 'writingLocale' ? normalizeWritingLocale(value)
        : key === 'primaryGenre' ? ((value as string | null)?.trim() ?? null)
        : key === 'customGenre' ? ((value as string | null)?.trim() ?? null)
        : key === 'tagline' ? ((value as string | null)?.trim() ?? null)
        : key === 'secondaryGenres' ? [...(value as readonly string[])]
        : key === 'progress' ? Math.max(0, Math.min(100, Math.round(value as number)))
        : value;
      mutation[column] = resolved;
    }
    const workspacePatch: Record<string, unknown> = changes.experienceMode === undefined ? {} : experienceConfigPatch(changes.experienceMode);
    if (changes.formatKey !== undefined) workspacePatch['formatKey'] = changes.formatKey;
    if (changes.scope !== undefined) workspacePatch['scope'] = changes.scope;
    if (changes.editorExperience !== undefined) {
      const editor = resolveEditorExperience({ editorExperience: changes.editorExperience });
      workspacePatch['editorExperience'] = editor.key;
      workspacePatch['writingProfile'] = editor.writingProfile;
    }
    const hasWorkspacePatch = Object.keys(workspacePatch).length > 0;
    if(this.offline){
      const current=await this.get(id);
      if(current.project.userId!==this.session.user()?.id)throw new Error('No puedes editar esta copia local.');
      const record=await this.offline.captureWorkspace({ownerId:current.project.userId,projectId:id,target:'PROJECT',snapshot:current.project,mutation,configPatch:workspacePatch});
      this.invalidation.projectLibraryChanged(id);
      return {...record.payload['snapshot'] as Project,localRevision:record.localRevision};
    }
    let data: unknown = null;
    // Compare-and-swap config and identity together. Never replace sibling keys
    // with a stale read, and never modify document content when changing editor.
    for (let attempt = 0; attempt < 3; attempt++) {
      let revision: string | undefined;
      if (hasWorkspacePatch) {
        const current = await supabase.from('projects').select('config,updated_at').eq('id', id).single();
        if (current.error) throw current.error;
        revision = current.data.updated_at;
        mutation['config'] = { ...(current.data.config ?? {}), ...workspacePatch };
      }
      let query = supabase.from('projects').update(mutation).eq('id', id);
      if (revision) query = query.eq('updated_at', revision);
      const result = await query.select('*').maybeSingle();
      if (result.error) throw result.error;
      if (result.data) { data = result.data; break; }
      if (!hasWorkspacePatch) break;
    }
    if (!data) throw new Error('La configuración cambió o no está disponible. Recarga y vuelve a guardar; tu contenido no se modificó.');
    const [project] = await this.hydrateProjectImages([mapProject(data as ProjectRow)]);
    this.invalidation.projectLibraryChanged(id);
    await this.rememberWorkspaceMutation(id, {project});
    return project;
  }

  async setStatus(id: string, status: ProjectStatus, expectedRevision?:string): Promise<void> {
    if(this.offline){
      if(expectedRevision&&(await this.get(id)).project.revisionToken!==expectedRevision)throw (await import('../domains/offline/workspace-mutation')).workspaceConflict();
      await this.update(id,{status});return;
    }
    const lifecycle=expectedRevision?null:await this.lifecycle(id);
    const revision=expectedRevision??lifecycle?.revision;
    if(!revision)throw new Error('No se puede cambiar el estado. Actualiza el proyecto; tus borradores locales se conservan.');
    const result = await supabase.from('projects').update({ status }).eq('id', id).eq('updated_at',revision)
      .select('*').maybeSingle();
    requireMutationRow(result, 'El estado del proyecto no se aplicó.');
    this.invalidation.projectLibraryChanged(id);
    await this.rememberWorkspaceMutation(id,{project:mapProject(result.data as ProjectRow)});
  }

  async setFavorite(id: string, isFavorite: boolean): Promise<void> {
    if(this.offline){await this.update(id,{isFavorite});return;}
    const result = await supabase.from('projects').update({ is_favorite: isFavorite }).eq('id', id)
      .select('id').maybeSingle();
    requireMutationRow(result, 'El favorito del proyecto no se aplicó.');
    this.invalidation.projectLibraryChanged(id);
  }

  async duplicate(id: string): Promise<string> {
    const { data, error } = await supabase.rpc('duplicate_project', { source_project_id: id });
    if (error) throw error;
    const duplicateId = data as string;
    this.invalidation.projectLibraryChanged(duplicateId);
    return duplicateId;
  }

  async lifecycle(id:string):Promise<{state:'ACTIVE'|'ARCHIVED'|'TRASHED'|'DELETED'|'NOT_FOUND';revision?:string}>{
    const owner=this.session.user()?.id;
    let {data,error}=await supabase.rpc('read_project_lifecycle',{target_project_id:id});
    // Additive rollout: old backends can still sync existing projects through
    // their original RLS read. Never downgrade the revision-checked DELETE RPC.
    if(error?.code==='PGRST202'){
      const legacy=await supabase.from('projects').select('status,updated_at').eq('id',id).maybeSingle();
      error=legacy.error;
      data=legacy.data?{state:legacy.data.status,revision:legacy.data.updated_at}:{state:'NOT_FOUND'};
    }
    if(error)throw error;
    if(!owner||this.session.user()?.id!==owner)throw new Error('La cuenta cambió durante la comprobación del proyecto.');
    const value=data as {state:string;revision?:string};
    if(!value||!['ACTIVE','ARCHIVED','TRASHED','DELETED','NOT_FOUND'].includes(value.state))throw new Error('No se pudo comprobar el estado del proyecto.');
    if(value.state==='DELETED'){this.invalidation.projectLibraryChanged(id);await this.rememberConfirmedDeletion(owner,id);}
    return value as {state:'ACTIVE'|'ARCHIVED'|'TRASHED'|'DELETED'|'NOT_FOUND';revision?:string};
  }

  async deleteForever(id: string, expectedRevision?:string): Promise<void> {
    const owner=this.session.user()?.id;
    const media = await supabase.from('media_assets')
      .select('id,storage_provider,storage_path,object_key')
      .eq('project_id', id);
    if (media.error) throw media.error;
    const targets = ((media.data ?? []) as ProjectMediaRow[])
      .map(row => resolveMediaStorageTarget(row.id, row));
    // Two-argument compatibility remains for old local callers. Current screens
    // always pass the precise revision that the writer reviewed.
    const { error } = await supabase.rpc('delete_project_forever', { target_project_id: id, confirmation: 'ELIMINAR PROYECTO',...(expectedRevision?{expected_updated_at:expectedRevision}:{}) });
    if (error) throw error;
    // ACK precedes local invalidation. Never erase the separate unsent outbox.
    this.invalidation.projectLibraryChanged(id);
    if(owner)await this.rememberConfirmedDeletion(owner,id);
    // The DB deletion trigger already persisted storage_cleanup_queue atomically.
    // An optional immediate attempt must not turn a committed deletion into a
    // failed UI operation or keep the deleted project in the read cache.
    try{
      const failed = await this.mediaStorage.removeMany(targets);
      if(failed.length)console.warn('Limpieza de archivos pendiente; la solicitud durable del servidor se conserva.');
    }catch{console.warn('Limpieza de archivos pendiente; la solicitud durable del servidor se conserva.');}
  }

  async touchOpened(id: string): Promise<void> {
    const result = await supabase.from('projects').update({ last_opened_at: new Date().toISOString() }).eq('id', id)
      .select('id').maybeSingle();
    requireMutationRow(result, 'No se pudo confirmar la apertura del proyecto.');
    this.invalidation.projectLibraryChanged(id);
  }

  /** Reads the project's workspace configuration blob. */
  async readConfig(id: string): Promise<Record<string, unknown>> {
    if(this.offline){
      const local=await this.readOffline(id);
      if(local?.project.config)return local.project.config;
      if(isBrowserOffline()||this.session.localAuthState?.()==='SESSION_EXPIRED_OFFLINE')throw new Error('Esta copia antigua no incluye la configuración. Actualízala con conexión; los documentos locales se conservan.');
    }
    const { data, error } = await supabase.from('projects').select('config').eq('id', id).maybeSingle();
    if (error) throw error;
    const config = data?.['config'];
    return config && typeof config === 'object' && !Array.isArray(config)
      ? config as Record<string, unknown>
      : {};
  }

  /**
   * Merges keys into `projects.config` without disturbing its siblings.
   *
   * `config` is shared ground: the creation wizard's format/scope/goals live
   * there alongside Project DNA and backup bookkeeping. A plain update would
   * replace the whole blob and silently erase whichever feature wrote last,
   * so every writer has to go through this read-merge-write.
   */
  async mergeConfig(id: string, patch: Record<string, unknown>): Promise<Record<string, unknown>> {
    if(this.offline){
      const current=await this.get(id);
      if(current.project.userId!==this.session.user()?.id)throw new Error('No puedes editar esta copia local.');
      const record=await this.offline.captureWorkspace({ownerId:current.project.userId,projectId:id,target:'PROJECT',snapshot:current.project,mutation:{},configPatch:patch});
      this.invalidation.projectLibraryChanged(id);
      return (record.payload['snapshot'] as Project).config??{};
    }
    const current = await this.readConfig(id);
    const next = { ...current, ...patch };
    const result = await supabase.from('projects').update({ config: next }).eq('id', id)
      .select('id').maybeSingle();
    requireMutationRow(result, 'La configuración del proyecto no se guardó.');
    this.invalidation.projectLibraryChanged(id);
    return next;
  }

  async updateModule(projectId: string, moduleId: string, changes: ProjectModuleUpdate): Promise<ProjectModule> {
    const mutation: Record<string, unknown> = {};
    if (changes.name !== undefined) mutation['display_name'] = changes.name.trim();
    if (changes.description !== undefined) mutation['description'] = changes.description?.trim() || null;
    if (changes.icon !== undefined) mutation['icon'] = changes.icon;
    if (changes.color !== undefined) mutation['color'] = changes.color;
    if (changes.viewMode !== undefined) mutation['view_mode'] = changes.viewMode;
    if (changes.cardSize !== undefined) mutation['card_size'] = changes.cardSize;
    if (changes.isHidden !== undefined) mutation['is_hidden'] = changes.isHidden;
    if (changes.isFavorite !== undefined) mutation['is_favorite'] = changes.isFavorite;
    if (changes.position !== undefined) mutation['position'] = changes.position;
    if (changes.config !== undefined) mutation['config'] = changes.config;
    if(this.offline){
      const current=await this.get(projectId),module=current.modules.find(value=>value.id===moduleId);
      if(!module||current.project.userId!==this.session.user()?.id)throw new Error('Este módulo no está disponible en la copia local.');
      const record=await this.offline.captureWorkspace({ownerId:current.project.userId,projectId,target:'MODULE',snapshot:module,mutation});
      this.invalidation.projectChanged(projectId);
      return {...record.payload['snapshot'] as ProjectModule,localRevision:record.localRevision};
    }
    const { data, error } = await supabase.from('project_modules').update(mutation)
      .eq('project_id', projectId).eq('id', moduleId).select('*').single();
    if (error) throw error;
    this.invalidation.projectChanged(projectId);
    const module = mapModule(data as ModuleRow);
    await this.rememberWorkspaceMutation(projectId, {module});
    return module;
  }

  /** Concrete remote read for comparison: never compare a pending overlay to itself. */
  async readWorkspaceRemote(record:OfflineRecord):Promise<{raw:Record<string,unknown>;snapshot:Project|ProjectModule;revision:string}>{
    const owner=this.session.user()?.id,target=record.payload['target'];
    if(!owner||owner!==record.userId||record.kind!=='WORKSPACE'||!record.remoteId||!['PROJECT','MODULE'].includes(String(target)))throw Object.assign(new Error('Copia de configuración no autorizada.'),{code:'42501'});
    const table=target==='PROJECT'?'projects':'project_modules';
    let query=supabase.from(table).select('*').eq('id',record.remoteId);
    query=target==='PROJECT'?query.eq('id',record.projectId):query.eq('project_id',record.projectId);
    const result=await query.maybeSingle();
    if(result.error)throw result.error;
    if(this.session.user()?.id!==owner)throw Object.assign(new Error('La cuenta cambió durante la comparación.'),{code:'42501'});
    if(!result.data)throw Object.assign(new Error('La configuración ya no existe o no es accesible. La copia local se conserva.'),{code:'PT404'});
    const raw=result.data as Record<string,unknown>;
    if(typeof raw['updated_at']!=='string')throw new Error('No se pudo leer la revisión de configuración.');
    return {raw,revision:raw['updated_at'],snapshot:target==='PROJECT'?mapProject(raw as unknown as ProjectRow):mapModule(raw as unknown as ModuleRow)};
  }

  /** CAS + idempotent ACK recovery; no migration or new backend is required. */
  async syncWorkspace(record:OfflineRecord,force=false):Promise<{id:string;updatedAt:string}>{
    const {replayWorkspace}=await import('../domains/offline/workspace-replay');
    const target=record.payload['target'];
    const confirmed=await replayWorkspace(record,force,{client:supabase,userId:()=>this.session.user()?.id,read:()=>this.readWorkspaceRemote(record),
      map:raw=>target==='PROJECT'?mapProject(raw as unknown as ProjectRow):mapModule(raw as unknown as ModuleRow)});
    await this.rememberWorkspaceMutation(record.projectId,target==='PROJECT'?{project:confirmed.snapshot as Project}:{module:confirmed.snapshot as ProjectModule});
    this.invalidation.projectLibraryChanged(record.projectId);
    return {id:record.remoteId!,updatedAt:confirmed.revision};
  }

  async acceptWorkspaceRemote(record:OfflineRecord):Promise<void>{
    const remote=await this.readWorkspaceRemote(record);
    const owner=this.session.user()?.id;
    if(!owner)throw new Error('Inicia sesión para comparar.');
    // Persist the remote choice before retiring the local conflict.
    const entry=await this.library.get(owner,'PROJECT',record.projectId);
    const cached=entry?.payload as {project:Project;modules:ProjectModule[]}|undefined;
    if(!cached?.project)throw new Error('No se pudo guardar la elección del servidor. La copia local se conserva.');
    const workspace=record.payload['target']==='PROJECT'?{...cached,project:remote.snapshot as Project}
      :{...cached,modules:cached.modules.map(module=>module.id===record.remoteId?remote.snapshot as ProjectModule:module)};
    await this.library.put([{...entry!,payload:workspace,cachedAt:new Date().toISOString()}]);
    if(this.session.user()?.id!==owner)throw new Error('La cuenta cambió durante la elección.');
    await this.offline?.remove(record.localId,record);
    this.invalidation.projectLibraryChanged(record.projectId);
  }

  async reorderModules(projectId: string, orderedModuleIds: readonly string[]): Promise<ProjectModule[]> {
    const { error } = await supabase.rpc('reorder_project_modules', {
      target_project_id: projectId,
      ordered_module_ids: [...orderedModuleIds],
    });
    if (error) throw error;
    const { data, error: listError } = await supabase.from('project_modules').select('*')
      .eq('project_id', projectId).order('position');
    if (listError) throw listError;
    this.invalidation.projectChanged(projectId);
    const modules = (data as ModuleRow[]).map(mapModule);
    await this.rememberWorkspaceMutation(projectId, {modules});
    return modules;
  }

  async deleteCustomModule(projectId: string, moduleId: string): Promise<void> {
    const { data, error: readError } = await supabase.from('project_modules').select('is_custom')
      .eq('project_id', projectId).eq('id', moduleId).single();
    if (readError) throw readError;
    if (!data?.['is_custom']) throw new Error('Solo se pueden eliminar definitivamente los módulos personalizados.');
    const { error } = await supabase.rpc('delete_custom_module', {
      target_project_id: projectId,
      target_module_id: moduleId,
      confirmation_text: 'ELIMINAR MÓDULO',
    });
    if (error) throw error;
    this.invalidation.projectChanged(projectId);
  }

  /** @deprecated Projects now use a recoverable trash lifecycle. */
  async remove(id: string): Promise<void> { await this.setStatus(id, 'TRASHED'); }

  private async hydrateProjectImages<T extends {
    readonly coverMediaId: string | null;
    readonly representativeMediaId: string | null;
    readonly coverUrl: string | null;
    readonly representativeImageUrl: string | null;
  }>(projects: readonly T[]): Promise<T[]> {
    const mediaIds = Array.from(new Set(projects.flatMap(project => [project.coverMediaId, project.representativeMediaId]).filter((id): id is string => Boolean(id))));
    if (!mediaIds.length) return [...projects];
    const withoutResolvedMedia = () => projects.map(project => ({
      ...project,
      coverUrl: project.coverUrl,
      representativeImageUrl: null,
    }));

    try {
      const { data, error } = await supabase.from('media_assets')
        .select('id,storage_provider,storage_path,object_key')
        .in('id', mediaIds);
      if (error) {
        console.warn('[projects.images] No se pudieron cargar los metadatos de las imágenes.', error);
        return withoutResolvedMedia();
      }
      const rows = (data ?? []) as ProjectMediaRow[];
      if (!rows.length) return withoutResolvedMedia();
      const urls = await this.mediaStorage.resolveReadUrls(
        rows.map(row => resolveMediaStorageTarget(row.id, row)),
        3600,
      );
      return projects.map(project => ({
        ...project,
        coverUrl: project.coverMediaId ? urls.get(project.coverMediaId) ?? project.coverUrl : project.coverUrl,
        representativeImageUrl: project.representativeMediaId ? urls.get(project.representativeMediaId) ?? null : null,
      }));
    } catch (error) {
      console.warn('[projects.images] Las imágenes no están disponibles; se usarán portadas de respaldo.', error);
      return withoutResolvedMedia();
    }
  }

  private escapeLike(value: string): string { return value.replaceAll('%', String.raw`\%`).replaceAll('_', String.raw`\_`); }
}
