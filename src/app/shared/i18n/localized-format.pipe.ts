import {Pipe,PipeTransform} from '@angular/core';
import {localizedDateFormat,localizedNumberFormat} from './ui-locale';

/** Impure deliberately: region/timezone signals can change without changing the date. */
@Pipe({name:'scrDate',standalone:true,pure:false})
export class LocalizedDatePipe implements PipeTransform {
 private readonly formatters=new Map<string,Intl.DateTimeFormat>();
 transform(value:Date|string|number|null|undefined,format='mediumDate',timezone?:string):string{
  if(value==null||value==='')return '';
  const date=new Date(value);if(!Number.isFinite(date.getTime()))return '';
  let options:Intl.DateTimeFormatOptions;
  switch(format){
   case 'short':options={dateStyle:'short',timeStyle:'short'};break;
   case 'medium':options={dateStyle:'medium',timeStyle:'medium'};break;
   case 'long':options={dateStyle:'long',timeStyle:'long'};break;
   case 'full':options={dateStyle:'full',timeStyle:'long'};break;
   case 'shortDate':options={dateStyle:'short'};break;
   case 'longDate':options={dateStyle:'long'};break;
   case 'fullDate':options={dateStyle:'full'};break;
   case 'dd MMM':options={day:'numeric',month:'short'};break;
   case 'dd MMM yyyy':options={day:'numeric',month:'short',year:'numeric'};break;
   case 'dd MMM, HH:mm':options={day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'};break;
   default:options={dateStyle:'medium'};
  }
  const key=format+'|'+(timezone??'');let formatter=this.formatters.get(key);if(!formatter){if(this.formatters.size>32)this.formatters.clear();formatter=localizedDateFormat({...options,...(timezone?{timeZone:timezone}:{})});this.formatters.set(key,formatter);}return formatter.format(date);
 }
}
@Pipe({name:'scrNumber',standalone:true,pure:false})
export class LocalizedNumberPipe implements PipeTransform{
 private readonly formatters=new Map<string,Intl.NumberFormat>();
 transform(value:number|string|null|undefined,digits?:string):string{
  if(value==null||value==='')return '';const number=Number(value);if(!Number.isFinite(number))return '';
  const m=digits?.match(/^(\d+)\.(\d+)-(\d+)$/u);
  const key=digits??'';let formatter=this.formatters.get(key);if(!formatter){formatter=localizedNumberFormat(m?{minimumIntegerDigits:Number(m[1]),minimumFractionDigits:Number(m[2]),maximumFractionDigits:Number(m[3])}:{});this.formatters.set(key,formatter);}return formatter.format(number);
 }
}
@Pipe({name:'scrCurrency',standalone:true,pure:false})
export class LocalizedCurrencyPipe implements PipeTransform{
 transform(value:number|null|undefined,currency='USD'):string{return value==null?'':localizedNumberFormat({style:'currency',currency}).format(value);}
}
