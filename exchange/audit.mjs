// Receiver policy is fixed before discovery. The publisher's declared threshold
// is evidence to compare, never the authority for a receiver-side decision.
import {verifyClaim} from './validator.mjs';
export const threshold=4;
export const modes=Object.freeze(['proposal','checked','policy','insufficient','sparse',
  'none','multiple','rerank','masked','mix','boundary','mixed','quiet']);

export function auditReport(packet){
  // Validate the submitted threshold and all fields before replacing anything.
  const supplied=verifyClaim(packet,{requireV2:true});
  const policyOK=supplied.valid && packet.threshold===threshold;
  const verification=policyOK||!supplied.valid ? supplied :
    verifyClaim({...packet,threshold},{requireV2:true});
  // Weak comparator: is every named target labelled REVIEW by the sender?
  // Empty lists pass this narrow test. It never checks counts, omissions or rank.
  const fieldOK=supplied.valid && packet.claim.targets.every(i=>packet.claim.statuses[i-1]==='REVIEW');
  const measuredOK=verification.ok;
  const correction=verification.valid?{...packet,threshold,claim:verification.correction}:null;
  const queues=verification.valid?verification.computed.screen.map((g,i)=>({
    ...g,index:i+1,lateChange:packet.rows[i].current.rejected-packet.rows[i].baseline.rejected,
    proposed:packet.claim.statuses[i],status:verification.computed.statuses[i],
    contribution:verification.computed.segments[i].within
  })):[];
  return {fieldOK,policyOK,measuredOK,ok:policyOK&&measuredOK,supplied,verification,correction,queues};
}
