import { Provider } from '@angular/core';
import { AppearanceRepository } from './repositories/appearance.repository';
import { EmailPreferencesRepository } from './repositories/email-preferences.repository';
import { PushPreferencesRepository } from './repositories/push-preferences.repository';
import { LegalRepository } from './repositories/legal.repository';
import { MediaStoragePort } from '../domains/media/media-storage.port';
import { PremiumFileStoragePort } from '../domains/files/premium-file-storage.port';
import { AccountDataRepository } from './repositories/account-data.repository';
import { AdRuntimeConfigRepository } from './repositories/ad-runtime-config.repository';
import { ChallengeContextRepository } from './repositories/challenge-context.repository';
import { DocumentRepository } from './repositories/document.repository';
import { EntitlementsRepository } from './repositories/entitlements.repository';
import { EntityRepository } from './repositories/entity.repository';
import { FieldDefinitionRepository } from './repositories/field-definition.repository';
import { GamificationRepository } from './repositories/gamification.repository';
import { MediaRepository } from './repositories/media.repository';
import { QuickIdeaRepository } from './repositories/quick-idea.repository';
import { NarrativeReviewRepository } from './repositories/narrative-review.repository';
import { ProjectThemeRepository } from './repositories/project-theme.repository';
import { ProjectExportRepository } from './repositories/project-export.repository';
import { ProfileSettingsRepository } from './repositories/profile-settings.repository';
import { ProjectModuleDataRepository } from './repositories/project-module-data.repository';
import { PurchaseVerificationRepository } from './repositories/purchase-verification.repository';
import { QuickIdeaSyncRepository } from './repositories/quick-idea-sync.repository';
import { RelationRepository } from './repositories/relation.repository';
import { SprintRepository } from './repositories/sprint.repository';
import { PlotRepository } from './repositories/plot.repository';
import { ProjectContextRepository } from './repositories/project-context.repository';
import { TimelineRepository } from './repositories/timeline.repository';
import { SearchRepository } from './repositories/search.repository';
import { SupabaseAppearanceRepository } from './supabase/supabase-appearance.repository';
import { SupabaseEmailPreferencesRepository } from './supabase/supabase-email-preferences.repository';
import { SupabasePushPreferencesRepository } from './supabase/supabase-push-preferences.repository';
import { SupabaseLegalRepository } from './supabase/supabase-legal.repository';
import { MediaStorageRouter } from './storage/media-storage.router';
import { SupabasePremiumFileStorageAdapter } from './storage/supabase-premium-file-storage.adapter';
import { SupabaseAccountDataRepository } from './supabase/supabase-account-data.repository';
import { SupabaseAdRuntimeConfigRepository } from './supabase/supabase-ad-runtime-config.repository';
import { SupabaseChallengeContextRepository } from './supabase/supabase-challenge-context.repository';
import { SupabaseDocumentRepository } from './supabase/supabase-document.repository';
import { OfflineAwareDocumentRepository } from './supabase/offline-aware-document.repository';
import { OfflineAwareEntityRepository } from './supabase/offline-aware-entity.repository';
import { SupabaseEntitlementsRepository } from './supabase/supabase-entitlements.repository';
import { SupabaseEntityRepository } from './supabase/supabase-entity.repository';
import { SupabaseFieldDefinitionRepository } from './supabase/supabase-field-definition.repository';
import { SupabaseGamificationRepository } from './supabase/supabase-gamification.repository';
import { SupabaseMediaRepository } from './supabase/supabase-media.repository';
import { OfflineAwareMediaRepository } from './supabase/offline-aware-media.repository';
import { SupabaseQuickIdeaRepository } from './supabase/supabase-quick-idea.repository';
import { SupabaseNarrativeReviewRepository } from './supabase/supabase-narrative-review.repository';
import { SupabaseProjectThemeRepository } from './supabase/supabase-project-theme.repository';
import { SupabaseProjectExportRepository } from './supabase/supabase-project-export.repository';
import { SupabaseProfileSettingsRepository } from './supabase/supabase-profile-settings.repository';
import { SupabaseProjectModuleDataRepository } from './supabase/supabase-project-module-data.repository';
import { SupabasePurchaseVerificationRepository } from './supabase/supabase-purchase-verification.repository';
import { SupabaseQuickIdeaSyncRepository } from './supabase/supabase-quick-idea-sync.repository';
import { SupabaseRelationRepository } from './supabase/supabase-relation.repository';
import { SupabaseSprintRepository } from './supabase/supabase-sprint.repository';
import { SupabasePlotRepository } from './supabase/supabase-plot.repository';
import { SupabaseProjectContextRepository } from './supabase/supabase-project-context.repository';
import { SupabaseTimelineRepository } from './supabase/supabase-timeline.repository';
import { SupabaseSearchRepository } from './supabase/supabase-search.repository';
import { ProjectTagRepository } from './repositories/project-tag.repository';
import { SupabaseProjectTagRepository } from './supabase/supabase-project-tag.repository';
import { WritingAssistantRepository } from './repositories/writing-assistant.repository';
import { SupabaseWritingAssistantRepository } from './supabase/supabase-writing-assistant.repository';
import { InkRepository } from './repositories/ink.repository';
import { SupabaseInkRepository } from './supabase/supabase-ink.repository';
import { MascotRepository } from './repositories/mascot.repository';
import { SupabaseMascotRepository } from './supabase/supabase-mascot.repository';
import { AssistantMemoryRepository } from './repositories/assistant-memory.repository';
import { SupabaseAssistantMemoryRepository } from './supabase/supabase-assistant-memory.repository';

export const ENTITY_DATA_PROVIDERS: Provider[] = [
  { provide: AccountDataRepository, useExisting: SupabaseAccountDataRepository },
  { provide: AdRuntimeConfigRepository, useExisting: SupabaseAdRuntimeConfigRepository },
  // Las fichas también leen de la copia local: consultar un personaje a
  // mitad de escena es lo que se hace en un avión.
  { provide: EntityRepository, useExisting: OfflineAwareEntityRepository },
  { provide: FieldDefinitionRepository, useExisting: SupabaseFieldDefinitionRepository },
  { provide: GamificationRepository, useExisting: SupabaseGamificationRepository },
  { provide: MediaRepository, useExisting: OfflineAwareMediaRepository },
  { provide: RelationRepository, useExisting: SupabaseRelationRepository },
  { provide: SprintRepository, useExisting: SupabaseSprintRepository },
  // The Command Palette lives in the shell, above every route, so search can
  // no longer be a page-local binding.
  { provide: SearchRepository, useExisting: SupabaseSearchRepository },
  // Backlinks, Scene Memory, Health and Pins all read through one port.
  { provide: ProjectContextRepository, useExisting: SupabaseProjectContextRepository },
  // The .scriptoria importer restores timeline and plot from the shell, so
  // these can no longer be page-local bindings.
  { provide: TimelineRepository, useExisting: SupabaseTimelineRepository },
  { provide: PlotRepository, useExisting: SupabasePlotRepository },
  { provide: AppearanceRepository, useExisting: SupabaseAppearanceRepository },
  { provide: EmailPreferencesRepository, useExisting: SupabaseEmailPreferencesRepository },
  { provide: PushPreferencesRepository, useExisting: SupabasePushPreferencesRepository },
  { provide: LegalRepository, useExisting: SupabaseLegalRepository },
  // Every new image goes to private R2. Supabase remains a compatibility
  // reader for historical images. Heavy Premium files use a separate bucket.
  { provide: MediaStoragePort, useExisting: MediaStorageRouter },
  { provide: PremiumFileStoragePort, useExisting: SupabasePremiumFileStorageAdapter },
  // Las lecturas de documentos pasan por la capa que sabe leer la copia
  // local: sin ella, una obra descargada estaría en el disco sin que nadie
  // la mirara. Las escrituras siguen yendo directas.
  { provide: DocumentRepository, useExisting: OfflineAwareDocumentRepository },
  { provide: QuickIdeaRepository, useExisting: SupabaseQuickIdeaRepository },
  { provide: NarrativeReviewRepository, useExisting: SupabaseNarrativeReviewRepository },
  { provide: EntitlementsRepository, useExisting: SupabaseEntitlementsRepository },
  { provide: ChallengeContextRepository, useExisting: SupabaseChallengeContextRepository },
  { provide: PurchaseVerificationRepository, useExisting: SupabasePurchaseVerificationRepository },
  { provide: QuickIdeaSyncRepository, useExisting: SupabaseQuickIdeaSyncRepository },
  { provide: ProjectThemeRepository, useExisting: SupabaseProjectThemeRepository },
  { provide: ProjectExportRepository, useExisting: SupabaseProjectExportRepository },
  { provide: ProfileSettingsRepository, useExisting: SupabaseProfileSettingsRepository },
  { provide: ProjectModuleDataRepository, useExisting: SupabaseProjectModuleDataRepository },
  // `@` references and `#` tags reconcile through RPCs, so an autosave replay
  // converges instead of accumulating duplicate links.
  { provide: ProjectTagRepository, useExisting: SupabaseProjectTagRepository },
  // Gemini is always reached through the authenticated Edge Function. Keeping
  // this behind a repository prevents an API key or provider contract from
  // leaking into the editor bundle.
  { provide: WritingAssistantRepository, useExisting: SupabaseWritingAssistantRepository },
  { provide: AssistantMemoryRepository, useExisting: SupabaseAssistantMemoryRepository },
  { provide: InkRepository, useExisting: SupabaseInkRepository },
  { provide: MascotRepository, useExisting: SupabaseMascotRepository },
];
