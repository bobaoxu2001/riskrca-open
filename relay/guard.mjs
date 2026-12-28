import {outdated} from './planning.mjs';
import {names} from '../inquiry/review.mjs';
import {assess} from './score.mjs';

// A planner chooses reads. The receiver never takes a new instruction from a receipt.
export function selection(values){
  if(!Array.isArray(values)||values.length>names.length||new Set(values).size!==values.length||
      values.some(x=>!names.includes(x)))throw Error('Unexpected evidence scope.');
  return [...values];
}
export async function finishPlan(card,first,{allow=names,read,signal}){
  const consent=selection(allow);
  const planned=selection(first.receipts.map(r=>r.name));
  const before=assess(card,first),added=[];
  const missing=outdated(card.versions).filter(name=>!planned.includes(name));
  const run={...first,receipts:[...first.receipts]};
  if(!first.error&&first.answer==='DONE'){
    for(const name of missing){
      if(!consent.includes(name))continue;
      signal?.throwIfAborted();
      const value=await read(name);
      signal?.throwIfAborted();
      run.receipts.push({name,value});added.push(name);run.reads++;
    }
  }
  const checked=assess(card,run);
  return {run,checked,guard:{planned,added,remaining:checked.missing,initial:before.code,initialReason:before.reason,
    allowed:consent,clarify:first.answer==='ASK'||!!checked.missing.length}};
}
