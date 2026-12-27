import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {readReport} from '../exchange/peer.mjs';
import {auditReport,modes,threshold} from '../exchange/audit.mjs';
import {makeReport,reports,registerActions} from '../publisher/site-actions.js';
import {verifyClaim,parseClaim} from '../exchange/validator.mjs';

test('the browser verifies exactly the same code people can install',async()=>{
  const file=async path=>readFile(new URL('../'+path,import.meta.url),'utf8');
  assert.equal(await file('reviewer/claim.mjs'),await file('exchange/validator.mjs'));
});
test('no origin override, silent consent or out-of-range report',async()=>{
  const args={sample:17,mode:'proposal',consent:true};
  for(const bad of [{publisher:'other'},{sample:-1},{sample:1.2},{sample:10000},{consent:false},{consent:1},{mode:'bad'}])
    await assert.rejects(readReport({...args,...bad}),/Unknown publisher|approve the read/);
  const abort=new AbortController();abort.abort();
  for(const mode of modes)await assert.rejects(readReport({...args,mode,signal:abort.signal}),{name:'AbortError'});
  for(const sample of [-1,0,1.2,'17',10000,Infinity])assert.throws(()=>makeReport(sample,'proposal'));
  assert.throws(()=>makeReport(17,'bad'));
});
test('one read-only action retains the original arguments and V2 packet',()=>{
  const actions=[];
  registerActions({register:a=>actions.push(a)});
  assert.equal(actions.length,1);
  const [a]=actions;
  assert.equal(a.name,'fetch_report');assert.equal(a.effect,'read');assert.equal(a.availability,'bridge');
  assert.deepEqual(a.inputSchema.required,['sample','mode']);assert.equal(a.inputSchema.additionalProperties,false);
  assert.deepEqual(a.inputSchema.properties.mode.enum,modes);
  assert.deepEqual(reports,modes);
  for(const mode of modes){
    const sample=17;
    const r=a.execute({sample,mode});
    assert.deepEqual(r,{ok:true,sample,mode,packet:makeReport(sample,mode),production_action_authorized:false});
    assert.deepEqual(parseClaim(JSON.stringify(r.packet),{requireV2:true}),r.packet);
  }
});
test('the default has a genuine workload tradeoff, two agreeing errors and intact arithmetic',()=>{
  const original=makeReport(17,'proposal');
  const a=auditReport(structuredClone(original));
  assert.deepEqual(original.rows,[
    {name:'Queue 1',baseline:{n:14800,rejected:2072},current:{n:14800,rejected:2516}},
    {name:'Queue 2',baseline:{n:3700,rejected:259},current:{n:3700,rejected:666}},
  ]);
  assert.deepEqual(original.claim.statuses,['REVIEW','MONITOR']);
  assert.deepEqual(original.claim.targets,[1]);
  assert.deepEqual(a.queues.map(q=>[q.lateChange,q.delta]),[[444,3],[407,11]]);
  assert.equal(a.fieldOK,true);assert.equal(a.policyOK,true);assert.equal(a.verification.arithmeticOK,true);
  assert.equal(a.measuredOK,false);assert.equal(a.ok,false);
  assert.deepEqual(a.correction,makeReport(17,'checked'));
  assert.deepEqual(a.correction.claim.targets,[2]);
  assert.equal(a.correction.production_action_authorized,false);
  // Earlier receipts had a target inconsistent with their own review flag.
  original.claim.statuses=['MONITOR','REVIEW'];
  const legacy=auditReport(original);
  assert.equal(legacy.fieldOK,false);assert.equal(legacy.measuredOK,false);
  assert.deepEqual(legacy.correction,a.correction);
});
test('a packet can be internally correct under the wrong receiver policy',()=>{
  const p=makeReport(17,'policy'),snapshot=structuredClone(p),a=auditReport(p);
  assert.equal(p.threshold,3);assert.equal(threshold,4);
  assert.equal(a.supplied.ok,true);assert.equal(a.policyOK,false);assert.equal(a.measuredOK,false);
  assert.deepEqual(a.correction,makeReport(17,'checked'));
  assert.deepEqual(p,snapshot);
  // Even when numerical decisions coincide, the policy still has to match.
  const quiet=makeReport(17,'quiet');quiet.threshold=3;
  const b=auditReport(quiet);
  assert.equal(b.measuredOK,true);assert.equal(b.policyOK,false);assert.equal(b.ok,false);
  assert.equal(b.correction.threshold,4);
});
test('an invalid V2 packet is never repaired into a permissible report',()=>{
  for(const bad of [null,{},...[
    {schema:'riskrca.claim.v1'},{threshold:'4'},{threshold:12},{rows:[]},
    {production_action_authorized:true},{claim:null},{additional:1}
  ].map(p=>({...makeReport(17,'proposal'),...p}))]){
    const a=auditReport(bad);
    assert.equal(a.ok,false);assert.equal(a.fieldOK,false);assert.equal(a.correction,null);
  }
});
test('coverage of alert gates, attribution and correct priorities',()=>{
  const decisions={
    insufficient:['GATHER_DATA',[],['HOLD','HOLD']],sparse:['GATHER_DATA',[],['HOLD','HOLD']],
    none:['REVIEW_RATES',[],['MONITOR','MONITOR']],quiet:['MONITOR',[],['MONITOR','MONITOR']],
    multiple:['REVIEW_RATES',[1,2],['REVIEW','REVIEW']],rerank:['REVIEW_RATES',[1,2],['REVIEW','REVIEW']],
    masked:['REVIEW_SEGMENTS',[1,2],['REVIEW','REVIEW']],boundary:['REVIEW_SEGMENTS',[1],['REVIEW','MONITOR']],
    mixed:['REVIEW_BOTH',[1,2],['REVIEW','REVIEW']],mix:['CHECK_MIX',[],['MONITOR','MONITOR']]
  };
  for(const [mode,[action,targets,statuses]] of Object.entries(decisions)){
    const c=auditReport(makeReport(17,mode)).correction.claim;
    assert.deepEqual([c.action,c.targets,c.statuses],[action,targets,statuses],mode);
  }
  const b=auditReport(makeReport(17,'boundary'));
  assert.equal(b.correction.claim.delta,3.995);
  assert.deepEqual(b.queues.map(q=>q.delta),[4,3.99]);
});
test('all 129,987 public inputs match their declared failure modes without parity leaking queue order',()=>{
  const faults={
    proposal:['targets','statuses'], policy:['targets','statuses'], rerank:['targets'],
    sparse:['verdict','action','targets','statuses']
  };
  const parity=[new Set(),new Set()];
  for(let sample=1;sample<=9999;sample++){
    for(const mode of reports){
      const p=makeReport(sample,mode),a=auditReport(p);
      assert.equal(a.verification.arithmeticOK,true);
      assert.equal(a.fieldOK,true);assert.equal(a.policyOK,mode!=='policy');
      assert.equal(a.ok,!Object.hasOwn(faults,mode));
      assert.deepEqual(a.verification.checks.filter(c=>!c.pass).map(c=>c.id),faults[mode]??[]);
      if(!a.ok){
        const correct={proposal:'checked',policy:'checked',sparse:'insufficient',rerank:'multiple'}[mode];
        assert.deepEqual(a.correction,makeReport(sample,correct));
      }
      if(mode==='policy')assert.equal(a.supplied.ok,true);
      if(mode==='proposal'||mode==='checked'){
        assert.equal(p.threshold,4);assert.equal(p.claim.targets.length,1);
        if(mode==='proposal')parity[sample%2].add(p.claim.targets[0]);
      }
    }
  }
  for(const side of parity)assert.deepEqual(side,new Set([1,2]));
});
