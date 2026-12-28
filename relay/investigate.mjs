import {plan,recorded,routeFor} from './planning.mjs';
import {session} from './transport.mjs';
import {confirmed} from './flow.mjs';
import {finishPlan,selection} from './guard.mjs';
import {names} from '../inquiry/review.mjs';

// One approval and one reader per turn, with a fresh confirmation from the receiving site.
// A manual clarification may narrow the scope, and cannot authorize a model or an implicit extra read.
export async function investigate({card,arm='hybrid',approval,signal,generate,archive,clarified=false,
    fields,onReceipt=()=>{},onProgress=()=>{}}){
  if(!approval||approval.id!==card.id||approval.series!=='support-shift-8'||approval.clarified!==clarified)
    throw Error('Approve this handover before reading.');
  if(archive&&generate)throw Error('Only one source of choices allowed.');
  const manual=fields!==undefined;
  if(manual&&(!clarified||archive||generate))throw Error('Confirm a new scope before continuing.');
  const allow=manual?selection(fields):clarified?['counts']:names;
  if(manual&&(!allow.length||JSON.stringify(approval.fields)!==JSON.stringify(allow)))
    throw Error('No matching authorization.');
  if(!manual&&clarified&&(card.id!==1||arm!=='model'))throw Error('Unavailable recorded clarification.');
  const note=manual?'Reviewer requested '+allow.join(', ')+'.':clarified?'Please refresh the ticket totals only.':card.note;
  const reader=session(card,{approved:true,signal,onReceipt,reuse:true,warmReceiver:clarified});
  async function read(field,reason){
    if(!allow.includes(field)&&field!=='review')throw Error('Outside the approved scope.');
    signal?.throwIfAborted();onProgress(field,reason);
    return reader.read(field);
  }
  try{
    let first;
    if(manual){
      first={route:'manual',answer:'DONE',rounds:[],receipts:[],reads:0};
      for(const name of allow){
        first.receipts.push({name,value:await read(name,'manual')});first.reads++;
      }
    }else{
      first=await plan({note,arm,versions:card.versions,signal,read:field=>{
        if(!allow.includes(field))throw Error('Unexpected record.');
        return read(field,'planner');
      },generate:routeFor(note,arm)==='model'&&archive?recorded(archive):generate});
    }
    signal?.throwIfAborted();
    if(first.error)throw Error('No verified result. Read or selection failed.');
    const {run,checked,guard}=await finishPlan(card,first,{signal,read:k=>read(k,'guard'),
      allow:clarified||approval.supplement===false?[]:allow});
    if(!checked.held){
      const peer=await read('review','receiver');
      signal?.throwIfAborted();
      if(!confirmed(checked.result,peer))throw Error('Independent calculation disagreed.');
    }
    return {id:card.id,series:approval.series,scope:clarified?allow.join(', ')+' and check':'one shift',note,
      mode:manual?'reviewer selection':run.route==='model'?(archive?'recorded model choices':'live inference'):run.route,
      answer:run.answer,observations:run.receipts,decision:checked.result,held:checked.held,guard,
      reason:checked.reason,receipts:reader.receipts,production_action_authorized:false};
  }finally{reader.close?.()}
}
