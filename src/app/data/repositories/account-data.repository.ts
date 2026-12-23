import { MediaStorageProvider } from '../../domains/media/media-storage.port';

export const LEGACY_ACCOUNT_EXPORT_TABLES = [
  'project_modules', 'entity_type_definitions', 'field_definitions', 'entities', 'documents', 'document_versions',
  'writing_sessions', 'document_revision_marks', 'media_assets', 'entity_relations', 'document_entity_links',
  'quick_ideas', 'timeline_events', 'timeline_event_entities', 'story_threads', 'story_thread_beats',
  'story_thread_entities', 'continuity_states', 'user_gamification', 'user_stats', 'user_achievements',
  'user_titles', 'user_activity_days', 'user_writing_goals', 'gamification_xp_events', 'user_rewards',
  'user_cosmetics',
] as const;

export const ACCOUNT_EXPORT_TABLES = [
  ...LEGACY_ACCOUNT_EXPORT_TABLES,
  'document_review_findings',
  'document_tags',
  'project_tags',
  'story_canon_contracts',
  'story_compiler_runs',
  'story_compiler_findings',
  'story_compiler_exceptions',
  'story_compiler_project_state',
  'narrative_review_runs',
  'project_ai_memory',
  'project_memberships',
  'project_invitations',
  'project_files',
  'user_entitlements',
  'applied_rewards',
  'subscriptions',
  'notification_preferences',
  'notification_log',
  'email_preferences',
  'email_log',
  'legal_acceptances',
  'premium_storage_quotas',
  'ink_wallets',
  'ink_ledger',
  'user_mascots',
  'user_mascot_equipment',
  'mascot_interactions',
  'writing_assistant_requests',
  'user_test_catalog_state',
  'purchase_verification_state',
  'daily_wheel_spins',
  'rewarded_wheel_spins',
  'rewarded_ad_sessions',
] as const;

export interface AccountExportData {
  readonly coverage?: 'DATABASE_CATALOG' | 'LEGACY_PARTIAL';
  readonly limitations?: readonly string[];
  readonly profile: Record<string, unknown> | null;
  readonly projects: readonly Record<string, unknown>[];
  readonly content: Readonly<Record<string, readonly unknown[]>>;
}

/**
 * Un archivo de la cuenta, con el proveedor que lo guarda.
 *
 * Scriptoria almacena media en dos sitios a la vez mientras dura la migración
 * a R2. Una lista de rutas a secas —lo que había antes— sólo describe los de
 * Supabase, y al borrar la cuenta dejaría **cada objeto de R2 huérfano para
 * siempre**: la fila que conocía su clave desaparece con la cascada, así que
 * después ya no hay forma de saber qué borrar.
 */
export interface OwnedStorageObject {
  readonly kind?: 'MEDIA' | 'PREMIUM_FILE' | 'PROFILE_IMAGE';
  readonly ownerId?: string;
  readonly provider: MediaStorageProvider;
  /** Supabase path or opaque row ID for server-authorized R2 deletion. */
  readonly locator: string;
}

/** Account-level data boundary, including the destructive server RPC. */
export abstract class AccountDataRepository {
  abstract getProjectTitles(projectIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
  abstract loadExportData(userId: string): Promise<AccountExportData>;
  /** Todo lo que la cuenta guarda en cualquier proveedor. */
  abstract listOwnedStorageObjects(): Promise<OwnedStorageObject[]>;
  abstract deleteOwnAccount(confirmation: string): Promise<void>;
  abstract removeStoredObjects(objects: readonly OwnedStorageObject[]): Promise<void>;
  abstract signOutLocal(): Promise<void>;
}
