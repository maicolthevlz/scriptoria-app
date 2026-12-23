import {LocalizedDatePipe} from '../../shared/i18n/localized-format.pipe';
import {uiText} from '../../shared/i18n/ui-locale';
import {ContextualRewardsComponent} from '../monetization/contextual-rewards.component';
import { AdvancedSectionComponent } from '../../shared/components/advanced-section.component';
import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { IonContent } from '@ionic/angular/standalone';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { ProfileAvatarComponent } from '../../shared/components/profile-avatar.component';
import { ConnectionStateComponent } from '../../shared/design-system/connection-state.component';
import { GamificationService, formatXp } from './gamification.service';
import { RewardVaultComponent } from './reward-vault.component';
import { MascotAvatarComponent } from '../mascots/mascot-avatar.component';
import { MascotKey, MascotState } from '../mascots/mascot.models';
import { MascotService } from '../mascots/mascot.service';
import { LevelPanelComponent } from './level-panel.component';
import { RewardPersonalizationService } from './reward-personalization.service';
import { EntitlementsService } from '../monetization/entitlements.service';
import { ScriptoriaMotionService } from '../../shared/motion/scriptoria-motion.service';
import { EmptyStateComponent } from '../../shared/design-system/empty-state.component';
import { JourneyHeaderComponent } from './journey-header.component';
import { OfficialItemAssetComponent } from '../../shared/components/official-item-asset.component';
import { ProfileCardBackgroundComponent } from '../../shared/components/profile-card-background.component';
import { ProfileCardBackgroundPickerComponent } from '../../shared/components/profile-card-background-picker.component';
import { ProfileCardBackgroundSelectionService } from '../../shared/profile-card-background-selection.service';
import { AchievementAssetComponent } from '../../shared/components/achievement-asset.component';
import { WriterAssetComponent } from '../../shared/components/writer-asset.component';
import { BadgeAssetComponent } from '../../shared/components/badge-asset.component';
import {knownOffline} from '../../data/supabase/offline-save-policy';

@Component({
  selector: 'app-gamification-profile',
  standalone: true,
  imports: [LocalizedDatePipe, ContextualRewardsComponent, AdvancedSectionComponent, LevelPanelComponent, EmptyStateComponent, JourneyHeaderComponent, CommonModule, RouterLink, IonContent, ScriptoriaIconComponent, ProfileAvatarComponent, ConnectionStateComponent, RewardVaultComponent, MascotAvatarComponent, OfficialItemAssetComponent, AchievementAssetComponent, WriterAssetComponent, BadgeAssetComponent, ProfileCardBackgroundComponent, ProfileCardBackgroundPickerComponent],
  template: `
    <ion-content [fullscreen]="true">
    <div class="gm-shell" data-scr-motion-page="gamification">
      <app-journey-header
        [heading]="tr('Perfil de escritor')"
        eyebrow="Scriptoria"
        [description]="tr('Tu identidad como creador narrativo.')"
        asset="profileHero"
      >
          <button type="button" class="refresh-btn" (click)="refresh()"
                  [disabled]="loading() || service.loading()" [class.is-spinning]="service.loading()"
                  [attr.aria-label]="tr('Actualizar perfil')" [title]="tr('Actualizar perfil')">
            <app-icon name="refresh-cw" size="18" />
          </button>
      </app-journey-header>

      @if (loading() && !dash()) {
        <div class="loading-state"><div class="spinner"></div><p>{{ tr('Cargando perfil...') }}</p></div>
      }

      @if (service.profileStale() && dash()) {
        <p class="glass" role="status" style="padding:16px">{{ tr('Última copia guardada en este dispositivo. El rango y las recompensas se actualizarán al recuperar conexión.') }}</p>
      }
      @if (!loading() && !dash()) {
        <section class="profile-hero glass" [attr.aria-label]="tr('Perfil disponible sin conexión')">
          <app-profile-avatar [initials]="avatarLetter()" [size]="80" />
          <h2>{{ displayName() }}</h2>
          <p>{{ tr('Tu perfil está disponible. El progreso y las recompensas todavía no tienen una copia local; se descargarán cuando vuelva la conexión.') }}</p>
          <a routerLink="/projects">{{ tr('Abrir mi biblioteca') }}</a>
          <button type="button" (click)="refresh()">{{ tr('Actualizar cuando haya conexión') }}</button>
        </section>
      }
      @if (service.error() && !dash()) {
        <app-connection-state
          [compact]="true"
          [heading]="tr('Actualización de progreso pendiente')"
          [message]="tr('Puedes seguir usando tu identidad y tus proyectos locales. El progreso se actualizará cuando vuelva la conexión.')"
          [showRetry]="true"
          (retry)="refresh()"
        >
          <div class="error-state glass">
            <app-icon name="alert-circle" size="24" />
            <p>{{ tr(service.error()) }}</p>
          </div>
        </app-connection-state>
      }

      @if (dash(); as dash) {
        <div class="profile-hero glass" [class.writer-legendary]="dash.userGamification.isWriterLegendary" data-scr-motion-node="primary">
            <app-profile-card-background />
            <app-profile-avatar
              class="profile-avatar"
              [url]="avatarUrl()"
              [initials]="avatarLetter()"
              [icon]="equippedIcon()?.icon ?? null"
              [size]="104"
              [prominent]="true"
              [alt]="tr('Avatar de {p0}', {p0: (displayName())})"
            />
          <div class="profile-identity">
            <h2>{{ displayName() }}</h2>
            <div class="profile-rank">
              <img class="profile-writer-emblem" src="/assets/scriptoria/writers/writer-emblem.png" alt="" aria-hidden="true" width="28" height="28" />
              <span>{{ dash.rank.name }}</span>
            </div>
            @if (equippedTitle(); as et) {
              <div class="profile-title">
                @if (equippedTitleDefinition(); as title) {
                  <app-writer-asset [writerKey]="title.key" [size]="30" [equipped]="true" />
                }
                <span>{{ et }}</span>
              </div>
            }
            @if (founderBadge(); as founder) {
              <div class="profile-founder" [attr.aria-label]="tr('Insignia permanente Fundador')">
                <app-official-item-asset asset="founder-badge" [size]="22" />
                <span>{{ tr('FUNDADOR') }}</span>
              </div>
            }
            @if (dash.userGamification.isWriterLegendary) {
              <div class="profile-legendary" [attr.aria-label]="tr('Estado Writer Legendary')">
                <app-official-item-asset asset="writer-legendary-badge" [size]="22" />
                <span>{{ tr('WRITER LEGENDARY') }}</span>
              </div>
            }
            @if (displayedEquippedBadge(); as badge) {
              <div class="profile-badge" [attr.aria-label]="tr('Insignia equipada: {p0}', {p0: (badge.name)})">
                <app-badge-asset [badgeKey]="badge.key" [size]="28" [equipped]="true" />
                <span>{{ badge.name }}</span>
              </div>
            }
            @if (isSupporter()) {
              <div class="profile-supporter" [attr.aria-label]="tr('Identidad Supporter')">
                <app-icon name="crown" size="14" />
                <span>{{ tr('Desarrollador') }}</span>
              </div>
            }
          </div>

        </div>

        <app-profile-card-background-picker />

        <app-level-panel
          class="profile-level-panel"
          [totalXp]="dash.userGamification.totalXp"
          [rank]="dash.rank"
          [stats]="dash.userStats"
          [streakDays]="dash.userGamification.currentStreak"
          [rewards]="dash.progression.rewards"
          [legendaryProgress]="dash.legendaryProgress"
        />

        <a class="supporter-invite glass" routerLink="/apoyo">
          <span><app-icon name="sparkles" size="18" /></span>
          <span><strong>{{ tr('Ayuda al desarrollador') }}</strong><small>{{ tr('Apoya Scriptoria y crea sin anuncios.') }}</small></span>
          <app-icon name="arrow-right" size="17" />
        </a>

        <scr-advanced-section [label]="tr('Mi trayectoria')"><section class="trajectory glass" aria-labelledby="trajectory-title" data-scr-motion-node="panel">
          <div class="ps-header">
            <h3 id="trajectory-title"><app-icon name="trending-up" size="16" />  {{ tr('Trayectoria de escritor') }}</h3>
          </div>
          <div class="trajectory-grid">
            <article><span>{{ tr('Sesiones completadas') }}</span><strong>{{ dash.userStats.completedWritingSessions }}</strong></article>
            <article><span>{{ tr('Tiempo de enfoque') }}</span><strong>{{ duration(dash.userStats.totalActiveSeconds) }}</strong></article>
            <article><span>{{ tr('Capítulos terminados') }}</span><strong>{{ dash.userStats.completedChapters }}</strong></article>
            <article><span>{{ tr('Revisiones resueltas') }}</span><strong>{{ dash.userStats.resolvedRevisionMarks }}</strong></article>
            <article><span>{{ tr('Mejor sesión') }}</span><strong>{{ tr('{p0} palabras', {p0: (formatXp(dash.progression.records.mostWordsInSession))}) }}</strong></article>
            <article><span>{{ tr('Mejor día') }}</span><strong>{{ tr('{p0} palabras', {p0: (formatXp(dash.progression.records.bestDayWords))}) }}</strong></article>
          </div>
        </section></scr-advanced-section>

      @defer (on viewport; on interaction) {
        <app-reward-vault />
      } @placeholder {
        <section class="collection-placeholder" [attr.aria-label]="tr('Colección')">
          <h2>{{ tr('Tu colección') }}</h2>
          <p>{{ tr('Temas, objetos y herramientas para hacer tuyo este espacio.') }}</p>
          <button type="button">{{ tr('Explorar colección') }}</button>
        </section>
      }

        @if (collectionStats(); as cs) {
          <div class="profile-collection glass" data-scr-motion-node="panel">
            <div class="ps-header">
              <h3><app-icon name="backpack" size="16" />  {{ tr('Colección de recompensas') }}</h3>
            </div>
            <div class="pc-summary">
              <div class="pc-count">
                <strong>{{ cs.unlocked }}</strong>
                <small>{{ tr('desbloqueadas') }}</small>
              </div>
              <div class="pc-bar-track"><div class="pc-bar-fill" [style.width.%]="cs.percent"></div></div>
              <div class="pc-total">
                <strong>{{ cs.percent }}%</strong>
                <small>{{ tr('de {p0}', {p0: (cs.total)}) }}</small>
              </div>
            </div>
            <div class="pc-rarity">
              @for (rarity of ['MYTHIC','LEGENDARY','EPIC','RARE','UNCOMMON','COMMON']; track rarity) {
                @if (cs.byRarity[rarity] > 0) {
                  <div class="pc-rarity-item">
                    <span class="pc-rarity-dot" [attr.data-rarity]="rarity"></span>
                    <span class="pc-rarity-label">{{ rarityLabel(rarity) }}</span>
                    <span class="pc-rarity-numbers">{{ cs.unlockedByRarity[rarity] }}/{{ cs.byRarity[rarity] }}</span>
                  </div>
                }
              }
            </div>
          </div>
        }

        <div class="profile-equip glass">
          <div class="ps-header">
            <h3><app-icon name="shirt" size="16" />  {{ tr('Equipo actual') }}</h3>
          </div>
          <div class="pe-grid">
            <div class="pe-item"><span>{{ tr('Tema') }}</span><strong>{{ equippedThemeName() }}</strong></div>
            <div class="pe-item"><span>{{ tr('Marco') }}</span><strong>{{ equippedFrame()?.name ?? tr('Ninguno') }}</strong></div>
            <div class="pe-item"><span>{{ tr('Ambiente') }}</span><strong>{{ equippedBackground()?.name ?? tr('Ninguno') }}</strong></div>
            <div class="pe-item"><span>{{ tr('Fondo de tarjeta') }}</span><strong>{{ equippedCardBackground()?.name ?? tr('Ninguno') }}</strong></div>
            <div class="pe-item"><span>{{ tr('Título') }}</span><strong>{{ equippedTitle() ?? tr('Ninguno') }}</strong></div>
            <div class="pe-item"><span>{{ tr('Fuente') }}</span><strong>{{ equippedFont()?.name ?? tr('Predeterminada') }}</strong></div>
            @if (equippedBadge(); as badge) {
              <div class="pe-item"><span>{{ tr('Insignia') }}</span><strong><app-badge-asset [badgeKey]="badge.key" [size]="24" /><span>{{ badge.name }}</span></strong></div>
            }
          </div>
        </div>

        <div class="profile-stats glass">
          <div class="ps-header">
            <h3><app-icon name="activity" size="16" />  {{ tr('Estadísticas globales') }}</h3>
          </div>
          <div class="ps-grid">
            <div class="ps-item"><span>{{ tr('Palabras escritas') }}</span><strong>{{ formatXp(dash.userStats.totalWords) }}</strong></div>
            <div class="ps-item"><span>{{ tr('Proyectos') }}</span><strong>{{ dash.userStats.totalProjects }}</strong></div>
            <div class="ps-item"><span>{{ tr('Personajes') }}</span><strong>{{ dash.userStats.totalCharacters }}</strong></div>
            <div class="ps-item"><span>{{ tr('Lugares') }}</span><strong>{{ dash.userStats.totalLocations }}</strong></div>
            <div class="ps-item"><span>{{ tr('Documentos') }}</span><strong>{{ dash.userStats.totalDocuments }}</strong></div>
            <div class="ps-item"><span>{{ tr('Logros') }}</span><strong>{{ dash.userStats.totalAchievements }}</strong></div>
            <div class="ps-item"><span>{{ tr('Racha actual') }}</span><strong>{{ tr('{p0} días', {p0: (dash.streakInfo.daily)}) }}</strong></div>
            <div class="ps-item"><span>{{ tr('Mejor racha') }}</span><strong>{{ tr('{p0} días', {p0: (dash.streakInfo.bestDaily)}) }}</strong></div>
          </div>
        </div>

        @if (recentAch().length > 0) {
          <div class="profile-achievements glass">
            <div class="ps-header">
              <h3><app-icon name="award" size="16" />  {{ tr('Últimos logros') }}</h3>
            </div>
            <div class="pa-list">
              @for (ach of recentAch(); track ach.achievementId) {
                <div class="pa-item">
                  <app-achievement-asset [achievementKey]="ach.achievement?.key ?? ''" [size]="28" />
                  <span>{{ ach.achievement?.name ?? tr('Logro sin definición') }}</span>
                  <small>{{ ach.unlockedAt | scrDate:'dd MMM yyyy' }}</small>
                </div>
              }
            </div>
          </div>
        }

        <div class="profile-nav glass">
          <a routerLink="/mascotas" class="pn-link">
            <span class="pn-mascot-duo" aria-hidden="true">
              <app-mascot-avatar mascot="LUMA" [state]="mascotState('LUMA')" [variant]="mascotState('LUMA') === 'HATCHED' ? 'tiny-icon' : 'egg-closed'" [accessoryTokens]="mascotAccessoryTokens('LUMA')" />
              <app-mascot-avatar mascot="FOLIO" [state]="mascotState('FOLIO')" [variant]="mascotState('FOLIO') === 'HATCHED' ? 'tiny-icon' : 'egg-closed'" [accessoryTokens]="mascotAccessoryTokens('FOLIO')" />
            </span>
            
            {{ tr('Luma y Folio') }}
          </a>
          <a routerLink="/gamification/achievements" class="pn-link">
            <app-icon name="award" size="18" />  {{ tr('Logros') }}
          </a>
          <a routerLink="/gamification/titles" class="pn-link">
            <app-icon name="crown" size="18" />  {{ tr('Títulos') }}
          </a>
          <a routerLink="/gamification/ranks" class="pn-link">
            <app-icon name="layers" size="18" />  {{ tr('Rangos') }}
          </a>
          <a routerLink="/gamification/stats" class="pn-link">
            <app-icon name="activity" size="18" />  {{ tr('Estadísticas') }}
          </a>
          <a routerLink="/settings" class="pn-link">
            <app-icon name="settings" size="18" />  {{ tr('Configuración') }}
          </a>
        </div>
      }
    </div>
    @if (!service.profileStale()) {<app-contextual-rewards [categories]="['PROFILE_FRAME', 'PROFILE_BACKGROUND', 'CARD_BACKGROUND', 'TITLE']" />}
</ion-content>
  `,
  styles: [`
    .collection-placeholder{min-height:180px;margin-block:24px;padding:24px;border:1px solid var(--scr-border);border-radius:var(--scr-radius-lg);background:var(--scr-surface-raised)}.collection-placeholder h2{margin:0 0 12px}.collection-placeholder p{color:var(--scr-text-secondary)}.collection-placeholder button{min-height:44px;padding:8px 16px;border:1px solid var(--scr-border);border-radius:var(--scr-radius-md);background:var(--scr-panel-bg);color:var(--scr-text-primary)}
    :host { --gm-bg:transparent; --gm-panel:color-mix(in srgb,var(--scr-panel-bg,rgba(10,17,31,0.93)) 90%,transparent); --gm-border:var(--scr-border-soft,rgba(165,143,255,0.12)); --gm-text:var(--scr-text-primary,#f5f2ff); --gm-muted:var(--scr-text-secondary,#9a96b4); --gm-accent:var(--scr-primary,#7c5cff); display:block; height:100%; min-height:0; background:transparent; color:var(--gm-text); }
    .gm-shell { max-width:1120px; margin:0 auto; padding:max(24px,env(safe-area-inset-top)) 20px max(60px,env(safe-area-inset-bottom)); }
    ion-content { --background:transparent; --color:var(--gm-text); }
    .page-header::after { content:""; position:absolute; inset:0; z-index:0; background:linear-gradient(90deg,rgba(8,8,15,.92),rgba(8,8,15,.3)); pointer-events:none; }
    .page-header app-visual-asset { z-index:-1; opacity:.38; filter:saturate(.7) contrast(.94); }
    .refresh-btn { position:relative; z-index:1; width:40px; height:40px; display:grid; place-items:center; border:1px solid var(--gm-border); border-radius: var(--scr-radius-md); background:var(--gm-panel); color:var(--gm-muted); cursor:pointer; }
    .refresh-btn:disabled { cursor:wait; opacity:.65; }
    .refresh-btn.is-spinning app-icon { animation:spin 650ms linear infinite; }
    .glass { border:0; border-top:1px solid var(--scr-border-strong); border-radius:0; background:transparent; box-shadow:none; }
    .loading-state, .error-state, .empty-state { min-height:220px; display:grid; place-content:center; justify-items:center; gap:10px; padding:24px; color:var(--gm-muted); text-align:center; }
    .empty-state h2 { margin:4px 0 0; color:var(--gm-text); font-size: var(--scr-type-heading); }
    .empty-state p, .error-state p { margin:0; font-size: var(--scr-type-micro); }
    .profile-hero { position:relative; isolation:isolate; display:flex; align-items:center; gap:28px; min-height:220px; padding:32px; margin-bottom:28px; overflow:hidden; border:1px solid var(--scr-border-strong); border-radius:var(--scr-radius-lg); background:var(--scr-surface-raised); box-shadow:var(--scr-inset-rule),var(--scr-contact-shadow); }
    .profile-hero > :not(app-profile-card-background) { position:relative; z-index:1; }
    /* El borde lo pone el marco; el resplandor, el emblema. Son dos premios
       distintos y tienen que verse los dos. Antes el emblema escribía un
       atributo en el <html> que no leía nadie. */
    .profile-avatar { width:104px; height:104px; display:inline-flex; place-items:center; overflow:visible; border-radius:50%; background:transparent; color:#fff; font-size: 1.75rem; font-weight: var(--scr-weight-bold); flex:none; }
    .profile-avatar img,.profile-avatar app-responsive-image { width:100%; height:100%; display:block; object-fit:cover; }
    .profile-identity { min-width:0; display:grid; gap:4px; }
    .profile-identity h2 { margin:0; font:600 1.75rem/1.2 var(--scr-font-editorial); overflow-wrap:anywhere; }
    .profile-rank { display:flex; align-items:center; gap:6px; color:var(--scr-accent-contrast); font-size: var(--scr-type-small); }
    .profile-writer-emblem,.profile-achievement-insignia { display:block; width:28px; height:28px; object-fit:contain; flex:none; }
    .profile-title { display:flex; align-items:center; gap:6px; color:var(--scr-gold); font-size: var(--scr-type-micro); }
    .profile-badge{display:flex;align-items:center;gap:6px;color:var(--gm-accent);font-size: var(--scr-type-micro)}.profile-founder,.profile-supporter,.profile-legendary{display:flex;align-items:center;gap:6px;width:max-content;padding:4px 8px;border:1px solid color-mix(in srgb,var(--scr-gold) 52%,var(--scr-border));border-radius:999px;color:var(--scr-gold);background:var(--scr-gold-soft);font-size: var(--scr-type-micro);font-weight: var(--scr-weight-bold)}.profile-founder{letter-spacing:.12em;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--scr-gold) 22%,transparent),0 0 18px color-mix(in srgb,var(--scr-gold) 12%,transparent)}.profile-legendary{letter-spacing:.08em;background:linear-gradient(110deg,rgba(214,167,95,.16),rgba(160,105,210,.12));box-shadow:0 0 20px rgba(214,167,95,.14)}.profile-hero.writer-legendary{border-color:color-mix(in srgb,var(--scr-gold) 55%,var(--gm-border));box-shadow:inset 0 0 42px rgba(214,167,95,.05),0 16px 36px rgba(0,0,0,.18)}
    .profile-level { margin-left:auto; display:flex; align-items:center; gap:14px; padding-left:24px; border-left:1px solid var(--scr-border-strong); }
    .pl-badge { width:56px; height:56px; display:grid; place-items:center; border-radius:50%; border:3px solid var(--gm-accent); color:var(--gm-accent); font-size: 1.375rem; font-weight: var(--scr-weight-bold); }
    .pl-details { display:grid; gap:4px; }
    .pl-details span { font-size: var(--scr-type-micro); }
    .pl-bar-track { width:120px; height:6px; border-radius:999px; background:rgba(165,143,255,0.1); overflow:hidden; }
    .pl-bar-fill { height:100%; border-radius:inherit; background:linear-gradient(90deg,var(--scr-accent),var(--scr-accent-quiet)); }
    .pl-xp { color:var(--gm-muted); font-size: var(--scr-type-eyebrow); }
    .profile-stats, .profile-achievements, .profile-collection, .profile-equip { margin-bottom:16px; }
    .trajectory{margin-bottom:16px;overflow:hidden}.trajectory-grid{display:grid;grid-template-columns:repeat(3,1fr);padding:12px 0}.trajectory-grid article{display:grid;gap:4px;padding:12px 20px;border-top:1px solid var(--gm-border)}.trajectory-grid article:nth-child(-n+3){border-top:0}.trajectory-grid article+article{border-left:1px solid var(--gm-border)}.trajectory-grid article:nth-child(4){border-left:0}.trajectory-grid span{color:var(--gm-muted);font-size: var(--scr-type-eyebrow)}.trajectory-grid strong{font-size: var(--scr-type-small)}
    .profile-collection,.profile-equip{overflow:hidden}.pc-summary{display:flex;align-items:center;gap:14px;padding:16px 20px}.pc-count,.pc-total{display:grid;min-width:60px}.pc-count strong,.pc-total strong{font-size: 1.375rem;color:var(--gm-accent)}.pc-count small,.pc-total small{font-size: var(--scr-type-micro);color:var(--gm-muted)}.pc-bar-track{flex:1;height:8px;border-radius:999px;background:rgba(165,143,255,.1);overflow:hidden}.pc-bar-fill{height:100%;border-radius:inherit;background:linear-gradient(90deg,var(--scr-accent),var(--scr-accent-quiet))}.pc-rarity{display:grid;gap:2px;padding:0 20px 12px}.pc-rarity-item{display:flex;align-items:center;gap:8px;padding:4px 0}.pc-rarity-dot{width:8px;height:8px;border-radius:50%;background:var(--gm-muted)}.pc-rarity-dot[data-rarity="MYTHIC"]{background:linear-gradient(135deg,#ffd700,#ff8c00)}.pc-rarity-dot[data-rarity="LEGENDARY"],.pc-rarity-dot[data-rarity="EPIC"]{background:#e7b85d}.pc-rarity-dot[data-rarity="RARE"]{background:#a78bfa}.pc-rarity-dot[data-rarity="UNCOMMON"]{background:#6ee7b7}.pc-rarity-dot[data-rarity="COMMON"]{background:#9ca3af}.pc-rarity-label{font-size: var(--scr-type-micro);flex:1}.pc-rarity-numbers{font-size: var(--scr-type-eyebrow);color:var(--gm-muted)}.pe-grid{display:grid;gap:2px;padding:8px 0}.pe-item{display:flex;justify-content:space-between;padding:8px 20px}.pe-item span{color:var(--gm-muted);font-size: var(--scr-type-micro)}.pe-item strong{font-size: var(--scr-type-micro)}
    .ps-header { padding:16px 20px 0; }
    .ps-header h3 { margin:0; display:flex; align-items:center; gap:8px; font-size: var(--scr-type-small); }
    .ps-grid { display:grid; grid-template-columns:repeat(2,1fr); gap:1px; padding:12px 0; }
    .ps-item { display:flex; justify-content:space-between; align-items:center; padding:10px 20px; }
    .ps-item span { color:var(--gm-muted); font-size: var(--scr-type-micro); }
    .ps-item strong { font-size: var(--scr-type-body); }
    .pa-list { display:grid; padding:12px 16px 16px; }
    .pa-item { display:flex; align-items:center; gap:10px; padding:8px; }
    .pa-item app-icon { color:var(--gm-accent); }
    .pa-item span { font-size: var(--scr-type-micro); }
    .pa-item small { margin-left:auto; color:var(--gm-muted); font-size: var(--scr-type-eyebrow); }
    .profile-nav { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:1px; }
    .pn-link { display:grid; place-items:center; gap:6px; padding:18px 8px; color:var(--gm-muted); text-decoration:none; font-size: var(--scr-type-micro); transition:color 150ms,background 150ms; }
    .pn-link:hover { color:var(--gm-text); background:color-mix(in srgb, var(--scr-accent) 4%, transparent); }
    .pn-link app-icon { color:var(--gm-accent); }
    .pn-mascot-duo{display:flex;align-items:center;justify-content:center;height:24px}.pn-mascot-duo app-mascot-avatar{width:28px;flex:none}.pn-mascot-duo app-mascot-avatar+app-mascot-avatar{margin-left:-8px}
    @media (max-width:700px) {
      .gm-shell { padding-inline:14px; }
      .profile-hero { --profile-card-background-position:63% center; display:grid; grid-template-columns:104px minmax(0,1fr); align-items:center; gap:24px; min-height:180px; padding:18px 16px; text-align:left; }
      .profile-avatar { width:104px; height:104px; font-size:1.4rem; }
      .profile-level { grid-column:1/-1; width:100%; margin:0; padding:14px 0 0; border-left:0; border-top:1px solid var(--scr-border); display:grid; grid-template-columns:48px minmax(0,1fr); }
      .pl-badge { width:46px; height:46px; font-size:1.1rem; }
      .pl-bar-track { width:100%; }
      .pc-summary { padding:12px 14px; }
      .pc-rarity { grid-template-columns:repeat(2,minmax(0,1fr)); gap:2px 12px; padding-inline:14px; }
      .pe-grid { grid-template-columns:repeat(2,minmax(0,1fr)); gap:1px; }
      .pe-item { display:grid; align-content:start; gap:3px; padding:10px 14px; }
      .ps-item { display:grid; align-content:start; gap:3px; padding:10px 14px; }
      .pa-list { grid-auto-flow:row; grid-template-columns:minmax(0,1fr); overflow:visible; }
      .pa-list::-webkit-scrollbar { display:none; }
      .pa-item { scroll-snap-align:start; }
      .profile-nav { grid-template-columns:repeat(2,minmax(0,1fr)); grid-auto-flow:row; overflow:visible; }
      .profile-nav::-webkit-scrollbar { display:none; }
      .pn-link { display:flex;justify-content:flex-start;min-width:0;min-height:52px;padding:12px;overflow-wrap:anywhere; }
      .pa-item {min-width:0;flex-wrap:wrap}.pa-item span{flex:1;min-width:0;overflow-wrap:anywhere}.pa-item small{flex:none}
      .trajectory-grid{grid-template-columns:repeat(2,1fr)}.trajectory-grid article:nth-child(3){border-top:1px solid var(--gm-border)}.trajectory-grid article:nth-child(odd){border-left:0}
    }
    @keyframes spin { to { transform:rotate(360deg); } }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GamificationProfilePage implements OnInit {
  readonly tr = uiText;

  readonly service = inject(GamificationService);
  readonly personalization = inject(RewardPersonalizationService);
  readonly cardBackgrounds = inject(ProfileCardBackgroundSelectionService);
  readonly mascots = inject(MascotService);
  private readonly entitlements = inject(EntitlementsService);
  private readonly motion = inject(ScriptoriaMotionService);
  readonly loading = signal(true);
  readonly avatarFailed = signal(false);
  readonly dash = this.service.dashboard;

  readonly equippedTitle = computed(() => {
    return this.equippedTitleDefinition()?.name ?? null;
  });

  readonly equippedTitleDefinition = computed(() => {
    const equippedTitleId = this.dash()?.userGamification?.equippedTitleId;
    if (!equippedTitleId) return null;
    return this.service.titles().find(t => t.id === equippedTitleId) ?? null;
  });

  readonly recentAch = computed(() => this.dash()?.recentAchievements?.slice(0, 5) ?? []);
  readonly displayName = computed(
    () =>
      this.service.profileIdentity()?.displayName ||
      this.service.currentUserEmail()?.split('@')[0] ||
      'Usuario',
  );
  readonly avatarUrl = computed(
    () => this.avatarFailed() ? null : this.service.profileIdentity()?.avatarUrl ?? null,
  );
  readonly avatarLetter = computed(() => (this.displayName().charAt(0) || 'U').toUpperCase());
  readonly equippedBadge = computed(() => this.personalization.equippedReward('BADGE'));
  readonly founderBadge = computed(() => {
    const library = this.personalization.library();
    if (!library) return null;
    const unlocked = new Set(library.unlocked.map(item => item.rewardId));
    return library.definitions.find(reward => reward.origin === 'FOUNDER' && unlocked.has(reward.id)) ?? null;
  });
  readonly displayedEquippedBadge = computed(() => {
    const equipped = this.equippedBadge();
    return equipped?.id === this.founderBadge()?.id ? null : equipped;
  });
  readonly equippedIcon = computed(() => this.personalization.equippedReward('ICON'));
  readonly equippedThemeName = this.personalization.equippedThemeName;
  readonly equippedFrame = computed(() => this.personalization.equippedReward('PROFILE_FRAME'));
  readonly equippedBackground = computed(() => this.personalization.equippedReward('PROFILE_BACKGROUND'));
  readonly equippedCardBackground = this.cardBackgrounds.equipped;
  readonly equippedFont = computed(() => this.personalization.equippedReward('FONT'));
  readonly collectionStats = this.personalization.collectionStats;
  readonly isSupporter = computed(() => this.entitlements.isSupporter());

  async ngOnInit(): Promise<void> {
    this.loading.set(true);
    try {
      // Cosmetic SDK/reward reads cannot hold the primary identity screen open.
      if(!knownOffline())void Promise.allSettled([
        this.service.loadTitles(),this.personalization.initialize(),this.cardBackgrounds.initialize(),this.mascots.initialize(),
      ]);
      await Promise.all([
        this.service.loadDashboard(),
        this.service.loadProfileIdentity(),
      ]);
      const rewards = this.dash()?.progression.rewards;
      if (rewards) this.personalization.adoptLibrary(rewards);
    } finally {
      this.loading.set(false);
      this.motion.refreshActivePage();
    }
  }

  mascotState(key: MascotKey): MascotState {
    return this.mascots.profile(key)?.state ?? 'EGG';
  }

  mascotAccessoryTokens(key: MascotKey): readonly string[] {
    return this.mascots.equippedAccessoryTokens(key, this.personalization.library()?.definitions);
  }

  refresh(): void {
    void this.refreshProfile();
  }

  private async refreshProfile(): Promise<void> {
    await Promise.all([
      this.service.loadDashboard({ force: true }),
      this.service.loadProfileIdentity(),
    ]);
    this.avatarFailed.set(false);
    const rewards = this.dash()?.progression.rewards;
    if (rewards) this.personalization.adoptLibrary(rewards);
    this.motion.refreshActivePage();
  }

  releaseFocus(): void {
    const active = document.activeElement;
    if (active instanceof HTMLElement) active.blur();
  }

  formatXp(value: number): string {
    return formatXp(value);
  }

  duration(seconds: number): string {
    const minutes = Math.floor(Math.max(0, seconds) / 60);
    const hours = Math.floor(minutes / 60);
    return hours ? `${hours} h ${minutes % 60} min` : `${minutes} min`;
  }

  rarityLabel(rarity: string): string {
    const labels: Record<string, string> = {
      COMMON: 'Común', UNCOMMON: 'Poco común', RARE: 'Raro',
      EPIC: 'Épico', LEGENDARY: 'Legendario', MYTHIC: 'Mítico',
    };
    return labels[rarity] ?? rarity;
  }
}
