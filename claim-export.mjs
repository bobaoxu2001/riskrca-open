// Minimal handoff. Free text, model traces, review notes, and labels from
// private files are not part of the verification contract.
const actions = {
  MIX_SHIFT:'CHECK_MIX',
  RATE_SHIFT:'REVIEW_RATES',
  MIXED_SHIFT:'REVIEW_BOTH',
  MONITOR:'MONITOR',
  INSUFFICIENT:'GATHER_DATA',
};

export function claimFor(d){
  if(!d?.complete||!d.segments?.length)throw new Error('Confirm coverage before exporting a claim.');
  if(typeof d.verdict!=='string'||!Object.hasOwn(actions,d.verdict))throw new Error('Unsupported claim verdict.');
  // Use the structured group screen. A flag accompanying a material overall
  // shift keeps the aggregate action. A masked flag calls for group review.
  const action=d.segmentReview?.masked===true?'REVIEW_SEGMENTS':actions[d.verdict];
  const counts=({n,rejected})=>({n,rejected});
  return {schema:'riskrca.claim.v1',threshold:d.threshold,
    rows:d.segments.map((s,i)=>({name:d.id==='custom'?'Group '+(i+1):s.name,
      baseline:counts(s.baseline),current:counts(s.current)})),
    claim:{delta:d.delta,mix:d.mix,within:d.within,verdict:d.verdict,action},
    production_action_authorized:false};
}
