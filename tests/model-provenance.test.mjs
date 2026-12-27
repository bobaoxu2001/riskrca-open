import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const audit=file=>execFileSync(process.execPath,['scripts/model-audit.mjs',file],{cwd:root,encoding:'utf8',stdio:'pipe'});
const read=path=>JSON.parse(readFileSync(join(root,path)));

test('historical recordings are checked against the corresponding archived V3 and V4 engines',()=>{
  assert.match(audit('docs/model-4b.json'),/Recorded engine 51e8d88/);
  assert.match(audit('data/model-collaboration.json'),/Archived pre-Dispatch graph/);
  const graph=read('docs/recorded-v6-graph/riskrca.network.json');
  assert(!graph.tools.some(t=>t.name==='website_audit_dispatch'));
  assert(read('riskrca.network.json').tools.some(t=>t.name==='website_audit_dispatch'));
  assert.match(audit('docs/model-3b.json'),/no trial-time digest/);
  assert.match(audit('data/model-sequence.json'),/Recorded V4 engine e0c6f01c/);
  assert.match(audit('data/model-collaboration.json'),/Recorded V4 engine e0c6f01c/);
  const {trials,model}=read('data/model-sequence.json');
  assert.equal(model.toolFirst,false);
  assert.equal(model.weightsSHA256,read('docs/model-4b.json').model.weightsSHA256);
  assert.deepEqual(trials.map(t=>t.id),['mix','partial','drift','offset','public']);
  for(const t of trials){
    assert.equal(t.receipts.length,1);
    const r=t.receipts[0];
    assert.deepEqual([r.tool,r.id,r.threshold,r.ok,r.production_action_authorized],
      ['website_inspect_case',t.id,t.threshold,true,false]);
  }
  const nyc=trials.find(t=>t.test==='sequencePublic');
  assert.match(nyc.answer,/above the 3\.75 pp threshold[\s\S]+below the 3\.75 pp threshold/);
});

test('a modified early log and a new recording missing an input digest both fail closed',async t=>{
  const folder=mkdtempSync(join(tmpdir(),'riskrca-audit-'));
  t.after(()=>rmSync(folder,{recursive:true,force:true}));
  const file=join(folder,'copy.json');
  const original=read('docs/model-3b.json');
  original.trials=[];
  writeFileSync(file,JSON.stringify(original));
  assert.throws(()=>audit(file),/Missing source identity/);
  const recent=read('data/model-sequence.json');
  const {createHash}=await import('node:crypto');
  const mixed=structuredClone(recent);
  mixed.sha256['./riskrca.network.json']=createHash('sha256').update(readFileSync(join(root,'riskrca.network.json'))).digest('hex');
  writeFileSync(file,JSON.stringify(mixed));
  assert.throws(()=>audit(file),/Source changed since this run/);
  delete recent.sha256['public-data.mjs'];
  writeFileSync(file,JSON.stringify(recent));
  assert.throws(()=>audit(file),/Missing source identity/);
  recent.sha256['public-data.mjs']='0'.repeat(64);
  writeFileSync(file,JSON.stringify(recent));
  assert.throws(()=>audit(file),/Source changed since this run/);
});
