// Shared even before the optional advertising coordinator is loaded.
let criticalFlows=0;
export function criticalAdFlowActive():boolean{return criticalFlows>0;}
export function enterAdCriticalFlow():()=>void{criticalFlows++;let active=true;return()=>{if(active){active=false;criticalFlows=Math.max(0,criticalFlows-1);}};}
