import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {investigate} from '../evidence.mjs';
import {claimFor} from '../claim-export.mjs';

test('NYC aggregate agrees with two public counts for every borough and week',()=>{
  execFileSync(process.execPath,[fileURLToPath(new URL('../scripts/check-nyc.mjs',import.meta.url))]);
  const d=investigate('public');
  assert.deepEqual([d.baseline.n,d.baseline.rejected,d.current.n,d.current.rejected],[7604,6548,13235,11862]);
  assert.ok(Math.abs(d.delta - d.within - d.mix)<1e-9);
  assert.equal(d.verdict,'RATE_SHIFT');
  assert.equal(d.within.toFixed(3),'3.376');
  assert.equal(d.mix.toFixed(3),'0.137');
  assert.ok(100*(11861/13235-6548/7604)>3.50);
});
test('claim exports exclude private labels, extras and unreleased comparisons',()=>{
  const rows=[1,2].map(i=>({name:'Secret '+i,baseline:{n:300,rejected:45},current:{n:400,rejected:42}}));
  for(const d of [investigate('custom',{rows}),investigate('partial')])assert.throws(()=>claimFor(d),/coverage/);
  const p=claimFor({...investigate('custom',{rows,coverage:'complete'}),note:'Private',chat:'Never export'});
  assert.doesNotMatch(JSON.stringify(p),/Secret|Private|Never export/);
  assert.equal(p.production_action_authorized,false);
  assert.equal(p.rows[1].name,'Group 2');
});
