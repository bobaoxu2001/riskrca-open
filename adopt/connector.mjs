// SPDX-License-Identifier: Apache-2.0
// Independently encode a two-queue sender's RATE_SHIFT claim for Second Look.
// No dependencies, I/O or scoring logic. Inputs are *synthetic* complete counts.
// Tickets per queue must be stable over the two periods. The verifier may reject
// the proposed verdict even when the packet itself is well formed.
export function makeClaim({queues,assigned,threshold=4}){
 if(!Array.isArray(queues)||queues.length!==2||![1,2].includes(assigned)||
   !Number.isFinite(threshold)||threshold<0||threshold>10)throw Error('Choose two queues, one assignment and a 0–10 point threshold.');
 let totals=0,added=0;
 const rows=Array.from(queues,(q,i)=>{
   if(!Array.isArray(q)||q.length!==3||!Array.from(q).every(Number.isSafeInteger))throw Error('Use whole ticket counts.');
   const [n,oldLate,newLate]=q;
   if(n<1||n>1e9||oldLate<0||newLate<0||oldLate>n||newLate>n)throw Error('Check totals and late replies for Queue '+(i+1)+'.');
   totals+=n; added+=newLate-oldLate;
   return {name:'Queue '+(i+1),baseline:{n,rejected:oldLate},current:{n,rejected:newLate}};
 });
 const delta=100*added/totals;
 return {schema:'riskrca.claim.v2',threshold,rows,claim:{delta,within:delta,mix:0,verdict:'RATE_SHIFT',
   action:'REVIEW_RATES',targets:[assigned],statuses:[1,2].map(id=>id===assigned?'REVIEW':'MONITOR')},
   production_action_authorized:false};
}
