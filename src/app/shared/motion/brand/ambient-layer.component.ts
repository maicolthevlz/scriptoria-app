import { ChangeDetectionStrategy, Component, HostListener, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map, startWith } from 'rxjs';

import { RewardPersonalizationService } from '../../../domains/gamification/reward-personalization.service';
import { GlobalSettingsService } from '../../../domains/settings/global-settings.service';
import { backgroundContentSafety } from './background-content-safety';
import { readAmbientDeviceProfile, resolveAmbientRenderQuality } from './ambient-render-policy';

const DETAIL_COUNT = 52;

/**
 * Soft atmosphere for the equipped background. It stays below the interface
 * and keeps the manuscript column clear; decorative geometry never crosses
 * the writing surface.
 */
@Component({
  selector: 'app-ambient-layer',
  standalone: true,
  template: `
    @if (enabled() && background(); as scene) {
      <div
        class="scene"
        [attr.data-background]="scene.visualToken"
        [attr.data-scene-preset]="scene.visualProfile.scenePreset"
        [attr.data-ambient]="scene.ambient"
        [attr.data-particle-preset]="scene.visualProfile.particlePreset"
        [attr.data-rarity]="scene.rarity"
        [attr.data-taxonomy]="scene.taxonomy"
        [attr.data-quality]="quality()"
        [attr.data-active]="active()"
        [attr.data-intensity]="intensity()"
        [attr.data-reduced]="reduced()"
        [attr.data-paused]="paused()"
        [attr.data-static]="staticBackground()"
        [attr.data-content-safety]="contentSafety()"
        [style.--scene-particle-speed]="scene.visualProfile.speed"
        [style.--scene-particle-density]="scene.visualProfile.density"
        [style.--scene-particle-opacity]="scene.visualProfile.opacity"
        [style.--scene-particle-scale]="scene.visualProfile.scale"
        [style.--scene-particle-blend-mode]="scene.visualProfile.blendMode"
        aria-hidden="true"
      >
        <span class="layer base"></span>
        @if (!staticBackground()) {
          <span class="layer far"></span>
        }
        @if (contentSafety() !== 'reading') {
          @if (!staticBackground() && !reduced()) {
            <span class="layer near"></span>
            <span class="layer weather"></span>
          }
          <div class="details" [class.is-static]="staticBackground() || reduced()">
            @for (detail of details; track detail.i) {
              <i
                [style.--x.%]="detail.x"
                [style.--y.%]="detail.y"
                [style.--d]="(-detail.delay) + 's'"
                [style.--t]="(detail.duration / scene.visualProfile.speed) + 's'"
                [style.--s]="detail.scale"
              ></i>
            }
          </div>
        }
      </div>
    }
    @if (enabled() && contentSafety() !== 'reading') {
      <div
        class="theme-air"
        aria-hidden="true"
        [attr.data-quality]="quality()"
        [attr.data-active]="active()"
        [attr.data-reduced]="reduced()"
        [attr.data-paused]="paused()"
        [attr.data-static]="staticBackground()"
        [attr.data-content-safety]="contentSafety()"
      >
        <!-- Halloween: niebla baja y niebla violeta al horizonte, brasa
             de calabaza que no se dibuja como objeto, polvo violeta y
             murciélagos diminutos que cruzan muy de tarde en tarde. -->
        <span class="air-fog is-halloween"></span>
        <span class="air-fog is-halloween far"></span>
        <span class="air-glow is-halloween"></span>
        <span class="air-dust"></span>
        <img class="air-sprite air-bat bat-a" src="/assets/scriptoria/halloween/decor/bats.png" alt="" />
        <img class="air-sprite air-bat bat-b" src="/assets/scriptoria/halloween/decor/bats.png" alt="" />
        <!-- Navidad: bruma de invierno, brasa del hogar abajo, nieve
             lenta en profundidades distintas y un trineo lejano que
             casi nunca pasa. -->
        <span class="air-fog is-winter"></span>
        <span class="air-fog is-winter far"></span>
        <span class="air-glow is-winter"></span>
        <span class="air-snow">
          @for (flake of flakes; track flake.i) {
            <i
              [style.--x.%]="flake.x"
              [style.--d]="(-flake.delay) + 's'"
              [style.--t]="(flake.duration * 1.9) + 's'"
              [style.--s]="flake.scale"
            ></i>
          }
        </span>
        <svg class="air-sprite air-santa" viewBox="0 0 150 96" fill="none" aria-hidden="true">
          <!-- Saco de regalos + trineo con patín, silueta mínima. -->
          <path fill="currentColor" d="M104 26c11 0 19 9 19 21 0 7-2 12-5 15H90c-3-3-5-8-5-15 0-12 8-21 19-21Z"/>
          <path fill="currentColor" d="M8 65c-1-14 7-23 20-25 14-2 24 3 28 12h30c2 0 4 1 4 3s-2 4-4 4H49c-4 8-13 13-24 13-8 0-14-2-17-7Z"/>
          <path stroke="currentColor" stroke-width="3" stroke-linecap="round" d="M13 78c9 4 30 4 39 0m28 1c8 2 17 2 24 0"/>
        </svg>
      </div>
    }
  `,
  styles: [`
    :host{position:fixed;inset:0;z-index:0;display:block;pointer-events:none}
    .theme-air{position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:2}
    .theme-air>*,.theme-air .air-sprite,.theme-air .air-snow,.theme-air .air-snow i{display:none;pointer-events:none;user-select:none}
    :host-context(html[data-theme='halloween']) .is-halloween,
    :host-context(html[data-theme='halloween']) .air-dust,
    :host-context(html[data-theme='halloween']) .air-bat{display:block}
    :host-context(html[data-theme='christmas']) .is-winter,
    :host-context(html[data-theme='christmas']) .air-snow,
    :host-context(html[data-theme='christmas']) .air-santa{display:block}

    /* Niebla integrada: campos radiales borrosos desde bordes y el suelo,
       idéntico al lenguaje de .base/.far del fondo equipado. */
    .air-fog{position:absolute;left:-6vw;right:-6vw;bottom:-12vh;height:62vh;border-radius:50%;filter:blur(34px);transform:translateZ(0)}
    .air-fog.is-halloween{background:radial-gradient(ellipse at 22% 88%,rgba(146,84,222,.16),transparent 60%),radial-gradient(ellipse at 78% 96%,rgba(70,38,124,.2),transparent 55%);animation:theme-fog 34s ease-in-out infinite alternate}
    .air-fog.is-halloween.far{height:46vh;bottom:2vh;left:-10vw;right:8vw;background:radial-gradient(ellipse at 30% 70%,rgba(94,54,158,.12),transparent 55%);opacity:.7;animation:theme-fog 47s ease-in-out infinite alternate;animation-direction:alternate-reverse}
    .air-fog.is-winter{background:radial-gradient(ellipse at 16% 92%,rgba(216,168,92,.13),transparent 55%),radial-gradient(ellipse at 84% 100%,rgba(160,196,226,.12),transparent 60%);animation:theme-fog 38s ease-in-out infinite alternate}
    .air-fog.is-winter.far{height:44vh;bottom:4vh;left:4vw;right:-12vw;background:radial-gradient(ellipse at 62% 72%,rgba(205,226,244,.1),transparent 55%);opacity:.65;animation:theme-fog 52s ease-in-out infinite alternate-reverse}
    .air-glow{position:absolute;inset:0}
    .air-glow.is-halloween{background:radial-gradient(circle at 88% 10%,rgba(168,126,220,.12),transparent 24%),radial-gradient(ellipse at 6% 8%,rgba(196,156,226,.07),transparent 20%);animation:theme-breathe 19s ease-in-out infinite alternate}
    .air-glow.is-winter{background:radial-gradient(circle at 8% 14%,rgba(230,201,143,.09),transparent 22%),radial-gradient(ellipse at 94% 6%,rgba(205,226,244,.1),transparent 24%);animation:theme-breathe 23s ease-in-out infinite alternate}
    .air-dust{position:absolute;inset:0;opacity:.5;background:
      radial-gradient(1.3px 1.3px at 12% 22%,rgba(223,180,226,.6),transparent 70%),
      radial-gradient(1.3px 1.3px at 28% 70%,rgba(163,143,214,.5),transparent 70%),
      radial-gradient(1.4px 1.4px at 46% 34%,rgba(223,180,143,.42),transparent 70%),
      radial-gradient(1.2px 1.2px at 64% 62%,rgba(146,84,222,.5),transparent 70%),
      radial-gradient(1.3px 1.3px at 82% 26%,rgba(224,176,102,.4),transparent 70%),
      radial-gradient(1.4px 1.4px at 90% 74%,rgba(163,143,214,.45),transparent 70%),
      radial-gradient(1.2px 1.2px at 36% 88%,rgba(223,180,226,.4),transparent 70%),
      radial-gradient(1.3px 1.3px at 72% 12%,rgba(224,176,102,.35),transparent 70%);mix-blend-mode:screen;animation:theme-dust 11s ease-in-out infinite alternate}
    .air-sprite{position:absolute}
    .air-bat{object-fit:contain;pointer-events:none}
    /* Cruce alto y lejano: invisibles el 70% del ciclo; y su gemelo usa
       otro ciclo, así que ambos a la vez es un accidente raro. */
    .air-bat.bat-a{top:9%;left:0;width:clamp(46px,5.5vw,72px);opacity:.22;animation:theme-cross-bat-a 96s linear infinite;animation-delay:-18s}
    .air-bat.bat-b{top:15%;left:0;width:clamp(30px,3.6vw,48px);opacity:.14;animation:theme-cross-bat-b 149s linear infinite;animation-delay:-118s;animation-fill-mode:both}
    .air-snow{position:absolute;inset:0}
    .air-snow i{position:absolute;left:calc(1% * var(--x,50));top:-6vh;width:calc(3px * var(--s,1));height:calc(3px * var(--s,1));border-radius:50%;background:radial-gradient(circle,#fff 0 42%,rgba(255,255,255,.35) 72%,transparent);box-shadow:0 0 4px rgba(240,246,252,.3);opacity:.6;animation-duration:var(--t,20s);animation-timing-function:linear;animation-iteration-count:infinite;animation-delay:var(--d,0s);animation-name:theme-flake}
    .air-santa{pointer-events:none;color:#dfe9f2;top:7%;left:0;width:clamp(58px,6.5vw,96px);opacity:.2;filter:drop-shadow(0 0 6px rgba(223,233,242,.35));animation:theme-cross-santa 260s linear infinite;animation-delay:-234s;animation-fill-mode:both}

    [data-quality='economy'] .air-dust{display:none!important}
    [data-quality='economy'] .air-snow i:nth-child(n+9){display:none!important}
    [data-active='false'] *,.theme-air[data-paused='true'] *{animation-play-state:paused!important}
    [data-reduced='true'] .air-fog,[data-reduced='true'] .air-glow,[data-reduced='true'] .air-dust{opacity:.45}
    [data-reduced='true'] .air-sprite,[data-reduced='true'] .air-snow,
    [data-static='true'] .air-sprite,[data-static='true'] .air-snow{display:none!important}
    [data-content-safety='dense'] .air-sprite{display:none!important}
    [data-content-safety='dense'] .air-fog,[data-content-safety='dense'] .air-glow,[data-content-safety='dense'] .air-dust{opacity:.5}
    html[data-reduce-motion='true'] .theme-air *{animation:none!important}
    @media(prefers-reduced-motion:reduce){
      .theme-air .air-snow,.theme-air .air-sprite{display:none!important}
      .theme-air .air-fog,.theme-air .air-glow,.theme-air .air-dust{animation:none!important}
    }
    @keyframes theme-fog{to{transform:translate3d(2.5vw,-1.5vh,0) scale(1.03)}}
    @keyframes theme-breathe{50%{opacity:.55}}
    @keyframes theme-dust{50%{opacity:.9}}
    @keyframes theme-flake{0%{transform:translate3d(0,-8vh,0);opacity:0}10%{opacity:.62}86%{opacity:.4}100%{transform:translate3d(2.5vw,104vh,0);opacity:0}}
    /* Cruce alto y lejano: tres clones, uno por sprite, para distintos
       picos de opacidad. Cada uno pasa % del ciclo en pantalla; el resto
       está fuera del viewport e invisible. */
    @keyframes theme-cross-bat-a{0%,68%{transform:translate3d(112vw,0,0);opacity:0}72%{opacity:.2}90%{opacity:.12}94%,100%{transform:translate3d(-18vw,2.5vh,0);opacity:0}}
    @keyframes theme-cross-bat-b{0%,74%{transform:translate3d(112vw,0,0);opacity:0}78%{opacity:.12}92%{opacity:.08}96%,100%{transform:translate3d(-18vw,1.5vh,0);opacity:0}}
    @keyframes theme-cross-santa{0%,80%{transform:translate3d(116vw,0,0);opacity:0}83%{opacity:.18}93%{opacity:.1}96%,100%{transform:translate3d(-20vw,-1.5vh,0);opacity:0}}
    .scene,.layer,.details{position:fixed;inset:0;overflow:hidden;pointer-events:none}
    .scene{contain:strict;isolation:isolate}.layer{transform:translateZ(0)}
    .base{z-index:1;opacity:.42}.far{z-index:2;opacity:.46;mix-blend-mode:screen}.details{z-index:3}.near{z-index:4;opacity:.28;mix-blend-mode:soft-light}.weather{z-index:5;opacity:.24}
    .details{opacity:var(--scene-particle-opacity,1);mix-blend-mode:var(--scene-particle-blend-mode,normal);transform:scale(var(--scene-particle-scale,1));transform-origin:center}
    .details i{animation-duration:var(--t)}

    /* The centre is deliberately empty so the atmosphere frames, rather than
       paints over, the editor and the main cards. */
    .base,.far,.near,.weather{
      -webkit-mask-image:linear-gradient(90deg,#000 0%,rgba(0,0,0,.62) 17%,transparent 39%,transparent 61%,rgba(0,0,0,.62) 83%,#000 100%);
      mask-image:linear-gradient(90deg,#000 0%,rgba(0,0,0,.62) 17%,transparent 39%,transparent 61%,rgba(0,0,0,.62) 83%,#000 100%);
    }
    /* Rareza da identidad, no permiso para invadir. La taxonomía expresa el
       carácter y el control de intensidad decide cuánto llega a la pantalla. */
    .scene[data-taxonomy='SUTIL'] .near{opacity:.12}.scene[data-taxonomy='SUTIL'] .weather{opacity:.1}
    .scene[data-taxonomy='EXPRESIVO']:not([data-intensity='high']) .far{opacity:.36}
    .scene[data-taxonomy='EXPRESIVO']:not([data-intensity='high']) .near{opacity:.2}
    .scene[data-intensity='low'] .base{opacity:.14}.scene[data-intensity='low'] .far{opacity:.2}.scene[data-intensity='low'] .near{opacity:.1}.scene[data-intensity='low'] .weather{opacity:.075}.scene[data-intensity='low'] .details{opacity:.7}
    .scene[data-intensity='high'] .base{opacity:.46}.scene[data-intensity='high'] .far{opacity:.54}.scene[data-intensity='high'] .near{opacity:.32}.scene[data-intensity='high'] .weather{opacity:.26}
    .scene[data-reduced='true'] .near,.scene[data-reduced='true'] .weather{display:none}
    .scene[data-reduced='true'] .base{opacity:.2}.scene[data-reduced='true'] .far{opacity:.25}.scene[data-reduced='true'] .details{opacity:.8}
    .scene[data-static='true'] .far,.scene[data-static='true'] .near,.scene[data-static='true'] .weather{display:none}
    .scene[data-static='true'] .base{opacity:.22}.scene[data-static='true'] .details{opacity:.78}
    .scene .details.is-static i{animation:none!important}
    .scene[data-paused='true'] *,.scene[data-paused='true']{animation-play-state:paused!important}
    /* Dense routes keep a side-weighted atmosphere instead of erasing it. */
    .scene[data-content-safety='dense'] .base{opacity:.3}
    .scene[data-content-safety='dense'] .far{opacity:.36}.scene[data-content-safety='dense'] .near{opacity:.2}.scene[data-content-safety='dense'] .weather{opacity:.18}.scene[data-content-safety='dense'] .details{opacity:.94}
    .scene[data-content-safety='reading'] .base{opacity:.05}.scene[data-content-safety='reading'] .far{opacity:.06}
    .scene[data-content-safety='reading'] .near,.scene[data-content-safety='reading'] .weather,.scene[data-content-safety='reading'] .details{display:none}
    .scene[data-content-safety='dense'] .base,.scene[data-content-safety='dense'] .far,
    .scene[data-content-safety='reading'] .base,.scene[data-content-safety='reading'] .far{
      -webkit-mask-image:linear-gradient(90deg,#000,transparent 28%,transparent 72%,#000);
      mask-image:linear-gradient(90deg,#000,transparent 28%,transparent 72%,#000);
    }
    .scene[data-content-safety='dense'] .details{-webkit-mask-image:linear-gradient(90deg,#000 0%,rgba(0,0,0,.48) 19%,transparent 38%,transparent 62%,rgba(0,0,0,.48) 81%,#000 100%);mask-image:linear-gradient(90deg,#000 0%,rgba(0,0,0,.48) 19%,transparent 38%,transparent 62%,rgba(0,0,0,.48) 81%,#000 100%)}

    /* The old renderer's visual language lives here as reusable ambient
       presets. These are translucent light, texture and particle layers;
       the selected theme remains the canvas underneath. */
    [data-scene-preset='nebula'] .base{background:radial-gradient(1px 1px at 8% 18%,rgba(255,255,255,.9),transparent 72%),radial-gradient(1px 1px at 22% 74%,rgba(194,204,255,.8),transparent 72%),radial-gradient(1.5px 1.5px at 79% 13%,rgba(255,233,196,.78),transparent 70%),radial-gradient(ellipse at 7% 15%,rgba(126,89,255,.54),transparent 29%),radial-gradient(ellipse at 94% 86%,rgba(45,116,225,.38),transparent 35%);mix-blend-mode:screen}
    [data-scene-preset='archive'] .base{background:radial-gradient(circle at 8% 12%,rgba(244,202,111,.48),transparent 22%),radial-gradient(circle at 92% 84%,rgba(124,72,32,.38),transparent 30%);mix-blend-mode:screen}
    [data-scene-preset='sanctuary'] .base{background:radial-gradient(circle at 86% 12%,rgba(170,228,109,.3),transparent 14%),radial-gradient(ellipse at 7% 96%,rgba(21,103,55,.5),transparent 34%);mix-blend-mode:screen}
    [data-scene-preset='neon-city'] .base{background:radial-gradient(ellipse at 5% 90%,rgba(255,45,191,.48),transparent 28%),radial-gradient(ellipse at 96% 9%,rgba(32,224,242,.46),transparent 28%);mix-blend-mode:screen}
    [data-scene-preset='parchment'] .base{background:repeating-linear-gradient(96deg,transparent 0 26px,rgba(134,84,30,.18) 27px 28px,transparent 29px 54px),radial-gradient(ellipse at 5% 10%,rgba(255,235,184,.64),transparent 27%),radial-gradient(ellipse at 100% 86%,rgba(135,82,31,.34),transparent 32%);mix-blend-mode:multiply}
    [data-scene-preset='light-rain'] .base{background:radial-gradient(circle at 8% 16%,rgba(210,164,255,.72) 0 1px,transparent 2px),radial-gradient(circle at 88% 76%,rgba(255,220,144,.8) 0 1px,transparent 2px),radial-gradient(ellipse at 6% 12%,rgba(129,83,231,.48),transparent 28%),radial-gradient(ellipse at 96% 88%,rgba(244,172,78,.34),transparent 32%);mix-blend-mode:screen}
    [data-scene-preset='light-rain'] .far{background:radial-gradient(ellipse at 0 20%,rgba(106,75,211,.9),transparent 34%),radial-gradient(ellipse at 100% 78%,rgba(232,163,76,.68),transparent 31%);filter:blur(34px);animation:drift-wide 30s ease-in-out infinite alternate}
    [data-scene-preset='light-rain'] .near{background:radial-gradient(ellipse at 96% 10%,rgba(232,198,255,.52),transparent 23%),radial-gradient(ellipse at 5% 88%,rgba(255,208,115,.36),transparent 25%);filter:blur(35px);animation:light-breathe 18s ease-in-out infinite alternate}
    [data-scene-preset='light-rain'] .weather{background:repeating-linear-gradient(101deg,transparent 0 46px,rgba(230,207,255,.34) 47px 48px,transparent 49px 93px);filter:blur(.45px);animation:light-rain-sweep 18s linear infinite}
    [data-scene-preset='light-orbs-rain'] .base{background:radial-gradient(ellipse at 4% 10%,rgba(142,111,224,.22),transparent 26%),radial-gradient(ellipse at 96% 88%,rgba(242,190,98,.18),transparent 28%);mix-blend-mode:screen}
    [data-scene-preset='light-orbs-rain'] .far{background:radial-gradient(ellipse at 0 62%,rgba(113,91,197,.24),transparent 25%),radial-gradient(ellipse at 100% 28%,rgba(228,183,103,.2),transparent 24%);filter:blur(42px);animation:drift-wide 36s ease-in-out infinite alternate}
    [data-scene-preset='light-streak-rain'] .base{background:radial-gradient(ellipse at 97% 13%,rgba(151,190,231,.16),transparent 25%),radial-gradient(ellipse at 3% 88%,rgba(227,176,92,.12),transparent 28%);mix-blend-mode:screen}
    [data-scene-preset='light-streak-rain'] .far{background:radial-gradient(ellipse at 0 22%,rgba(82,121,169,.2),transparent 27%),radial-gradient(ellipse at 100% 82%,rgba(207,151,77,.14),transparent 25%);filter:blur(44px);animation:drift-wide 40s ease-in-out infinite alternate}
    [data-scene-preset='night-rain'] .base{background:radial-gradient(ellipse at 96% 12%,rgba(216,165,82,.24),transparent 27%),radial-gradient(ellipse at 4% 92%,rgba(57,83,109,.28),transparent 34%);mix-blend-mode:screen}
    [data-scene-preset='night-rain'] .weather{background:repeating-linear-gradient(102deg,transparent 0 34px,rgba(162,193,214,.28) 35px 36px,transparent 37px 73px);filter:blur(.35px);animation:night-rain-sweep 14s linear infinite}
    [data-scene-preset='shooting-stars'] .base{background:radial-gradient(circle at 12% 18%,rgba(255,255,255,.78) 0 1px,transparent 2px),radial-gradient(circle at 87% 67%,rgba(203,214,255,.7) 0 1px,transparent 2px),radial-gradient(ellipse at 98% 8%,rgba(99,119,210,.32),transparent 29%);mix-blend-mode:screen}
    [data-scene-preset='shooting-stars'] .weather{background:radial-gradient(ellipse at 2% 98%,rgba(108,88,195,.2),transparent 32%);animation:star-parallax 54s ease-in-out infinite alternate}
    [data-scene-preset='ambient'][data-ambient='stars'] .base{background:radial-gradient(circle at 12% 18%,rgba(255,255,255,.82) 0 1px,transparent 2px),radial-gradient(circle at 86% 72%,rgba(211,218,255,.72) 0 1px,transparent 2px),radial-gradient(ellipse at 4% 88%,var(--scr-primary),transparent 31%);mix-blend-mode:screen}
    [data-scene-preset='ambient'][data-ambient='dust'] .base,[data-scene-preset='ambient'][data-ambient='sand'] .base{background:radial-gradient(circle at 14% 22%,rgba(244,210,145,.7) 0 1px,transparent 2px),radial-gradient(ellipse at 96% 86%,rgba(171,113,56,.4),transparent 32%);mix-blend-mode:screen}
    [data-scene-preset='ambient'][data-ambient='rain'] .base{background:linear-gradient(112deg,transparent 0 42%,rgba(143,201,222,.28) 42.2% 42.4%,transparent 42.6% 100%),radial-gradient(ellipse at 96% 14%,rgba(222,176,90,.38),transparent 28%);mix-blend-mode:screen}
    [data-scene-preset='ambient'][data-ambient='embers'] .base{background:radial-gradient(circle at 8% 92%,rgba(255,123,47,.68),transparent 29%),radial-gradient(circle at 92% 78%,rgba(218,72,32,.42),transparent 27%);mix-blend-mode:screen}
    [data-scene-preset='ambient'][data-ambient='snow'] .base{background:radial-gradient(circle at 12% 18%,rgba(255,255,255,.82) 0 1px,transparent 2px),radial-gradient(ellipse at 92% 88%,rgba(163,211,236,.46),transparent 32%);mix-blend-mode:screen}
    [data-scene-preset='ambient'][data-ambient='petals'] .base{background:radial-gradient(ellipse at 12% 14%,rgba(178,219,158,.55),transparent 28%),radial-gradient(ellipse at 92% 90%,rgba(88,158,90,.4),transparent 31%);mix-blend-mode:screen}
    [data-scene-preset='ambient'][data-ambient='ash'] .base{background:radial-gradient(ellipse at 4% 22%,rgba(196,189,168,.42),transparent 31%),radial-gradient(ellipse at 96% 82%,rgba(93,87,80,.36),transparent 32%)}
    [data-scene-preset='ambient'][data-ambient='bubbles'] .base{background:radial-gradient(circle at 12% 76%,rgba(65,204,211,.52),transparent 25%),radial-gradient(circle at 92% 12%,rgba(107,239,206,.35),transparent 22%);mix-blend-mode:screen}
    [data-scene-preset='ambient'][data-ambient='grid'] .base{background:linear-gradient(90deg,transparent 0 49.5%,rgba(72,230,241,.18) 49.7% 49.8%,transparent 50% 100%),radial-gradient(ellipse at 92% 12%,rgba(255,43,183,.36),transparent 27%);mix-blend-mode:screen}

    /* Distinct lighting signatures without full-screen lines, grids or hard
       silhouettes. Broad blurred fields integrate with every UI theme. */
    [data-background='nebula'] .far{background:radial-gradient(ellipse at 3% 21%,rgba(137,101,255,.94),transparent 31%),radial-gradient(ellipse at 96% 82%,rgba(43,132,244,.78),transparent 37%),radial-gradient(ellipse at 71% 8%,rgba(235,146,255,.5),transparent 23%);filter:blur(38px);animation:drift-wide 32s ease-in-out infinite alternate}
    [data-background='nebula'] .near{background:conic-gradient(from 55deg at 100% 18%,transparent,rgba(174,154,255,.86),transparent 24%),radial-gradient(ellipse at 10% 76%,rgba(87,207,255,.46),transparent 30%);filter:blur(30px);animation:turn-soft 52s linear infinite}
    [data-background='parchment'] .far{background:radial-gradient(ellipse at 0 50%,rgba(125,80,35,.78),transparent 40%),radial-gradient(ellipse at 100% 18%,rgba(255,238,189,.92),transparent 34%);mix-blend-mode:multiply;filter:blur(24px)}
    [data-background='parchment'] .near{background:radial-gradient(ellipse at 100% 80%,rgba(187,132,67,.58),transparent 36%);filter:blur(36px);animation:light-breathe 22s ease-in-out infinite alternate}
    [data-background='forest'] .far{background:radial-gradient(ellipse at -8% 95%,rgba(16,98,50,.96),transparent 40%),radial-gradient(ellipse at 108% 8%,rgba(119,190,91,.82),transparent 38%);filter:blur(30px);animation:forest-breathe 28s ease-in-out infinite alternate}
    [data-background='forest'] .near{background:conic-gradient(from 210deg at 0 100%,transparent,rgba(126,191,91,.78),transparent 18%);filter:blur(38px);animation:mist-cross 36s ease-in-out infinite alternate}
    [data-background='neon'] .far{background:radial-gradient(ellipse at 0 76%,rgba(255,51,191,.9),transparent 32%),radial-gradient(ellipse at 100% 20%,rgba(35,235,248,.88),transparent 34%);filter:blur(32px);animation:neon-pulse 13s ease-in-out infinite}
    [data-background='neon'] .near{background:radial-gradient(ellipse at 100% 96%,rgba(47,220,255,.78),transparent 28%);filter:blur(40px);animation:drift-narrow 24s ease-in-out infinite alternate}
    [data-background='neon'] .weather{background:repeating-linear-gradient(102deg,transparent 0 41px,rgba(88,236,255,.78) 42px 43px,transparent 44px 83px);filter:blur(.5px);animation:neon-rain 10s linear infinite}
    [data-background='library'] .far{background:radial-gradient(ellipse at 0 12%,rgba(245,193,96,.92),transparent 32%),radial-gradient(ellipse at 100% 100%,rgba(102,57,27,.88),transparent 42%);filter:blur(29px)}
    [data-background='library'] .near{background:conic-gradient(from 190deg at 0 0,rgba(255,221,137,.78),transparent 18%);filter:blur(34px);animation:lamp-breathe 11s ease-in-out infinite}
    [data-background='crimson'] .far{background:radial-gradient(circle at -4% 26%,var(--scr-accent) 0 5%,transparent 35%),radial-gradient(circle at 105% 72%,var(--scr-primary) 0 8%,transparent 38%);filter:blur(26px);animation:ink-bloom 21s ease-in-out infinite alternate}
    [data-background='crimson'] .near{background:radial-gradient(ellipse at 100% 18%,rgba(148,25,38,.72),transparent 32%);filter:blur(40px);animation:drift-narrow 26s ease-in-out infinite alternate}
    [data-background='void'] .far{background:radial-gradient(circle at 96% 8%,#000 0 4%,var(--scr-accent) 6%,transparent 15%),radial-gradient(ellipse at 0 94%,var(--scr-primary),transparent 31%);filter:blur(7px);animation:eclipse-breathe 28s ease-in-out infinite}
    [data-background='void'] .near{background:radial-gradient(ellipse at 100% 0,var(--scr-primary),transparent 24%);filter:blur(38px);animation:light-breathe 34s ease-in-out infinite}
    [data-background='celestial'] .far{background:radial-gradient(ellipse at 0 0,var(--scr-accent),transparent 28%),radial-gradient(ellipse at 100% 100%,var(--scr-primary),transparent 31%);filter:blur(38px);animation:cathedral-light 40s ease-in-out infinite alternate}
    [data-background='celestial'] .near{background:radial-gradient(ellipse at 100% 100%,rgba(183,146,80,.64),transparent 40%);filter:blur(36px);animation:light-breathe 18s ease-in-out infinite}
    [data-background='toxico_bg'] .far{background:radial-gradient(ellipse at -8% 0,var(--scr-accent),transparent 35%),radial-gradient(ellipse at 108% 105%,var(--scr-primary),transparent 38%);filter:blur(30px) saturate(1.05);animation:toxic-flow 17s ease-in-out infinite alternate}
    [data-background='toxico_bg'] .weather{background:radial-gradient(ellipse at 96% 4%,rgba(158,240,26,.48),transparent 26%);filter:blur(40px);animation:drip 21s ease-in-out infinite alternate}
    [data-background='medieval_bg'] .far{background:radial-gradient(ellipse at 100% 100%,rgba(164,124,67,.74),transparent 34%),radial-gradient(ellipse at 0 0,rgba(56,43,30,.72),transparent 38%);filter:blur(28px)}
    [data-background='medieval_bg'] .near{background:radial-gradient(circle at 92% 84%,rgba(255,177,72,.82),transparent 19%);filter:blur(27px);animation:candle 5s ease-in-out infinite}
    [data-background='gotico_bg'] .far{background:radial-gradient(ellipse at 0 12%,var(--scr-accent),transparent 34%),radial-gradient(ellipse at 100% 90%,var(--scr-primary),transparent 40%);filter:blur(32px);animation:gothic-rise 24s ease-in-out infinite alternate}
    [data-background='gotico_bg'] .near{background:radial-gradient(ellipse at 100% 0,rgba(156,92,197,.46),transparent 27%);filter:blur(42px);animation:light-breathe 30s ease-in-out infinite}
    [data-background='abisal_bg'] .far{background:radial-gradient(ellipse at 0 -10%,rgba(60,225,220,.64),transparent 30%),linear-gradient(180deg,transparent 55%,rgba(0,8,18,.72));filter:blur(28px);animation:caustics 22s ease-in-out infinite alternate}
    [data-background='abisal_bg'] .near{background:conic-gradient(from 145deg at 100% 0,transparent,rgba(64,205,211,.5),transparent 17%);filter:blur(38px);animation:drift-narrow 28s ease-in-out infinite alternate}
    [data-background='volcan_bg'] .far{background:radial-gradient(ellipse at 18% 110%,rgba(255,75,22,.84),transparent 35%),radial-gradient(ellipse at 100% 82%,rgba(88,45,30,.76),transparent 39%);filter:blur(29px);animation:magma 8s ease-in-out infinite}
    [data-background='volcan_bg'] .near{background:radial-gradient(ellipse at 100% 106%,var(--scr-warning),transparent 30%);filter:blur(38px);animation:ember-breathe 9s ease-in-out infinite}
    [data-background='invierno_bg'] .far{background:radial-gradient(circle at 0 0,rgba(240,250,255,.76),transparent 29%),radial-gradient(circle at 100% 100%,rgba(152,202,230,.62),transparent 34%);filter:blur(28px);animation:light-breathe 24s ease-in-out infinite alternate}
    [data-background='invierno_bg'] .near{background:radial-gradient(ellipse at 100% 8%,rgba(255,255,255,.54),transparent 26%);filter:blur(38px)}
    [data-background='desierto_bg'] .far{background:radial-gradient(ellipse at -5% 108%,rgba(185,113,65,.82),transparent 38%),radial-gradient(ellipse at 105% 112%,rgba(223,169,99,.76),transparent 42%);filter:blur(28px);animation:dune-parallax 30s ease-in-out infinite alternate}
    [data-background='desierto_bg'] .near{background:radial-gradient(ellipse at 100% 0,rgba(255,232,178,.62),transparent 33%);filter:blur(40px);animation:heat 14s ease-in-out infinite}
    [data-background='noir_bg'] .far{background:radial-gradient(ellipse at 100% 18%,rgba(228,172,76,.7),transparent 27%),radial-gradient(ellipse at 0 90%,rgba(52,60,68,.62),transparent 40%);filter:blur(32px);animation:noir-drift 20s ease-in-out infinite alternate}
    [data-background='noir_bg'] .near{background:radial-gradient(ellipse at 100% 0,rgba(240,190,98,.34),transparent 25%);filter:blur(44px)}
    [data-background='vhs_bg'] .far{background:radial-gradient(ellipse at 0 28%,var(--scr-primary),transparent 29%),radial-gradient(ellipse at 100% 72%,var(--scr-accent),transparent 31%);filter:blur(38px);animation:analog-drift 34s ease-in-out infinite alternate}
    [data-background='vhs_bg'] .near{background:radial-gradient(ellipse at 100% 4%,var(--scr-accent),transparent 23%);filter:blur(46px);animation:light-breathe 26s ease-in-out infinite}
    [data-background='oraculo_bg'] .far{background:radial-gradient(ellipse at 100% 0,var(--scr-gold),transparent 27%),radial-gradient(ellipse at 0 100%,var(--scr-primary),transparent 30%);filter:blur(40px);animation:oracle-drift 46s ease-in-out infinite alternate}
    [data-background='oraculo_bg'] .near{background:radial-gradient(circle at 96% 7%,transparent 0 4%,rgba(222,183,87,.38) 7%,transparent 17%);filter:blur(26px);animation:oracle-breathe 24s ease-in-out infinite}
    [data-background='taberna_bg'] .far{background:radial-gradient(ellipse at 0 102%,rgba(255,125,35,.78),transparent 35%),radial-gradient(ellipse at 100% 20%,rgba(91,52,28,.66),transparent 38%);filter:blur(30px)}
    [data-background='taberna_bg'] .near{background:radial-gradient(ellipse at 8% 92%,rgba(255,206,108,.65),transparent 24%);filter:blur(34px);animation:hearth 6s ease-in-out infinite}
    [data-background='jardin_bg'] .far{background:radial-gradient(ellipse at -6% 32%,rgba(53,122,67,.76),transparent 34%),radial-gradient(ellipse at 104% 70%,rgba(83,151,77,.68),transparent 37%);filter:blur(32px);animation:leaf-shadow 24s ease-in-out infinite alternate}
    [data-background='jardin_bg'] .near{background:conic-gradient(from 198deg at 100% 0,transparent,rgba(161,205,139,.48),transparent 18%);filter:blur(40px);animation:mist-cross 30s ease-in-out infinite alternate}
    [data-background='ferrovia_bg'] .far{background:radial-gradient(ellipse at 110% 50%,rgba(197,164,87,.72),transparent 36%),radial-gradient(ellipse at -10% 72%,rgba(70,111,92,.7),transparent 42%);filter:blur(32px);animation:railway 11s ease-in-out infinite alternate}
    [data-background='ferrovia_bg'] .near{background:radial-gradient(ellipse at 100% 12%,rgba(170,205,185,.48),transparent 27%);filter:blur(40px);animation:drift-wide 26s ease-in-out infinite alternate}
    [data-background='osario_bg'] .far{background:radial-gradient(ellipse at 0 30%,rgba(196,189,168,.56),transparent 34%),radial-gradient(ellipse at 100% 78%,rgba(78,72,62,.66),transparent 40%);filter:blur(31px);animation:ossuary-shadow 22s ease-in-out infinite alternate}
    [data-background='osario_bg'] .near{background:radial-gradient(ellipse at 100% 0,rgba(220,211,186,.38),transparent 28%);filter:blur(42px)}
    [data-background='estelar_bg'] .far{background:radial-gradient(ellipse at 0 20%,rgba(81,105,187,.68),transparent 35%),radial-gradient(ellipse at 100% 80%,var(--scr-accent),transparent 37%);filter:blur(34px);animation:star-parallax 48s ease-in-out infinite alternate}
    [data-background='estelar_bg'] .near{background:conic-gradient(from 20deg at 100% 20%,transparent,rgba(201,214,255,.45),transparent 16%);filter:blur(38px);animation:constellation-drift 36s ease-in-out infinite alternate}
    [data-background='brasa_bg'] .far{background:radial-gradient(ellipse at 0 110%,rgba(255,92,28,.82),transparent 34%),radial-gradient(ellipse at 100% 108%,rgba(193,53,20,.68),transparent 31%);filter:blur(32px);animation:ember-breathe 8s ease-in-out infinite}
    [data-background='brasa_bg'] .near{background:radial-gradient(ellipse at 100% 36%,rgba(110,105,100,.32),transparent 29%);filter:blur(42px);animation:smoke 26s ease-in-out infinite alternate}

    .details i{display:none;position:absolute;left:var(--x);top:var(--y);animation-delay:var(--d);animation-duration:var(--t);animation-iteration-count:infinite;animation-timing-function:linear;opacity:calc(.85 * var(--scene-particle-density,1))}
    [data-particle-preset='ambient'] .details i,[data-particle-preset='light-rain'] .details i,[data-particle-preset='light-orbs-rain'] .details i,[data-particle-preset='light-streak-rain'] .details i,[data-particle-preset='night-rain'] .details i,[data-particle-preset='shooting-stars'] .details i,[data-particle-preset='ink-dust'] .details i,[data-particle-preset='ash-fall'] .details i,[data-particle-preset='living-leaves'] .details i,[data-particle-preset='stardust'] .details i,[data-particle-preset='paper-fibers'] .details i,[data-particle-preset='fireflies'] .details i,[data-particle-preset='floating-lights'] .details i,[data-particle-preset='neon-rain'] .details i,[data-particle-preset='neon-traces'] .details i,[data-particle-preset='library-dust'] .details i{display:block}
    [data-particle-preset='light-orbs-rain'] .details,[data-particle-preset='light-streak-rain'] .details{-webkit-mask-image:linear-gradient(90deg,#000 0%,rgba(0,0,0,.78) 23%,transparent 43%,transparent 57%,rgba(0,0,0,.78) 77%,#000 100%);mask-image:linear-gradient(90deg,#000 0%,rgba(0,0,0,.78) 23%,transparent 43%,transparent 57%,rgba(0,0,0,.78) 77%,#000 100%)}
    [data-particle-preset='light-orbs-rain'] .details i,[data-particle-preset='light-streak-rain'] .details i{top:-12vh;will-change:transform,opacity}
    [data-particle-preset='light-orbs-rain'] .details i{width:calc(5px * var(--s));height:calc(5px * var(--s));border-radius:50%;background:radial-gradient(circle at 36% 34%,rgba(255,255,255,.98) 0 18%,rgba(255,225,157,.86) 36%,rgba(166,131,255,.48) 66%,transparent 74%);box-shadow:0 0 calc(10px * var(--s)) rgba(255,222,153,.42),0 0 calc(18px * var(--s)) rgba(135,112,255,.2);animation-name:light-orb-rain-fall}
    [data-particle-preset='light-orbs-rain'] .details i:nth-child(3n){display:none}
    [data-particle-preset='light-orbs-rain'] .details i:nth-child(4n + 1){filter:hue-rotate(24deg) brightness(1.08)}
    [data-particle-preset='light-streak-rain'] .details i{width:calc(1.5px * var(--s));height:calc(23px * var(--s));border-radius:999px;background:linear-gradient(180deg,transparent 0%,rgba(255,255,255,.94) 34%,rgba(144,191,255,.66) 72%,transparent 100%);box-shadow:0 0 calc(9px * var(--s)) rgba(139,187,255,.32);transform:rotate(5deg);animation-name:light-streak-rain-fall}
    [data-particle-preset='light-streak-rain'] .details i:nth-child(even){display:none}
    [data-particle-preset='light-streak-rain'] .details i:nth-child(4n + 1){background:linear-gradient(180deg,transparent 0%,rgba(255,250,223,.94) 34%,rgba(231,177,103,.58) 72%,transparent 100%);box-shadow:0 0 calc(9px * var(--s)) rgba(231,177,103,.25)}
    [data-ambient='stars'] .details i{width:calc(2px * var(--s));height:calc(2px * var(--s));border-radius:50%;background:var(--scr-text-primary);animation-name:twinkle}
    [data-ambient='fireflies'] .details i{width:calc(4px * var(--s));height:calc(4px * var(--s));border-radius:50%;background:radial-gradient(circle,var(--scr-accent),transparent 70%);animation-name:detail-drift}
    [data-ambient='snow'] .details i{width:calc(3px * var(--s));height:calc(3px * var(--s));border-radius:50%;background:#fff;animation-name:detail-fall}
    [data-ambient='rain'] .details i{width:1px;height:calc(12px * var(--s));background:linear-gradient(var(--scr-accent),transparent);transform:rotate(12deg);animation-name:detail-fall}
    [data-ambient='embers'] .details i{width:calc(4px * var(--s));height:calc(4px * var(--s));border-radius:50%;background:radial-gradient(circle,var(--scr-warning),transparent 70%);animation-name:detail-rise}
    [data-background='nebula'] .details i{width:calc(4px * var(--s));height:calc(4px * var(--s));border-radius:50%;background:radial-gradient(circle,var(--scr-accent),transparent 70%);animation-name:twinkle}
    [data-particle-preset='stardust'] .details i{width:calc(3px * var(--s));height:calc(3px * var(--s));border-radius:50%;background:radial-gradient(circle,#fff 0 18%,var(--scr-accent) 32%,transparent 72%);box-shadow:0 0 9px var(--scr-accent);animation-name:twinkle}
    [data-particle-preset='light-rain'] .details i{width:calc(2px * var(--s));height:calc(19px * var(--s));border-radius:999px;background:linear-gradient(180deg,rgba(255,244,206,0),rgba(255,232,169,.98) 38%,rgba(192,157,255,.52));box-shadow:0 0 11px rgba(220,192,255,.92);transform:rotate(9deg);animation-name:light-rain-fall}
    [data-particle-preset='light-rain'] .details i:nth-child(3n){width:calc(3px * var(--s));height:calc(28px * var(--s));background:linear-gradient(180deg,transparent,rgba(255,212,127,.98) 42%,rgba(226,181,255,.4));box-shadow:0 0 15px rgba(255,208,121,.9)}
    [data-particle-preset='light-rain'] .details i:nth-child(5n){height:calc(8px * var(--s));background:radial-gradient(circle,rgba(255,250,230,.98) 0 24%,rgba(208,174,255,.72) 42%,transparent 72%);box-shadow:0 0 13px rgba(218,188,255,.94)}
    [data-particle-preset='paper-fibers'] .details i{width:calc(18px * var(--s));height:1px;background:linear-gradient(90deg,transparent,rgba(102,62,22,.7),transparent);transform:rotate(-14deg);animation-name:fiber-drift}
    [data-particle-preset='fireflies'] .details i{width:calc(5px * var(--s));height:calc(5px * var(--s));border-radius:50%;background:radial-gradient(circle,#e4ff8a 0 14%,rgba(119,215,96,.88) 30%,transparent 72%);box-shadow:0 0 12px rgba(152,232,102,.72);animation-name:detail-drift}
    [data-particle-preset='floating-lights'] .details i{width:calc(7px * var(--s));height:calc(7px * var(--s));border-radius:50%;background:radial-gradient(circle,#fff4ce 0 12%,rgba(255,190,89,.88) 32%,transparent 72%);box-shadow:0 0 16px rgba(255,178,74,.78);animation-name:detail-rise}
    [data-particle-preset='neon-rain'] .details i{width:calc(1px * var(--s));height:calc(20px * var(--s));background:linear-gradient(180deg,rgba(62,245,255,0),rgba(71,239,255,.94) 42%,rgba(255,76,196,.42));box-shadow:0 0 10px rgba(69,232,255,.85);transform:rotate(11deg);animation-name:neon-drop}
    [data-particle-preset='neon-rain'] .details i:nth-child(2n){background:linear-gradient(180deg,rgba(255,81,199,0),rgba(255,82,202,.9) 42%,rgba(89,236,255,.42));box-shadow:0 0 10px rgba(255,77,194,.8)}
    [data-particle-preset='neon-traces'] .details i{width:calc(18px * var(--s));height:1px;background:linear-gradient(90deg,transparent,var(--scr-accent),transparent);box-shadow:0 0 8px var(--scr-accent);animation-name:trace-glide}
    [data-particle-preset='library-dust'] .details i{width:calc(3px * var(--s));height:calc(3px * var(--s));border-radius:50%;background:radial-gradient(circle,#ffe6a4,rgba(220,157,75,.58) 35%,transparent 72%);box-shadow:0 0 7px rgba(255,204,117,.46);animation-name:detail-drift}
    [data-particle-preset='night-rain'] .details i{width:1px;height:calc(18px * var(--s));border-radius:999px;background:linear-gradient(180deg,transparent,rgba(172,205,225,.72),transparent);transform:rotate(7deg);animation-name:night-rain-fall}
    [data-particle-preset='night-rain'] .details i:nth-child(9n){height:calc(5px * var(--s));border-radius:50%;background:radial-gradient(circle,rgba(240,191,99,.86),transparent 70%);box-shadow:0 0 9px rgba(232,176,83,.5)}
    [data-particle-preset='shooting-stars'] .details i{width:calc(2px * var(--s));height:calc(2px * var(--s));border-radius:50%;background:#eef2ff;box-shadow:0 0 7px rgba(196,209,255,.7);animation-name:twinkle}
    [data-particle-preset='shooting-stars'] .details i:nth-child(11n){width:calc(48px * var(--s));height:1px;border-radius:999px;background:linear-gradient(90deg,transparent,rgba(237,242,255,.92));box-shadow:0 0 8px rgba(180,199,255,.7);animation-name:shooting-star;animation-timing-function:ease-out}
    [data-particle-preset='ink-dust'] .details i{width:calc(3px * var(--s));height:calc(3px * var(--s));border-radius:45% 55% 62% 38%;background:radial-gradient(circle,rgba(196,126,73,.88),rgba(79,43,103,.64) 45%,rgba(8,7,12,.08) 72%);box-shadow:0 0 5px rgba(151,92,68,.3);animation-name:ink-dust-drift}
    [data-particle-preset='ash-fall'] .details i{width:calc(5px * var(--s));height:calc(2px * var(--s));border-radius:60% 30%;background:linear-gradient(90deg,rgba(176,169,153,.2),rgba(214,181,109,.62));transform:rotate(20deg);animation-name:ash-fall}
    [data-particle-preset='living-leaves'] .details i{width:calc(7px * var(--s));height:calc(4px * var(--s));border-radius:100% 0 100% 0;background:linear-gradient(135deg,rgba(171,206,116,.78),rgba(77,126,66,.38));transform:rotate(28deg);animation-name:leaf-drift}
    [data-particle-preset='ambient'][data-ambient='motes'] .details i,[data-particle-preset='ambient'][data-ambient='dust'] .details i,[data-particle-preset='ambient'][data-ambient='sand'] .details i{width:calc(3px * var(--s));height:calc(3px * var(--s));border-radius:50%;background:radial-gradient(circle,var(--scr-accent),transparent 72%);animation-name:detail-drift}
    [data-particle-preset='ambient'][data-ambient='petals'] .details i{width:calc(7px * var(--s));height:calc(4px * var(--s));border-radius:100% 0 100% 0;background:color-mix(in srgb,var(--scr-accent) 58%,transparent);animation-name:leaf-drift}
    [data-particle-preset='ambient'][data-ambient='ash'] .details i{width:calc(5px * var(--s));height:2px;border-radius:50%;background:rgba(194,188,172,.52);animation-name:ash-fall}
    [data-particle-preset='ambient'][data-ambient='bubbles'] .details i{width:calc(6px * var(--s));height:calc(6px * var(--s));border:1px solid color-mix(in srgb,var(--scr-accent) 54%,transparent);border-radius:50%;animation-name:detail-rise}
    [data-particle-preset='ambient'][data-ambient='grid'] .details i{width:calc(15px * var(--s));height:1px;background:linear-gradient(90deg,transparent,var(--scr-accent),transparent);box-shadow:0 0 7px var(--scr-accent);animation-name:trace-glide}

    [data-quality='economy'] .near,[data-quality='economy'] .weather{display:none}
    [data-quality='economy'] .details i:nth-child(n+21){display:none}
    [data-quality='balanced'] .details i:nth-child(3n){display:none}
    [data-active='false'] *,[data-active='false']{animation-play-state:paused!important}
    /* Premium wallpapers already carry composition and texture. Preserve the
       selected ambience, but lower its light budget so wallpaper + particles
       never competes with the writing surface. */
    :host-context(html[data-reward-theme-premium='true']) .scene .base{opacity:.3}
    :host-context(html[data-reward-theme-premium='true']) .scene .far{opacity:.34}
    :host-context(html[data-reward-theme-premium='true']) .scene .near{opacity:.18}
    :host-context(html[data-reward-theme-premium='true']) .scene .details{opacity:calc(var(--scene-particle-opacity,1) * .72)}
    /* Light themes keep the same scene identity, with quieter light so their
       editorial surfaces stay readable. Dark and premium themes can retain
       the richer default depth. */
    :host-context(html[data-theme='light']) .scene:not([data-intensity='high']) .base{opacity:.2}
    :host-context(html[data-theme='light']) .scene:not([data-intensity='high']) .far{opacity:.26}
    :host-context(html[data-theme='light']) .scene:not([data-intensity='high']) .near{opacity:.14}
    :host-context(html[data-theme='light']) .scene:not([data-intensity='high']) .details{opacity:.82}
    @media(max-width:600px){
      .base{opacity:.24}.far{opacity:.3}.near{opacity:.16}.weather{opacity:.16}.details i:nth-child(n+29){display:none}
      .base,.far,.near,.weather{-webkit-mask-image:linear-gradient(90deg,#000,transparent 30%,transparent 70%,#000);mask-image:linear-gradient(90deg,#000,transparent 30%,transparent 70%,#000)}
    }
    html[data-reduce-motion='true'] .scene .layer,html[data-reduce-motion='true'] .scene .details i{animation:none!important}
    html[data-reduce-motion='true'] .scene .details{opacity:.76}
    @media(prefers-reduced-motion:reduce){.scene .layer,.scene .details i{animation:none!important}.scene .details{opacity:.76}}

    @keyframes drift-wide{to{transform:translate3d(3vw,-2vh,0) scale(1.04)}}@keyframes drift-narrow{to{transform:translate3d(-2vw,2vh,0) scale(1.035)}}
    @keyframes turn-soft{to{transform:rotate(1turn) scale(1.03)}}@keyframes light-breathe{50%{opacity:.055;transform:scale(1.025)}}
    @keyframes forest-breathe{to{transform:scale(1.035) translateX(1.5vw)}}@keyframes mist-cross{to{transform:translateX(5vw)}}
    @keyframes lamp-breathe{50%{transform:scale(1.03);opacity:.08}}@keyframes ink-bloom{to{transform:scale(1.1) rotate(2deg)}}
    @keyframes eclipse-breathe{50%{transform:scale(1.035);filter:brightness(1.1)}}@keyframes cathedral-light{to{transform:translateX(3vw) rotate(1deg)}}
    @keyframes toxic-flow{to{transform:translateY(3vh) scaleX(1.04)}}@keyframes drip{to{transform:translateY(4vh)}}
    @keyframes candle{50%{transform:translate(-.5vw,-.6vh) scale(1.04)}}@keyframes gothic-rise{to{transform:translateY(-3vh)}}
    @keyframes caustics{to{transform:translate(3vw,2vh) scale(1.04)}}@keyframes magma{50%{filter:brightness(1.15);transform:scaleY(1.025)}}
    @keyframes ember-breathe{50%{filter:brightness(1.12);transform:scale(1.03)}}@keyframes dune-parallax{to{transform:translateX(-2vw) scale(1.02)}}
    @keyframes heat{50%{transform:translateY(-.7vh) scale(1.02)}}@keyframes noir-drift{to{transform:translateY(2vh)}}
    @keyframes analog-drift{to{transform:translate3d(1.4vw,-.8vh,0) scale(1.025)}}
    @keyframes oracle-drift{to{transform:translate3d(-1.5vw,1vh,0) scale(1.025)}}@keyframes oracle-breathe{50%{transform:scale(1.025);opacity:.055}}
    @keyframes hearth{50%{transform:scale(.98) translateY(.5vh);filter:brightness(1.1)}}@keyframes leaf-shadow{to{transform:translate(2vw,-2vh) rotate(1deg)}}
    @keyframes railway{to{transform:translateX(-3vw)}}@keyframes neon-rain{to{transform:translate3d(-3vw,18vh,0)}}@keyframes light-rain-sweep{to{transform:translate3d(-2vw,19vh,0)}}@keyframes neon-pulse{50%{transform:scale(1.025);filter:brightness(1.18)}}@keyframes ossuary-shadow{to{transform:scale(1.035)}}
    @keyframes star-parallax{to{transform:translate(2vw,-1vh)}}@keyframes constellation-drift{to{transform:translate(2vw,-1vh) rotate(1deg)}}
    @keyframes smoke{to{transform:translate(3vw,-5vh) scale(1.07)}}@keyframes twinkle{0%,100%{opacity:.05;transform:scale(.7)}50%{opacity:.44;transform:scale(1)}}
    @keyframes detail-fall{from{transform:translateY(-20vh);opacity:0}12%{opacity:.3}to{transform:translateY(110vh);opacity:0}}
    @keyframes light-rain-fall{from{transform:translate3d(-1vw,-28vh,0) rotate(9deg);opacity:0}13%{opacity:.72}78%{opacity:.5}to{transform:translate3d(2vw,114vh,0) rotate(9deg);opacity:0}}
    @keyframes light-orb-rain-fall{0%{transform:translate3d(-1.5vw,-18vh,0) scale(var(--s));opacity:0}12%{opacity:.58}78%{opacity:.34}100%{transform:translate3d(3vw,124vh,0) scale(var(--s));opacity:0}}
    @keyframes light-streak-rain-fall{0%{transform:translate3d(-2vw,-18vh,0) rotate(5deg) scale(var(--s));opacity:0}10%{opacity:.62}82%{opacity:.38}100%{transform:translate3d(5vw,124vh,0) rotate(5deg) scale(var(--s));opacity:0}}
    @keyframes neon-drop{from{transform:translate3d(-1vw,-28vh,0) rotate(11deg);opacity:0}12%{opacity:.74}80%{opacity:.46}to{transform:translate3d(3vw,112vh,0) rotate(11deg);opacity:0}}
    @keyframes detail-rise{from{transform:translateY(35vh);opacity:0}12%{opacity:.38}to{transform:translateY(-90vh) scale(.4);opacity:0}}
    @keyframes detail-drift{0%{transform:translate(0,25vh);opacity:0}30%{opacity:.38}60%{transform:translate(18px,-20vh)}100%{transform:translate(-12px,-75vh);opacity:0}}
    @keyframes fiber-drift{0%{transform:translate(-8px,22vh) rotate(-14deg);opacity:0}25%{opacity:.26}100%{transform:translate(22px,-70vh) rotate(-14deg);opacity:0}}
    @keyframes trace-glide{0%{transform:translate(-12vw,12vh);opacity:0}20%{opacity:.5}100%{transform:translate(112vw,-30vh);opacity:0}}
    @keyframes night-rain-sweep{to{transform:translate3d(-2vw,21vh,0)}}
    @keyframes night-rain-fall{from{transform:translate3d(-1vw,-24vh,0) rotate(7deg);opacity:0}16%{opacity:.55}82%{opacity:.34}to{transform:translate3d(2vw,112vh,0) rotate(7deg);opacity:0}}
    @keyframes shooting-star{0%,72%{transform:translate3d(18vw,-18vh,0) rotate(-28deg);opacity:0}76%{opacity:.7}92%,100%{transform:translate3d(-42vw,42vh,0) rotate(-28deg);opacity:0}}
    @keyframes ink-dust-drift{0%{transform:translate3d(-8px,18vh,0) rotate(0);opacity:0}28%{opacity:.38}100%{transform:translate3d(24px,-64vh,0) rotate(140deg);opacity:0}}
    @keyframes ash-fall{from{transform:translate3d(-1vw,-20vh,0) rotate(12deg);opacity:0}22%{opacity:.36}to{transform:translate3d(4vw,110vh,0) rotate(240deg);opacity:0}}
    @keyframes leaf-drift{0%{transform:translate3d(-10vw,-16vh,0) rotate(18deg);opacity:0}24%{opacity:.34}100%{transform:translate3d(20vw,108vh,0) rotate(260deg);opacity:0}}
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AmbientLayerComponent {
  private readonly personalization = inject(RewardPersonalizationService);
  private readonly settings = inject(GlobalSettingsService);
  private readonly router = inject(Router);
  private readonly deviceProfile = signal(readAmbientDeviceProfile());
  private readonly currentUrl = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map(event => event.urlAfterRedirects),
      startWith(this.router.url),
    ),
    { initialValue: this.router.url },
  );

  readonly background = this.personalization.equippedBackgroundInfo;
  readonly quality = computed(() => resolveAmbientRenderQuality(
    this.settings.settings().imageQuality,
    this.deviceProfile(),
  ));
  readonly enabled = computed(() => this.settings.settings().ambientEffects);
  readonly intensity = computed(() => this.settings.settings().backgroundIntensity);
  readonly reduced = computed(() => this.settings.settings().reduceBackgroundEffects);
  readonly paused = computed(() => this.settings.settings().pauseBackgroundAnimation);
  readonly staticBackground = computed(() => this.settings.settings().staticBackground);
  readonly contentSafety = computed(() => backgroundContentSafety(this.currentUrl()));
  readonly active = signal(typeof document === 'undefined' ? true : !document.hidden);

  readonly details = Array.from({ length: DETAIL_COUNT }, (_, i) => {
    const noise = (seed: number) => {
      const value = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453;
      return value - Math.floor(value);
    };
    return {
      i,
      x: Math.round(noise(1) * 100),
      y: Math.round(noise(5) * 100),
      delay: Math.round(noise(2) * 120) / 10,
      duration: 9 + Math.round(noise(3) * 90) / 10,
      scale: Math.round((.7 + noise(4) * .9) * 100) / 100,
    };
  });

    /* Flake field of the winter theme: a small deterministic slice of the
       same noise table the scene details use, so no extra runtime exists. */
  readonly flakes = this.details.slice(0, 14);

  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    this.active.set(!document.hidden);
  }

  @HostListener('window:resize')
  onViewportResize(): void {
    this.deviceProfile.set(readAmbientDeviceProfile());
  }
}
