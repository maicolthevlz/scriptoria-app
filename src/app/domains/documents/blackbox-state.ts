import type {CreateContinuityStateInput} from '../../data/repositories/timeline.repository';
/** Same KNOWLEDGE valueData contract consumed by Story Knowledge Graph.
 * Sources and temporal endpoints must be chosen explicitly, never from caret. */
export function blackboxStateInput(fields:Record<string,string>,characterIds:ReadonlySet<string>,eventIds:ReadonlySet<string>):CreateContinuityStateInput|null {
 const fact=fields['fact']?.trim(),subject=fields['entity'],start=fields['start'],end=fields['end']||null,reveal=fields['reveal']||null;
 if(!fact||fact.length>240||!fields['factId']||!characterIds.has(subject)||!eventIds.has(start)||end&&!eventIds.has(end)||reveal&&!eventIds.has(reveal)||!['KNOWS','DOES_NOT_KNOW','SUSPECTS'].includes(fields['status']))return null;
 return {subjectEntityId:subject,propertyKey:'KNOWLEDGE',startsAtEventId:start,endsAtEventId:end,valueData:{fact,factId:fields['factId'],kind:'SECRET',isSecret:true,epistemicStatus:fields['status'],truthStatus:['TRUE','FALSE'].includes(fields['truth'])?fields['truth']:'UNKNOWN',readerRevealEventId:reveal,sourceEventId:start,confidence:1,writerSecretStatus:fields['secretStatus']||'PLANNED'},notes:(fields['clues']||'').slice(0,2000)};
}
