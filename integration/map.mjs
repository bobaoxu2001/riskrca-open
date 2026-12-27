// SPDX-License-Identifier: Apache-2.0
// A four-row, numeric help-desk export. No network, identifiers or free-text fields.
// This is a sender, not a verifier. It relays the sender's asserted rate shift.
export function fromServiceExport(csv,{assigned=1,threshold=4}={}){
  if(typeof csv!=='string'||csv.length>2048)throw Error('Use one small four-row export.');
  const [header,...lines]=csv.trim().split(/\r?\n/);
  const columns=header.split(',').map(x=>x.trim().toLowerCase());
  if([...columns].sort().join()!=='breaches,handled,lane,window'||lines.length!==4)
    throw Error('Use the four named columns and exactly four data rows.');
  if(![1,2].includes(assigned)||![3,4,5].includes(threshold))throw Error('Invalid assignment or cutoff.');
  const periods=new Map();
  for(const line of lines){
    const cells=line.split(',').map(c=>c.trim());
    if(cells.length!==4)throw Error('Each row needs four values.');
    const [id,w,count,late]=['lane','window','handled','breaches'].map(c=>cells[columns.indexOf(c)]);
    const key=id+'-'+w;
    if(!['1','2'].includes(id)||!['prior','recent'].includes(w)||periods.has(key))throw Error('Each lane needs one prior and one recent row.');
    if(![count,late].every(v=>/^(0|[1-9][0-9]{0,8})$/.test(v))||+count<1||+late>+count)
      throw Error('Use whole counts up to 999,999,999. Breaches cannot exceed handled tickets.');
    periods.set(key,{n:+count,rejected:+late});
  }
  const rows=[1,2].map(i=>({name:'Queue '+i,baseline:periods.get(i+'-prior'),current:periods.get(i+'-recent')}));
  if(rows.some(r=>r.baseline.n!==r.current.n))throw Error('This sample connector requires stable volumes per lane.');
  const delta=100*rows.reduce((v,r)=>v+r.current.rejected-r.baseline.rejected,0)/rows.reduce((v,r)=>v+r.current.n,0);
  return {schema:'riskrca.claim.v2',threshold,rows,claim:{delta,mix:0,within:delta,verdict:'RATE_SHIFT',
    action:'REVIEW_RATES',targets:[assigned],statuses:[1,2].map(i=>i===assigned?'REVIEW':'MONITOR')},production_action_authorized:false};
}
