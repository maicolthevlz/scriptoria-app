import {WHEEL_PRIZES} from './daily-wheel';

/** Visual geometry only. The winning key always comes from the existing RPC. */
export const WHEEL_SECTORS=WHEEL_PRIZES.map((prize,index)=>{
 const start=WHEEL_PRIZES.slice(0,index).reduce((sum,p)=>sum+p.chance*360,0);
 return {key:prize.key,index,start,end:start+prize.chance*360,center:start+prize.chance*180};
});
export const WHEEL_GRADIENT='conic-gradient('+WHEEL_SECTORS.map(s=>`var(--wheel-${s.index}) ${s.start}deg ${s.end}deg`).join(',')+')';
const normalize=(angle:number)=>((angle%360)+360)%360;
export function wheelLandingRotation(previous:number,key:string):number|null{
 const sector=WHEEL_SECTORS.find(s=>s.key===key);
 if(!sector||!Number.isFinite(previous))return null;
 return previous+5*360+normalize(-sector.center-previous);
}
