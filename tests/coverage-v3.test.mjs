import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { investigate } from '../evidence.mjs';
import { parseCounts, readCounts } from '../import-counts.mjs';

const sample = name => readFileSync(new URL('../inputs-' + name + '.csv', import.meta.url), 'utf8');
const close = (x,y) => assert.ok(Math.abs(x-y)<1e-9, `${x} != ${y}`);
const row = (name,n,k,l) => ({name, baseline:{n,rejected:k},current:{n,rejected:l}});
const custom = (rows,options={}) => investigate('custom',{rows,...options});
const complete = (rows,threshold=2) => custom(rows,{coverage:'complete',threshold});

test('a flat aggregate cannot suppress two large, opposing segment shifts', () => {
  const d = investigate('offset');
  assert.deepEqual([d.baseline.rate,d.current.rate,d.delta,d.mix,d.within], [15,15,0,0,0]);
  assert.deepEqual([d.complete,d.material,d.verdict], [true,false,'MONITOR']);
  assert.deepEqual(d.checks.map(x=>x.pass), [true,true,false,false,true]);
  const screen = d.segmentReview;
  assert.deepEqual([screen.status,screen.masked,screen.flagged], ['REVIEW',true,true]);
  assert.deepEqual([screen.alpha,screen.method,screen.comparisons],[0.05,'Bonferroni',2]);
  assert.deepEqual(screen.items.map(x=>[x.name,x.delta,x.sufficient,x.flagged]),
    [['A',20,true,true],['B',-20,true,true]]);
  close(screen.items[0].ci[0],16.56399468274713);
  close(screen.items[0].ci[1],23.43600531725287);
  close(screen.items[1].ci[0],-screen.items[0].ci[1]);
  assert.equal(d.action,screen.action);
  assert.equal(d.production_action_authorized,false);
  const local = custom(parseCounts(sample('offset')));
  assert.deepEqual(local.segmentReview,screen);
  assert.equal(local.material,false);
});

test('family size includes all planned segments and makes a marginal finding less convincing', () => {
  const a = row('A',1000,100,134);
  const d = complete([a,row('B',1000,100,100)]);
  const many = complete([a,...Array.from({length:7},(_,i)=>row('B'+i,1000,100,100))]);
  assert.equal(d.segmentReview.items[0].flagged,true);
  assert.equal(many.segmentReview.items[0].flagged,false);
  assert.ok(many.segmentReview.items[0].ci[0] < 0);
  assert.equal(many.segmentReview.comparisons,8);
  assert.equal(many.segmentReview.status,'CLEAR');
  // A roughly 2.1 standard-error change clears a single unadjusted test only.
  const near = complete([row('A',1000,100,130),row('B',1000,100,100)]);
  assert.ok(3 - 1.9599639845 * Math.sqrt((10*90+13*87)/1000) > 0);
  assert.ok(near.segmentReview.items[0].ci[0] < 0);
  assert.equal(near.segmentReview.flagged,false);
});

test('per-group, aggregate sample and threshold requirements apply separately', () => {
  const controls = row('B',1000,100,100);
  for (const candidate of [row('A',99,20,70),row('A',1000,0,300),row('A',1000,900,995)]) {
    const screen = complete([candidate,controls]).segmentReview;
    assert.equal(screen.items[0].sufficient,false);
    assert.equal(screen.items[0].flagged,false);
    assert.ok(screen.items[0].ci.every(Number.isFinite));
    assert.equal(screen.status,'HELD');
  }
  const large = row('A',1000,100,200);
  const belowMinimum = complete([large,row('B',29,14,14)]);
  assert.equal(belowMinimum.verdict,'INSUFFICIENT');
  assert.equal(belowMinimum.segmentReview.status,'HELD');
  assert.equal(belowMinimum.segmentReview.flagged,false);
  assert.equal(complete([large,controls],10).segmentReview.items[0].flagged,true);
  const high = investigate('drift',{threshold:5});
  assert.equal(high.material,false);
  assert.equal(high.verdict,'MONITOR');
  assert.deepEqual(high.segmentReview.items.map(x=>x.flagged),[false,true]);
  assert.equal(high.segmentReview.masked,true);
  assert.equal(investigate('drift',{threshold:8.01}).segmentReview.flagged,false);
  assert.equal(investigate('drift').segmentReview.masked,false);
  assert.equal(investigate('mix').segmentReview.status,'CLEAR');
});

test('legacy data keep known-only arithmetic but require a declaration before an alert', async () => {
  const legacy = await readCounts(new Blob([sample('legacy')]));
  const a = custom(legacy), b = complete(legacy), c = custom(parseCounts(sample('example')));
  assert.deepEqual([a.coverage,a.complete,a.material,a.verdict],['unverified',false,false,'INSUFFICIENT']);
  assert.deepEqual([a.delta,a.mix,a.within],[7,8,-1]);
  assert.equal(a.checks[0].pass,false);
  assert.equal(a.checks[4].pass,true);
  assert.equal(a.segmentReview.status,'HELD');
  assert.equal(a.bounds,null);
  assert.deepEqual([b.coverage,b.complete,b.material,b.verdict],['complete',true,true,'MIX_SHIFT']);
  assert.deepEqual([b.delta,b.mix,b.within,b.ci],[c.delta,c.mix,c.within,c.ci]);
  const incomplete=custom(legacy,{coverage:'incomplete'});
  assert.equal(incomplete.bounds,null);
  assert.equal(incomplete.coverage,'incomplete');
  assert.equal(incomplete.verdict,'INSUFFICIENT');
});

test('selected-sample bounds use extra unknowns, allow sign reversal and cannot unlock alerts', () => {
  const rows=parseCounts(sample('incomplete'));
  const d=custom(rows,{threshold:0});
  assert.equal(d.coverage,'incomplete');
  assert.deepEqual([d.baseline.n,d.current.n,d.baseline.unknown,d.current.unknown],[2000,2000,200,0]);
  assert.deepEqual([d.delta,d.mix,d.within],[5,0,5]);
  assert.ok(d.ci[0]>0);
  close(d.bounds[0],10-300/2200*100);
  close(d.bounds[1],10-100/2200*100);
  assert.ok(d.bounds[0]<0 && d.bounds[1]>0);
  assert.equal(d.material,false);
  assert.equal(d.verdict,'INSUFFICIENT');
  assert.equal(d.segmentReview.flagged,false);
  assert.ok(d.segmentReview.items.every(item=>item.sufficient && !item.flagged));
  assert.deepEqual(investigate('partial').bounds.map(v=>v.toFixed(2)),['-2.10','0.65']);
  assert.equal(investigate('partial').segmentReview.status,'HELD');
  assert.equal(investigate('partial').segmentReview.comparisons,0);
});

test('all tiny allocations fall within the interval, including when only current outcomes are missing', () => {
  for (const [u,v] of [[0,3],[5,0],[2,4]]) {
    const rows = [row('A',100,15,20),row('B',100,20,25)];
    rows[0].baseline.unknown=u;
    rows[1].current.unknown=v;
    const d=custom(rows);
    assert.equal(d.coverage,'incomplete');
    const changes=[];
    for (let i=0;i<=u;i++) for (let j=0;j<=v;j++)
      changes.push(100*((45+j)/(200+v)-(35+i)/(200+u)));
    close(d.bounds[0],Math.min(...changes));
    close(d.bounds[1],Math.max(...changes));
    assert.throws(()=>complete(rows),/conflicts/);
  }
});

test('inconsistent coverage and invalid unknown counts fail closed in CSV and JS', () => {
  const valid = sample('example');
  const legacy = parseCounts(sample('legacy'));
  for (const status of [null,0,1,true,'', 'Complete', 'verified'])
    assert.throws(()=>custom(legacy,{coverage:status}));
  for (const bad of [null,-1,1.5,'4',1_000_000_001,NaN,Infinity,false]){
    const rows = structuredClone(legacy);
    rows[1].current.unknown = bad;
    assert.throws(()=>custom(rows),/whole counts/);
  }
  const mixed = structuredClone(legacy);
  mixed[0].coverage='complete';
  assert.throws(()=>custom(mixed),/same coverage/);
  assert.throws(()=>custom(parseCounts(sample('incomplete')),{coverage:'complete'}),/conflicts/);
  assert.throws(()=>investigate('partial',{coverage:'complete'}),/custom/);
  const rejected = [
    valid.replace('current_unknown','baseline_unknown'),
    valid.replace('0,0,complete','0,0,incomplete'),
    valid.replace('0,0,complete','1,0,complete'),
    valid.replace('0,0,complete','0,2,complete'),
    valid.replace('0,0,complete','0,0,PrivateLabel'),
    valid.replace('0,0,complete','0,0'),
    valid.replace('0,0,complete','0,0,complete,0'),
    ...['','00','1.5','1e2','-1','NaN','1000000001','＝3'].map(x=>valid.replace('0,0,complete',x+',0,incomplete')),
  ];
  for (const bad of rejected)
    assert.throws(()=>parseCounts(bad),e=>/^Line [123] · /.test(e.message) && !/PrivateLabel|1000000001/.test(e.message));
});

test('NYC 311 reuses the event arithmetic with request-specific reporting', () => {
  const d=investigate('public');
  assert.deepEqual([d.baseline.n,d.baseline.rejected,d.current.n,d.current.rejected],[7604,6548,13235,11862]);
  close(d.delta,100*(11862/13235-6548/7604));
  close(d.mix,0.137367129292);
  close(d.within,3.376052229059);
  close(d.mix+d.within,d.delta);
  assert.equal(d.verdict,'RATE_SHIFT');
  assert.ok(d.segmentReview.items.every(item=>item.flagged));
  assert.match(d.headline,/same-day closure/);
  assert.match(d.summary,/Request mix/);
  assert.doesNotMatch([d.summary,d.headline,d.action].join(' '),/advertiser|ad rejection/i);
  assert.equal(d.production_action_authorized,false);
});

test('700 seeded custom scenarios match the independent verifier on 3,500 group screens', async () => {
  // Integration test only. Neither production calculation imports the other.
  const { rebuild } = await import('../reviewer/claim.mjs');
  const { claimFor } = await import('../claim-export.mjs');
  let seed = 508;
  function draw(max) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor(seed * (max + 1) / 2 ** 32);
  }
  function windowCounts() {
    const n = 1 + draw(5000);
    return { n, rejected: draw(n) };
  }
  let comparisons = 0, masked = 0;
  for (let i = 0; i < 700; i++) {
    const rows = Array.from({ length: 2 + i % 7 }, (_,j) => ({
      name: 'R' + j, baseline: windowCounts(), current: windowCounts(),
    }));
    const d = complete(rows, draw(20)/2);
    const packet = claimFor(d);
    const check = rebuild(packet.rows, packet.threshold);
    assert.equal(check.verdict, d.verdict);
    assert.equal(check.material, d.material);
    assert.equal(check.masked, d.segmentReview.masked);
    if (check.masked) masked++;
    for (const [j,g] of check.screen.entries()) {
      comparisons++;
      const other = d.segmentReview.items[j];
      assert.equal(g.sufficient, other.sufficient);
      assert.equal(g.flagged, other.flagged);
      close(g.ci[0], other.ci[0]);
      close(g.ci[1], other.ci[1]);
    }
  }
  assert.equal(comparisons, 3500);
  assert.ok(masked > 0 && masked < 700);
});
