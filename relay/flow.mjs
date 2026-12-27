import {plan,recorded,routeFor} from './planning.mjs';
import {assess} from './score.mjs';
import {session} from './transport.mjs';

export function confirmed(local,peer){
  return peer?.status==='complete'&&local.status==='complete'&&peer.action===local.action&&
    peer.delta===local.delta&&JSON.stringify(peer.targets)===JSON.stringify(local.targets)&&
    JSON.stringify(peer.changes)===JSON.stringify(local.changes);
}
// Every run has its own permission, time budget, case, observations and receipts.
// A new clarification can only narrow the planner's authority to a single document.
export async function investigate({card,arm='hybrid',approval,signal,generate,archive,clarified=false,onReceipt=()=>{}}){
  if(!approval||approval.id!==card.id||approval.series!=='support-shift-8'||approval.clarified!==clarified)
    throw Error('Approve this handover before reading.');
  if(clarified&&(card.id!==1||arm!=='model'))throw Error('Unavailable clarification.');
  const note=clarified?'Please refresh the ticket totals only.':card.note;
  const route=routeFor(note,arm);
  if(archive&&generate)throw Error('Only one source of choices allowed.');
  const reader=session(card,{approved:true,signal,onReceipt});
  const run=await plan({note,arm,versions:card.versions,signal,
    read:field=>{
      if(!['counts','periods','policy'].includes(field)||clarified&&field!=='counts')
        throw Error('Outside the approved scope.');
      return reader.read(field);
    },generate:route==='model'&&archive?recorded(archive):generate});
  signal?.throwIfAborted();
  if(run.error)throw Error('No verified result. Read or selection failed.');
  const assessed=assess(card,run);
  if(!assessed.held){
    const peer=await reader.read('review');
    signal?.throwIfAborted();
    if(!confirmed(assessed.result,peer))throw Error('The independent review did not match. Hold this report.');
  }
  return {id:card.id,series:approval.series,scope:clarified?'totals and check':'one shift',note,
    mode:run.route==='model'?(archive?'recorded model choices':'live inference'):run.route,
    answer:run.answer,observations:run.receipts,decision:assessed.result,held:assessed.held,
    reason:assessed.reason,receipts:reader.receipts,production_action_authorized:false};
}
