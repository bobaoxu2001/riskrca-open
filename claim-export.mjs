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
  const screen=d.segmentReview?.items;
  if (!Array.isArray(screen)||screen.length!==d.segments.length||
      !screen.every((s,i)=>s.name===d.segments[i].name&&typeof s.flagged==='boolean'&&typeof s.sufficient==='boolean'))
    throw new Error('Missing or inconsistent group checks.');
  const enough=d.checks.find(c=>c.label==='Sample size')?.pass===true;
  const statuses=screen.map(g=>!enough||!g.sufficient?'HOLD':g.flagged?'REVIEW':'MONITOR');
  const targets=[];
  for (const [i,s] of d.segments.entries()) {
    if(statuses[i]!=='REVIEW')continue;
    if(action==='REVIEW_SEGMENTS')targets.push(i+1);
    else if((action==='REVIEW_RATES'||action==='REVIEW_BOTH')&&s.within*d.delta>0){
      // Selection is based on the publisher's screen and symmetric impacts.
      // Equal impacts keep file order even after private names are removed.
      const place=targets.findIndex(n=>Math.abs(s.within)-Math.abs(d.segments[n-1].within)>1e-10);
      targets.splice(place===-1?targets.length:place,0,i+1);
    }
  }
  const counts=({n,rejected})=>({n,rejected});
  return {schema:'riskrca.claim.v2',threshold:d.threshold,
    rows:d.segments.map((s,i)=>({name:d.id==='custom'?'Group '+(i+1):s.name,
      baseline:counts(s.baseline),current:counts(s.current)})),
    claim:{delta:d.delta,mix:d.mix,within:d.within,verdict:d.verdict,action,targets,statuses},
    production_action_authorized:false};
}
