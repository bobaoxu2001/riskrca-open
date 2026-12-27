import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {LIMIT, parseClaim, rebuild, verifyClaim} from '../reviewer/claim.mjs';
// Only the test harness imports the publishing site's implementation.
import {investigate} from '../evidence.mjs';

const read=path=>readFile(new URL('../reviewer/'+path,import.meta.url),'utf8');
const validText=await read('example.json');
const valid=parseClaim(validText);
const legacy=parseClaim(await read('legacy-example.json'));
const wrong=parseClaim(await read('wrong-example.json'));
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9, a+' vs '+b);
const row=(name,n,k,m,j)=>({name,baseline:{n,rejected:k},current:{n:m,rejected:j}});
const check=(rows,threshold=2)=>{
  const reference=investigate('custom',{rows,threshold,coverage:'complete'});
  const input={...legacy,threshold,rows,claim:{delta:reference.delta,mix:reference.mix,within:reference.within,verdict:reference.verdict}};
  const review=verifyClaim(input);
  assert.ok(review.ok,JSON.stringify(review));
  assert.equal(review.source,'unverified');
  assert.equal(review.production_action_authorized,false);
  assert.equal(Object.hasOwn(review.correction,'action'),false);
  const actual=review.computed;
  assert.equal(actual.sufficient,reference.checks[1].pass);
  assert.equal(actual.material,reference.material);
  assert.equal(actual.masked,reference.segmentReview.masked);
  for(const i of [0,1]) close(actual.ci[i],reference.ci[i]);
  actual.screen.forEach((screen,i)=>{
    const original=reference.segmentReview.items[i];
    assert.equal(screen.name,original.name);
    assert.equal(screen.flagged,original.flagged);
    assert.equal(screen.sufficient,original.sufficient);
    for(const k of [0,1]) close(screen.ci[k],original.ci[k]);
    for(const key of ['mix','within','delta']) close(actual.segments[i][key],reference.segments[i][key]);
  });
  return actual;
};

test('valid sample, balanced mistake, correction and immutable inputs',()=>{
  const before=structuredClone(wrong);
  const report=verifyClaim(wrong);
  assert.deepEqual([report.valid,report.balanced,report.arithmeticOK,report.decisionOK,report.ok],[true,true,false,false,false]);
  assert.deepEqual(report.checks.filter(c=>!c.pass).map(c=>c.id),['mix','within','verdict','action']);
  assert.deepEqual([report.computed.atOldRates,report.computed.atOldWeights],[17,8]);
  assert.deepEqual(wrong,before);
  const corrected={...wrong,claim:report.correction};
  assert.deepEqual(corrected,valid);
  assert.ok(verifyClaim(corrected).ok);
  assert.deepEqual(parseClaim('\uFEFF'+validText),valid);
  assert.equal(verifyClaim(valid).source,'unverified');
});

test('an action-only or verdict-only mismatch fails even if all counts and arithmetic match',()=>{
  for(const change of [{verdict:'MONITOR'},{action:'REVIEW_BOTH'}]){
    const report=verifyClaim({...valid,claim:{...valid.claim,...change}});
    assert.deepEqual([report.arithmeticOK,report.decisionOK,report.ok],[true,false,false]);
    assert.deepEqual(report.correction,valid.claim);
  }
  const rows=[row('A',1000,50,1000,250),row('B',1000,250,1000,50)];
  const flat=check(rows);
  assert.equal(flat.verdict,'MONITOR');
  assert.equal(flat.action,'REVIEW_SEGMENTS');
  const input={...legacy,rows,claim:{delta:0,mix:0,within:0,verdict:'MONITOR',action:'MONITOR'}};
  const report=verifyClaim(input);
  assert.deepEqual(report.checks.filter(c=>!c.pass).map(c=>c.id),['action']);
  assert.ok(verifyClaim({...input,claim:report.correction}).ok);
});

test('independent paths agree for complete 2–8 group samples including sparse margins',()=>{
  let state=4289;
  const random=limit=>(state=(Math.imul(1664525,state)+1013904223)>>>0)%limit;
  for(let groups=2;groups<=8;groups++){
    for(let i=0;i<60;i++){
      const rows=Array.from({length:groups},(_,j)=>{
        const n=random(1700)+1,m=random(3000)+1;
        return row('Segment '+j,n,i%7===0?0:random(n+1),m,i%11===0?m:random(m+1));
      });
      check(rows,random(101)/10);
    }
  }
  const flat=check([row('A',500,0,500,0),row('B',500,0,500,0)]);
  assert.ok(flat.ci[0]<0&&flat.ci[1]>0);
  assert.equal(flat.action,'GATHER_DATA');
  const maximum=Array.from({length:8},(_,j)=>row('Group '+j,1e9,0,1e9,1e9));
  assert.equal(check(maximum).delta,100);
});

test('sample, threshold and equal-contribution boundaries produce distinct outcomes',()=>{
  // Mix +5 pp and within +5 pp, using 75/25 and 50/50 shares.
  const balanced=[row('A',7500,750,5000,750),row('B',2500,750,5000,1750)];
  const tie=check(balanced,10);
  assert.deepEqual([tie.verdict,tie.mix,tie.within,tie.action],['MIXED_SHIFT',5,5,'REVIEW_BOTH']);
  assert.equal(check(valid.rows,7).action,'CHECK_MIX');
  assert.equal(check(valid.rows,7.000001).action,'MONITOR');
  assert.equal(check([row('A',29,10,200,80),row('B',120,20,200,90)]).action,'GATHER_DATA');
  assert.equal(check([row('A',30,10,200,80),row('B',120,20,200,90)]).sufficient,true);
});

test('strict file format rejects extra data, invalid labels, windows, unsupported codes and unsafe counts',()=>{
  for(const mutate of [
    p=>p.schema='riskrca.claim.v3',
    p=>p.schema='riskrca.claim.v1',
    p=>delete p.claim.action,
    p=>delete p.claim.statuses,
    p=>delete p.claim.targets,
    p=>p.claim.targets=[1,1],
    p=>p.claim.targets=[3],
    p=>p.claim.targets=[0],
    p=>p.claim.targets=['1'],
    p=>p.claim.targets=[1.5],
    p=>p.claim.statuses=['REVIEW'],
    p=>p.claim.statuses=['HOLD','APPROVE'],
    p=>p.note='hidden',
    p=>p.rows[0].identifier='hidden',
    p=>p.rows[0].coverage='complete',
    p=>p.rows[0].baseline.unknown=1,
    p=>p.rows[0].current.n=1e9+1,
    p=>p.rows[0].baseline.rejected=-1,
    p=>p.rows[0].current.rejected=4001,
    p=>p.rows[0].current.rejected=1.1,
    p=>p.rows[0].baseline.n='8000',
    p=>p.rows[0].name='nEW',
    p=>p.rows[0].name='ＮＥＷ',
    p=>p.rows[0].name='<script>',
    p=>p.rows[0].name=' new ',
    p=>p.rows[0].name='a'.repeat(49),
    p=>p.rows.pop(),
    p=>p.rows=Array.from({length:9},(_,j)=>row(String(j),1,0,1,1)),
    p=>p.production_action_authorized=true,
    p=>p.production_action_authorized='false',
    p=>delete p.production_action_authorized,
    p=>p.threshold=-1,
    p=>p.threshold=10.001,
    p=>p.claim.delta=120,
    p=>p.claim.mix=NaN,
    p=>p.claim.within=Infinity,
    p=>p.claim.action='hidden',
    p=>p.claim.verdict='constructor',
    p=>p.claim.verdict='__proto__',
    p=>p.claim.summary='hidden',
  ]){
    const bad=structuredClone(valid);
    mutate(bad);
    const report=verifyClaim(bad);
    assert.deepEqual([report.valid,report.ok,report.computed,report.correction,report.production_action_authorized],
      [false,false,null,null,false],mutate.toString());
    assert.doesNotMatch(report.error,/hidden/);
    assert.throws(()=>parseClaim(JSON.stringify(bad)),TypeError);
  }
  for (const input of [undefined,null,'null',[],{},false,1]) assert.equal(verifyClaim(input).ok,false);
  assert.throws(()=>rebuild(valid.rows,NaN));
});

test('UTF-8 byte cap, syntax errors and duplicate keys are enforced before evaluating a claim',()=>{
  assert.throws(()=>parseClaim('界'.repeat(LIMIT/2)),RangeError);
  assert.throws(()=>parseClaim(' '.repeat(LIMIT+1)),RangeError);
  for (const payload of [
    'hidden',
    '{"name":"hidden"}',
    validText.replace('"threshold":','"threshold":5,"threshold":'),
    validText.replace('"rejected":400','"rejected":400,"rejected":400'),
    validText.replace('"threshold":','"thresh\\u006fld":2,"threshold":'),
  ]) assert.throws(()=>parseClaim(payload),e=>e instanceof TypeError&&!e.message.includes('hidden'));
});

test('portable module is independent and the downloadable contract exposes only count fields',async()=>{
  const code=await read('claim.mjs');
  assert.doesNotMatch(code,/^\s*import\b|\b(fetch|XMLHttpRequest|localStorage|sessionStorage)\b/m);
  const schema=JSON.parse(await read('claim.schema.json'));
  assert.equal(schema.properties.schema.const,valid.schema);
  assert.equal(schema.properties.production_action_authorized.const,false);
  assert.deepEqual(schema.$defs.window.required,['n','rejected']);
  assert.equal(schema.$defs.window.additionalProperties,false);
});

test('version boundaries retain limited V1 checks without minting a V2 assignment',async()=>{
  const schema=JSON.parse(await read('claim.v1.schema.json'));
  assert.equal(schema.properties.schema.const,legacy.schema);
  assert.equal(legacy.schema,'riskrca.claim.v1');
  for (const include of [false,true]){
    const packet=structuredClone(legacy);
    if(!include)delete packet.claim.action;
    const old=verifyClaim(packet);
    assert.deepEqual([old.ok,old.version,old.assignmentOK,old.checks.length],[true,1,null,include?6:5]);
    assert.deepEqual(old.correction,packet.claim);
    const strict=verifyClaim(packet,{requireV2:true});
    assert.equal(strict.ok,false);
    assert.equal(strict.version,1);
    assert.equal(strict.valid,false);
    assert.equal(strict.assignmentOK,null);
    assert.match(strict.error,/V2 claim/);
    assert.throws(()=>parseClaim(JSON.stringify(packet),{requireV2:true}),/V2 claim/);
    packet.claim.verdict='MONITOR';
    const failed=verifyClaim(packet);
    assert.equal(failed.ok,false);
    assert.equal(Object.hasOwn(failed.correction,'targets'),false);
  }
  assert.equal(verifyClaim(valid,{requireV2:true}).assignmentOK,true);
});
