// A two-queue check using the midpoint identity. This module reads only
// four totals and late counts plus the window and policy evidence. It has
// no dependency on the first site's solver, expected answer or tool order.
const hold=()=>({status:'hold'});
const precision=x=>Math.round(x*1e12)/1e12||0;
const valid=n=>Number.isSafeInteger(n)&&n>=0&&n<=1_000_000;
const pair=(events,tickets)=>({
  tickets,events,percent:100*events/tickets,
  variance:(events/tickets)*(1-events/tickets)/tickets,
  enough:tickets>=100&&events>=10&&tickets-events>=10
});
function contrast(before,after,z){
  const shift=after.percent-before.percent;
  const pp=precision(shift);
  // For eligible cells both outcomes occur at least 10 times, so the
  // sparse-data branch cannot authorize a review. Test exclusion of zero
  // directly in probability units using the two independent sample variances.
  const clears=before.enough&&after.enough&&Math.abs(pp)>=4&&
    Math.abs(shift)/100>z*Math.sqrt(before.variance+after.variance);
  return {pp,shift,clears};
}
export function independent(facts){
  const {late,counts,periods,policy}=facts??{};
  if(policy!=='S4'||!Array.isArray(periods)||periods.length!==2||periods[0]!==28||periods[1]!==28||
     !Array.isArray(late)||!Array.isArray(counts)||late.length!==4||counts.length!==4)return hold();
  const cells=[];
  for(let i=0;i<4;i++){
    if(!valid(counts[i])||counts[i]<30||!valid(late[i])||late[i]>counts[i])return hold();
    cells.push(pair(late[i],counts[i]));
  }
  const pooled=j=>pair(late[j]+late[j+2],counts[j]+counts[j+2]);
  const before=pooled(0),after=pooled(1);
  if(!before.enough||!after.enough)return hold();
  const overall=contrast(before,after,1.959963984540054);
  const queues=[0,2].map((j,i)=>{
    const baseline=cells[j],current=cells[j+1];
    const difference=contrast(baseline,current,2.2414027276049464);
    // Average of the two volume shares times the within-queue rate change.
    const meanShare=(baseline.tickets/before.tickets+current.tickets/after.tickets)/2;
    return {id:i+1,impact:meanShare*difference.shift,...difference};
  });
  const delta=overall.pp,changes=queues.map(q=>q.pp);
  const finish=(action,targets=[])=>({status:'complete',targets,delta,changes,action});
  const alerts=queues.filter(q=>q.clears);
  if(!overall.clears)return alerts.length?finish('REVIEW_SEGMENTS',alerts.map(q=>q.id)):finish('MONITOR');
  // With two queues, a rise in the first share equals the loss in the
  // second. Multiply it by the midpoint gap in their rates.
  const shareShift=counts[1]/after.tickets-counts[0]/before.tickets;
  const meanGap=((cells[0].percent-cells[2].percent)+(cells[1].percent-cells[3].percent))/2;
  const mix=precision(shareShift*meanGap);
  const within=precision(queues[0].impact+queues[1].impact);
  if(Math.abs(delta-within-mix)>1e-9)return hold();
  const gap=Math.abs(mix)-Math.abs(within);
  if(gap>1e-10)return finish('CHECK_MIX');
  const action=gap>=-1e-10?'REVIEW_BOTH':'REVIEW_RATES';
  const rank=alerts.filter(q=>Math.sign(q.shift)===Math.sign(delta));
  if(rank.length===2&&Math.abs(precision(rank[1].impact))-Math.abs(precision(rank[0].impact))>1e-10)rank.reverse();
  return finish(action,rank.map(q=>q.id));
}
