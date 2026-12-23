import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { OfficialItemAssetComponent } from '../../shared/components/official-item-asset.component';
import { OfficialItemAssetKey, officialAssetForReward } from '../../shared/official-assets.catalog';
import { RankInfo, RewardDefinition, RewardLibrary, UserStats, WriterLegendaryProgress, formatXp } from './gamification.models';
import {
  LEVEL_MILESTONES,
  MAX_LEVEL,
  XP_SOURCE_ICON,
  XP_SOURCE_LABEL,
  XpGrant,
  grantsFor,
  levelFromXp,
  totalXp,
  xpForLevel,
  xpToReachLevel,
} from './xp-model';

/**
 * El nivel, contado entero.
 *
 * Antes era una bola con un número: no decía cuánto falta, ni qué lo hace
 * subir, ni por qué el siguiente cuesta más. Un nivel que no se puede
 * explicar no motiva a nadie — es una cifra que aparece.
 *
 * Aquí se ve el anillo con lo que llevas del nivel, lo que falta en XP, el
 * rango al que perteneces, cuánto más caro es el siguiente nivel que el
 * anterior, y **de dónde ha salido cada punto**. Ese desglose es lo que
 * convierte «nivel 7» en «nivel 7 porque escribiste 40 000 palabras y
 * cerraste 30 sesiones».
 */
@Component({
  selector: 'app-level-panel',
  standalone: true,
  imports: [ScriptoriaIconComponent, OfficialItemAssetComponent],
  template: `
    <section class="level-panel" [attr.data-tier]="tier()" [class.is-max]="isMaxLevel()">
      <div class="level-hero">
        <!-- El anillo es un SVG y no un conic-gradient porque tiene que
             animarse al subir de nivel: un trazo se puede recorrer, un
             degradado cónico no. -->
        <div class="medal" role="img" [attr.aria-label]="tr('Nivel {p0}, {p1} por ciento', {p0: (progress().level), p1: (percent())})">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle class="track" cx="60" cy="60" r="52" />
            <circle
              class="fill"
              cx="60" cy="60" r="52"
              [style.stroke-dasharray]="circumference"
              [style.stroke-dashoffset]="dashOffset()"
            />
          </svg>
          <div class="medal-copy">
            <small>{{ tr('Nivel') }}</small>
            <strong>{{ progress().level }}</strong>
          </div>
        </div>

        <div class="level-facts">
          <p class="rank-name">
            <app-icon [name]="rank().icon" size="16" />
            {{ rank().name }}
          </p>
          <p class="rank-desc">{{ rank().description }}</p>

          <div class="xp-bar" [attr.aria-label]="tr('Progreso al siguiente nivel')" [attr.aria-valuenow]="percent()" role="progressbar" aria-valuemin="0" aria-valuemax="100">
            <span [style.width.%]="percent()"></span>
          </div>

          <p class="xp-line">
            <strong>{{ format(progress().intoLevel) }}</strong> {{ tr('/ {p0} XP · faltan', {p0: (format(progress().levelCost))}) }}<strong>{{ format(progress().remaining) }}</strong> {{ tr('para el nivel {p0}', {p0: (progress().level + 1)}) }}</p>

          <!-- La cuesta es el dato que explica por qué esto es un RPG y no
               un contador: se ve que cada nivel pide más que el anterior. -->
          <p class="climb">
            {{ tr('El nivel {p0} pide un {p1} % más que el {p2}. Total acumulado: {p3} XP.', {p0: (progress().level + 1), p1: (climbPercent()), p2: (progress().level), p3: (format(totalXp()))}) }}</p>
        </div>
      </div>

      @if (isMaxLevel()) {
        <div class="max-banner">
          <app-official-item-asset asset="xp-star" [size]="26" />
          <span><strong>{{ tr('Nivel máximo alcanzado.') }}</strong>  {{ tr('Tu XP total sigue registrándose.') }}</span>
        </div>
      }

      @if (legendaryProgress(); as legendary) {
        <div class="legendary-progress" [class.unlocked]="legendary.unlocked">
          <app-official-item-asset [asset]="legendary.unlocked ? 'writer-legendary-badge' : 'xp-star'" [size]="28" />
          <div>
            <strong>{{ legendary.unlocked ? tr('Writer Legendary') : tr('Camino a Writer Legendary') }}</strong>
            <small>
              {{ tr('Nivel 50 {p0} · {p1}/{p2} logros esenciales', {p0: (legendary.levelReached ? tr('completado') : tr('pendiente')), p1: (legendary.completed), p2: (legendary.required)}) }}</small>
          </div>
          <span>{{ legendaryPercent(legendary) }}%</span>
        </div>
      }

      @if (nextReward(); as reward) {
        <div class="next-reward">
          <span><app-official-item-asset [asset]="officialAsset(reward)" [size]="30" /></span>
          <p><small>{{ tr('Próxima recompensa · nivel {p0}', {p0: (reward.unlockValue)}) }}</small><strong>{{ reward.name }}</strong></p>
          <span>{{ format(xpUntilReward(reward)) }} XP</span>
        </div>
      } @else if (isMaxLevel()) {
        <div class="next-reward legendary-gate">
          <span><app-official-item-asset asset="writer-legendary-badge" [size]="30" /></span>
          <p><small>{{ tr('Siguiente legado') }}</small><strong>{{ tr('Completa los logros requeridos para Writer Legendary') }}</strong></p>
        </div>
      }

      <div class="milestone-route" [attr.aria-label]="tr('Ruta de hitos de nivel')">
        @for (milestone of milestones; track milestone) {
          <div
            class="milestone"
            [class.reached]="progress().level >= milestone"
            [class.next]="nextMilestone() === milestone"
            [attr.title]="tr('Nivel {p0} · {p1} XP acumulado', {p0: (milestone), p1: (format(xpForMilestone(milestone)))})"
          >
            <span></span>
            <small>{{ milestone }}</small>
          </div>
        }
      </div>

      <div class="sources">
        <p class="sources-title">{{ tr('De dónde sale tu experiencia') }}</p>
        @if (grants().length === 0) {
          <p class="sources-empty">{{ tr('Todavía no hay nada que desglosar. Escribe unas líneas y esto se llena solo.') }}</p>
        } @else {
          <ul tabindex="0" [attr.aria-label]="tr('Próximas recompensas')">
            @for (grant of grants(); track grant.source) {
              <li>
                <span class="source-icon"><app-icon [name]="icon(grant)" size="15" /></span>
                <span class="source-copy">
                  <strong>{{ label(grant) }}</strong>
                  <small>{{ grant.detail }}</small>
                </span>
                <span class="source-share">
                  <span class="share-bar"><span [style.width.%]="share(grant)"></span></span>
                  <small>{{ format(grant.amount) }} XP</small>
                </span>
              </li>
            }
          </ul>
        }
      </div>
    </section>
  `,
  styles: [`
    .level-panel {
      display: grid;
      gap: 20px;
      padding: clamp(16px, 3vw, 24px);
      border: 1px solid var(--scr-border);
      border-radius: var(--scr-radius-xl, 20px);
      background:
        radial-gradient(circle at 12% 0%, color-mix(in srgb, var(--tier-color) 16%, transparent), transparent 46%),
        var(--scr-surface);
      /* El color del escalón tiñe el panel entero: es lo que hace que subir
         de rango se note sin leer el nombre. */
      --tier-color: var(--scr-accent);
    }

    .level-panel[data-tier='2'] { --tier-color: #6fa8d6; }
    .level-panel[data-tier='3'] { --tier-color: #59c39a; }
    .level-panel[data-tier='4'] { --tier-color: #d6a75f; }
    .level-panel[data-tier='5'] { --tier-color: #cf7ad6; }

    .level-hero {
      display: flex;
      align-items: center;
      gap: clamp(14px, 3vw, 24px);
      flex-wrap: wrap;
    }

    .medal {
      position: relative;
      display: grid;
      place-items: center;
      width: 116px;
      height: 116px;
      flex: none;
    }

    .medal svg { width: 100%; height: 100%; transform: rotate(-90deg); }

    .track {
      fill: none;
      stroke: color-mix(in srgb, var(--scr-border) 80%, transparent);
      stroke-width: 8;
    }

    .fill {
      fill: none;
      stroke: var(--tier-color);
      stroke-width: 8;
      stroke-linecap: round;
      filter: drop-shadow(0 0 6px color-mix(in srgb, var(--tier-color) 60%, transparent));
      transition: stroke-dashoffset .9s cubic-bezier(.22, 1, .36, 1);
    }

    .medal-copy {
      position: absolute;
      display: grid;
      justify-items: center;
      gap: 1px;
    }

    .medal-copy small {
      color: var(--scr-muted);
      font-size: var(--scr-type-nano);
      text-transform: uppercase;
      letter-spacing: .12em;
    }

    .medal-copy strong {
      font-family: var(--scr-font-display, inherit);
      font-size: 2.3rem;
      line-height: 1;
    }

    .level-facts { display: grid; gap: 7px; flex: 1 1 240px; min-width: 0; }

    .rank-name {
      display: flex;
      align-items: center;
      gap: 7px;
      margin: 0;
      color: var(--tier-color);
      font-weight: var(--scr-weight-bold, 700);
    }

    .rank-desc,
    .xp-line,
    .climb,
    .sources-empty {
      margin: 0;
      color: var(--scr-muted);
      font-size: var(--scr-type-micro);
    }

    .xp-line strong { color: var(--ion-text-color); }
    .level-panel.is-max .xp-line,
    .level-panel.is-max .climb { display: none; }

    .max-banner {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 9px 12px;
      border-radius: var(--scr-radius-md, 12px);
      color: var(--tier-color);
      background: color-mix(in srgb, var(--tier-color) 9%, transparent);
      font-size: var(--scr-type-micro);
    }

    .legendary-progress { display:grid;grid-template-columns:30px minmax(0,1fr) auto;align-items:center;gap:10px;padding:10px 12px;border:1px solid color-mix(in srgb,#d6a75f 28%,var(--scr-border));border-radius:var(--scr-radius-md,12px);background:linear-gradient(120deg,rgba(214,167,95,.08),transparent);color:#d6a75f }
    .legendary-progress div{display:grid;gap:2px}.legendary-progress strong{color:var(--ion-text-color);font-size:var(--scr-type-micro)}.legendary-progress small{color:var(--scr-muted);font-size:var(--scr-type-nano)}.legendary-progress>span{font-weight:700;font-size:var(--scr-type-micro)}.legendary-progress.unlocked{border-color:rgba(214,167,95,.62);box-shadow:0 0 22px rgba(214,167,95,.11)}

    .next-reward {
      display: grid;
      grid-template-columns: 32px minmax(0, 1fr) auto;
      align-items: center;
      gap: 9px;
      padding: 9px 11px;
      border: 1px solid color-mix(in srgb, var(--tier-color) 24%, var(--scr-border));
      border-radius: var(--scr-radius-md, 12px);
      background: color-mix(in srgb, var(--tier-color) 7%, transparent);
    }
    .next-reward > span:first-child { display: grid; place-items: center; width: 32px; height: 32px; border-radius: 50%; color: var(--tier-color); background: color-mix(in srgb, var(--tier-color) 14%, transparent); }
    .next-reward > span:last-child { color: var(--tier-color); font-size: var(--scr-type-nano); font-weight: 700; white-space: nowrap; }
    .next-reward p { display: grid; gap: 1px; margin: 0; min-width: 0; }
    .next-reward small { color: var(--scr-muted); font-size: var(--scr-type-nano); }
    .next-reward strong { overflow: hidden; color: var(--ion-text-color); font-size: var(--scr-type-micro); text-overflow: ellipsis; white-space: nowrap; }
    .legendary-gate { grid-template-columns: 32px 1fr; }

    .milestone-route {
      position: relative;
      display: grid;
      grid-template-columns: repeat(10, 1fr);
      gap: 0;
      padding: 2px 4px 0;
    }
    .milestone-route::before { content: ''; position: absolute; top: 8px; right: 5%; left: 5%; height: 2px; background: var(--scr-border); }
    .milestone { position: relative; display: grid; justify-items: center; gap: 5px; color: var(--scr-muted); font-size: var(--scr-type-nano); }
    .milestone > span { z-index: 1; width: 14px; height: 14px; border: 2px solid var(--scr-border); border-radius: 50%; background: var(--scr-surface); }
    .milestone.reached > span { border-color: var(--tier-color); background: var(--tier-color); box-shadow: 0 0 8px color-mix(in srgb, var(--tier-color) 55%, transparent); }
    .milestone.reached { color: var(--ion-text-color); }
    .milestone.next > span { outline: 3px solid color-mix(in srgb, var(--tier-color) 18%, transparent); }

    .xp-bar,
    .share-bar {
      overflow: hidden;
      border-radius: var(--scr-radius-pill, 999px);
      background: color-mix(in srgb, var(--scr-border) 70%, transparent);
    }

    .xp-bar { height: 10px; }
    .xp-bar > span,
    .share-bar > span {
      display: block;
      height: 100%;
      border-radius: inherit;
      background: linear-gradient(90deg, var(--tier-color), color-mix(in srgb, var(--tier-color) 55%, white));
      transition: width .9s cubic-bezier(.22, 1, .36, 1);
    }

    .sources { display: grid; gap: 10px; }

    .sources-title {
      margin: 0;
      font-size: var(--scr-type-micro);
      font-weight: var(--scr-weight-bold, 700);
      text-transform: uppercase;
      letter-spacing: .1em;
      color: var(--scr-muted);
    }

    .sources ul { display: grid; gap: 8px; padding: 0; margin: 0; list-style: none; }

    .sources li {
      display: grid;
      grid-template-columns: 30px minmax(0, 1fr) minmax(96px, .8fr);
      align-items: center;
      gap: 10px;
    }

    .source-icon {
      display: grid;
      place-items: center;
      width: 30px;
      height: 30px;
      border-radius: 50%;
      background: color-mix(in srgb, var(--tier-color) 15%, transparent);
      color: var(--tier-color);
    }

    .source-copy { display: grid; gap: 1px; min-width: 0; }
    .source-copy small { color: var(--scr-muted); font-size: var(--scr-type-nano); }
    .source-share { display: grid; gap: 3px; justify-items: end; }
    .source-share small { color: var(--scr-muted); font-size: var(--scr-type-nano); }
    .share-bar { width: 100%; height: 6px; }

    /* En el teléfono el anillo y los datos van uno al lado del otro igual:
       apilarlos convertía la cabecera en media pantalla de scroll. */
    @media (max-width: 520px) {
      .level-panel { gap: 13px; padding: 14px; }
      .medal { width: 88px; height: 88px; }
      .medal-copy strong { font-size: 1.7rem; }
      .sources ul {
        grid-auto-flow: column;
        grid-auto-columns: minmax(218px, 82%);
        overflow-x: auto;
        overscroll-behavior-x: contain;
        scroll-snap-type: x proximity;
        scrollbar-width: none;
      }
      .sources ul::-webkit-scrollbar { display: none; }
      .sources li {
        grid-template-columns: 26px minmax(0, 1fr) minmax(68px, .65fr);
        scroll-snap-align: start;
      }
      .milestone-route { overflow-x: auto; grid-template-columns: repeat(10, minmax(30px, 1fr)); }
      .next-reward { grid-template-columns: 28px minmax(0, 1fr); }
      .next-reward > span:last-child { grid-column: 2; }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LevelPanelComponent {
  readonly tr = uiText;

  readonly totalXp = input.required<number>();
  readonly rank = input.required<RankInfo>();
  readonly stats = input.required<UserStats>();
  readonly rewards = input<RewardLibrary | null>(null);
  readonly legendaryProgress = input<WriterLegendaryProgress | null>(null);
  /** Los días de racha cuentan como fuente: son los que exigen volver. */
  readonly streakDays = input(0);

  readonly circumference = 2 * Math.PI * 52;
  readonly milestones = LEVEL_MILESTONES;

  readonly progress = computed(() => levelFromXp(this.totalXp()));
  readonly percent = computed(() => Math.round(this.progress().ratio * 100));
  readonly dashOffset = computed(() => this.circumference * (1 - this.progress().ratio));
  readonly isMaxLevel = computed(() => this.progress().level >= MAX_LEVEL);
  readonly nextMilestone = computed(() => this.milestones.find(level => level > this.progress().level) ?? MAX_LEVEL);
  readonly nextReward = computed<RewardDefinition | null>(() => {
    const currentLevel = this.progress().level;
    const owned=new Set(this.rewards()?.unlocked.map(item=>item.rewardId)??[]);
    return this.rewards()?.definitions
      .filter(reward => reward.origin === 'LEVEL' && reward.unlockValue > currentLevel && !owned.has(reward.id))
      .sort((a, b) => a.unlockValue - b.unlockValue || a.sortOrder - b.sortOrder)[0] ?? null;
  });

  /** Un escalón por cada diez niveles, para teñir el panel. Cinco como tope. */
  readonly tier = computed(() => Math.min(5, Math.floor((this.progress().level - 1) / 10) + 1));

  /**
   * Cuánto más caro es el siguiente nivel.
   *
   * Es el número que hace visible la curva: sin él, «faltan 900 XP» no dice
   * si el juego se está poniendo cuesta arriba o si siempre fue así.
   */
  readonly climbPercent = computed(() => {
    const actual = xpForLevel(this.progress().level);
    const siguiente = xpForLevel(this.progress().level + 1);
    return actual > 0 ? Math.round(((siguiente - actual) / actual) * 100) : 0;
  });

  readonly grants = computed<XpGrant[]>(() => {
    const stats = this.stats();
    return grantsFor({
      words: stats.totalWords,
      chapters: stats.completedChapters,
      // Las **cerradas**, no las abiertas: premia terminar, no empezar.
      sessions: stats.completedWritingSessions,
      streakDays: this.streakDays(),
      revisions: stats.resolvedRevisionMarks,
      // Residual includes achievements, server bonuses and preserved legacy XP.
      achievementXp: Math.max(0, this.totalXp() - this.writingXp()),
    });
  });

  /** El XP que sale del trabajo, con las mismas tarifas que usa el servidor. */
  private readonly writingXp = computed(() => {
    const stats = this.stats();
    return totalXp(grantsFor({
      words: stats.totalWords,
      chapters: stats.completedChapters,
      sessions: stats.completedWritingSessions,
      streakDays: this.streakDays(),
      revisions: stats.resolvedRevisionMarks,
      achievementXp: 0,
    }));
  });

  private readonly biggest = computed(() =>
    this.grants().reduce((most, grant) => Math.max(most, grant.amount), 0));

  /** La barra de cada fuente es relativa a la mayor, no al total: así se
      comparan entre sí aunque una se lleve el noventa por ciento. */
  share(grant: XpGrant): number {
    const top = this.biggest();
    return top > 0 ? Math.round((grant.amount / top) * 100) : 0;
  }

  label(grant: XpGrant): string {
    return XP_SOURCE_LABEL[grant.source];
  }

  icon(grant: XpGrant): string {
    return XP_SOURCE_ICON[grant.source];
  }

  officialAsset(reward: RewardDefinition): OfficialItemAssetKey {
    return officialAssetForReward(reward);
  }

  format(value: number): string {
    return formatXp(value);
  }

  xpForMilestone(level: number): number {
    return xpToReachLevel(level);
  }

  xpUntilReward(reward: RewardDefinition): number {
    return Math.max(0, xpToReachLevel(reward.unlockValue) - this.totalXp());
  }

  legendaryPercent(progress: WriterLegendaryProgress): number {
    if (progress.unlocked) return 100;
    const steps = Math.max(1, progress.required + 1);
    return Math.round(((progress.completed + (progress.levelReached ? 1 : 0)) / steps) * 100);
  }
}
