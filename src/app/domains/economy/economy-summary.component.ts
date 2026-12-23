import {uiText} from '../../shared/i18n/ui-locale';
import {ChangeDetectionStrategy,Component,inject,signal} from '@angular/core';
import {RouterLink} from '@angular/router';
import {InkService} from './ink.service';
import {RewardPersonalizationService} from '../gamification/reward-personalization.service';
import {ProgressionAccessService} from '../gamification/progression-access.service';
import {SessionService} from '../../core/services';

@Component({selector:'app-economy-summary',standalone:true,imports:[RouterLink],changeDetection:ChangeDetectionStrategy.OnPush,
 template:`<section class="economy-summary" [attr.aria-label]="tr('Tinta y beneficios')">
  <div class="economy-actions"><details><summary>{{ tr('Cómo funciona la Tinta') }}</summary>
   <p>{{ tr('Tu Tinta es personal y no se transfiere. Se obtiene con progreso validado y sirve para adquirir objetos opcionales. Un objeto comprado sigue siendo tuyo aunque tu saldo llegue a cero.') }}</p>
   <div class="benefit-row"><strong>{{ tr('Tu obra, siempre accesible') }}</strong><span>{{ tr('Crear, abrir, escribir, guardar, recuperar, sincronizar y exportar son gratuitos. No requieren anuncios ni Tinta.') }}</span></div>
   <div class="benefit-row"><strong>{{ tr('Free') }}</strong><span>{{ tr('Herramientas iniciales, recompensas por nivel y logros, tienda de Tinta y anuncios voluntarios.') }}</span></div>
   @if(ink.policy();as policy){<div class="benefit-row"><strong>{{ tr('Imágenes Free') }}</strong><span>{{ tr('{p0} cargas por categoría y proyecto; las portadas siguen incluidas. Tu avatar tiene su propio cupo por cuenta. Las cargas adicionales pueden obtenerse con una recompensa opcional; los archivos propios siguen accesibles.', {p0: (policy.freeImagesPerCategory)}) }}</span></div>}
   <div class="benefit-row"><strong>Supporter</strong><span>{{ tr('Sin anuncios mientras el beneficio esté activo, colección Premium y mayor capacidad de medios. Las compras con Tinta se conservan al terminar la suscripción.') }}</span></div>
   <div class="benefit-row"><strong>La Musa</strong><span>{{ tr('Cuota personal por IA en Free; se muestra antes de generar. El editor y Story Compiler no dependen de esa cuota.') }}</span></div>
   <p>{{ tr('Los precios y requisitos se muestran en cada tarjeta. Violeta Arcano y Pergamino requieren dos anuncios verificados por tema; Supporter puede reclamarlos sin publicidad.') }}</p>
   <a routerLink="/mascotas">{{ tr('Ver historial de Tinta') }}</a> · <a routerLink="/apoyo">{{ tr('Beneficios y restauración de Premium') }}</a>
  </details><button type="button" [disabled]="ink.restoring() || ink.loading() || !!ink.purchasingRewardId()" (click)="restore()">{{ink.restoring()?tr('Verificando…'):tr('Restaurar colección')}}</button></div>
  @if(ink.policy()?.unverifiedLegacyRewards;as count){<p class="legacy-note">{{ tr('{p0} concesiones antiguas requieren verificación. Conservamos sus registros; no se consideran compras sin un recibo o recompensa acreditada.', {p0: (count)}) }}</p>}
  @if(notice()){<p role="status">{{tr(notice())}}</p>}
  @if(ink.policy()?.canConfigure){<details><summary>{{ tr('Administrar economía V1') }}</summary><label>{{ tr('Imágenes gratuitas por categoría') }} <input #imageQuota type="number" min="1" max="100" required [value]="ink.policy()?.freeImagesPerCategory" /></label><button type="button" [disabled]="saving()" (click)="imageQuota.reportValidity() && configure(imageQuota.value)">{{ tr('Guardar límite') }}</button><small>{{ tr('Se valida el rol de administración en el servidor. El acceso a las obras no es configurable.') }}</small></details>}
 </section>`,
 styles:[`.economy-summary{margin:0 18px 14px;padding:12px;border:1px solid var(--scr-border);border-radius:var(--scr-radius-md);font-size:.8rem;color:var(--scr-text-secondary)}.economy-actions{display:flex;flex-wrap:wrap;align-items:start;gap:12px}.economy-actions>details{flex:1 1 230px;min-width:0}summary{min-height:44px;display:flex;align-items:center;cursor:pointer;color:var(--scr-text-primary);font-weight:650}summary::before{content:'＋';margin-right:8px}details[open]>summary::before{content:'−'}.benefit-row{display:grid;grid-template-columns:minmax(90px,1fr) minmax(0,3fr);gap:12px;padding:10px 0;border-top:1px solid var(--scr-border)}strong{color:var(--scr-text-primary)}p,span{line-height:1.55;overflow-wrap:anywhere}p{margin:8px 0}.legacy-note{border-top:1px solid var(--scr-border);padding-top:10px}button{min-height:44px;border:1px solid var(--scr-border);border-radius:var(--scr-radius-md);padding:8px 12px;background:transparent;color:var(--scr-text-primary);font-weight:600;white-space:normal}button:disabled{opacity:.55}a{color:var(--scr-primary)}label{display:grid;gap:8px}input{min-height:44px;max-width:150px;padding:8px;color:var(--scr-text-primary);background:var(--scr-bg-sunken);border:1px solid var(--scr-border);border-radius:8px}small{display:block;margin-top:10px}button:focus-visible,summary:focus-visible{outline:2px solid var(--scr-primary);outline-offset:3px}@media(max-width:420px){.benefit-row{grid-template-columns:1fr;gap:5px}.economy-summary{margin-inline:10px}}`],
})
export class EconomySummaryComponent {
  readonly tr = uiText;

 readonly ink=inject(InkService);private readonly rewards=inject(RewardPersonalizationService);private readonly progression=inject(ProgressionAccessService);private readonly sessions=inject(SessionService);
 readonly notice=signal('');readonly saving=signal(false);
 async restore():Promise<void>{
  const actor=this.sessions.user()?.id;this.notice.set('');const count=await this.ink.restoreAcquisitions();
  if(count===null||this.sessions.user()?.id!==actor)return;
  await Promise.all([this.rewards.reload(),this.progression.refresh(true),this.ink.initialize(true)]);
  if(this.sessions.user()?.id===actor)this.notice.set(count?`Se restauraron ${count} compras acreditadas. No se descontó Tinta.`:'No hay compras acreditadas pendientes de restaurar. No se descontó Tinta.');
 }
 async configure(raw:string):Promise<void>{const value=Number(raw);if(!Number.isInteger(value)||value<1||value>100)return;this.saving.set(true);try{if(await this.ink.configurePolicy({freeImagesPerCategory:value}))this.notice.set(uiText("Límite actualizado en el servidor."));}finally{this.saving.set(false);}}
}
