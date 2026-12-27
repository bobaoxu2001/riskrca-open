import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeReport} from '../publisher/site-actions.js';
import {auditReport,modes} from '../exchange/audit.mjs';
import {detailURL,changes,readLink} from '../exchange/receipt.mjs';

const base='https://riskrca-open.vercel.app/exchange/';
const report=mode=>({sample:731,mode,network:'dispatch',tool:'website_fetch_report',
  origin:'https://riskrca-publisher.vercel.app',requestId:crypto.randomUUID()+':0',packet:makeReport(731,mode)});
const read=url=>readLink(url,modes,p=>auditReport(p).verification.valid);
const testURL=(r,via='Second Look',outerId=crypto.randomUUID()+':0')=>
  new URL(detailURL(base,{sample:r.sample,mode:r.mode,via,report:r,outerId}));

test('Only public selection parameters reach the server and all Dispatch V2 receipts round-trip',()=>{
  for(const mode of modes){
    const r=report(mode),url=testURL(r);
    assert.equal(url.search,'?sample=731&mode='+mode);
    assert.deepEqual(read(url).report,r);
    url.hash='';
    assert.equal(read(url),null);
  }
});
test('Reject mismatched selections, duplicated fields, malformed links and invalid receipts',()=>{
  const r=report('proposal'),url=testURL(r);
  for(const query of ['?sample=732&mode=proposal','?sample=731&mode=checked',
      '?sample=731&mode=proposal&mode=proposal','?sample=731&sample=731&mode=proposal']){
    const changed=new URL(url);changed.search=query;assert.throws(()=>read(changed));
  }
  const altered=edit=>{
    const changed=new URL(url),data=JSON.parse(decodeURIComponent(url.hash.slice(9)));
    edit(data);
    changed.hash='receipt='+encodeURIComponent(JSON.stringify(data));
    return changed;
  };
  for(const edit of [d=>d.report.origin='https://unrelated.invalid',d=>d.report.packet.production_action_authorized=true,
    d=>d.report.packet.rows[0].baseline.n=0,d=>d.report.packet.rows[1].name='Private',
    d=>d.report.tool='other',d=>d.report.packet.schema='riskrca.claim.v1',
    d=>d.report.network='other',d=>d.report.requestId=d.outerId,
    d=>d.report.requestId='anything',d=>d.via='other',d=>d.consent=true]){
    assert.throws(()=>read(altered(edit)));
  }
  assert.throws(()=>read(new URL(base+'?sample=731&mode=proposal#receipt=%XX')));
});
test('Receipt comparison ignores object-key order and detects changes in observations, rules and claims',()=>{
  const a=report('policy').packet,b=structuredClone(a);
  b.rows[0]=Object.fromEntries(Object.entries(b.rows[0]).reverse());
  assert.deepEqual(changes(a,b),[]);
  b.rows[0].current.n++;b.threshold=4;b.claim.targets.reverse();
  assert.deepEqual(changes(a,b),['counts','threshold','proposal']);
});
