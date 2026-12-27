import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {root,digest,get} from '../scripts/inquiry-design.mjs';
import {tally} from '../inquiry/notes.mjs';
test('24 independent handovers retain all calls, failures and held decisions',()=>{
  const lock=get('inquiry/notes-freeze.json');
  assert.equal(digest(lock),'a47b82b9ef04afdba0fc5c4283427514706bca7b2a30c81b5ee880bc0003c780');
  const raw=get('data/inquiry-notes.json');
  assert.doesNotMatch(String(raw),/\/Users\/|\/home\/|\/private\/|\/tmp\/|<\/?think>|api_key|authorization|password|file:\/\//i);
  const {trials}=JSON.parse(raw);
  assert.equal(trials.length,24);
  const stats=Object.values(tally(trials));
  assert.deepEqual(stats.map(s=>s.success),[20,18,18]);
  assert.deepEqual(stats.map(s=>s.minimal),[1,16,17]);
  assert.deepEqual(stats.map(s=>s.reads),[72,19,21]);
  assert.deepEqual(stats.map(s=>s.missedAsk),[4,0,0]);
  assert.deepEqual(stats.map(s=>s.wrongStop),[0,4,4]);
  for(const t of trials)for(const arm of ['full','keyword','model']){
    const s=t[arm].score;
    if(!t.expected||s.missing||s.failed||s.ask)assert.equal(s.result,'HOLD');
  }
  assert.equal(trials[1].model.run.error,'Rejected call.');
  assert.equal(trials[1].model.run.reads,0);
  execFileSync(process.execPath,[fileURLToPath(new URL('scripts/inquiry-notes.mjs',root)),'--audit']);
});
