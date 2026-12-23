import { inject } from '@angular/core';
import { CanActivateFn, Routes, Router } from '@angular/router';
import { SessionService } from './core/services';
import { environment } from '../environments/environment';

const privateGuard: CanActivateFn = async () => {
  const session = inject(SessionService); const router = inject(Router);
  if (!session.ready()) await session.restore();
  // Cached identity opens account-scoped local data. Remote authorization is
  // still enforced by Auth/RLS; a hung backend must not hold navigation hostage.
  void session.validateLiveSession();
  return session.isAuthenticated() || router.createUrlTree([session.mfaRequired() ? '/auth/mfa' : '/auth/login']);
};
const publicGuard: CanActivateFn = async () => {
  const session = inject(SessionService); const router = inject(Router);
  if (!session.ready()) await session.restore();
  return !session.isAuthenticated() || router.createUrlTree(['/home']);
};

export const routes: Routes = [
  ...(!environment.production ? [{
    path: '__visual/specialized-editors',
    loadComponent: () => import('./domains/documents/specialized-editor-visual-preview.page')
      .then(m => m.SpecializedEditorVisualPreviewPage),
  }] : []),
  { path: '', loadComponent: () => import('./features/landing/splash/splash.page').then(m => m.SplashPage) },
  // Sin `privateGuard`, a propósito: es la única ruta que se sirve sin sesión.
  // El token es la única credencial, y las funciones que lo resuelven lo
  // validan en cada llamada. Un lector beta no debería tener que crear cuenta
  // para leer un capítulo que le mandó un amigo.
  { path: 'leer-beta/:token', loadComponent: () => import('./domains/beta-readers/beta-read.page').then(m => m.BetaReadPage) },
  { path: 'welcome', loadComponent: () => import('./features/landing/welcome/welcome.page').then(m => m.WelcomePage) },
  { path: 'auth/login', canActivate: [publicGuard], loadComponent: () => import('./domains/auth/auth-login.page').then(m => m.AuthLoginPage) },
  { path: 'auth/callback', loadComponent: () => import('./domains/auth/auth-callback.page').then(m => m.AuthCallbackPage) },
  { path: 'auth/mfa', loadComponent: () => import('./domains/auth/auth-mfa.page').then(m => m.AuthMfaPage) },
  { path: 'settings/security', canActivate: [privateGuard], loadComponent: () => import('./domains/auth/security.page').then(m => m.SecurityPage) },
  { path: 'auth/register', canActivate: [publicGuard], loadComponent: () => import('./features/pages').then(m => m.RegisterPage) },
  { path: 'auth/forgot-password', canActivate: [publicGuard], loadComponent: () => import('./features/pages').then(m => m.ForgotPasswordPage) },
  { path: 'auth/update-password', loadComponent: () => import('./features/pages').then(m => m.UpdatePasswordPage) },
  { path: 'home', canActivate: [privateGuard], loadComponent: () => import('./features/home/home.page').then(m => m.HomePage) },
  { path: 'projects', pathMatch: 'full', canActivate: [privateGuard], loadComponent: () => import('./domains/projects/projects-home.page').then(m => m.ProjectsHomePage) },
  { path: 'recovery', canActivate: [privateGuard], loadComponent: () => import('./domains/archive/project-recovery.page').then(m => m.ProjectRecoveryPage) },
  { path: 'escribir', canActivate: [privateGuard], loadComponent: () => import('./domains/documents/writer-entry.page').then(m => m.WriterEntryPage) },
  { path: 'recompensas', canActivate: [privateGuard], loadComponent: () => import('./domains/gamification/rewards-vault.page').then(m => m.RewardsVaultPage) },
  { path: 'mascotas', canActivate: [privateGuard], loadComponent: () => import('./domains/mascots/companions.page').then(m => m.CompanionsPage) },
  { path: 'projects/new', pathMatch: 'full', redirectTo: 'projects/new/type' },
  { path: 'projects/new/:step', canActivate: [privateGuard], loadComponent: () => import('./features/pages').then(m => m.WizardPage) },
  { path: 'projects/:projectId/characters', canActivate: [privateGuard], loadComponent: () => import('./domains/characters/characters.page').then(m => m.CharactersPage) },
  { path: 'projects/:projectId/characters/:entityId/media', canActivate: [privateGuard], loadComponent: () => import('./domains/characters/character-media.page').then(m => m.CharacterMediaPage) },
  { path: 'projects/:projectId/characters/:entityId/relationships', canActivate: [privateGuard], loadComponent: () => import('./domains/characters/character-relations.page').then(m => m.CharacterRelationsPage) },
  { path: 'projects/:projectId/characters/:entityId/narrative', canActivate: [privateGuard], loadComponent: () => import('./domains/characters/character-narrative.page').then(m => m.CharacterNarrativePage) },
  { path: 'projects/:projectId/characters/:entityId/fields', canActivate: [privateGuard], loadComponent: () => import('./domains/characters/character-fields.page').then(m => m.CharacterFieldsPage) },
  { path: 'projects/:projectId/characters/:entityId', canActivate: [privateGuard], loadComponent: () => import('./domains/characters/character-detail.page').then(m => m.CharacterDetailPage) },
  { path: 'projects/:projectId/worldbuilding', canActivate: [privateGuard], loadComponent: () => import('./domains/worldbuilding/worldbuilding.page').then(m => m.WorldbuildingPage) },
  { path: 'projects/:projectId/worldbuilding/:entityId/media', canActivate: [privateGuard], loadComponent: () => import('./domains/characters/character-media.page').then(m => m.CharacterMediaPage) },
  { path: 'projects/:projectId/worldbuilding/:entityId', canActivate: [privateGuard], loadComponent: () => import('./domains/worldbuilding/worldbuilding-detail.page').then(m => m.WorldbuildingDetailPage) },
  { path: 'projects/:projectId/documents', canActivate: [privateGuard], loadComponent: () => import('./domains/documents/documents.page').then(m => m.DocumentsPage) },
  { path: 'projects/:projectId/documents/:documentId/write', canActivate: [privateGuard], loadComponent: () => import('./domains/documents/document-editor.page').then(m => m.DocumentEditorPage) },
  { path: 'projects/:projectId/documents/:documentId', canActivate: [privateGuard], loadComponent: () => import('./domains/documents/document-experience-entry.page').then(m => m.DocumentExperienceEntryPage) },
  { path: 'projects/:projectId/review', canActivate: [privateGuard], loadComponent: () => import('./domains/revision/review-center.page').then(m => m.ReviewCenterPage) },
  { path: 'projects/:projectId/ideas', canActivate: [privateGuard], loadComponent: () => import('./domains/ideas/ideas.page').then(m => m.IdeasPage) },
  { path: 'projects/:projectId/story-cards', canActivate: [privateGuard], loadComponent: () => import('./domains/story-cards/story-cards.page').then(m => m.StoryCardsPage) },
  { path: 'projects/:projectId/plot', canActivate: [privateGuard], loadComponent: () => import('./domains/plot/plot.page').then(m => m.PlotPage) },
  { path: 'projects/:projectId/plot/:threadId', canActivate: [privateGuard], loadComponent: () => import('./domains/plot/plot-detail.page').then(m => m.PlotDetailPage) },
  { path: 'projects/:projectId/timeline', canActivate: [privateGuard], loadComponent: () => import('./domains/timeline/timeline.page').then(m => m.TimelinePage) },
  { path: 'projects/:projectId/timeline/:eventId', canActivate: [privateGuard], loadComponent: () => import('./domains/timeline/timeline-event.page').then(m => m.TimelineEventPage) },
  { path: 'projects/:projectId/manga', canActivate: [privateGuard], loadComponent: () => import('./domains/manga/manga-workspace.page').then(m => m.MangaWorkspacePage) },
  { path: 'projects/:projectId/bocetos', canActivate: [privateGuard], loadComponent: () => import('./shared/components/sketch-canvas.component').then(m => m.SketchCanvasComponent) },
  { path: 'projects/:projectId/manga/:documentId', canActivate: [privateGuard], loadComponent: () => import('./domains/manga/manga-document-detail.page').then(m => m.MangaDocumentDetailPage) },
  { path: 'projects/:projectId/connections', canActivate: [privateGuard], loadComponent: () => import('./domains/connections/connections.page').then(m => m.ConnectionsPage) },
  { path: 'projects/:projectId/search', canActivate: [privateGuard], loadComponent: () => import('./domains/search/search.page').then(m => m.SearchPage) },
  { path: 'projects/:projectId/export', canActivate: [privateGuard], loadComponent: () => import('./domains/export/project-export.page').then(m => m.ProjectExportPage) },
  { path: 'apoyo', canActivate: [privateGuard], loadComponent: () => import('./domains/monetization/supporter.page').then(m => m.SupporterPage) },
  { path: 'settings', canActivate: [privateGuard], loadComponent: () => import('./domains/settings/settings.page').then(m => m.SettingsPage) },
  // Sin guardia: el registro pide aceptar la política antes de existir la
  // sesión, así que debe poder leerse sin haber iniciado sesión. Una política
  // que sólo ve quien ya aceptó no sirve para decidir si aceptar.
  {
    path: 'legal',
    loadComponent: () => import('./shared/layout/public-legal-layout.component').then(m => m.PublicLegalLayoutComponent),
    children: [
      { path: ':slug', loadComponent: () => import('./domains/legal/legal-document.page').then(m => m.LegalDocumentPage) },
    ],
  },
  { path: 'projects/:projectId/leer', canActivate: [privateGuard], loadComponent: () => import('./domains/documents/reader-mode.page').then(m => m.ReaderModePage) },
  { path: 'projects/:projectId/adn', canActivate: [privateGuard], loadComponent: () => import('./domains/project-context/project-dna.page').then(m => m.ProjectDnaPage) },
  // Lazy on purpose: the continuity engine and its models stay out of the
  // initial bundle for writers who never open the report.
  { path: 'projects/:projectId/lectores', canActivate: [privateGuard], loadComponent: () => import('./domains/beta-readers/beta-circle.page').then(m => m.BetaCirclePage) },
  { path: 'projects/:projectId/continuidad', canActivate: [privateGuard], loadComponent: () => import('./domains/continuity/continuity.page').then(m => m.ContinuityPage) },
  { path: 'projects/:projectId/proteccion', canActivate: [privateGuard], loadComponent: () => import('./domains/recovery/recovery-center.page').then(m => m.RecoveryCenterPage) },
  { path: 'projects/:projectId/offline', canActivate: [privateGuard], loadComponent: () => import('./domains/offline/offline.page').then(m => m.OfflinePage) },
  { path: 'projects/:projectId/media', canActivate: [privateGuard], loadComponent: () => import('./domains/media/project-media.page').then(m => m.ProjectMediaPage) },
  { path: 'projects/:projectId/settings', canActivate: [privateGuard], loadComponent: () => import('./domains/projects/project-settings.page').then(m => m.ProjectSettingsPage) },
  { path: 'projects/:projectId/modules/:moduleId/entities/:entityId', canActivate: [privateGuard], loadComponent: () => import('./domains/projects/module-entity-detail.page').then(m => m.ModuleEntityDetailPage) },
  { path: 'projects/:projectId/modules/:moduleId/entities', canActivate: [privateGuard], loadComponent: () => import('./domains/projects/module-entity-list.page').then(m => m.ModuleEntityListPage) },
  { path: 'projects/:projectId/modules/:moduleId/edit', canActivate: [privateGuard], loadComponent: () => import('./domains/projects/module-edit.page').then(m => m.ModuleEditPage) },
  { path: 'projects/:projectId/modules/custom', canActivate: [privateGuard], loadComponent: () => import('./domains/projects/custom-module.page').then(m => m.CustomModulePage) },
  { path: 'projects/:projectId/modules/library', canActivate: [privateGuard], loadComponent: () => import('./domains/projects/module-library.page').then(m => m.ModuleLibraryPage) },
  { path: 'projects/:projectId/modules', canActivate: [privateGuard], loadComponent: () => import('./domains/projects/module-manager.page').then(m => m.ModuleManagerPage) },
  { path: 'projects/:projectId', canActivate: [privateGuard], loadComponent: () => import('./domains/projects/project.page').then(m => m.ProjectPage) },
  { path: 'gamification', canActivate: [privateGuard], loadComponent: () => import('./domains/gamification/gamification-dashboard.page').then(m => m.GamificationDashboardPage) },
  { path: 'gamification/achievements', canActivate: [privateGuard], loadComponent: () => import('./domains/gamification/gamification-achievements.page').then(m => m.GamificationAchievementsPage) },
  { path: 'gamification/stats', canActivate: [privateGuard], loadComponent: () => import('./domains/gamification/gamification-stats.page').then(m => m.GamificationStatsPage) },
  { path: 'gamification/ranks', canActivate: [privateGuard], loadComponent: () => import('./domains/gamification/gamification-ranks.page').then(m => m.GamificationRanksPage) },
  { path: 'gamification/titles', canActivate: [privateGuard], loadComponent: () => import('./domains/gamification/gamification-titles.page').then(m => m.GamificationTitlesPage) },
  { path: 'gamification/streaks', canActivate: [privateGuard], loadComponent: () => import('./domains/gamification/gamification-streaks.page').then(m => m.GamificationStreaksPage) },
  { path: 'gamification/goals', canActivate: [privateGuard], loadComponent: () => import('./domains/gamification/gamification-goals.page').then(m => m.GamificationGoalsPage) },
  { path: 'profile', canActivate: [privateGuard], loadComponent: () => import('./domains/gamification/gamification-profile.page').then(m => m.GamificationProfilePage) },
  { path: 'tema-premium', canActivate: [privateGuard], loadComponent: () => import('./domains/premium-theme/premium-theme.page').then(m => m.PremiumThemePage) },
  { path: 'colecciones', canActivate: [privateGuard], loadComponent: () => import('./domains/collections/collections.page').then(m => m.CollectionsPage) },
  { path: '**', redirectTo: '' },
];
