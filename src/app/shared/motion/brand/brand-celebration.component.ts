import {uiText} from '../../i18n/ui-locale';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import type { BrandPiece } from './brand-animation.policy';
import { achievementAssetForKey } from '../../achievement-assets.catalog';

/**
 * The remaining final brand compositions share a single SVG host.  They are
 * deliberately not a second scheduler: BrandOverlay owns their lifecycle,
 * interruption and reduced-motion behaviour exactly like the ported book,
 * candle and seal do.
 */
@Component({
  selector: 'app-brand-celebration',
  standalone: true,
  template: `
    <svg class="stage" viewBox="0 0 360 640" role="img" [attr.aria-label]="label()" [class.still]="still()">
      <defs>
        <radialGradient id="halo" cx="50%" cy="45%"><stop stop-color="#ffe9a5" stop-opacity=".8"/><stop offset="1" stop-color="#20172e" stop-opacity="0"/></radialGradient>
        <linearGradient id="gold" x1="0" x2="1"><stop stop-color="#8b6220"/><stop offset=".5" stop-color="#fff0a6"/><stop offset="1" stop-color="#a97928"/></linearGradient>
      </defs>
      <rect width="360" height="640" fill="rgba(13,10,21,.82)"/>
      <circle class="halo" cx="180" cy="286" r="178" fill="url(#halo)"/>

      @switch (piece()) {
        @case ('ACHIEVEMENT_UNLOCK') {
          <g class="achievement">
            <rect x="56" y="208" width="248" height="154" rx="9" fill="#211b26" stroke="url(#gold)" stroke-width="3"/>
            <path d="M76 236H284M76 334H284" stroke="url(#gold)" opacity=".7"/>
            @if (achievementAsset(); as asset) {
              <image [attr.href]="asset.src" x="112" y="224" width="136" height="136" preserveAspectRatio="xMidYMid meet" />
            } @else {
              <path d="M180 238l20 32-20 32-20-32z" fill="url(#gold)"/>
            }
            <text x="180" y="398" text-anchor="middle" class="kicker">{{ tr('LOGRO DESBLOQUEADO') }}</text>
            <text x="180" y="427" text-anchor="middle" class="title">{{ tr('Una nueva página') }}</text>
          </g>
        }
        @case ('PREMIUM_UNLOCKED') {
          <g class="premium">
            <rect x="47" y="166" width="266" height="244" rx="18" fill="#251d29" stroke="url(#gold)" stroke-width="3"/>
            <path class="premium-star" d="M180 206l15 39 42 2-33 26 11 41-35-23-35 23 11-41-33-26 42-2z" fill="url(#gold)"/>
            <text x="180" y="352" text-anchor="middle" class="title">{{ tr('SCRIPTORIA PREMIUM') }}</text>
            <text x="180" y="379" text-anchor="middle" class="kicker">{{ tr('Las herramientas se abren para ti') }}</text>
          </g>
        }
        @case ('FIRST_CHARACTER') {
          <g class="character">
            <path d="M180 166c-48 0-80 39-80 94v110h160V260c0-55-32-94-80-94z" fill="#2d2340" stroke="#c7a4ff" stroke-width="2"/>
            <circle cx="180" cy="242" r="44" fill="#6e4db5"/>
            <path d="M113 362c17-55 117-55 134 0" fill="#6e4db5"/>
            <path class="character-spark" d="M180 132v-34m0 68v-18m-70 42l-24-17m164 17l24-17" stroke="#ffe9a5" stroke-width="3" stroke-linecap="round"/>
            <text x="180" y="424" text-anchor="middle" class="title">{{ tr('Tu primer personaje') }}</text>
            <text x="180" y="452" text-anchor="middle" class="kicker">{{ tr('Una sombra ha entrado en tu historia') }}</text>
          </g>
        }
        @case ('LEGENDARY_WRITER') {
          <g class="legendary">
            @for (seal of seals; track seal) { <circle class="legendary-seal" [attr.cx]="180 + 116 * cos(seal)" [attr.cy]="277 + 116 * sin(seal)" r="13" fill="url(#gold)"/> }
            <circle cx="180" cy="277" r="72" fill="#3a2861" stroke="url(#gold)" stroke-width="4"/>
            <path d="M180 224l12 34 35 1-28 22 10 35-29-20-29 20 10-35-28-22 35-1z" fill="url(#gold)"/>
            <text x="180" y="445" text-anchor="middle" class="title">{{ tr('Escritor legendario') }}</text>
            <text x="180" y="474" text-anchor="middle" class="kicker">{{ tr('Tu biblioteca ya tiene constelación propia') }}</text>
          </g>
        }
        @case ('RANKS_GALLERY') {
          <g class="ranks">
            @for (seal of rankSeals; track seal) { <circle class="rank-seal" [attr.cx]="72 + (seal % 4) * 72" [attr.cy]="208 + floor(seal / 4) * 72" r="23" fill="#42305f" stroke="url(#gold)" stroke-width="2"/> }
            <text x="180" y="452" text-anchor="middle" class="title">{{ tr('Tus rangos') }}</text>
            <text x="180" y="480" text-anchor="middle" class="kicker">{{ tr('Cada sello guarda un tramo del camino') }}</text>
          </g>
        }
        @case ('ANNIVERSARY') {
          <g class="anniversary">
            <path d="M90 220h180v156H90z" fill="#2d2340" stroke="url(#gold)" stroke-width="3"/>
            <path d="M90 260h180" stroke="url(#gold)"/>
            <text x="180" y="334" text-anchor="middle" class="year">1</text>
            <text x="180" y="422" text-anchor="middle" class="title">{{ tr('Un año en Scriptoria') }}</text>
            <text x="180" y="450" text-anchor="middle" class="kicker">{{ tr('Gracias por seguir escribiendo') }}</text>
          </g>
        }
      }
    </svg>
  `,
  styles: [`
    .stage { width:min(88vw,420px); height:auto; overflow:visible; font-family:var(--scr-font-brand,Georgia,serif); }
    .title { fill:#fff8df; font-size:18px; letter-spacing:.04em; }
    .kicker { fill:#d9cfae; font:10px var(--scr-font-ui,system-ui,sans-serif); letter-spacing:.12em; text-transform:uppercase; }
    .year { fill:url(#gold); font-size:82px; font-weight:700; }
    .halo { animation: halo 2.8s ease-out both; transform-origin:180px 286px; }
    .achievement,.premium,.character,.legendary,.ranks,.anniversary { animation: reveal .65s cubic-bezier(.2,.9,.25,1) both; transform-origin:180px 286px; }
    .premium-star { transform-origin:180px 270px; animation: star 2.2s ease-in-out infinite; }
    .character-spark { animation: spark 1.8s ease-out infinite; }
    .legendary-seal { transform-origin:180px 277px; animation: orbit 3.6s linear infinite; }
    .rank-seal { animation: rise .55s ease-out both; }
    .rank-seal:nth-child(2n) { animation-delay:.08s; }
    @keyframes reveal { from { opacity:0; transform:translateY(22px) scale(.86) } to { opacity:1; transform:none } }
    @keyframes halo { from { opacity:0; transform:scale(.35) } to { opacity:1; transform:scale(1) } }
    @keyframes star { 50% { transform:scale(1.12); filter:brightness(1.35) } }
    @keyframes spark { 50% { opacity:.3; transform:scale(1.08) } }
    @keyframes orbit { to { transform:rotate(360deg) } }
    @keyframes rise { from { opacity:0; transform:translateY(18px) } to { opacity:1; transform:none } }
    .still *, .still { animation:none !important; }
    @media (prefers-reduced-motion: reduce) { * { animation:none !important; } }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BrandCelebrationComponent {
  readonly tr = uiText;

  readonly piece = input.required<Extract<BrandPiece, 'ACHIEVEMENT_UNLOCK' | 'PREMIUM_UNLOCKED' | 'FIRST_CHARACTER' | 'LEGENDARY_WRITER' | 'RANKS_GALLERY' | 'ANNIVERSARY'>>();
  readonly achievementKey = input<string | null>(null);
  readonly still = input(false);
  readonly achievementAsset = computed(() => achievementAssetForKey(this.achievementKey()));
  readonly seals = Array.from({ length: 12 }, (_, index) => index * Math.PI * 2 / 12);
  readonly rankSeals = Array.from({ length: 12 }, (_, index) => index);
  readonly cos = Math.cos;
  readonly sin = Math.sin;
  readonly floor = Math.floor;
  label(): string { return this.piece().replaceAll('_', ' ').toLowerCase(); }
}
