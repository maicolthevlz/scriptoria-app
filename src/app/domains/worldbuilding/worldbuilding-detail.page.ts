import {LocalizedDatePipe} from '../../shared/i18n/localized-format.pipe';
import {uiText} from '../../shared/i18n/ui-locale';
import { SIMPLE_WORLD_FIELDS } from '../../core/experience-presentation.policy';
import { AdvancedSectionComponent } from '../../shared/components/advanced-section.component';
import { CommonModule, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { IonContent, IonSpinner } from '@ionic/angular/standalone';
import { debounceTime } from 'rxjs';
import { humanError } from '../../core/services';
import { EntityRepository } from '../../data/repositories/entity.repository';
import { MediaRepository } from '../../data/repositories/media.repository';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { ResponsiveImageComponent } from '../../shared/components/responsive-image.component';
import { VisualAssetComponent } from '../../shared/components/visual-asset.component';
import { NarrativeEntity } from '../entities/entity.models';
import { CharacterFieldManagerComponent, CharacterFieldSaveState } from '../characters/character-field-manager.component';
import { WorldField, WorldSection, worldType } from './worldbuilding.catalog';
import { ScriptoriaMotionService } from '../../shared/motion/scriptoria-motion.service';

type SaveState = 'idle'|'saving'|'saved'|'error';

@Component({
  standalone: true,
  imports: [LocalizedDatePipe, AdvancedSectionComponent, CommonModule, DatePipe, ReactiveFormsModule, RouterLink, IonContent, IonSpinner, CharacterFieldManagerComponent, ScriptoriaIconComponent, ResponsiveImageComponent, VisualAssetComponent],
  template: `
    <ion-content [fullscreen]="true">
      <div class="world-detail" data-scr-motion-page="world">
        <header class="detail-toolbar" data-scr-motion-node="metadata">
          <a class="back-link" [routerLink]="['/projects', projectId, 'worldbuilding']">
            <app-icon name="chevron-left" [size]="16" />
            <span>{{ tr('Explorar el mundo') }}</span>
          </a>

          @if (entity(); as current) {
            @if (current.status !== 'TRASHED') {
              <button
                class="favorite-toggle"
                [class.is-on]="current.isFavorite"
                type="button"
                (click)="toggleFavorite()"
                [disabled]="favoriteBusy()"
                [attr.aria-pressed]="current.isFavorite"
              >
                <app-icon name="star" [size]="17" />
                <span>{{ current.isFavorite ? tr('Guardado en favoritos') : tr('Marcar favorito') }}</span>
              </button>
            }
          }
        </header>

        @if (loading()) {
          <section class="loading-dossier" [attr.aria-label]="tr('Preparando ficha del mundo')">
            <span class="loading-orbit"><ion-spinner name="crescent" /></span>
            <p class="eyebrow">{{ tr('Archivo de worldbuilding') }}</p>
            <strong>{{ tr('Abriendo el dossier narrativo…') }}</strong>
          </section>
        }

        @if (error()) {
          <p class="error detail-error" role="alert">
            <app-icon name="alert-triangle" [size]="19" />
            {{ tr(error()) }}
          </p>
        }

        @if (entity(); as item) {
          <section
            class="world-hero scr-rise-in"
            data-scr-motion-node="primary"
            [attr.data-world-type]="item.typeKey.toLowerCase()"
            aria-labelledby="world-entity-title"
          >
            <div class="hero-atmosphere" aria-hidden="true" data-scr-motion-parallax></div>

            <div
              class="hero-visual"
              data-scr-motion-node="portrait"
              [class.has-image]="coverUrl()"
              [style.view-transition-name]="'world-' + item.id"
            >
              @if (coverUrl()) {
                <app-responsive-image [src]="coverUrl()" [alt]="tr('Imagen principal de {p0}', {p0: (item.name)})" [width]="900" [height]="640">
                  <app-visual-asset class="world-fallback-art" assetKey="worldAtlasAtmosphere" />
                  <span class="hero-sigil"><app-icon [name]="typeIcon()" [size]="44" /></span>
                  <span class="hero-initial">{{ item.name.charAt(0) }}</span>
                </app-responsive-image>
              } @else {
                <app-visual-asset class="world-fallback-art" assetKey="worldAtlasAtmosphere" />
                <span class="hero-sigil"><app-icon [name]="typeIcon()" [size]="44" /></span>
                <span class="hero-initial">{{ item.name.charAt(0) }}</span>
              }
            </div>

            <div class="hero-copy" data-scr-motion-node="heading">
              <div class="hero-kicker">
                <span class="type-chip"><app-icon [name]="typeIcon()" [size]="14" />{{ typeName() }}</span>
                @if (item.isFavorite) {
                  <span class="prestige-chip"><app-icon name="star" [size]="13" />  {{ tr('Favorito') }}</span>
                }
              </div>
              <p class="eyebrow">{{ tr('Dossier del universo') }}</p>
              <h1 id="world-entity-title" [style.view-transition-name]="'world-title-' + item.id">{{ item.name }}</h1>
              <p class="hero-subtitle">{{ item.subtitle || item.summary || typeDescription() }}</p>
              <div class="hero-meta">
                <span><app-icon name="clock" [size]="14" /> {{ tr('Editado {p0}', {p0: (item.updatedAt | scrDate:'medium')}) }}</span>
                <span><app-icon name="layers-3" [size]="14" /> {{ tr('{p0} secciones narrativas', {p0: (sections().length)}) }}</span>
              </div>
            </div>

            <a
              class="gallery-cta"
              [routerLink]="['/projects', projectId, 'worldbuilding', entityId, 'media']"
            >
              <app-icon name="images" [size]="19" />
              <span><small>{{ tr('Archivo visual') }}</small><strong>{{ tr('Abrir galería') }}</strong></span>
              <app-icon name="arrow-up-right" [size]="16" />
            </a>
          </section>

          @if (item.status === 'TRASHED') {
            <section class="trash-notice scr-rise-in">
              <span><app-icon name="archive-restore" [size]="28" /></span>
              <div><p class="eyebrow">{{ tr('Archivo retirado') }}</p><h2>{{ tr('Esta ficha está en la papelera') }}</h2><p>{{ tr('Restáurala para volver a editar su historia y sus conexiones.') }}</p></div>
              <button class="primary" type="button" (click)="restore()" [disabled]="restoreBusy()">
                {{ restoreBusy() ? tr('Restaurando…') : tr('Restaurar ficha') }}
              </button>
            </section>
          } @else {
            <nav class="world-tabs" [attr.aria-label]="tr('Secciones de la ficha')">
              <a class="selected" [routerLink]="['/projects', projectId, 'worldbuilding', entityId]">
                <app-icon name="book-open" [size]="16" />  {{ tr('Dossier') }}
              </a>
              <a [routerLink]="['/projects', projectId, 'worldbuilding', entityId, 'media']">
                <app-icon name="images" [size]="16" />  {{ tr('Galería') }}
              </a>
            </nav>

            <div class="world-layout" data-scr-motion-node="panel">
              <aside class="world-aside">
                <section class="identity-card">
                  <span class="identity-mark"><app-icon [name]="typeIcon()" [size]="25" /></span>
                  <p class="eyebrow">{{ tr('Papel en el universo') }}</p>
                  <h2>{{ typeName() }}</h2>
                  <p>{{ typeDescription() }}</p>
                  <div class="identity-divider"></div>
                  <blockquote>{{ item.summary || tr('Esta pieza del mundo todavía espera su descripción esencial.') }}</blockquote>
                </section>

                <section class="dossier-guide">
                  <p class="eyebrow">{{ tr('Lectura del dossier') }}</p>
                  <h3>{{ tr('Construye por capas') }}</h3>
                  <ol>
                    <li><span>01</span><p><strong>{{ tr('Identidad') }}</strong><small>{{ tr('Define qué es y cómo se recuerda.') }}</small></p></li>
                    <li><span>02</span><p><strong>{{ tr('Reglas') }}</strong><small>{{ tr('Fija límites, historia y consecuencias.') }}</small></p></li>
                    <li><span>03</span><p><strong>{{ tr('Narrativa') }}</strong><small>{{ tr('Conéctalo con la obra y sus personajes.') }}</small></p></li>
                  </ol>
                </section>
              </aside>

              <div class="world-dossier">
                <form [formGroup]="basicForm" (ngSubmit)="saveBasic()" class="basic-profile">
                  <details class="dossier-section identity-section" open>
                    <summary>
                      <span class="section-number">00</span>
                      <span class="section-copy"><strong>{{ tr('Identidad esencial') }}</strong><small>{{ tr('El nombre, la voz breve y la primera impresión de esta ficha.') }}</small></span>
                      <span class="save-state" [class.is-visible]="basicState() !== 'idle'">{{ stateLabel(basicState()) }}</span>
                      <app-icon class="section-chevron" name="chevron-down" [size]="17" />
                    </summary>
                    <div class="section-fields">
                      <label><span>{{ tr('Nombre') }}</span><input formControlName="name" maxlength="120" /></label>
                      <label><span>{{ tr('Subtítulo') }}</span><input formControlName="subtitle" maxlength="160" [placeholder]="tr('Una frase que lo sitúe dentro del mundo')" /></label>
                      <label class="field-wide"><span>{{ tr('Descripción breve') }}</span><textarea formControlName="summary" maxlength="1000" rows="5" [placeholder]="tr('Qué es, qué transmite y por qué importa en tu historia')"></textarea></label>
                      <button class="save-button" type="submit" [disabled]="basicForm.invalid || basicState() === 'saving'">
                        <app-icon name="check" [size]="16" />  {{ tr('Guardar identidad') }}
                      </button>
                    </div>
                  </details>
                </form>

                @if (sections().length) {
                  <form [formGroup]="detailsForm" (ngSubmit)="saveDetails()" class="deep-form">
                    <ng-template #worldField let-field>                          <label *ngIf="field.kind === 'long'" class="field-wide"><span>{{ field.label }}</span><textarea [formControlName]="field.key" rows="5"></textarea></label>
                          <label *ngIf="field.kind === 'short' || field.kind === 'tags'"><span>{{ field.label }}</span><input [formControlName]="field.key" [placeholder]="field.placeholder || ''" /></label>
                          <label *ngIf="field.kind === 'select'"><span>{{ field.label }}</span><select [formControlName]="field.key"><option value="">{{ tr('Sin definir') }}</option><option *ngFor="let option of field.options" [value]="option">{{ option }}</option></select></label>
                          <label *ngIf="field.kind === 'place'"><span>{{ field.label }}</span><select [formControlName]="field.key"><option value="">{{ tr('Ningún lugar superior') }}</option><option *ngFor="let place of parentOptions()" [value]="place.id">{{ place.name }}</option></select></label>
</ng-template>
                    <div class="section-fields"><ng-container *ngFor="let field of simpleFields()"><ng-container [ngTemplateOutlet]="worldField" [ngTemplateOutletContext]="{$implicit:field}" /></ng-container></div>
                    <scr-advanced-section [label]="tr('Historia, reglas y conexiones')">
                      <details class="dossier-section" *ngFor="let section of sections()">
                        <summary>{{section.title}}</summary>
                        <div class="section-fields"><ng-container *ngFor="let field of advancedFields(section)"><ng-container [ngTemplateOutlet]="worldField" [ngTemplateOutletContext]="{$implicit:field}" /></ng-container></div>
                      </details>
                    </scr-advanced-section>
                    <div class="sticky-save">
                      <span [class.error-text]="detailsState() === 'error'">
                        <app-icon [name]="detailsState() === 'error' ? 'alert-circle' : 'check'" [size]="15" />
                        {{ stateLabel(detailsState()) || tr('Los cambios se guardan automáticamente') }}
                      </span>
                      <button class="save-button" type="submit" [disabled]="detailsState() === 'saving'">{{ tr('Guardar dossier') }}</button>
                    </div>
                  </form>
                }

                <scr-advanced-section [label]="tr('Campos personalizados')"><section class="custom-fields dossier-section custom-section">
                  <header><span class="section-number">+</span><span class="section-copy"><strong>{{ tr('Archivo personalizado') }}</strong><small>{{ tr('Campos propios de este universo y de tu proceso creativo.') }}</small></span></header>
                  <app-character-field-manager [entityTypeId]="item.entityTypeId" [values]="customValues()" [saveState]="customState()" (saveValues)="saveCustom($event)" />
                </section>

                </scr-advanced-section><footer class="danger-zone">
                  <span><app-icon name="archive" [size]="18" /><span><strong>{{ tr('Retirar del mundo activo') }}</strong><small>{{ tr('Podrás recuperarlo desde la papelera de Worldbuilding.') }}</small></span></span>
                  <button class="danger-button" type="button" (click)="trash()" [disabled]="trashBusy()">{{ trashBusy() ? tr('Moviendo…') : tr('Mover a la papelera') }}</button>
                </footer>
              </div>
            </div>
          }
        }
      </div>
    </ion-content>
  `,
  styles: [`
    :host { --world-accent: #89a7ff; display:block; min-height:100%; color:var(--scr-text-primary); }
    ion-content { --background:var(--scr-app-bg); }
    button,a,input,textarea,select { font:inherit; }
    button:focus-visible,a:focus-visible,input:focus-visible,textarea:focus-visible,select:focus-visible { outline:2px solid var(--world-accent); outline-offset:3px; }
    .world-detail { position:relative; isolation:isolate; width:min(1220px,100%); min-height:100%; margin:0 auto; padding:clamp(18px,3vw,36px) clamp(16px,3vw,34px) max(70px,var(--scr-safe-bottom)); }
    .world-detail::before { content:""; position:fixed; z-index:-1; inset:0; pointer-events:none; background:radial-gradient(circle at 76% 4%,color-mix(in srgb,var(--world-accent) 9%,transparent),transparent 35%),linear-gradient(150deg,transparent 50%,color-mix(in srgb,var(--scr-gold) 3%,transparent)); }
    .detail-toolbar { display:flex; align-items:center; justify-content:space-between; gap:16px; min-height:46px; margin-bottom:18px; }
    .back-link,.favorite-toggle { display:inline-flex; align-items:center; gap:8px; min-height:38px; border:0; border-radius:999px; color:var(--scr-text-secondary); background:transparent; text-decoration:none; cursor:pointer; transition:color var(--scr-duration-fast) var(--scr-ease),background var(--scr-duration-fast) var(--scr-ease),transform var(--scr-duration-fast) var(--scr-ease-out); }
    .back-link { padding:0 4px; }.favorite-toggle { padding:0 13px; border:1px solid var(--scr-border-soft); background:var(--scr-panel-soft); }
    .back-link:hover,.favorite-toggle:hover { color:var(--scr-text-primary); }.favorite-toggle.is-on { color:var(--scr-gold); border-color:color-mix(in srgb,var(--scr-gold) 32%,var(--scr-border-soft)); background:color-mix(in srgb,var(--scr-gold) 7%,var(--scr-panel-soft)); }
    .favorite-toggle:active { transform:scale(.97); }
    .loading-dossier { min-height:62dvh; display:grid; place-content:center; justify-items:center; gap:9px; text-align:center; }.loading-dossier strong{font-family:var(--scr-font-display);font-size:1.3rem}.loading-orbit{width:72px;height:72px;display:grid;place-items:center;margin-bottom:8px;border:1px solid var(--scr-border-soft);border-radius:50%;background:var(--scr-panel-soft);box-shadow:0 0 50px color-mix(in srgb,var(--world-accent) 12%,transparent)}
    .detail-error { display:flex;align-items:center;gap:9px;margin-bottom:14px;padding:12px 15px;border:1px solid color-mix(in srgb,var(--scr-danger) 35%,var(--scr-border-soft));border-radius: var(--scr-radius-lg);background:color-mix(in srgb,var(--scr-danger) 7%,var(--scr-panel-bg)); }
    .world-hero { --world-accent:#89a7ff; position:relative; display:grid; grid-template-columns:clamp(168px,21vw,250px) minmax(0,1fr) auto; align-items:end; gap:clamp(22px,4vw,52px); min-height:330px; overflow:hidden; padding:clamp(26px,4vw,48px); border:1px solid color-mix(in srgb,var(--world-accent) 28%,var(--scr-border-soft));border-radius:var(--scr-radius-lg);background:linear-gradient(115deg,color-mix(in srgb,var(--world-accent) 10%,var(--scr-panel-strong)),var(--scr-panel-bg) 58%,color-mix(in srgb,var(--scr-gold) 4%,var(--scr-panel-bg)));box-shadow:var(--scr-shadow-lg); }
    .world-hero[data-world-type='object']{--world-accent:#d6aa64}.world-hero[data-world-type='power']{--world-accent:#9f7cff}.world-hero[data-world-type='organization']{--world-accent:#d47683}.world-hero[data-world-type='culture']{--world-accent:#d58e72}.world-hero[data-world-type='species']{--world-accent:#78b997}.world-hero[data-world-type='religion']{--world-accent:#ad8bd6}.world-hero[data-world-type='creature']{--world-accent:#65b8b4}
    .hero-atmosphere { position:absolute;inset:0;pointer-events:none;transform:translate3d(var(--scr-motion-parallax-x,0px),var(--scr-motion-parallax-y,0px),0);will-change:transform;background:radial-gradient(circle at 17% 25%,color-mix(in srgb,var(--world-accent) 24%,transparent),transparent 27%),radial-gradient(circle at 82% 20%,color-mix(in srgb,var(--world-accent) 11%,transparent),transparent 31%); }.hero-atmosphere::after{content:"";position:absolute;inset:0;opacity:.16;background-image:linear-gradient(90deg,transparent 49.8%,color-mix(in srgb,var(--world-accent) 14%,transparent) 50%,transparent 50.2%),linear-gradient(0deg,transparent 49.8%,color-mix(in srgb,var(--world-accent) 10%,transparent) 50%,transparent 50.2%);background-size:68px 68px;mask-image:linear-gradient(to right,#000,transparent 72%)}
    .hero-visual { position:relative;z-index:1;aspect-ratio:4/5;display:grid;place-items:center;overflow:hidden;border:1px solid color-mix(in srgb,var(--world-accent) 35%,var(--scr-border-soft));border-radius: var(--scr-radius-xl);background:linear-gradient(145deg,color-mix(in srgb,var(--world-accent) 18%,var(--scr-panel-strong)),var(--scr-panel-bg));box-shadow:0 22px 48px rgba(0,0,0,.32),inset 0 1px rgba(255,255,255,.08); }.hero-visual img{width:100%;height:100%;object-fit:cover;}.hero-visual app-responsive-image{position:absolute;inset:0;z-index:0}.world-fallback-art{z-index:0;opacity:.48;filter:saturate(.68) contrast(.86)}.hero-visual.has-image::after{content:"";position:absolute;z-index:1;inset:0;background:linear-gradient(180deg,transparent 58%,rgba(5,7,13,.62));pointer-events:none}.hero-sigil{position:absolute;z-index:1;color:var(--world-accent);filter:drop-shadow(0 0 18px color-mix(in srgb,var(--world-accent) 45%,transparent));}.hero-initial{position:relative;z-index:1;font-family:var(--scr-font-display);font-size:4rem;color:color-mix(in srgb,var(--world-accent) 14%,transparent)}
    .hero-copy { min-width:0; overflow-wrap:anywhere; position:relative;z-index:1;align-self:center;max-width:650px; }.hero-kicker,.hero-meta{display:flex;flex-wrap:wrap;gap:8px}.type-chip,.prestige-chip{display:inline-flex;align-items:center;gap:6px;min-height:28px;padding:0 10px;border:1px solid color-mix(in srgb,var(--world-accent) 26%,var(--scr-border-soft));border-radius:999px;background:color-mix(in srgb,var(--world-accent) 8%,transparent);color:var(--world-accent);font-size:var(--scr-type-eyebrow);font-weight: var(--scr-weight-bold);letter-spacing:0;text-transform:uppercase}.prestige-chip{color:var(--scr-gold);border-color:color-mix(in srgb,var(--scr-gold) 28%,var(--scr-border-soft));background:color-mix(in srgb,var(--scr-gold) 7%,transparent)}
    .eyebrow{margin:0;color:var(--world-accent);font-size:var(--scr-type-eyebrow);font-weight: var(--scr-weight-bold);letter-spacing:0;text-transform:uppercase}.hero-copy>.eyebrow{margin-top:20px}.hero-copy h1{margin:7px 0 10px;font-family:var(--scr-font-display);font-size:var(--scr-type-display-lg);font-weight: var(--scr-weight-medium);line-height:1;letter-spacing:0;text-wrap:balance}.hero-subtitle{max-width:650px;margin:0;color:var(--scr-text-secondary);font-family:var(--scr-font-reading);font-size:var(--scr-type-body);line-height: var(--scr-leading-relaxed)}.hero-meta{margin-top:19px;color:var(--scr-text-muted);font-size:var(--scr-type-eyebrow)}.hero-meta span{display:inline-flex;align-items:center;gap:6px}
    .gallery-cta { position:relative;z-index:1;display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:11px;min-width:190px;padding:13px;border:1px solid var(--scr-border-soft);border-radius: var(--scr-radius-lg);background:color-mix(in srgb,var(--scr-panel-bg) 72%,transparent);color:var(--scr-text-primary);text-decoration:none;backdrop-filter:var(--scr-glass-blur);transition:transform var(--scr-duration-fast) var(--scr-ease-out),border-color var(--scr-duration-fast) var(--scr-ease),background var(--scr-duration-fast) var(--scr-ease)}.gallery-cta span{display:grid}.gallery-cta small{color:var(--scr-text-muted);font-size:var(--scr-type-nano);text-transform:uppercase;letter-spacing:0}.gallery-cta strong{font-size:.78rem}.gallery-cta:hover{transform:translateY(-2px);border-color:color-mix(in srgb,var(--world-accent) 40%,var(--scr-border-soft));background:color-mix(in srgb,var(--world-accent) 8%,var(--scr-panel-bg))}
    .world-tabs { display:flex;gap:7px;margin:18px 0;padding:5px;width:max-content;border:1px solid var(--scr-border-soft);border-radius:999px;background:var(--scr-panel-soft) }.world-tabs a{display:inline-flex;align-items:center;gap:7px;min-height:37px;padding:0 14px;border-radius:999px;color:var(--scr-text-muted);text-decoration:none;font-size:.76rem;font-weight:650;transition:background var(--scr-duration-fast),color var(--scr-duration-fast),transform var(--scr-duration-fast)}.world-tabs a:hover{color:var(--scr-text-primary)}.world-tabs a.selected{background:color-mix(in srgb,var(--world-accent) 14%,var(--scr-panel-strong));color:var(--world-accent);box-shadow:var(--scr-shadow-sm)}
    .world-layout { display:grid;grid-template-columns:minmax(230px,280px) minmax(0,1fr);gap:22px;align-items:start }.world-aside{position:sticky;top:18px;display:grid;gap:14px}.identity-card,.dossier-guide{padding:21px;border:1px solid var(--scr-border-soft);border-radius: var(--scr-radius-xl);background:linear-gradient(160deg,color-mix(in srgb,var(--world-accent) 6%,var(--scr-panel-bg)),var(--scr-panel-bg));box-shadow:var(--scr-shadow-sm)}.identity-mark{width:48px;height:48px;display:grid;place-items:center;margin-bottom:18px;border:1px solid color-mix(in srgb,var(--world-accent) 26%,var(--scr-border-soft));border-radius: var(--scr-radius-lg);background:color-mix(in srgb,var(--world-accent) 10%,transparent);color:var(--world-accent)}.identity-card h2,.dossier-guide h3{margin:5px 0 9px;font-family:var(--scr-font-display);font-weight: var(--scr-weight-medium)}.identity-card>p:last-of-type,.dossier-guide>p{color:var(--scr-text-secondary);font-size:.78rem;line-height: var(--scr-leading-normal)}.identity-divider{height:1px;margin:17px 0;background:linear-gradient(90deg,color-mix(in srgb,var(--world-accent) 45%,transparent),transparent)}blockquote{margin:0;color:var(--scr-text-secondary);font-family:var(--scr-font-reading);font-size:.92rem;font-style:italic;line-height: var(--scr-leading-relaxed)}.dossier-guide ol{display:grid;gap:15px;margin:18px 0 0;padding:0;list-style:none}.dossier-guide li{display:grid;grid-template-columns:29px 1fr;gap:10px}.dossier-guide li>span{color:var(--world-accent);font-family:var(--scr-font-display);font-size:.7rem}.dossier-guide li p{display:grid;margin:0}.dossier-guide li strong{font-size:.76rem}.dossier-guide li small{color:var(--scr-text-muted);font-size:var(--scr-type-nano);line-height: var(--scr-leading-normal)}
    .world-dossier,.deep-form{display:grid;gap:13px}.dossier-section{overflow:hidden;margin:0;border:1px solid var(--scr-border-soft);border-radius: var(--scr-radius-xl);background:var(--scr-panel-bg);box-shadow:var(--scr-shadow-sm);transition:border-color var(--scr-duration-fast) var(--scr-ease),box-shadow var(--scr-duration-fast) var(--scr-ease)}.dossier-section[open]{border-color:color-mix(in srgb,var(--world-accent) 22%,var(--scr-border-soft));box-shadow:0 12px 34px rgba(0,0,0,.12)}.dossier-section summary,.custom-section>header{display:grid;grid-template-columns:36px minmax(0,1fr) auto auto;align-items:center;gap:13px;min-height:80px;padding:14px 19px;cursor:pointer;list-style:none}.dossier-section summary::-webkit-details-marker{display:none}.section-number{width:34px;height:34px;display:grid;place-items:center;border:1px solid color-mix(in srgb,var(--world-accent) 24%,var(--scr-border-soft));border-radius: var(--scr-radius-md);background:color-mix(in srgb,var(--world-accent) 8%,transparent);color:var(--world-accent);font-family:var(--scr-font-display);font-size:.7rem}.section-copy{display:grid;gap:3px}.section-copy strong{font-family:var(--scr-font-display);font-size:1rem;font-weight:550}.section-copy small{color:var(--scr-text-muted);font-size:var(--scr-type-eyebrow)}.section-chevron{color:var(--scr-text-muted);transition:transform var(--scr-duration-fast) var(--scr-ease-out)}details[open] .section-chevron{transform:rotate(180deg)}.save-state{opacity:0;color:var(--scr-accent-quiet);font-size:var(--scr-type-eyebrow)}.save-state.is-visible{opacity:1}
    .section-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:15px;padding:20px;border-top:1px solid var(--scr-border-soft);background:linear-gradient(180deg,color-mix(in srgb,var(--world-accent) 2%,transparent),transparent)}label{display:grid;align-content:start;gap:7px;color:var(--scr-text-secondary);font-size:var(--scr-type-eyebrow);font-weight:650}.field-wide{grid-column:1/-1}input,textarea,select{width:100%;min-height:46px;padding:11px 13px;border:1px solid var(--scr-border-soft);border-radius: var(--scr-radius-md);background:var(--scr-input-bg,var(--scr-panel-soft));color:var(--scr-text-primary);transition:border-color var(--scr-duration-fast),box-shadow var(--scr-duration-fast),background var(--scr-duration-fast)}textarea{resize:vertical;line-height: var(--scr-leading-normal);font-family:var(--scr-font-reading);font-size:.94rem}input:hover,textarea:hover,select:hover{border-color:var(--scr-border-strong)}input:focus,textarea:focus,select:focus{border-color:color-mix(in srgb,var(--world-accent) 55%,var(--scr-border-strong));box-shadow:0 0 0 3px color-mix(in srgb,var(--world-accent) 10%,transparent);background:var(--scr-panel-strong)}
    .save-button{justify-self:start;display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:40px;padding:0 14px;border:1px solid color-mix(in srgb,var(--world-accent) 31%,var(--scr-border-soft));border-radius: var(--scr-radius-md);background:color-mix(in srgb,var(--world-accent) 11%,var(--scr-panel-soft));color:var(--world-accent);font-weight: var(--scr-weight-bold);cursor:pointer;transition:transform var(--scr-duration-fast),background var(--scr-duration-fast)}.save-button:hover{transform:translateY(-1px);background:color-mix(in srgb,var(--world-accent) 16%,var(--scr-panel-soft))}.save-button:disabled{opacity:.5;cursor:not-allowed;transform:none}.sticky-save{position:sticky;bottom:14px;z-index:8;display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:2px;padding:11px 13px;border:1px solid var(--scr-border-soft);border-radius: var(--scr-radius-lg);background:color-mix(in srgb,var(--scr-panel-strong) 86%,transparent);backdrop-filter:var(--scr-glass-blur);box-shadow:var(--scr-shadow-md)}.sticky-save>span{display:inline-flex;align-items:center;gap:7px;color:var(--scr-text-muted);font-size:var(--scr-type-eyebrow)}.error-text{color:var(--scr-danger)!important}
    .custom-section{padding-bottom:18px}.custom-section>header{cursor:default}.custom-section app-character-field-manager{display:block;padding:0 18px}.danger-zone{display:flex;align-items:center;justify-content:space-between;gap:18px;margin-top:8px;padding:17px 19px;border:1px solid color-mix(in srgb,var(--scr-danger) 22%,var(--scr-border-soft));border-radius: var(--scr-radius-lg);background:color-mix(in srgb,var(--scr-danger) 3%,var(--scr-panel-bg))}.danger-zone>span{display:flex;align-items:center;gap:12px;color:var(--scr-text-muted)}.danger-zone>span>span{display:grid}.danger-zone strong{color:var(--scr-text-primary);font-size:.76rem}.danger-zone small{font-size:var(--scr-type-nano)}.danger-button{min-height:38px;padding:0 13px;border:1px solid color-mix(in srgb,var(--scr-danger) 35%,var(--scr-border-soft));border-radius: var(--scr-radius-md);background:transparent;color:var(--scr-danger);font-size:.7rem;font-weight: var(--scr-weight-bold);cursor:pointer}.trash-notice{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:19px;margin-top:18px;padding:22px;border:1px solid var(--scr-border-soft);border-radius: var(--scr-radius-xl);background:var(--scr-panel-bg)}.trash-notice>span{width:52px;height:52px;display:grid;place-items:center;border-radius: var(--scr-radius-lg);background:var(--scr-panel-soft);color:var(--world-accent)}.trash-notice h2{margin:3px 0 5px;font-family:var(--scr-font-display)}.trash-notice p{margin:0;color:var(--scr-text-secondary);font-size:.78rem}.trash-notice button{width:auto}
    @media(max-width:900px){.world-hero{grid-template-columns:150px 1fr}.gallery-cta{grid-column:2;width:max-content}.world-layout{grid-template-columns:1fr}.world-aside{position:static;grid-template-columns:1fr 1fr}.dossier-guide ol{grid-template-columns:repeat(3,1fr)}}
    @media(max-width:620px){.world-detail{padding-inline:14px}.detail-toolbar{align-items:flex-start}.favorite-toggle span{display:none}.world-hero{grid-template-columns:92px 1fr;min-height:0;padding:18px;border-radius: var(--scr-radius-xl);gap:16px}.hero-visual{border-radius: var(--scr-radius-lg)}.hero-copy>.eyebrow{margin-top:12px}.hero-copy h1{font-size:1.75rem}.hero-subtitle{font-size:.9rem}.hero-meta span:last-child{display:none}.gallery-cta{grid-column:1/-1;width:100%}.world-aside{grid-template-columns:1fr}.dossier-guide{display:none}.section-fields{grid-template-columns:1fr;padding:15px}.field-wide{grid-column:auto}.dossier-section summary,.custom-section>header{grid-template-columns:34px 1fr auto;padding:12px}.save-state{display:none}.section-copy small{display:none}.sticky-save{bottom:calc(10px + var(--scr-safe-bottom))}.danger-zone,.trash-notice{grid-template-columns:1fr}.danger-zone{align-items:flex-start;flex-direction:column}.danger-button{width:100%}}
    @media(prefers-reduced-motion:reduce){.hero-atmosphere::after{display:none}.section-chevron,.gallery-cta,.favorite-toggle,.save-button{transition:none}}
  `], changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorldbuildingDetailPage implements OnInit {
  readonly tr = uiText;

  readonly projectId: string; readonly entityId: string; readonly entity = signal<NarrativeEntity|null>(null); readonly parentOptions = signal<NarrativeEntity[]>([]); readonly coverUrl = signal(''); readonly loading = signal(true); readonly error = signal(''); readonly basicState = signal<SaveState>('idle'); readonly detailsState = signal<SaveState>('idle'); readonly customState = signal<CharacterFieldSaveState>('idle'); readonly basicForm; detailsForm = new FormGroup<Record<string,FormControl<string>>>({}); readonly favoriteBusy = signal(false); readonly trashBusy = signal(false); readonly restoreBusy = signal(false); private initialized=false;
  constructor(route: ActivatedRoute, fb: FormBuilder, private readonly destroyRef: DestroyRef, private readonly repository: EntityRepository, private readonly media: MediaRepository, private readonly router: Router, private readonly motion: ScriptoriaMotionService) { this.projectId=route.snapshot.paramMap.get('projectId')??''; this.entityId=route.snapshot.paramMap.get('entityId')??''; this.basicForm=fb.nonNullable.group({name:['',[Validators.required,Validators.maxLength(120)]],subtitle:['',Validators.maxLength(160)],summary:['',Validators.maxLength(1000)]}); this.basicForm.valueChanges.pipe(debounceTime(900),takeUntilDestroyed(this.destroyRef)).subscribe(()=>{if(this.initialized)void this.saveBasic();}); }
  async ngOnInit(): Promise<void> { try { const entity=await this.repository.get(this.projectId,this.entityId); if(entity.typeKey==='CHARACTER')throw new Error('Esta entidad pertenece a Personajes.'); this.entity.set(entity); this.basicForm.setValue({name:entity.name,subtitle:entity.subtitle??'',summary:entity.summary??''},{emitEvent:false}); this.buildDetails(entity); if(entity.typeKey==='PLACE'){const places=await this.repository.list({projectId:this.projectId,typeKey:'PLACE',status:'ACTIVE',pageSize:50});this.parentOptions.set(places.items.filter(place=>place.id!==entity.id));} if(entity.coverMediaId){const assets=await this.media.list({projectId:this.projectId,entityId:this.entityId});this.coverUrl.set(assets.find(asset=>asset.id===entity.coverMediaId)?.signedUrl??'');} this.initialized=true; } catch(error){this.error.set(humanError(error));}finally{this.loading.set(false);this.motion.refreshActivePage();} }
  simpleFields(){const keys=SIMPLE_WORLD_FIELDS[this.entity()?.typeKey??'']??[];return this.sections().flatMap(s=>s.fields).filter(f=>keys.includes(f.key));}
  advancedFields(section:WorldSection){const keys=SIMPLE_WORLD_FIELDS[this.entity()?.typeKey??'']??[];return section.fields.filter(f=>!keys.includes(f.key));}
  sections(): readonly WorldSection[]{return worldType(this.entity()?.typeKey??'')?.sections??[];} typeName():string{return worldType(this.entity()?.typeKey??'')?.singular??this.entity()?.typeKey??'Ficha';}
  typeDescription():string{return worldType(this.entity()?.typeKey??'')?.description??'Una pieza conectada a la lógica de tu universo.';}
  typeIcon():string{const icons:Record<string,string>={PLACE:'map-pin',OBJECT:'gem',POWER:'sparkles',ORGANIZATION:'landmark',CULTURE:'scroll-text',SPECIES:'dna',RELIGION:'sun',CREATURE:'paw-print'};return icons[this.entity()?.typeKey??'']??'orbit';}
  sectionNumber(key:string):string{const index=this.sections().findIndex(section=>section.key===key);return String(Math.max(0,index)+1).padStart(2,'0');}
  customValues():Record<string,unknown>{const value=this.entity()?.data['customFields'];return value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};}
  async saveBasic():Promise<void>{if(!this.initialized||this.basicForm.invalid||this.basicState()==='saving')return;this.basicState.set('saving');try{this.entity.set(await this.repository.update(this.projectId,this.entityId,this.basicForm.getRawValue()));this.basicState.set('saved');}catch(error){this.error.set(humanError(error));this.basicState.set('error');}}
  async saveDetails():Promise<void>{if(!this.initialized||this.detailsState()==='saving')return;this.detailsState.set('saving');try{const raw=this.detailsForm.getRawValue();const normalized:Record<string,unknown>={...this.objectValue(this.entity()?.data['details'])};for(const section of this.sections())for(const field of section.fields){const value=raw[field.key]??'';const previous=normalized[field.key];const originalDisplay=Array.isArray(previous)?previous.join(', '):previous==null?'':String(previous);if(value===originalDisplay)continue;normalized[field.key]=field.kind==='tags'?value.split(',').map(item=>item.trim()).filter(Boolean):value;}this.entity.set(await this.repository.patchData(this.projectId,this.entityId,{details:normalized},{typeKey:this.entity()!.typeKey}));this.detailsState.set('saved');}catch(error){this.error.set(humanError(error));this.detailsState.set('error');}}
  async saveCustom(values:Record<string,unknown>):Promise<void>{if(this.customState()==='saving')return;this.customState.set('saving');try{this.entity.set(await this.repository.patchData(this.projectId,this.entityId,{customFields:values},{typeKey:this.entity()!.typeKey}));this.customState.set('saved');}catch(error){this.error.set(humanError(error));this.customState.set('error');}}
  async toggleFavorite():Promise<void>{const item=this.entity();if(!item||this.favoriteBusy())return;this.favoriteBusy.set(true);try{this.entity.set(await this.repository.update(this.projectId,this.entityId,{isFavorite:!item.isFavorite}));}catch(error){this.error.set(humanError(error));}finally{this.favoriteBusy.set(false);}}
  async trash():Promise<void>{if(this.trashBusy()||!confirm(uiText("¿Mover esta ficha a la papelera?")))return;this.trashBusy.set(true);try{await this.repository.moveToTrash(this.projectId,this.entityId);await this.router.navigate(['/projects',this.projectId,'worldbuilding'],{replaceUrl:true});}catch(error){this.error.set(humanError(error));}finally{this.trashBusy.set(false);}}
  async restore():Promise<void>{if(this.restoreBusy())return;this.restoreBusy.set(true);try{await this.repository.restore(this.projectId,this.entityId);this.entity.set(await this.repository.get(this.projectId,this.entityId));}catch(error){this.error.set(humanError(error));}finally{this.restoreBusy.set(false);}}
  stateLabel(state:SaveState):string{return state==='saving'?'Guardando…':state==='saved'?'Guardado':state==='error'?'Error al guardar':'';}
  private buildDetails(entity:NarrativeEntity):void{const details=this.objectValue(entity.data['details']);const controls:Record<string,FormControl<string>>={};for(const section of this.sections())for(const field of section.fields){const value=details[field.key];controls[field.key]=new FormControl(Array.isArray(value)?value.join(', '):value==null?'':String(value),{nonNullable:true});}this.detailsForm=new FormGroup(controls);this.detailsForm.valueChanges.pipe(debounceTime(900),takeUntilDestroyed(this.destroyRef)).subscribe(()=>{if(this.initialized)void this.saveDetails();});}
  private objectValue(value:unknown):Record<string,unknown>{return value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};}
}
