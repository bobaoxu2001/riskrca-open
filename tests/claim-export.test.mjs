import test from 'node:test';
import assert from 'node:assert/strict';
import {investigate} from '../evidence.mjs';
import {claimFor} from '../claim-export.mjs';
import {parseClaim,verifyClaim} from '../reviewer/claim.mjs';

function roundTrip(d,expected){
  const before=structuredClone(d);
  const packet=parseClaim(JSON.stringify(claimFor(d)));
  assert.deepEqual(d,before);
  assert.equal(packet.claim.action,expected);
  assert.equal(packet.production_action_authorized,false);
  const report=verifyClaim(packet);
  assert.ok(report.ok,JSON.stringify(report.checks));
  assert.equal(report.computed.action,expected);
  assert.equal(report.source,'unverified');
  assert.equal(report.checks.find(c=>c.id==='action').pass,true);
  // Changing only the recommendation must fail independently of arithmetic.
  const altered=structuredClone(packet);
  altered.claim.action=expected==='MONITOR'?'REVIEW_SEGMENTS':'MONITOR';
  const failed=verifyClaim(altered);
  assert.equal(failed.arithmeticOK,true);
  assert.equal(failed.decisionOK,false);
  assert.equal(failed.ok,false);
  assert.deepEqual(failed.checks.filter(c=>!c.pass).map(c=>c.id),['action']);
  assert.equal(failed.correction.action,expected);
  assert.ok(verifyClaim({...altered,claim:failed.correction}).ok);
  return packet;
}

test('public exports preserve exact review actions, including masked groups and zero thresholds',()=>{
  for(const [id,threshold,expected] of [
    ['mix',0,'CHECK_MIX'],['mix',7,'CHECK_MIX'],['mix',7.5,'MONITOR'],
    ['drift',4,'REVIEW_RATES'],['drift',4.5,'REVIEW_SEGMENTS'],['drift',8,'REVIEW_SEGMENTS'],['drift',8.5,'MONITOR'],
    ['offset',0,'REVIEW_SEGMENTS'],['offset',2,'REVIEW_SEGMENTS'],['offset',10,'REVIEW_SEGMENTS'],
    ['public',2,'REVIEW_RATES'],['public',3.5,'REVIEW_RATES'],['public',4,'REVIEW_SEGMENTS'],['public',4.5,'MONITOR'],
  ]){
    const d=investigate(id,{threshold});
    const packet=roundTrip(d,expected);
    assert.equal(packet.threshold,threshold);
    assert.equal(packet.claim.verdict,d.verdict);
    assert.equal(d.segmentReview.masked,expected==='REVIEW_SEGMENTS');
  }
});

test('custom packets omit labels and free text and cover masked, mixed and sparse samples',()=>{
  const row=(name,n,k,m,j)=>({name,baseline:{n,rejected:k},current:{n:m,rejected:j}});
  for(const [rows,expected] of [
    [[row('Hidden A',1000,50,1000,250),row('Hidden B',1000,250,1000,50)],'REVIEW_SEGMENTS'],
    [[row('Hidden A',7500,750,5000,750),row('Hidden B',2500,750,5000,1750)],'REVIEW_BOTH'],
    [[row('Hidden A',10,1,10,2),row('Hidden B',10,2,10,1)],'GATHER_DATA'],
  ]){
    const d=investigate('custom',{rows,coverage:'complete'});
    // Only structural policy and counts cross the boundary.
    d.action='Private text';
    d.segmentReview.action='Other private text';
    const packet=roundTrip(d,expected);
    assert.deepEqual(packet.rows.map(r=>r.name),['Group 1','Group 2']);
    assert.doesNotMatch(JSON.stringify(packet),/hidden|private/i);
  }
});

test('unsupported verdicts and incomplete comparisons cannot create an action packet',()=>{
  const d=investigate('mix');
  for(const verdict of ['OTHER','constructor','__proto__',undefined]) {
    assert.throws(()=>claimFor({...d,verdict}),/verdict/);
  }
  assert.throws(()=>claimFor(investigate('partial')),/coverage/);
  assert.throws(()=>claimFor(investigate('custom',{rows:d.segments})),/coverage/);
});

test('V2 checks the wrong group even when every aggregate and the action code match',async()=>{
  const {readFile}=await import('node:fs/promises');
  const original=parseClaim(await readFile(new URL('../reviewer/wrong-target.json',import.meta.url),'utf8'));
  const before=structuredClone(original);
  const failed=verifyClaim(original,{requireV2:true});
  assert.deepEqual([failed.version,failed.valid,failed.balanced,failed.arithmeticOK,failed.decisionOK,failed.assignmentOK,failed.ok],
    [2,true,true,true,false,false,false]);
  assert.deepEqual(failed.checks.filter(c=>!c.pass).map(c=>c.id),['targets']);
  assert.deepEqual(failed.correction,{...original.claim,targets:[2]});
  const fixed={...original,claim:failed.correction};
  const review=verifyClaim(fixed,{requireV2:true});
  assert.equal(review.ok,true);
  assert.equal(review.assignmentOK,true);
  assert.equal(review.checks.length,8);
  assert.deepEqual(original,before);
  const fresh=claimFor(investigate('custom',{rows:original.rows,threshold:4,coverage:'complete'}));
  assert.deepEqual(fixed,fresh);
  const forged={...fixed,claim:{...fixed.claim,statuses:['REVIEW','MONITOR']}};
  assert.deepEqual(verifyClaim(forged).checks.filter(c=>!c.pass).map(c=>c.id),['statuses']);
});

test('V2 separates the review order from every group status and aggregate action',()=>{
  for(const [id,threshold,targets,statuses] of [
    ['drift',2,[1,2],['REVIEW','REVIEW']],
    ['drift',4,[2],['MONITOR','REVIEW']],
    ['drift',5,[2],['MONITOR','REVIEW']],
    ['drift',9,[],['MONITOR','MONITOR']],
    ['offset',2,[1,2],['REVIEW','REVIEW']],
    ['mix',2,[],['MONITOR','MONITOR']],
    ['public',2,[2,1],['REVIEW','REVIEW']],
    ['public',3.75,[2],['MONITOR','REVIEW']],
  ]){
    const packet=claimFor(investigate(id,{threshold}));
    assert.equal(packet.schema,'riskrca.claim.v2');
    assert.deepEqual(packet.claim.targets,targets);
    assert.deepEqual(packet.claim.statuses,statuses);
    const result=verifyClaim(packet,{requireV2:true});
    assert.ok(result.assignmentOK&&result.ok,JSON.stringify(packet));
    if(targets.length>1){
      packet.claim.targets.reverse();
      assert.equal(verifyClaim(packet).assignmentOK,false);
    }
  }
  const stale=claimFor(investigate('drift',{threshold:2}));
  stale.threshold=4;
  const report=verifyClaim(stale);
  assert.equal(report.arithmeticOK,true);
  assert.equal(report.assignmentOK,false);
  assert.deepEqual(report.checks.filter(c=>!c.pass).map(c=>c.id),['targets','statuses']);
});

test('sparse, opposite, tied and mixed shifts keep anonymous targets reproducible',()=>{
  const rows=input=>input.map(([n,k,m,j],i)=>({
    name:i?'Private A':'Private Z',baseline:{n,rejected:k},current:{n:m,rejected:j}}));
  for (const [input,threshold,targets,statuses] of [
    [[[99,10,99,90],[500,100,500,150]],2,[2],['HOLD','REVIEW']],
    [[[99,1,99,98],[500,150,500,100]],2,[],['HOLD','REVIEW']],
    [[[29,4,29,6],[500,100,500,150]],2,[],['HOLD','HOLD']],
    [[[500,100,500,200],[500,100,500,200]],2,[1,2],['REVIEW','REVIEW']],
    [[[8000,800,4000,540],[2000,390,6000,1470]],4,[2],['MONITOR','REVIEW']],
  ]){
    const packet=claimFor(investigate('custom',{rows:rows(input),threshold,coverage:'complete'}));
    assert.doesNotMatch(JSON.stringify(packet),/Private/);
    assert.deepEqual(packet.claim.targets,targets);
    assert.deepEqual(packet.claim.statuses,statuses);
    assert.equal(verifyClaim(packet).ok,true);
  }
});

test('every exported V2 review order agrees with a separate computation on 700 generated samples',()=>{
  let seed=1093;
  const draw=max=>(seed=(Math.imul(1664525,seed)+1013904223)>>>0)%max;
  const window=()=>{const n=draw(5000)+1;return {n,rejected:draw(n+1)};};
  for(let i=0;i<700;i++){
    const rows=Array.from({length:2+i%7},(_,j)=>({name:'Local '+j,baseline:window(),current:window()}));
    const packet=claimFor(investigate('custom',{rows,coverage:'complete',threshold:draw(41)/4}));
    const review=verifyClaim(packet,{requireV2:true});
    assert.equal(review.ok,true,JSON.stringify([i,packet.claim,review.correction]));
    assert.equal(review.assignmentOK,true);
  }
});
