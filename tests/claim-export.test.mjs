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
