import {LocalizedDatePipe} from '../../shared/i18n/localized-format.pipe';
import {uiText} from '../../shared/i18n/ui-locale';
import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { FormsModule } from '@angular/forms';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonCard,
  IonCardContent,
  IonContent,
  IonHeader,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonNote,
  IonRange,
  IonSelect,
  IonSelectOption,
  IonTitle,
  IonToggle,
  IonToolbar,
} from '@ionic/angular/standalone';
import { RouterModule } from '@angular/router';

import { PremiumThemeService } from './premium-theme.service';
import {
  DEFAULT_PREMIUM_COLORS,
  FONT_OPTIONS,
  INTENSITY_OPTIONS,
  editableBackground,
  hexForColorInput,
  type PremiumThemeBackground,
  type PremiumThemeColors,
} from './premium-theme.models';
import { EntitlementsService } from '../monetization/entitlements.service';

type BackgroundType = PremiumThemeBackground['type'];

@Component({
  standalone: true,
  imports: [LocalizedDatePipe, 
    CommonModule,
    FormsModule,
    RouterModule,
    IonBackButton,
    IonButton,
    IonButtons,
    IonCard,
    IonCardContent,
    IonContent,
    IonHeader,
    ScriptoriaIconComponent,
    IonInput,
    IonItem,
    IonLabel,
    IonList,
    IonListHeader,
    IonNote,
    IonRange,
    IonSelect,
    IonSelectOption,
    IonTitle,
    IonToggle,
    IonToolbar,
  ],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-back-button defaultHref="/settings"></ion-back-button>
        </ion-buttons>
        <ion-title>{{ tr('Tema Premium') }}</ion-title>
      </ion-toolbar>
    </ion-header>

    <ion-content class="ion-padding">
      @if (!entitlements.isSupporter()) {
        <ion-card class="cta-card">
          <ion-card-content>
            <app-icon name="gem" size="18" style="color:var(--ion-color-warning);font-size:1.5rem;vertical-align:middle" />
            <strong>  {{ tr('Función exclusiva para Supporter') }}</strong>
            <p>{{ tr('Crea tu propia apariencia con colores, tipografía y efectos. Puedes ver la vista previa, pero guardar y aplicar requieren Premium.') }}</p>
            <ion-button expand="block" color="warning" routerLink="/apoyo">
              
              {{ tr('Hacerse Supporter') }}
            </ion-button>
          </ion-card-content>
        </ion-card>
      }

      @if (editing(); as preset) {
        <div class="preview"
          [style.background]="previewBackground(preset)"
          [style.color]="preset.colors.textPrimary"
          [style.border-color]="preset.colors.border">
          <span class="preview-label">{{ tr('Vista previa') }}</span>
          <div class="preview-title" [style.color]="preset.colors.accent">
            
            {{ tr('Título del manuscrito') }}
          </div>
          <div class="preview-text" [style.color]="preset.colors.textPrimary">
            
            {{ tr('Cada historia empieza cuando alguien decide escuchar.') }}
          </div>
          <div class="preview-text-secondary" [style.color]="preset.colors.textSecondary">
            
            {{ tr('Capítulo I · Borrador') }}
          </div>
          <span class="preview-hl" [style.background]="preset.colors.highlight" [style.color]="preset.colors.textPrimary">
            
            {{ tr('Resaltado') }}
          </span>
        </div>

        @if (contrastWarnings().length) {
          <ion-card color="warning" style="margin-top:.75rem">
            <ion-card-content style="font-size:.825rem">
              @for (w of contrastWarnings(); track w.type) {
                <div><app-icon name="alert-circle" size="18" style="vertical-align:middle;margin-right:.25rem" />{{ w.message }}</div>
              }
            </ion-card-content>
          </ion-card>
        }

        <ion-list inset="true" style="margin-top:1rem">
          <ion-list-header>{{ tr('Preset') }}</ion-list-header>
          <ion-item>
            <ion-input [label]="tr('Nombre')" maxlength="60" [ngModel]="preset.name" (ngModelChange)="setName($event)"></ion-input>
          </ion-item>
        </ion-list>

        <ion-list inset="true">
          <ion-list-header>{{ tr('Tipografía') }}</ion-list-header>
          <ion-item>
            <ion-select [label]="tr('Fuente del editor')" [(ngModel)]="preset.font" (ionChange)="onChange()">
              @for (opt of FONT_OPTIONS; track opt.value) {
                <ion-select-option [value]="opt.value">{{ opt.label }}</ion-select-option>
              }
            </ion-select>
          </ion-item>
        </ion-list>

        <ion-list inset="true">
          <ion-list-header>{{ tr('Colores') }}</ion-list-header>
          <ion-item>
            <div class="color-grid">
              @for (field of COLOR_FIELDS; track field.key) {
                <div class="color-field">
                  <label>{{ field.label }}</label>
                  <div class="color-row">
                    <input
                      [attr.aria-label]="field.label" type="color"
                      [value]="hexFor(field.key)"
                      (input)="setColor(field.key, $event); onChange()" />
                    <span class="color-hex">{{ preset.colors[field.key] }}</span>
                  </div>
                </div>
              }
            </div>
          </ion-item>
        </ion-list>

        <ion-list inset="true">
          <ion-list-header>{{ tr('Fondo') }}</ion-list-header>
          <ion-item>
            <ion-select [label]="tr('Tipo')" [ngModel]="bgType()" (ngModelChange)="setBgType($event)">
              <ion-select-option value="solid">{{ tr('Color sólido') }}</ion-select-option>
              <ion-select-option value="gradient">{{ tr('Degradado') }}</ion-select-option>
              <ion-select-option value="unlocked" [disabled]="!unlockedBackgrounds().length">{{ tr('Fondo desbloqueado') }}</ion-select-option>
            </ion-select>
          </ion-item>
          @if (bgType() === 'solid') {
            <ion-item>
              <ion-label>{{ tr('Color') }}</ion-label>
              <input [attr.aria-label]="tr('Color de fondo')" type="color" [value]="hexFor('background')" (input)="setBgValue($event); onChange()" />
            </ion-item>
          }
          @if (bgType() === 'gradient') {
            <ion-item>
              <ion-input [label]="tr('Degradado CSS')" [placeholder]="tr('linear-gradient(135deg, #1a1a2e, #16213e)')" [ngModel]="bgValue()" (ngModelChange)="setBgGradient($event)"></ion-input>
            </ion-item>
          }
          @if (bgType() === 'unlocked') {
            <ion-item>
              <ion-select [label]="tr('Fondo')" [ngModel]="bgValue()" (ngModelChange)="setBgUnlocked($event)">
                @for (bg of unlockedBackgrounds(); track bg.token) {
                  <ion-select-option [value]="bg.token">{{ bg.concept }}</ion-select-option>
                }
              </ion-select>
            </ion-item>
          }
          @if (bgType() === 'unlocked' && !unlockedBackgrounds().length) {
            <ion-note style="padding:.5rem 1rem;font-size:.75rem">
              
              {{ tr('Aún no tienes fondos desbloqueados. Consíguelos en tu colección de recompensas.') }}
            </ion-note>
          }
          <ion-note style="padding:.5rem 1rem;font-size:.75rem">
            
            {{ tr('El fondo se aplica como superficie detrás de la interfaz; el área central de lectura se mantiene limpia.') }}
          </ion-note>
        </ion-list>

        <ion-list inset="true">
          <ion-list-header>{{ tr('Partículas') }}</ion-list-header>
          <ion-item>
            <ion-toggle [(ngModel)]="preset.particles.enabled" (ionChange)="onChange()">
              
              {{ tr('Activar partículas') }}
            </ion-toggle>
          </ion-item>
          @if (preset.particles.enabled) {
            <ion-item>
              <ion-select [label]="tr('Intensidad')" [(ngModel)]="preset.particles.intensity" (ionChange)="onChange()">
                @for (opt of INTENSITY_OPTIONS; track opt.value) {
                  <ion-select-option [value]="opt.value">{{ opt.label }}</ion-select-option>
                }
              </ion-select>
            </ion-item>
          }
          <ion-note style="padding:.5rem 1rem;font-size:.75rem">
            
            {{ tr('El efecto visible lo aporta tu fondo equipado; aquí solo se ajusta la intensidad y siempre se respeta el movimiento reducido.') }}
          </ion-note>
        </ion-list>

        <ion-list inset="true">
          <ion-list-header>{{ tr('Sonido') }}</ion-list-header>
          <ion-item>
            <ion-toggle [(ngModel)]="preset.sounds.enabled" (ionChange)="onChange()">
              
              {{ tr('Sonidos del tema') }}
            </ion-toggle>
          </ion-item>
          @if (preset.sounds.enabled) {
            <ion-item>
              <ion-label>{{ tr('Volumen') }}</ion-label>
              <ion-range min="0" max="100" step="1" [value]="preset.sounds.volume" (ionChange)="onSoundVolume($event)">
                <ion-label slot="start">0</ion-label>
                <ion-label slot="end">100</ion-label>
              </ion-range>
            </ion-item>
            <ion-item>
              <ion-button fill="clear" (click)="previewSound()" [disabled]="!entitlements.isSupporter()">
                <app-icon name="play" size="18" slot="start" />
                
                {{ tr('Probar sonido') }}
              </ion-button>
            </ion-item>
          }
        </ion-list>

        <div class="actions">
          <ion-button color="primary" fill="outline" (click)="savePreset()" [disabled]="!entitlements.isSupporter()">
            <app-icon name="save" size="18" slot="start" />
            
            {{ tr('Guardar preset') }}
          </ion-button>
          <ion-button color="primary" (click)="apply()" [disabled]="!entitlements.isSupporter()">
            <app-icon name="check" size="18" slot="start" />
            
            {{ tr('Aplicar') }}
          </ion-button>
          <ion-button color="medium" fill="outline" (click)="resetEditor()">
            
            {{ tr('Restablecer') }}
          </ion-button>
        </div>

        @if (service.activePresetId()) {
          <ion-button fill="clear" color="medium" (click)="clearApplied()" style="margin-top:.5rem">
            
            {{ tr('Quitar tema aplicado') }}
          </ion-button>
        }

        @if (service.anyPreset()) {
          <ion-list inset="true" style="margin-top:1.5rem">
            <ion-list-header>{{ tr('Presets guardados') }}</ion-list-header>
            @for (p of service.presets(); track p.id) {
              <ion-item [class.active]="p.id === service.activePresetId()">
                <ion-label>
                  {{ p.name }}
                  <ion-note>{{ p.updatedAt | scrDate:'short' }}</ion-note>
                </ion-label>
                <ion-buttons slot="end">
                  <ion-button (click)="loadPreset(p.id)" [title]="tr('Editar')" [attr.aria-label]="tr('Editar')">
                    <app-icon name="pen" size="18" slot="icon-only" />
                  </ion-button>
                  <ion-button (click)="duplicatePreset(p.id)" [title]="tr('Duplicar')" [attr.aria-label]="tr('Duplicar')">
                    <app-icon name="copy" size="18" slot="icon-only" />
                  </ion-button>
                  <ion-button (click)="deletePreset(p.id)" [title]="tr('Eliminar')" [attr.aria-label]="tr('Eliminar')">
                    <app-icon name="trash-2" size="18" slot="icon-only" style="color:var(--ion-color-danger)" />
                  </ion-button>
                  <ion-button (click)="applyPreset(p.id)" [title]="tr('Aplicar')" [disabled]="!entitlements.isSupporter()">
                    <app-icon name="check-circle" size="18" slot="icon-only" style="color:var(--ion-color-success)" />
                  </ion-button>
                </ion-buttons>
              </ion-item>
            }
          </ion-list>
        }
      }
    </ion-content>
  `,
  styles: [`
    /* Antes venía de padding.css de Ionic (3 KB global); solo esta página la usa. */
    ion-content.ion-padding { --padding-start: var(--ion-padding, 16px); --padding-end: var(--ion-padding, 16px); --padding-top: var(--ion-padding, 16px); --padding-bottom: var(--ion-padding, 16px); }
    .cta-card ion-card-content { text-align: center; padding: 1.5rem 1rem; }
    .cta-card strong { color: var(--scr-text-primary); }
    .cta-card p { margin-top: .5rem; color: var(--scr-text-secondary); font-size: .875rem; }
    .preview { border-radius: var(--scr-radius-lg); padding: 1rem; border: 1px solid; position: relative; min-height: 120px; }
    .preview-label { font-size: .75rem; opacity: .6; text-transform: uppercase; letter-spacing: .05em; }
    .preview-title { font-size: 1.25rem; font-weight: 700; margin-top: .5rem; }
    .preview-text { font-size: .875rem; margin-top: .375rem; }
    .preview-text-secondary { font-size: .8rem; margin-top: .25rem; }
    .preview-hl { display: inline-block; padding: .125rem .5rem; border-radius: 4px; font-size: .8rem; margin-top: .5rem; }
    .color-grid { display: grid; grid-template-columns: 1fr 1fr; gap: .75rem; width: 100%; padding: .5rem 0; }
    .color-field label { display: block; font-size: .8rem; margin-bottom: .25rem; color: var(--scr-text-secondary); }
    .color-row { display: flex; align-items: center; gap: .5rem; }
    .color-row input[type="color"] { width: 2.25rem; height: 2.25rem; padding: 0; border: 1px solid var(--scr-border); border-radius: 6px; cursor: pointer; background: none; }
    .color-hex { font-family: var(--scr-font-mono); font-size: .75rem; color: var(--scr-text-secondary); }
    .actions { margin-top: 1.5rem; display: flex; flex-wrap: wrap; gap: .5rem; }
    ion-item.active { --background: var(--scr-highlight); }
  `],
})
export class PremiumThemePage {
  readonly tr = uiText;

  readonly COLOR_FIELDS = [
    { key: 'background' as const, get label(){return uiText("Fondo");} },
    { key: 'surface' as const, get label(){return uiText("Superficie");} },
    { key: 'accent' as const, get label(){return uiText("Acento");} },
    { key: 'textPrimary' as const, get label(){return uiText("Texto principal");} },
    { key: 'textSecondary' as const, get label(){return uiText("Texto secundario");} },
    { key: 'border' as const, get label(){return uiText("Borde");} },
    { key: 'highlight' as const, get label(){return uiText("Resaltado");} },
  ];

  readonly FONT_OPTIONS = FONT_OPTIONS;
  readonly INTENSITY_OPTIONS = INTENSITY_OPTIONS;

  readonly service = inject(PremiumThemeService);
  readonly entitlements = inject(EntitlementsService);

  readonly editing = this.service.editing;
  readonly contrastWarnings = signal<{ type: string; message: string }[]>([]);

  constructor() {
    if (!this.editing()) this.service.startNew();
    this.onChange();
  }

  unlockedBackgrounds(): ReadonlyArray<{ token: string; concept: string }> {
    return this.service.unlockedBackgrounds();
  }

  onChange(): void {
    const p = this.editing();
    if (p) this.contrastWarnings.set(this.service.validateContrast(p.colors));
  }

  previewBackground(preset: { readonly colors: PremiumThemeColors; readonly background: PremiumThemeBackground | null }): string {
    const background = preset.background;
    if (background?.type === 'gradient' && /^(linear|radial|conic)-gradient\(/i.test(background.value)) {
      return background.value;
    }
    if (background?.type === 'solid' && /^#[0-9a-f]{6}$/i.test(background.value)) {
      return background.value;
    }
    return preset.colors.background;
  }

  setName(value: string): void {
    const p = this.editing();
    if (p) p.name = value;
  }

  hexFor(field: keyof PremiumThemeColors): string {
    const p = this.editing();
    const value = p?.colors[field] ?? '';
    const fallback = field === 'background'
      ? DEFAULT_PREMIUM_COLORS.background
      : field === 'surface'
        ? DEFAULT_PREMIUM_COLORS.surface
        : field === 'accent'
          ? DEFAULT_PREMIUM_COLORS.accent
          : field === 'textPrimary'
            ? DEFAULT_PREMIUM_COLORS.textPrimary
            : field === 'textSecondary' ? DEFAULT_PREMIUM_COLORS.textSecondary : '#000000';
    return hexForColorInput(value, fallback);
  }

  setColor(field: keyof PremiumThemeColors, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    const p = this.editing();
    if (p) (p.colors as unknown as Record<string, string>)[field] = value;
  }

  bgType(): BackgroundType {
    return this.editing()?.background?.type ?? 'solid';
  }

  bgValue(): string {
    return this.editing()?.background?.value ?? '';
  }

  setBgType(type: string): void {
    const p = this.editing();
    if (!p) return;
    const bg = editableBackground(p);
    if (type === 'solid' || type === 'gradient' || type === 'unlocked') {
      bg.type = type;
      if (type === 'solid' && !/^#[0-9a-f]{6}$/i.test(bg.value)) bg.value = p.colors.background;
      if (type === 'gradient' && !/gradient\(/i.test(bg.value)) bg.value = '';
      if (type === 'unlocked' && !bg.value) bg.value = this.unlockedBackgrounds()[0]?.token ?? '';
    }
    this.onChange();
  }

  setBgValue(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    const p = this.editing();
    if (!p) return;
    const bg = editableBackground(p);
    bg.type = 'solid';
    bg.value = value;
    p.colors.background = value;
  }

  setBgGradient(value: string): void {
    const p = this.editing();
    if (!p) return;
    const bg = editableBackground(p);
    bg.type = 'gradient';
    bg.value = value;
    this.onChange();
  }

  setBgUnlocked(token: string): void {
    const p = this.editing();
    if (!p) return;
    const bg = editableBackground(p);
    bg.type = 'unlocked';
    bg.value = token;
    this.onChange();
  }

  onSoundVolume(event: CustomEvent): void {
    const p = this.editing();
    if (p) p.sounds.volume = Number(event.detail.value ?? p.sounds.volume);
  }

  previewSound(): void {
    this.service.previewSound();
  }

  savePreset(): void {
    const p = this.editing();
    if (!p) return;
    const existing = this.service.presets().find(x => x.id === p.id);
    if (existing) {
      this.service.save(p);
    } else {
      const created = this.service.create(p.name || 'Mi tema');
      created.colors = { ...p.colors };
      created.font = p.font;
      created.background = p.background ? { ...p.background } : null;
      created.particles = { ...p.particles };
      created.sounds = { ...p.sounds };
      this.service.save(created);
      this.service.startEdit(created.id);
    }
  }

  apply(): void {
    const p = this.editing();
    if (p) this.service.apply(p);
  }

  resetEditor(): void {
    const p = this.editing();
    if (!p) return;
    p.colors = { ...DEFAULT_PREMIUM_COLORS };
    p.font = 'serif';
    p.background = { type: 'solid', value: DEFAULT_PREMIUM_COLORS.background };
    p.particles = { enabled: false, intensity: 'medium' };
    p.sounds = { enabled: false, volume: 50 };
    this.contrastWarnings.set([]);
  }

  clearApplied(): void {
    this.service.clear();
  }

  loadPreset(id: string): void {
    this.service.startEdit(id);
    this.onChange();
  }

  duplicatePreset(id: string): void {
    const copy = this.service.duplicate(id);
    if (copy) {
      this.service.startEdit(copy.id);
      this.onChange();
    }
  }

  deletePreset(id: string): void {
    this.service.delete(id);
  }

  applyPreset(id: string): void {
    const p = this.service.presets().find(x => x.id === id);
    if (p) this.service.apply(p);
  }
}
