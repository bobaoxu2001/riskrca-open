import {auditReport,threshold} from '../exchange/audit.mjs';

export const scenarios=['checked','proposal','policy'];
export const origin='https://riskrca-publisher.vercel.app';
export function trio(packets){
  if(!Array.isArray(packets)||packets.length!==3)throw Error('Three reports required.');
  // Compare counts only after validating the packet. The mode is never passed to the verifier.
  const rows=packets.map(packet=>{
    const check=auditReport(packet);
    if(!check.verification.valid||!check.correction||packet.rows.length!==2)throw Error('Invalid report.');
    const counts=packet.rows.map(row=>[row.name,...['baseline','current'].flatMap(t=>[row[t].n,row[t].rejected])]);
    const type=!check.policyOK?'policy':check.ok?'accept':'return';
    return {packet,counts,check,type};
  });
  if(new Set(rows.map(row=>JSON.stringify(row.counts))).size!==1)throw Error('Different counts. Compare like periods and queues.');
  if(new Set(rows.map(row=>row.type)).size!==3||rows.some(r=>!r.check.fieldOK||r.type==='policy'&&!r.check.supplied.ok))
    throw Error('This set does not contain three comparable claims. Review individually.');
  return {rows,winner:rows.findIndex(r=>r.check.ok),threshold};
}
export function verifyReceipts(batch,sample,modes){
  if(!Number.isInteger(sample)||sample<1||sample>9999||batch.length!==3||
    new Set(batch.map(r=>r.requestId)).size!==3||new Set(modes).size!==3||modes.length!==3||
    batch.some((r,i)=>!r.requestId||r.origin!==origin||r.network!=='dispatch'||r.tool!=='website_fetch_report'||
      r.sample!==sample||r.mode!==modes[i]||!scenarios.includes(r.mode)))
    throw Error('Invalid or repeated read receipt.');
  return trio(batch.map(r=>r.packet));
}
